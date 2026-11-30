/**
 * backupUtils.ts
 *
 * Full database backup & restore helpers for Herbeco.
 * Two strategies:
 *
 *  1. .db  — binary copy of the entire SQLite file (fast, full-fidelity)
 *  2. .json — structured JSON dump of all tables (portable, schema-safe)
 *
 * Architecture notes (read before modifying):
 *  - The WAL must be checkpointed and the DB connection closed before we
 *    touch the file, otherwise the read returns a stale / locked copy.
 *  - On restore we delete the -wal and -shm journals so SQLite starts clean.
 *  - Any content:// URI from an external app is copied to the cache dir first;
 *    expo-file-system cannot seek inside content providers directly.
 *  - After restore the DB module-level singleton (dbPromise / schemaPromise)
 *    is reset so the next caller gets a fresh connection to the new file.
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';

// ─── DB internals ─────────────────────────────────────────────────────────────
// We reach into the db.ts module state directly so we can close and reopen
// the connection without circular imports.

import * as SQLite from 'expo-sqlite';
import type { SQLiteBindValue } from 'expo-sqlite';

const DB_NAME = 'herbeco.db';

// Module-level singleton reference — we need to manage it here too.
let _db: SQLite.SQLiteDatabase | null = null;

/** Call this once after import so backupUtils knows about the open connection. */
export function registerDb(db: SQLite.SQLiteDatabase) {
  _db = db;
}

function getDb(): SQLite.SQLiteDatabase | null {
  return _db;
}

async function closeAndClearDb(): Promise<void> {
  if (_db) {
    try {
      _db.closeSync();
    } catch {
      // already closed – ignore
    }
    _db = null;
  }
}

async function reopenDb(): Promise<void> {
  // Re-importing getDatabase() triggers the full open + migration flow.
  // We use a dynamic require so this module stays free of a circular dep.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { getDatabase } = require('../store/db') as {
    getDatabase: () => Promise<SQLite.SQLiteDatabase>;
  };
  // Reset the module singleton so getDatabase() opens the file fresh.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const dbModule = require('../store/db') as { _resetForRestore?: () => void };
  if (typeof dbModule._resetForRestore === 'function') {
    dbModule._resetForRestore();
  }
  _db = await getDatabase();
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DB_DIR = `${FileSystem.documentDirectory}SQLite`;
const DB_PATH = `${DB_DIR}/${DB_NAME}`;

/** If the URI is a content:// URI copy it to cache first. */
async function materializeUri(uri: string, suffix: string): Promise<string> {
  if (uri.startsWith('content://')) {
    const temp = `${FileSystem.cacheDirectory}temp_import_${suffix}`;
    await FileSystem.copyAsync({ from: uri, to: temp });
    return temp;
  }
  return uri;
}

// ─── Full .db Export ──────────────────────────────────────────────────────────

export async function exportDatabase(): Promise<void> {
  const db = getDb();

  // 1. Write the AsyncStorage stores (product catalogue incl. barcodes,
  //    payment settings, invoice counter, active referral) into the database
  //    so a single .db file really carries ALL app data.
  if (db) {
    try {
      await writeAsyncStorageSnapshot(db);
    } catch (e) {
      console.warn('[Backup] Could not snapshot AsyncStorage', e);
    }
    // 2. Flush WAL pages back to the main file.
    try {
      db.execSync('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch (e) {
      console.warn('[Backup] WAL checkpoint failed', e);
    }
  }

  // 3. Close connection so the file is not locked.
  await closeAndClearDb();

  try {
    const info = await FileSystem.getInfoAsync(DB_PATH);
    if (!info.exists) throw new Error('Database file not found at ' + DB_PATH);

    const backupName = `HerbecoBackup_${Date.now()}.db`;
    const tempPath = `${FileSystem.cacheDirectory}${backupName}`;
    await FileSystem.copyAsync({ from: DB_PATH, to: tempPath });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(tempPath, {
        mimeType: 'application/x-sqlite3',
        dialogTitle: 'Share Herbeco Database Backup',
        UTI: 'public.database',
      });
    } else {
      Alert.alert('Sharing not available', 'Your device does not support file sharing.');
    }
  } finally {
    // Always reopen even if share failed.
    await reopenDb();
  }
}

// ─── Full .db Restore ─────────────────────────────────────────────────────────

export async function restoreDatabase(fileUri: string): Promise<void> {
  // 1. Close connection and wipe journals.
  await closeAndClearDb();

  const walPath = `${DB_PATH}-wal`;
  const shmPath = `${DB_PATH}-shm`;

  try {
    // 2. Ensure SQLite directory exists.
    const dirInfo = await FileSystem.getInfoAsync(DB_DIR);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(DB_DIR, { intermediates: true });
    }

    // 3. Delete stale WAL / SHM.
    const [walInfo, shmInfo] = await Promise.all([
      FileSystem.getInfoAsync(walPath),
      FileSystem.getInfoAsync(shmPath),
    ]);
    if (walInfo.exists) await FileSystem.deleteAsync(walPath, { idempotent: true });
    if (shmInfo.exists) await FileSystem.deleteAsync(shmPath, { idempotent: true });

    // 4. Resolve content:// URIs.
    const resolvedUri = await materializeUri(fileUri, `${Date.now()}.db`);

    // 5. Overwrite the database file.
    await FileSystem.copyAsync({ from: resolvedUri, to: DB_PATH });
  } finally {
    // 6. Always reopen so the app is usable.
    await reopenDb();
    // 7. Re-apply the AsyncStorage stores packed into the backup (if any).
    try {
      await restoreAsyncStorageSnapshot();
    } catch (e) {
      console.warn('[Backup] Could not restore AsyncStorage snapshot', e);
    }
  }
}

// ─── AsyncStorage keys that must travel with the backup ──────────────────────
// These Zustand stores are persisted in AsyncStorage, NOT in SQLite.
// Without them the product catalogue, payment settings and invoice counter
// are lost on the new device.

const ASYNC_STORAGE_KEYS = [
  'herbeco-products',          // full product catalogue, including barcodes (productStore)
  'herbeco-payment-settings',  // UPI ID, merchant name, QR (paymentSettingsStore)
  'herbeco-invoice-counter',   // HB-0001 counter (invoiceStore)
  'herbeco-active-referral',   // current referral session (referralSession)
] as const;

/**
 * The AsyncStorage stores live outside herbeco.db, so a plain file copy of the
 * database would lose the product catalogue (and every barcode with it).
 * Before a .db export we write their RAW values verbatim into `app_storage`
 * inside the database; restore reads them back after the file is replaced.
 */
async function writeAsyncStorageSnapshot(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS app_storage (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  for (const key of ASYNC_STORAGE_KEYS) {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) {
      await db.runAsync('DELETE FROM app_storage WHERE key = ?', key);
      continue;
    }
    await db.runAsync(
      'INSERT OR REPLACE INTO app_storage (key, value) VALUES (?, ?)',
      key,
      raw,
    );
  }
}

/** Applies the `app_storage` rows of the freshly restored database. */
async function restoreAsyncStorageSnapshot(): Promise<void> {
  const db = getDb();
  if (!db) return;

  let rows: { key: string; value: string }[] = [];
  try {
    rows = await db.getAllAsync<{ key: string; value: string }>(
      'SELECT key, value FROM app_storage',
    );
  } catch {
    // Backups made before this snapshot existed have no app_storage table.
    return;
  }

  for (const row of rows) {
    if (!(ASYNC_STORAGE_KEYS as readonly string[]).includes(row.key)) continue;
    await AsyncStorage.setItem(row.key, row.value);
  }
}

// ─── JSON Export ──────────────────────────────────────────────────────────────

/** All table names we export. Order matters: parents before children. */
const EXPORT_TABLES = [
  'invoices',
  'referrals',
  'expenses',
  'finance_opening',
  'stock_items',
  'stock_transactions',
  'recipes',
  'recipe_items',
  'production_batches',
  'product_stock_links',
  'stock_meta',
] as const;

type ExportPayload = {
  type: 'APP_DATA_BACKUP';
  version: number;
  exported_at: string;
  tables: Partial<Record<(typeof EXPORT_TABLES)[number], unknown[]>>;
  asyncStorage: Partial<Record<(typeof ASYNC_STORAGE_KEYS)[number], unknown>>;
};

export async function exportJson(): Promise<void> {
  const db = getDb();
  if (!db) throw new Error('Database is not open.');

  // 1. Dump all SQLite tables.
  const tables: ExportPayload['tables'] = {};
  for (const table of EXPORT_TABLES) {
    try {
      const rows = await db.getAllAsync<Record<string, unknown>>(
        `SELECT * FROM ${table}`,
      );
      tables[table] = rows;
    } catch {
      // Table may not exist in older installs — skip gracefully.
      tables[table] = [];
    }
  }

  // 2. Dump all AsyncStorage keys (products, payment settings, invoice counter).
  const asyncStorage: ExportPayload['asyncStorage'] = {};
  for (const key of ASYNC_STORAGE_KEYS) {
    try {
      const raw = await AsyncStorage.getItem(key);
      asyncStorage[key] = raw !== null ? JSON.parse(raw) : null;
    } catch {
      asyncStorage[key] = null;
    }
  }

  const payload: ExportPayload = {
    type: 'APP_DATA_BACKUP',
    version: 1,
    exported_at: new Date().toISOString(),
    tables,
    asyncStorage,
  };

  const fileName = `HerbecoData_${Date.now()}.json`;
  const tempPath = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.writeAsStringAsync(tempPath, JSON.stringify(payload, null, 2));

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(tempPath, {
      mimeType: 'application/json',
      dialogTitle: 'Share Herbeco Data Backup',
      UTI: 'public.json',
    });
  } else {
    Alert.alert('Sharing not available', 'Your device does not support file sharing.');
  }
}

// ─── JSON Import ──────────────────────────────────────────────────────────────

/**
 * Imports a JSON backup produced by exportJson().
 * Strategy: clear every table then re-insert all rows from the backup.
 * Foreign-key integrity is maintained by the original IDs (they are
 * UUIDs/text PKs that survive the round-trip unchanged).
 */
export async function importJson(fileUri: string): Promise<void> {
  const db = getDb();
  if (!db) throw new Error('Database is not open.');

  const resolvedUri = await materializeUri(fileUri, `${Date.now()}.json`);
  const raw = await FileSystem.readAsStringAsync(resolvedUri);
  const data = JSON.parse(raw) as Partial<ExportPayload>;

  if (data.type !== 'APP_DATA_BACKUP') {
    throw new Error('Not a valid Herbeco backup file.');
  }

  const tables = data.tables ?? {};

  // 1. Restore SQLite tables inside a transaction.
  await db.withTransactionAsync(async () => {
    // Delete in reverse dependency order to respect FK constraints.
    for (const table of [...EXPORT_TABLES].reverse()) {
      try {
        await db.runAsync(`DELETE FROM ${table}`);
      } catch {
        // Table may not exist — skip.
      }
    }

    // Re-insert in forward order (parents first).
    for (const table of EXPORT_TABLES) {
      const rows = (tables[table] ?? []) as Record<string, unknown>[];
      if (rows.length === 0) continue;

      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.length === 0) continue;
        const placeholders = cols.map(() => '?').join(', ');
        const values = cols.map((c) => (row[c] ?? null) as SQLiteBindValue);
        try {
          await db.runAsync(
            `INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
            values,
          );
        } catch (e) {
          console.warn(`[Backup] Failed to insert row in ${table}:`, e);
        }
      }
    }
  });

  // 2. Restore AsyncStorage keys (products, payment settings, invoice counter).
  const asyncStorage = data.asyncStorage ?? {};
  for (const key of ASYNC_STORAGE_KEYS) {
    try {
      const value = asyncStorage[key];
      if (value !== null && value !== undefined) {
        await AsyncStorage.setItem(key, JSON.stringify(value));
      }
    } catch (e) {
      console.warn(`[Backup] Failed to restore AsyncStorage key "${key}":`, e);
    }
  }
}

// ─── File Picker ──────────────────────────────────────────────────────────────

export type PickedBackupResult =
  | { kind: 'db'; uri: string; name: string }
  | { kind: 'json'; uri: string; name: string }
  | { kind: 'cancelled' };

export async function pickBackupFile(): Promise<PickedBackupResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'application/x-sqlite3', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets?.[0]) return { kind: 'cancelled' };

  const file = result.assets[0];
  const name = file.name ?? '';
  const uri = file.uri;

  if (name.endsWith('.db') || name.endsWith('.sqlite')) {
    return { kind: 'db', uri, name };
  }
  if (name.endsWith('.json')) {
    return { kind: 'json', uri, name };
  }

  // Unknown extension — let the caller decide by peeking at the content.
  // We try JSON first, fall back to DB.
  try {
    const head = await FileSystem.readAsStringAsync(uri, { length: 50 });
    if (head.trim().startsWith('{')) return { kind: 'json', uri, name };
  } catch {
    // ignore read errors
  }
  return { kind: 'db', uri, name };
}

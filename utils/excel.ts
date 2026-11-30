/**
 * Excel download for the Bills tab.
 *
 * The file is a UTF-8 CSV with a BOM, which Excel (and Google Sheets / WPS)
 * opens natively as a spreadsheet. Only customer information is exported —
 * name, phone number and total amount — for exactly the bills passed in (so
 * the date filter decides what lands in the file).
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import type { FinanceBook, InvoiceRecord } from '../types';
import { showToast } from '../components/Toast';

/** Quotes a cell and escapes embedded quotes — safe for names with commas. */
const csvCell = (value: string): string => `"${value.replace(/"/g, '""')}"`;

/** Header + one row per bill. Kept separate so it is easy to unit-test. */
export function buildBillsCsv(records: InvoiceRecord[]): string {
  const header = ['Customer Name', 'Phone Number', 'Total Amount'].join(',');
  const rows = records.map((record) =>
    [
      csvCell(record.customerName),
      csvCell(`+91${record.customerPhone}`),
      record.grandTotal.toFixed(2),
    ].join(','),
  );
  // CRLF keeps Excel happy on Windows; the BOM (added on write) makes ₹/accents safe.
  return [header, ...rows].join('\r\n');
}

/** "05/11/2026 15:45" — one Excel-friendly date-time cell. */
const csvDateTime = (ms: number): string => {
  const d = new Date(ms);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} ${two(
    d.getHours(),
  )}:${two(d.getMinutes())}`;
};

/**
 * Header + one row per cash/bank movement (Financial Data → Export Excel).
 * The opening balances come first, like a bank statement, then every sale,
 * purchase and expense oldest first, with In and Out in separate columns.
 */
export function buildFinanceCsv(book: FinanceBook): string {
  const header = ['Date', 'Type', 'Account', 'Description', 'Reference', 'In (₹)', 'Out (₹)'].join(
    ',',
  );
  const rows: string[] = [];

  if (book.openingSet) {
    const openingDate = csvDateTime(book.opening.setAtMs ?? Date.now());
    if (book.opening.cash > 0) {
      rows.push(
        [
          csvCell(openingDate),
          csvCell('Opening'),
          csvCell('Cash'),
          csvCell('Opening cash balance'),
          csvCell(''),
          book.opening.cash.toFixed(2),
          '',
        ].join(','),
      );
    }
    if (book.opening.bank > 0) {
      rows.push(
        [
          csvCell(openingDate),
          csvCell('Opening'),
          csvCell('Bank'),
          csvCell('Opening bank balance'),
          csvCell(''),
          book.opening.bank.toFixed(2),
          '',
        ].join(','),
      );
    }
  }

  const chronological = [...book.entries].sort((a, b) => a.dateMs - b.dateMs);
  for (const entry of chronological) {
    const type =
      entry.kind === 'sale' ? 'Income' : entry.kind === 'purchase' ? 'Purchase' : 'Expense';
    rows.push(
      [
        csvCell(csvDateTime(entry.dateMs)),
        csvCell(type),
        csvCell(entry.account === 'bank' ? 'Bank' : 'Cash'),
        csvCell(entry.detail ? `${entry.label} — ${entry.detail}` : entry.label),
        csvCell(entry.ref),
        entry.direction === 'in' ? entry.amount.toFixed(2) : '',
        entry.direction === 'out' ? entry.amount.toFixed(2) : '',
      ].join(','),
    );
  }

  return [header, ...rows].join('\r\n');
}

/**
 * Shares the cash/bank book as a CSV spreadsheet, with every income and
 * outcome line plus the opening balances.
 */
export async function exportFinanceCsv(book: FinanceBook): Promise<void> {
  if (!book.openingSet && book.entries.length === 0) {
    showToast('Nothing to export yet', 'error');
    return;
  }

  const root = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
  if (!root) {
    Alert.alert(
      'Download unavailable',
      'This device did not provide a storage folder. Try again after restarting the app.',
    );
    return;
  }

  try {
    const folder = `${root}exports/`;
    const info = await FileSystem.getInfoAsync(folder);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `herbeco-financial-${stamp}.csv`;
    const uri = `${folder}${filename}`;

    // \uFEFF = UTF-8 BOM, so Excel reads the file as UTF-8 instead of ANSI.
    await FileSystem.writeAsStringAsync(uri, `\uFEFF${buildFinanceCsv(book)}`, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    const available = await Sharing.isAvailableAsync().catch(() => false);
    if (!available) {
      Alert.alert('Download ready', `Saved on this device as ${filename}.`);
      return;
    }

    await Sharing.shareAsync(uri, {
      mimeType: 'text/csv',
      dialogTitle: filename,
      UTI: 'public.comma-separated-values-text',
    });
    showToast(`Excel file ready · ${book.entries.length} transaction(s)`);
  } catch (error) {
    console.log('exportFinanceCsv failed', error);
    showToast('Could not create the Excel file', 'error');
  }
}

const slug = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'all';

/**
 * Writes the CSV into the app's documents folder and opens the share sheet so
 * the owner can save it to Files / Drive / send it on WhatsApp.
 */
export async function exportBillsToCsv(
  records: InvoiceRecord[],
  label: string,
): Promise<void> {
  if (records.length === 0) {
    showToast('No bills to download for this date filter', 'error');
    return;
  }

  const root = FileSystem.documentDirectory ?? FileSystem.cacheDirectory;
  if (!root) {
    Alert.alert(
      'Download unavailable',
      'This device did not provide a storage folder. Try again after restarting the app.',
    );
    return;
  }

  try {
    const folder = `${root}exports/`;
    const info = await FileSystem.getInfoAsync(folder);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `herbeco-bills-${slug(label)}-${stamp}.csv`;
    const uri = `${folder}${filename}`;

    // \uFEFF = UTF-8 BOM, so Excel reads the file as UTF-8 instead of ANSI.
    await FileSystem.writeAsStringAsync(uri, `\uFEFF${buildBillsCsv(records)}`, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    const available = await Sharing.isAvailableAsync().catch(() => false);
    if (!available) {
      Alert.alert('Download ready', `Saved on this device as ${filename}.`);
      return;
    }

    await Sharing.shareAsync(uri, {
      mimeType: 'text/csv',
      dialogTitle: filename,
      UTI: 'public.comma-separated-values-text',
    });
    showToast(`Excel file ready · ${records.length} bill(s)`);
  } catch (error) {
    console.log('exportBillsToCsv failed', error);
    showToast('Could not create the Excel file', 'error');
  }
}

/**
 * DB Backup & Restore screen  —  Settings → Database & Backup
 *
 * Four actions:
 *  1. Export full .db  — binary SQLite snapshot shared via share sheet
 *  2. Import .db       — overwrites the current database with a chosen file
 *  3. Export JSON      — structured dump of all tables
 *  4. Import JSON      — merges / replaces table rows from a JSON dump
 *
 * The screen also accepts an `importUrl` route param (passed when the app is
 * opened by tapping a .db / .json backup file in WhatsApp or Files).
 */

import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import theme from '../../constants/theme';
import {
  exportDatabase,
  exportJson,
  importJson,
  pickBackupFile,
  restoreDatabase,
} from '../../utils/backupUtils';

const { colors, spacing, radius, fonts, fontSize, cardShadow } = theme;

// ─── Sub-components ──────────────────────────────────────────────────────────

interface ActionCardProps {
  icon: keyof typeof Feather.glyphMap;
  iconColor?: string;
  title: string;
  description: string;
  buttonLabel: string;
  buttonColor?: string;
  loading?: boolean;
  onPress: () => void;
}

function ActionCard({
  icon,
  iconColor = colors.primary,
  title,
  description,
  buttonLabel,
  buttonColor = colors.primary,
  loading = false,
  onPress,
}: ActionCardProps) {
  return (
    <View style={[styles.card, cardShadow]}>
      <View style={[styles.cardIconWrap, { backgroundColor: `${iconColor}18` }]}>
        <Feather name={icon} size={22} color={iconColor} />
      </View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardDesc}>{description}</Text>
      <Pressable
        style={({ pressed }) => [
          styles.btn,
          { backgroundColor: buttonColor },
          pressed && styles.btnPressed,
          loading && styles.btnLoading,
        ]}
        onPress={onPress}
        disabled={loading}
        accessibilityRole="button"
        accessibilityLabel={buttonLabel}
      >
        {loading ? (
          <ActivityIndicator color="#fff" size="small" />
        ) : (
          <Text style={styles.btnText}>{buttonLabel}</Text>
        )}
      </Pressable>
    </View>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function DbBackupScreen() {
  const { importUrl } = useLocalSearchParams<{ importUrl?: string }>();

  const [loadingExportDb, setLoadingExportDb] = useState(false);
  const [loadingImportDb, setLoadingImportDb] = useState(false);
  const [loadingExportJson, setLoadingExportJson] = useState(false);
  const [loadingImportJson, setLoadingImportJson] = useState(false);

  // Automatically prompt restore if opened via deep link.
  useEffect(() => {
    if (!importUrl) return;
    const url = decodeURIComponent(importUrl);
    const isJson = url.endsWith('.json');
    const isDb = url.endsWith('.db') || url.endsWith('.sqlite') || url.startsWith('content://');

    const type = isJson ? 'JSON' : 'database';
    Alert.alert(
      `Restore ${type} backup?`,
      `A backup file was opened with this app.\n\nRestoring will overwrite your current ${type} data. This cannot be undone.\n\nPlease restart the app after restoring.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: () => {
            if (isJson) {
              void handleImportJson(url);
            } else {
              void handleImportDb(url);
            }
          },
        },
      ],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importUrl]);

  // ── Handlers ────────────────────────────────────────────────────────────────

  async function handleExportDb() {
    setLoadingExportDb(true);
    try {
      await exportDatabase();
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message ?? 'Unknown error');
    } finally {
      setLoadingExportDb(false);
    }
  }

  async function handleImportDb(uri?: string) {
    if (!uri) {
      const picked = await pickBackupFile();
      if (picked.kind === 'cancelled') return;
      if (picked.kind !== 'db') {
        Alert.alert(
          'Wrong file type',
          `"${picked.name}" does not look like a .db backup. Please pick a .db file.`,
        );
        return;
      }
      uri = picked.uri;
    }

    Alert.alert(
      'Restore database?',
      'This will permanently overwrite ALL current data with the backup. You should restart the app after restoring.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          style: 'destructive',
          onPress: async () => {
            setLoadingImportDb(true);
            try {
              await restoreDatabase(uri!);
              Alert.alert(
                'Restore complete',
                'The database has been restored. Please restart the app to apply all changes.',
              );
            } catch (e) {
              Alert.alert('Restore failed', (e as Error).message ?? 'Unknown error');
            } finally {
              setLoadingImportDb(false);
            }
          },
        },
      ],
    );
  }

  async function handleExportJson() {
    setLoadingExportJson(true);
    try {
      await exportJson();
    } catch (e) {
      Alert.alert('Export failed', (e as Error).message ?? 'Unknown error');
    } finally {
      setLoadingExportJson(false);
    }
  }

  async function handleImportJson(uri?: string) {
    if (!uri) {
      const picked = await pickBackupFile();
      if (picked.kind === 'cancelled') return;
      if (picked.kind !== 'json') {
        Alert.alert(
          'Wrong file type',
          `"${picked.name}" does not look like a .json backup. Please pick a .json file.`,
        );
        return;
      }
      uri = picked.uri;
    }

    Alert.alert(
      'Import JSON backup?',
      'This will clear and replace ALL current data with the backup. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Import',
          style: 'destructive',
          onPress: async () => {
            setLoadingImportJson(true);
            try {
              await importJson(uri!);
              Alert.alert(
                'Import complete',
                'All data has been restored from the JSON backup. Please restart the app.',
              );
            } catch (e) {
              Alert.alert('Import failed', (e as Error).message ?? 'Unknown error');
            } finally {
              setLoadingImportJson(false);
            }
          },
        },
      ],
    );
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>Database & Backup</Text>
          <Text style={styles.headerSub}>Export or restore all app data</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {/* Section: Full DB */}
        <Text style={styles.sectionLabel}>FULL DATABASE (.db)</Text>

        <ActionCard
          icon="download"
          title="Export database"
          description="Creates a full snapshot of herbeco.db — bills, stock, recipes, products with their barcodes and settings — and shares it via WhatsApp, Drive, Email, etc."
          buttonLabel="Export .db backup"
          loading={loadingExportDb}
          onPress={() => void handleExportDb()}
        />

        <ActionCard
          icon="upload"
          iconColor={colors.danger}
          title="Restore database"
          description="Pick a .db backup from your device and overwrite the current database. Restart the app after restoring."
          buttonLabel="Choose .db file & restore"
          buttonColor={colors.danger}
          loading={loadingImportDb}
          onPress={() => void handleImportDb()}
        />

        {/* Section: JSON */}
        <Text style={[styles.sectionLabel, { marginTop: spacing.lg }]}>
          STRUCTURED DATA (.json)
        </Text>

        <ActionCard
          icon="file-text"
          title="Export as JSON"
          description="Exports all tables (invoices, stock, recipes, referrals…) plus the product catalogue with its barcodes as a readable JSON file. Useful for archiving or migrating between devices."
          buttonLabel="Export .json backup"
          loading={loadingExportJson}
          onPress={() => void handleExportJson()}
        />

        <ActionCard
          icon="refresh-cw"
          iconColor={colors.gold}
          title="Import from JSON"
          description="Pick a .json backup to clear and replace all current data. Fields added since the backup was made receive their default values."
          buttonLabel="Choose .json file & import"
          buttonColor={colors.gold}
          loading={loadingImportJson}
          onPress={() => void handleImportJson()}
        />

        {/* Warning note */}
        <View style={styles.warningCard}>
          <Feather name="alert-triangle" size={16} color={colors.danger} />
          <Text style={styles.warningText}>
            Restoring a backup permanently overwrites your current data. Always export a fresh
            backup before importing an older one.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
  },
  backBtn: {
    padding: spacing.xs,
  },
  headerText: { flex: 1 },
  headerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  headerSub: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
    marginTop: 1,
  },

  body: {
    padding: spacing.md,
    paddingBottom: spacing.xl + spacing.lg,
  },

  sectionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs,
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
    marginLeft: 2,
  },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
    marginBottom: 4,
  },
  cardDesc: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
    lineHeight: 20,
    marginBottom: spacing.md,
  },

  btn: {
    borderRadius: radius.sm,
    paddingVertical: spacing.sm + 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: { opacity: 0.82 },
  btnLoading: { opacity: 0.7 },
  btnText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: '#fff',
  },

  warningCard: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginTop: spacing.sm,
    alignItems: 'flex-start',
  },
  warningText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.danger,
    lineHeight: 18,
  },
});

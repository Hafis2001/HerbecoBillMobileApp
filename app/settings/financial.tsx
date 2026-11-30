/**
 * Financial Data — Settings → Financial Data.
 *
 * The cash & bank book: the owner records the opening balance for cash and for
 * bank once, then every sale adds what was received and every expense or stock
 * purchase subtracts from the account it was paid from (store/financeDb.ts).
 *
 * Changing an opening balance that is already saved needs the same password as
 * deleting a bill (5455). "Export Excel" shares a CSV with every income and
 * outcome line, which Excel / Google Sheets open as a spreadsheet.
 */

import { Feather, Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import theme from '../../constants/theme';
import { useResponsive } from '../../hooks/useResponsive';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import PrimaryButton from '../../components/PrimaryButton';
import PasswordPromptModal from '../../components/PasswordPromptModal';
import { showToast } from '../../components/Toast';
import { getFinanceBook, setOpeningBalances } from '../../store/financeDb';
import { exportFinanceCsv } from '../../utils/excel';
import { formatINR, formatINRShort } from '../../utils/format';
import { round2 } from '../../utils/pricing';
import type { FinanceBook, FinanceEntry } from '../../types';

const { colors, radius, spacing, fonts, fontSize, cardShadow } = theme;

/** Same password that protects deleting a saved bill. */
const FINANCE_EDIT_PASSWORD = '5455';

const KIND_LABEL: Record<FinanceEntry['kind'], string> = {
  opening: 'Opening',
  sale: 'Sale',
  expense: 'Expense',
  purchase: 'Purchase',
};

const KIND_ICON: Record<FinanceEntry['kind'], keyof typeof Feather.glyphMap> = {
  opening: 'flag',
  sale: 'arrow-down-left',
  expense: 'arrow-up-right',
  purchase: 'shopping-bag',
};

/** "05 Nov 2026, 3:45 PM" */
const formatWhen = (ms: number): string =>
  new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(ms));

/** Digits plus a single decimal point, as money text. */
const moneyText = (text: string): string =>
  text.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');

/** Empty text means zero; anything else must parse to a number. */
const parseMoney = (text: string): number | null => {
  const clean = text.replace(/[^0-9.]/g, '').trim();
  if (!clean) return 0;
  const value = Number.parseFloat(clean);
  return Number.isFinite(value) && value >= 0 ? round2(value) : null;
};

export default function FinancialScreen() {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { isTablet, maxContentWidth } = useResponsive();

  const [book, setBook] = useState<FinanceBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [askPassword, setAskPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [cashText, setCashText] = useState('');
  const [bankText, setBankText] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await getFinanceBook();
      setBook(data);
      // The first time there is no opening balance yet: show the fields at once.
      setEditing((prev) => prev || !data.openingSet);
      setCashText(data.openingSet ? String(data.opening.cash) : '');
      setBankText(data.openingSet ? String(data.opening.bank) : '');
    } catch {
      showToast('Could not load financial data', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const cancelEdit = () => {
    setEditing(false);
    setCashText(book?.openingSet ? String(book.opening.cash) : '');
    setBankText(book?.openingSet ? String(book.opening.bank) : '');
  };

  const onSaveOpening = async () => {
    if (!book || saving) return;
    const cash = parseMoney(cashText);
    const bank = parseMoney(bankText);
    if (cash === null) {
      showToast('Enter a valid cash amount', 'error');
      return;
    }
    if (bank === null) {
      showToast('Enter a valid bank amount', 'error');
      return;
    }
    setSaving(true);
    try {
      await setOpeningBalances(cash, bank);
      await load();
      setEditing(false);
      showToast('Opening balance saved');
    } catch {
      showToast('Could not save the opening balance', 'error');
    } finally {
      setSaving(false);
    }
  };

  const onExport = async () => {
    if (!book || exporting) return;
    setExporting(true);
    try {
      await exportFinanceCsv(book);
    } finally {
      setExporting(false);
    }
  };

  const renderEntry = ({ item }: { item: FinanceEntry }) => {
    const incoming = item.direction === 'in';
    const tint = incoming ? colors.primary : item.kind === 'purchase' ? colors.gold : colors.danger;
    const tintSoft = incoming ? colors.accentSoft : item.kind === 'purchase' ? colors.goldSoft : colors.dangerSoft;
    return (
      <View style={[styles.entryRow, cardShadow]}>
        <View style={[styles.entryIcon, { backgroundColor: tintSoft }]}>
          <Feather name={KIND_ICON[item.kind]} size={16} color={tint} />
        </View>
        <View style={styles.entryBody}>
          <Text style={styles.entryLabel} numberOfLines={1}>
            {item.label}
          </Text>
          <Text style={styles.entryMeta} numberOfLines={1}>
            {KIND_LABEL[item.kind]} · {item.account === 'bank' ? 'Bank' : 'Cash'} · {formatWhen(item.dateMs)}
            {item.detail ? ` · ${item.detail}` : ''}
          </Text>
        </View>
        <Text style={[styles.entryAmount, { color: tint }]} numberOfLines={1}>
          {incoming ? '+' : '−'}
          {formatINRShort(item.amount)}
        </Text>
      </View>
    );
  };

  const header = (
    <View>
      {loading || !book ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <>
          {/* Balances */}
          <View style={styles.balanceRow}>
            <View style={[styles.balanceCard, cardShadow]}>
              <View style={styles.balanceHead}>
                <Feather name="dollar-sign" size={14} color={colors.gold} />
                <Text style={styles.balanceLabel}>Cash in hand</Text>
              </View>
              <Text style={styles.balanceValue} numberOfLines={1}>
                {formatINR(book.cash.balance)}
              </Text>
              <Text style={styles.balanceMeta} numberOfLines={1}>
                In {formatINRShort(book.cash.income)} · Out {formatINRShort(book.cash.outcome)}
              </Text>
            </View>
            <View style={[styles.balanceCard, cardShadow]}>
              <View style={styles.balanceHead}>
                <Feather name="credit-card" size={14} color={colors.primary} />
                <Text style={styles.balanceLabel}>Bank balance</Text>
              </View>
              <Text style={styles.balanceValue} numberOfLines={1}>
                {formatINR(book.bank.balance)}
              </Text>
              <Text style={styles.balanceMeta} numberOfLines={1}>
                In {formatINRShort(book.bank.income)} · Out {formatINRShort(book.bank.outcome)}
              </Text>
            </View>
          </View>

          {/* Opening balance */}
          <View style={[styles.card, cardShadow]}>
            <View style={styles.cardTopRow}>
              <View style={styles.cardIcon}>
                <Feather name="flag" size={17} color={colors.primary} />
              </View>
              <View style={styles.cardHeadText}>
                <Text style={styles.cardTitle}>Opening balance</Text>
                <Text style={styles.cardSub} numberOfLines={2}>
                  {book.openingSet
                    ? `Saved ${book.opening.setAtMs ? formatWhen(book.opening.setAtMs) : ''}`
                    : 'Enter the cash and bank amount you are starting with'}
                </Text>
              </View>
              {book.openingSet && !editing ? (
                <Pressable
                  onPress={() => setAskPassword(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Edit opening balance (password required)"
                  style={({ pressed }) => [styles.editBtn, pressed && { opacity: 0.8 }]}
                >
                  <Feather name="lock" size={12} color={colors.primary} />
                  <Text style={styles.editBtnText}>Edit</Text>
                </Pressable>
              ) : null}
            </View>

            {editing ? (
              <>
                <Text style={styles.fieldLabel}>Cash (₹)</Text>
                <View style={styles.inputWrap}>
                  <Text style={styles.rupee}>₹</Text>
                  <TextInput
                    value={cashText}
                    onChangeText={(text) => setCashText(moneyText(text))}
                    placeholder="0.00"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.textInput}
                    accessibilityLabel="Opening cash balance"
                  />
                </View>

                <Text style={styles.fieldLabel}>Bank (₹)</Text>
                <View style={styles.inputWrap}>
                  <Text style={styles.rupee}>₹</Text>
                  <TextInput
                    value={bankText}
                    onChangeText={(text) => setBankText(moneyText(text))}
                    placeholder="0.00"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="decimal-pad"
                    style={styles.textInput}
                    accessibilityLabel="Opening bank balance"
                  />
                </View>

                <PrimaryButton
                  title={saving ? 'Saving…' : 'Save opening balance'}
                  onPress={() => void onSaveOpening()}
                  icon="check"
                  disabled={saving}
                  style={{ marginTop: spacing.md }}
                />
                {book.openingSet ? (
                  <Pressable onPress={cancelEdit} style={styles.cancel} accessibilityRole="button">
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <View style={styles.openingRow}>
                <View style={styles.openingCell}>
                  <Text style={styles.openingLabel}>Cash</Text>
                  <Text style={styles.openingValue} numberOfLines={1}>
                    {formatINR(book.opening.cash)}
                  </Text>
                </View>
                <View style={styles.openingDivider} />
                <View style={styles.openingCell}>
                  <Text style={styles.openingLabel}>Bank</Text>
                  <Text style={styles.openingValue} numberOfLines={1}>
                    {formatINR(book.opening.bank)}
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Totals + export */}
          <View style={[styles.totalsCard, cardShadow]}>
            <View style={styles.totalsRow}>
              <View style={styles.totalsCell}>
                <Text style={styles.totalsLabel}>Total income</Text>
                <Text style={[styles.totalsValue, { color: colors.primary }]} numberOfLines={1}>
                  {formatINR(book.totals.income)}
                </Text>
              </View>
              <View style={styles.totalsCell}>
                <Text style={styles.totalsLabel}>Total outcome</Text>
                <Text style={[styles.totalsValue, { color: colors.danger }]} numberOfLines={1}>
                  {formatINR(book.totals.outcome)}
                </Text>
              </View>
            </View>
            <PrimaryButton
              title={exporting ? 'Preparing…' : 'Export Excel'}
              onPress={() => void onExport()}
              icon="download"
              disabled={exporting}
              style={{ marginTop: spacing.sm + 4 }}
            />
          </View>

          <View style={styles.noteCard}>
            <Feather name="info" size={14} color={colors.gold} />
            <Text style={styles.noteText}>
              Sales add the amount you received to cash or bank. Expenses subtract from the account
              they were paid from, and stock purchases are taken from cash.
            </Text>
          </View>

          <Text style={styles.sectionLabel}>ALL TRANSACTIONS</Text>
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={[styles.mainWrap, isTablet && { maxWidth: maxContentWidth, alignSelf: 'center', width: '100%' }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityLabel="Go back" hitSlop={8}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Financial Data</Text>
          <View style={styles.headerSpacer} />
        </View>

        <FlatList
          data={book?.entries ?? []}
          keyExtractor={(entry) => entry.id}
          renderItem={renderEntry}
          ListHeaderComponent={header}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + spacing.xl + keyboardHeight },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? undefined : (
              <View style={styles.empty}>
                <Feather name="inbox" size={32} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No transactions yet</Text>
                <Text style={styles.emptyText}>
                  Bills, expenses and stock purchases will appear here automatically.
                </Text>
              </View>
            )
          }
        />
      </View>

      <PasswordPromptModal
        visible={askPassword}
        title="Password required"
        message="Enter the password to change the opening cash and bank balance."
        confirmLabel="Edit balances"
        confirmIcon="unlock"
        errorMessage="Incorrect password. The opening balance was not changed."
        onClose={() => setAskPassword(false)}
        onSubmit={(password) => {
          if (password !== FINANCE_EDIT_PASSWORD) return false;
          setAskPassword(false);
          setEditing(true);
          setCashText(book?.openingSet ? String(book.opening.cash) : '');
          setBankText(book?.openingSet ? String(book.opening.bank) : '');
          return true;
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  mainWrap: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 56,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  headerSpacer: { width: 24 },
  list: { paddingHorizontal: spacing.md },
  loadingWrap: { paddingTop: spacing.xl * 2, alignItems: 'center' },
  balanceRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.sm + 4,
  },
  balanceCard: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  balanceHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  balanceLabel: {
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  balanceValue: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
    marginTop: 4,
  },
  balanceMeta: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs - 2,
    color: colors.textMuted,
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm + 4,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardIcon: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeadText: { flex: 1 },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  cardSub: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs - 1,
    color: colors.textMuted,
    marginTop: 1,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  editBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs,
    color: colors.primary,
  },
  openingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm + 2,
  },
  openingCell: { flex: 1, paddingHorizontal: spacing.sm + 2 },
  openingDivider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: colors.border },
  openingLabel: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs - 1,
    color: colors.textMuted,
  },
  openingValue: {
    fontFamily: fonts.bold,
    fontSize: fontSize.md,
    color: colors.text,
    marginTop: 2,
  },
  fieldLabel: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.text,
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    minHeight: 50,
    paddingHorizontal: spacing.md,
  },
  rupee: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  textInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.text,
    padding: 0,
  },
  cancel: {
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    marginTop: 2,
  },
  cancelText: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  totalsCard: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm + 4,
  },
  totalsRow: { flexDirection: 'row', gap: spacing.sm },
  totalsCell: { flex: 1 },
  totalsLabel: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs - 1,
    color: colors.textMuted,
  },
  totalsValue: {
    fontFamily: fonts.bold,
    fontSize: fontSize.md,
    marginTop: 2,
  },
  noteCard: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.goldSoft,
    borderRadius: radius.sm,
    padding: spacing.sm + 4,
    marginBottom: spacing.sm + 4,
    alignItems: 'flex-start',
  },
  noteText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.text,
    lineHeight: 17,
  },
  sectionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs,
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
    marginLeft: 2,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
    marginBottom: spacing.sm,
  },
  entryIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  entryBody: { flex: 1 },
  entryLabel: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.text,
  },
  entryMeta: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs - 2,
    color: colors.textMuted,
    marginTop: 1,
  },
  entryAmount: {
    fontFamily: fonts.bold,
    fontSize: fontSize.sm + 1,
    flexShrink: 0,
  },
  empty: {
    alignItems: 'center',
    paddingTop: spacing.lg,
    gap: spacing.sm,
  },
  emptyTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.text,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
    textAlign: 'center',
  },
});

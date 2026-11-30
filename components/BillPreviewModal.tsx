/**
 * Bill preview — the full contents of a saved bill (Bills tab → Preview).
 *
 * It mirrors the invoice: customer, every line with quantity / rate / amount,
 * the totals, the amount in words and how it was paid. The sheet scrolls and
 * sits inside a KeyboardAvoidingView with the safe-area inset at the bottom, so
 * nothing on it can be pushed under the keyboard.
 */

import { Feather } from '@expo/vector-icons';
import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import theme from '../constants/theme';
import { useResponsive } from '../hooks/useResponsive';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { amountInWords, formatDateTime, formatINR, formatQuantity } from '../utils/format';
import type { InvoiceRecord } from '../types';

const { colors, radius, spacing, fonts, fontSize, cardShadow } = theme;

const PAYMENT_LABEL: Record<string, string> = {
  cash: 'Cash',
  bank: 'Bank / UPI',
  split: 'Split (cash + bank)',
};

const BILL_TYPE_LABEL: Record<string, string> = {
  home: 'Home sale',
  sale: 'Sale',
  referral: 'Referral sale',
};

/** Cash and bank part of a bill (older bills with no method were cash). */
function paymentSplit(record: InvoiceRecord): { cash: number; bank: number } {
  if (record.paymentMethod === 'bank') {
    return { bank: record.bankAmount || record.grandTotal, cash: 0 };
  }
  if (record.paymentMethod === 'split') {
    return { bank: record.bankAmount, cash: record.cashAmount };
  }
  return { bank: 0, cash: record.cashAmount || record.grandTotal };
}

interface BillPreviewModalProps {
  /** The bill to show; null keeps the sheet closed. */
  record: InvoiceRecord | null;
  onClose: () => void;
}

export function BillPreviewModal({ record, onClose }: BillPreviewModalProps) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { isTablet } = useResponsive();

  const split = record ? paymentSplit(record) : { cash: 0, bank: 0 };
  const uploaded = record?.status === 'uploaded';

  return (
    <Modal
      visible={Boolean(record)}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          style={styles.backdropTouch}
          onPress={onClose}
          accessibilityLabel="Close bill preview"
        />
        <View
          style={[
            styles.sheet,
            cardShadow,
            { paddingBottom: insets.bottom + spacing.md + keyboardHeight },
            isTablet && { maxWidth: 560, alignSelf: 'center', width: '100%', borderRadius: radius.lg, marginBottom: 20 },
          ]}
        >
          <View style={styles.grabber} />

          {record ? (
            <>
              <View style={styles.header}>
                <View style={styles.headerText}>
                  <Text style={styles.docTitle}>BILL PREVIEW</Text>
                  <Text style={styles.billNumber}>{record.number}</Text>
                </View>
                <View
                  style={[styles.statusChip, uploaded ? styles.statusUploaded : styles.statusPending]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      uploaded ? styles.statusTextUploaded : styles.statusTextPending,
                    ]}
                  >
                    {uploaded ? 'Uploaded' : 'Pending'}
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close bill preview"
                  style={styles.closeBtn}
                >
                  <Feather name="x" size={18} color={colors.textMuted} />
                </Pressable>
              </View>

              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.scrollBody}
                showsVerticalScrollIndicator={false}
              >
                {/* Customer + bill meta */}
                <View style={styles.customerCard}>
                  <Text style={styles.cardLabel}>BILLED TO</Text>
                  <Text style={styles.customerName}>{record.customerName}</Text>
                  <Text style={styles.customerMeta}>+91 {record.customerPhone}</Text>
                  <Text style={styles.customerMeta}>
                    {formatDateTime(new Date(record.createdAtMs).toISOString())}
                  </Text>
                  <Text style={styles.customerMeta}>
                    {BILL_TYPE_LABEL[record.type] ?? 'Sale'}
                    {record.referralCode
                      ? ` · ${record.referralCode}${record.referralName ? ` (${record.referralName})` : ''}`
                      : ''}
                  </Text>
                </View>

                {/* Items */}
                <View style={styles.tableHeader}>
                  <Text style={[styles.th, { flex: 1.7 }]}>Item</Text>
                  <Text style={[styles.th, styles.thCenter]}>Qty</Text>
                  <Text style={[styles.th, styles.thRight]}>Rate</Text>
                  <Text style={[styles.th, styles.thRight]}>Amount</Text>
                </View>
                {record.items.map((item, index) => (
                  <View
                    key={`${item.productId}-${index}`}
                    style={[styles.tableRow, index % 2 === 0 && styles.tableRowEven]}
                  >
                    <Text style={[styles.td, styles.tdName]} numberOfLines={2}>
                      {item.name}
                      <Text style={styles.tdUnit}> · {item.unit === 'kg' ? 'by weight' : 'by unit'}</Text>
                    </Text>
                    <Text style={[styles.td, styles.thCenter]}>
                      {formatQuantity(item.quantity, item.unit)}
                    </Text>
                    <Text style={[styles.td, styles.thRight]}>{formatINR(item.unitPrice)}</Text>
                    <Text style={[styles.td, styles.tdStrong, styles.thRight]}>
                      {formatINR(item.unitPrice * item.quantity)}
                    </Text>
                  </View>
                ))}

                {/* Totals */}
                <View style={styles.totalsCard}>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Subtotal</Text>
                    <Text style={styles.totalValue}>{formatINR(record.subtotal)}</Text>
                  </View>
                  {record.discount > 0 ? (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Discount</Text>
                      <Text style={[styles.totalValue, { color: colors.gold }]}>
                        − {formatINR(record.discount)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>GST (5%)</Text>
                    <Text style={styles.totalValue}>{formatINR(record.gst)}</Text>
                  </View>
                  <View style={styles.grandRow}>
                    <Text style={styles.grandLabel}>Grand Total</Text>
                    <Text style={styles.grandValue}>{formatINR(record.grandTotal)}</Text>
                  </View>
                </View>

                <Text style={styles.words}>
                  Amount in words: <Text style={styles.wordsStrong}>{amountInWords(record.grandTotal)}</Text>
                </Text>

                {/* Payment */}
                <View style={styles.paymentCard}>
                  <Text style={styles.cardLabel}>PAYMENT</Text>
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentLabel}>Method</Text>
                    <Text style={styles.paymentValue}>
                      {record.paymentMethod ? PAYMENT_LABEL[record.paymentMethod] : 'Not recorded'}
                    </Text>
                  </View>
                  {split.cash > 0 ? (
                    <View style={styles.paymentRow}>
                      <Text style={styles.paymentLabel}>Cash</Text>
                      <Text style={styles.paymentValue}>{formatINR(split.cash)}</Text>
                    </View>
                  ) : null}
                  {split.bank > 0 ? (
                    <View style={styles.paymentRow}>
                      <Text style={styles.paymentLabel}>Bank / UPI</Text>
                      <Text style={styles.paymentValue}>{formatINR(split.bank)}</Text>
                    </View>
                  ) : null}
                  <View style={styles.paymentRow}>
                    <Text style={styles.paymentLabel}>Received</Text>
                    <Text
                      style={[
                        styles.paymentValue,
                        { color: record.paymentConfirmed ? colors.primary : colors.gold },
                      ]}
                    >
                      {record.paymentConfirmed ? 'Confirmed' : 'Not confirmed'}
                    </Text>
                  </View>
                </View>
              </ScrollView>

              <Pressable
                onPress={onClose}
                style={({ pressed }) => [styles.doneBtn, pressed && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityLabel="Close bill preview"
              >
                <Text style={styles.doneText}>Close</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(16, 30, 22, 0.45)',
  },
  backdropTouch: { flex: 1 },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    maxHeight: '88%',
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.divider,
    marginBottom: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  headerText: { flex: 1 },
  docTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs - 1,
    letterSpacing: 1.4,
    color: colors.textMuted,
  },
  billNumber: {
    fontFamily: fonts.bold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  statusChip: {
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusPending: { backgroundColor: colors.goldSoft },
  statusUploaded: { backgroundColor: colors.accentSoft },
  statusText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs - 2,
    letterSpacing: 0.4,
  },
  statusTextPending: { color: colors.gold },
  statusTextUploaded: { color: colors.primary },
  closeBtn: { padding: 4 },
  scroll: { flexGrow: 0 },
  scrollBody: { paddingBottom: spacing.sm },
  customerCard: {
    backgroundColor: colors.background,
    borderLeftWidth: 4,
    borderLeftColor: colors.accent,
    borderRadius: radius.sm,
    padding: spacing.sm + 4,
    marginBottom: spacing.sm,
  },
  cardLabel: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs - 2,
    letterSpacing: 1.6,
    color: colors.textMuted,
    marginBottom: 3,
  },
  customerName: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm + 1,
    color: colors.text,
  },
  customerMeta: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
  },
  th: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs - 2,
    color: colors.textOnPrimary,
    letterSpacing: 0.8,
  },
  thCenter: { textAlign: 'center' },
  thRight: { textAlign: 'right' },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  tableRowEven: { backgroundColor: '#F2F6F1' },
  td: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.text,
  },
  tdName: { flex: 1.7, fontFamily: fonts.medium },
  tdStrong: { fontFamily: fonts.semiBold },
  tdUnit: { fontFamily: fonts.regular, fontSize: fontSize.xs - 2, color: colors.textMuted },
  totalsCard: {
    alignSelf: 'flex-end',
    width: '64%',
    marginTop: spacing.sm,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  totalLabel: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  totalValue: {
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    color: colors.text,
  },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.gold,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    marginTop: 4,
  },
  grandLabel: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs + 1,
    color: colors.textOnPrimary,
  },
  grandValue: {
    fontFamily: fonts.bold,
    fontSize: fontSize.md,
    color: colors.textOnPrimary,
  },
  words: {
    marginTop: spacing.sm,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  wordsStrong: { fontFamily: fonts.medium, color: colors.primary },
  paymentCard: {
    marginTop: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    padding: spacing.sm + 4,
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  paymentLabel: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  paymentValue: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.xs,
    color: colors.text,
  },
  doneBtn: {
    marginTop: spacing.sm,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.textOnPrimary,
  },
});

export default BillPreviewModal;

/**
 * Customer gate — shown on the Sale tab before the product list.
 *
 * The owner types the customer's name and WhatsApp number first; those details
 * are used on the bill and the shared PDF. The keyboard never covers a field:
 * the form lives in a KeyboardAvoidingView + ScrollView.
 */

import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import theme from '../constants/theme';
import { useResponsive } from '../hooks/useResponsive';
import type { Customer } from '../types';
import PrimaryButton from './PrimaryButton';

const { colors, radius, spacing, fonts, fontSize, cardShadow } = theme;

/** 10-digit Indian mobile — accepts an optional +91 / 0 prefix. */
const phoneRegex = /^(?:(?:\+91)|0|)?([6-9]\d{9})$/;

interface CustomerGateScreenProps {
  /** Closes the gate (X) and goes back Home. */
  onClose: () => void;
  /** Called with the validated customer details. */
  onContinue: (customer: Customer) => void;
}

export function CustomerGateScreen({ onClose, onContinue }: CustomerGateScreenProps) {
  const insets = useSafeAreaInsets();
  const { isTablet, maxContentWidth } = useResponsive();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter the customer name to continue.');
      return;
    }
    if (!phoneRegex.test(phone)) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    Keyboard.dismiss();
    setError(null);
    const digits = phone.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    onContinue({ name: trimmedName, phone: digits });
  };

  return (
    <View style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.mainWrap,
            isTablet && { maxWidth: maxContentWidth, alignSelf: 'center', width: '100%' },
          ]}
        >
          <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
            <Text style={styles.headerTitle}>New Sale</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close sale"
              onPress={onClose}
              hitSlop={10}
              style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.85 }]}
            >
              <Feather name="x" size={20} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={[
              styles.body,
              { paddingBottom: insets.bottom + spacing.xl },
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.badgeWrap}>
              <View style={styles.badge}>
                <Feather name="shopping-bag" size={26} color={colors.primary} />
              </View>
            </View>

            <Text style={styles.title}>Customer details</Text>
            <Text style={styles.subtitle}>
              Enter the customer's name and WhatsApp number first — they go on the bill
              and the PDF. Then add the products for this sale.
            </Text>

            <View style={[styles.card, cardShadow]}>
              <Text style={styles.label}>Customer name</Text>
              <View style={styles.inputWrap}>
                <Feather name="user" size={17} color={colors.textMuted} />
                <TextInput
                  value={name}
                  onChangeText={(value) => {
                    setName(value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Ramesh Kumar"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="next"
                  maxLength={60}
                />
              </View>

              <Text style={[styles.label, styles.labelSpaced]}>Phone number (WhatsApp)</Text>
              <View style={[styles.inputWrap, Boolean(error) && styles.inputWrapError]}>
                <Text style={styles.prefix}>+91</Text>
                <TextInput
                  value={phone}
                  onChangeText={(value) => {
                    setPhone(value.replace(/\D/g, '').slice(0, 10));
                    if (error) setError(null);
                  }}
                  placeholder="9876543210"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  maxLength={10}
                  onSubmitEditing={submit}
                />
              </View>

              {error ? (
                <View style={styles.errorRow}>
                  <Feather name="alert-circle" size={14} color={colors.danger} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <PrimaryButton
                title="Continue to products"
                onPress={submit}
                icon="arrow-right"
                style={styles.submit}
              />
            </View>

            <View style={styles.hintCard}>
              <Feather name="info" size={15} color={colors.gold} />
              <Text style={styles.hintText}>
                These details stay on the cart until the bill is generated, so the PDF and
                WhatsApp message already carry the customer's name and number.
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={styles.cancelRow}
              hitSlop={8}
            >
              <Text style={styles.cancelText}>Cancel and go back</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  mainWrap: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  headerTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
    color: colors.text,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  badgeWrap: { alignItems: 'center', marginBottom: spacing.md },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: fontSize.xl,
    color: colors.text,
  },
  subtitle: {
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    lineHeight: 20,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.text,
    marginBottom: 6,
  },
  labelSpaced: { marginTop: spacing.md },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    minHeight: 52,
    paddingHorizontal: spacing.md,
  },
  inputWrapError: { borderColor: colors.danger },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.text,
    padding: 0,
  },
  prefix: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: colors.textMuted,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: spacing.sm,
  },
  errorText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.danger,
  },
  submit: { marginTop: spacing.md },
  hintCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.goldSoft,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
    marginTop: spacing.md,
  },
  hintText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.text,
  },
  cancelRow: { alignItems: 'center', marginTop: spacing.lg },
  cancelText: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
});

export default CustomerGateScreen;

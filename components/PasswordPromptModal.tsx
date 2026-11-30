/**
 * Password prompt — a bottom sheet that asks for a password before a
 * destructive action (deleting a saved bill).
 *
 * The keyboard never covers the field: the sheet sits inside a
 * KeyboardAvoidingView, and the input is the first thing above the buttons.
 */

import { Feather } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import theme from '../constants/theme';
import { useResponsive } from '../hooks/useResponsive';
import { PrimaryButton } from './PrimaryButton';

const { colors, radius, spacing, fonts, fontSize, cardShadow } = theme;

interface PasswordPromptModalProps {
  visible: boolean;
  title: string;
  message: string;
  /** Label of the destructive action, e.g. "Delete bill". */
  confirmLabel?: string;
  /** Icon on the confirm button (defaults to the trash icon). */
  confirmIcon?: keyof typeof Feather.glyphMap;
  /** Shown when the password is wrong (defaults to the bill-delete message). */
  errorMessage?: string;
  onClose: () => void;
  /**
   * Verifies the typed password. Return true when it is correct — the parent
   * then performs the action and closes the sheet.
   */
  onSubmit: (password: string) => boolean;
}

export function PasswordPromptModal({
  visible,
  title,
  message,
  confirmLabel = 'Delete',
  confirmIcon = 'trash-2',
  errorMessage = 'Incorrect password. The bill was not deleted.',
  onClose,
  onSubmit,
}: PasswordPromptModalProps) {
  const insets = useSafeAreaInsets();
  const { isTablet } = useResponsive();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPassword('');
    setError(null);
  }, [visible]);

  const submit = () => {
    const value = password.trim();
    if (!value) {
      setError('Enter the password to continue.');
      return;
    }
    if (!onSubmit(value)) {
      setError(errorMessage);
      setPassword('');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={styles.backdropTouch}
          onPress={onClose}
          accessibilityLabel="Close password prompt"
        />
        <View
          style={[
            styles.sheet,
            cardShadow,
            { paddingBottom: insets.bottom + spacing.md },
            isTablet && {
              maxWidth: 460,
              alignSelf: 'center',
              width: '100%',
              borderRadius: radius.lg,
              marginBottom: 20,
            },
          ]}
        >
          <View style={styles.grabber} />

          <View style={styles.badge}>
            <Feather name="lock" size={22} color={colors.danger} />
          </View>

          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          <Text style={styles.label}>Password</Text>
          <View style={[styles.inputWrap, Boolean(error) && styles.inputWrapError]}>
            <Feather name="key" size={17} color={colors.textMuted} />
            <TextInput
              value={password}
              onChangeText={(value) => {
                setPassword(value.replace(/\D/g, '').slice(0, 8));
                if (error) setError(null);
              }}
              placeholder="Enter password"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              keyboardType="number-pad"
              secureTextEntry
              maxLength={8}
              returnKeyType="done"
              onSubmitEditing={submit}
              accessibilityLabel="Bill delete password"
            />
          </View>

          {error ? (
            <View style={styles.errorRow}>
              <Feather name="alert-circle" size={14} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <PrimaryButton
            title={confirmLabel}
            onPress={submit}
            variant="danger"
            icon={confirmIcon}
            disabled={!password.trim()}
            style={styles.confirm}
          />
          <Pressable onPress={onClose} style={styles.cancel} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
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
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.divider,
    marginBottom: spacing.md,
  },
  badge: {
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: {
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: fontSize.md + 1,
    color: colors.text,
  },
  message: {
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textMuted,
    marginTop: 4,
    marginBottom: spacing.md,
    lineHeight: 19,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    color: colors.text,
    marginBottom: 6,
  },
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
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    letterSpacing: 2,
    color: colors.text,
    padding: 0,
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
  confirm: { marginTop: spacing.md },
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
});

export default PasswordPromptModal;

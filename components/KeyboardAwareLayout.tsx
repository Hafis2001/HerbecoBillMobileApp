/**
 * Keyboard-safe screen wrapper for screens that have a FIXED footer with text
 * inputs above it (cart, add/edit product, edit bill).
 *
 * On iOS the window does not resize when the keyboard opens, so the footer and
 * the lower fields would stay behind it. Buttoning the screen in a
 * KeyboardAvoidingView with `padding` lifts everything above the keyboard.
 * Android already resizes the app window (`softwareKeyboardLayoutMode: "resize"`
 * in app.json), so no extra behaviour is applied there — that would double the
 * padding and push content up into the middle of the screen.
 */

import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';

interface KeyboardAwareLayoutProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function KeyboardAwareLayout({ children, style }: KeyboardAwareLayoutProps) {
  return (
    <KeyboardAvoidingView
      style={[styles.flex, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});

export default KeyboardAwareLayout;

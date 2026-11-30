/**
 * Offline barcode scanner sheet.
 *
 * The device camera decodes the barcode locally — nothing is sent anywhere and
 * no internet connection is needed. The caller receives the raw barcode value
 * and decides what to do with it (fill a product field, open that product in
 * the quantity sheet, …).
 *
 * A manual entry box is always available, so scanning still works on a phone
 * where the camera permission was refused or no camera is available.
 */

import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
  type BarcodeType,
} from 'expo-camera';
import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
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

const { colors, radius, spacing, fonts, fontSize } = theme;

/** Retail barcodes (EAN/UPC), common 1D codes and QR. */
const BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
  'qr',
];

interface BarcodeScannerModalProps {
  visible: boolean;
  /** Sheet title, e.g. "Scan product barcode". */
  title?: string;
  /** One-line instruction under the title. */
  hint?: string;
  onClose: () => void;
  /** Called once with the decoded value (already trimmed, never empty). */
  onScanned: (barcode: string) => void;
}

export function BarcodeScannerModal({
  visible,
  title = 'Scan barcode',
  hint = 'Point the camera at the product barcode.',
  onClose,
  onScanned,
}: BarcodeScannerModalProps) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  /** Back camera by default; the flip button switches to the front one. */
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [manual, setManual] = useState('');
  /** Blocks the stream of identical frames after the first successful read. */
  const lockedRef = useRef(false);
  const unlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Every time the sheet opens: reset the manual box, the torch and the lock.
  useEffect(() => {
    if (!visible) return;
    setManual('');
    setTorch(false);
    setFacing('back');
    lockedRef.current = false;
    return () => {
      if (unlockTimer.current) clearTimeout(unlockTimer.current);
    };
  }, [visible]);

  // Ask for the camera once per sheet opening (never on app start, never in a loop).
  const askedRef = useRef(false);
  useEffect(() => {
    if (!visible) {
      askedRef.current = false;
      return;
    }
    if (askedRef.current || !permission) return;
    askedRef.current = true;
    if (!permission.granted && permission.canAskAgain) void requestPermission();
  }, [visible, permission, requestPermission]);

  const emit = (raw: string) => {
    const value = raw.trim();
    if (!value || lockedRef.current) return;
    lockedRef.current = true;
    // Safety net: if the caller keeps the sheet open, allow another scan soon.
    unlockTimer.current = setTimeout(() => {
      lockedRef.current = false;
    }, 1200);
    onScanned(value);
  };

  const onBarcodeScanned = (result: BarcodeScanningResult) => emit(result?.data ?? '');

  const submitManual = () => emit(manual);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing={facing}
            enableTorch={torch && facing === 'back'}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            onBarcodeScanned={onBarcodeScanned}
          />
        ) : null}

        <View style={[styles.overlay, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close scanner"
              onPress={onClose}
              hitSlop={10}
              style={styles.closeBtn}
            >
              <Feather name="x" size={20} color="#FFFFFF" />
            </Pressable>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
              <Text style={styles.subtitle} numberOfLines={2}>
                {hint}
              </Text>
            </View>
            {permission?.granted ? (
              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    facing === 'back' ? 'Switch to front camera' : 'Switch to back camera'
                  }
                  onPress={() => {
                    setTorch(false);
                    setFacing((current) => (current === 'back' ? 'front' : 'back'));
                  }}
                  hitSlop={10}
                  style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.85 }]}
                >
                  <Feather name="refresh-cw" size={19} color="#FFFFFF" />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={torch ? 'Turn flashlight off' : 'Turn flashlight on'}
                  onPress={() => setTorch((v) => !v)}
                  disabled={facing === 'front'}
                  hitSlop={10}
                  style={[
                    styles.closeBtn,
                    torch && facing === 'back' && styles.torchOn,
                    facing === 'front' && { opacity: 0.4 },
                  ]}
                >
                  <Feather
                    name="zap"
                    size={19}
                    color={torch && facing === 'back' ? colors.text : '#FFFFFF'}
                  />
                </Pressable>
              </View>
            ) : (
              <View style={{ width: 40 }} />
            )}
          </View>

          <View style={styles.center}>
            {permission?.granted ? (
              <>
                <View style={styles.frame} />
                <Text style={styles.centerHint}>Hold steady inside the frame</Text>
              </>
            ) : (
              <View style={styles.permissionBox}>
                <MaterialCommunityIcons name="barcode-off" size={42} color="#FFFFFF" />
                <Text style={styles.permissionTitle}>Camera not available</Text>
                <Text style={styles.permissionText}>
                  {permission && !permission.canAskAgain
                    ? 'Camera access is turned off for Herbeco. Enable it in Settings, or type the barcode below.'
                    : 'Allow the camera to scan a barcode, or type the barcode below.'}
                </Text>
                <View style={styles.permissionActions}>
                  {permission?.canAskAgain ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void requestPermission()}
                      style={({ pressed }) => [styles.permissionBtn, pressed && { opacity: 0.85 }]}
                    >
                      <Text style={styles.permissionBtnText}>Allow camera</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void Linking.openSettings()}
                      style={({ pressed }) => [styles.permissionBtn, pressed && { opacity: 0.85 }]}
                    >
                      <Text style={styles.permissionBtnText}>Open settings</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}
          </View>

          <ScrollView
            style={styles.bottomScroll}
            contentContainerStyle={[styles.bottom, { paddingBottom: insets.bottom + spacing.md }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            <Text style={styles.manualLabel}>Or type the barcode</Text>
            <View style={styles.manualRow}>
              <View style={styles.manualInputWrap}>
                <MaterialCommunityIcons name="barcode" size={18} color={colors.textMuted} />
                <TextInput
                  value={manual}
                  onChangeText={setManual}
                  placeholder="e.g. 8901234567890"
                  placeholderTextColor={colors.textMuted}
                  style={styles.manualInput}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={submitManual}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Use typed barcode"
                onPress={submitManual}
                style={({ pressed }) => [styles.useBtn, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.useBtnText}>Use</Text>
              </Pressable>
            </View>
            <Text style={styles.offlineNote}>Works offline — the camera reads the code on the device.</Text>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#101510',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  headerText: { flex: 1 },
  headerActions: { flexDirection: 'row', gap: spacing.xs + 2 },
  title: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.lg,
    color: '#FFFFFF',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: 'rgba(255,255,255,0.75)',
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  torchOn: { backgroundColor: colors.accent },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  frame: {
    width: '82%',
    maxWidth: 340,
    height: 170,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  centerHint: {
    marginTop: spacing.md,
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    color: 'rgba(255,255,255,0.85)',
  },
  permissionBox: { alignItems: 'center', gap: spacing.sm },
  permissionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.md,
    color: '#FFFFFF',
  },
  permissionText: {
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: 'rgba(255,255,255,0.8)',
    lineHeight: 18,
  },
  permissionActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  permissionBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.primary,
  },
  bottomScroll: {
    flexGrow: 0,
  },
  bottom: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  manualLabel: {
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 6,
  },
  manualRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  manualInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  manualInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.text,
    paddingVertical: 0,
  },
  useBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: fontSize.sm,
    color: colors.primary,
  },
  offlineNote: {
    fontFamily: fonts.regular,
    fontSize: fontSize.xs - 1,
    color: 'rgba(255,255,255,0.6)',
    marginTop: spacing.sm,
    textAlign: 'center',
  },
});

export default BarcodeScannerModal;

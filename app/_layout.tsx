/**
 * Root layout: loads the Poppins font family, keeps the splash visible until
 * fonts are ready, and hosts all routes. Global toast host lives here.
 *
 * Also handles deep-link / intent-filter URLs (.db and .json backup files
 * opened from WhatsApp, Files, etc.) and routes them to the DB Backup screen.
 */

import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {
  Poppins_400Regular,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
  useFonts,
} from '@expo-google-fonts/poppins';
import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Linking, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastHost } from '../components/Toast';
import theme from '../constants/theme';
import { getDatabase, _resetForRestore } from '../store/db';
import { registerDb } from '../utils/backupUtils';

// Keep the native splash up while fonts load.
void SplashScreen.preventAutoHideAsync().catch(() => {});

/** Returns true when the URL looks like a Herbeco backup file. */
function isBackupUrl(url: string): boolean {
  return (
    url.startsWith('content://') ||
    url.includes('.db') ||
    url.includes('.sqlite') ||
    url.includes('.json')
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Poppins_400Regular,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  // Open + migrate the local database once, then register it with backupUtils.
  useEffect(() => {
    void getDatabase()
      .then((db) => registerDb(db))
      .catch(() => {});
  }, []);

  // Handle backup files opened via deep link / intent filter.
  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url || !isBackupUrl(url)) return;
      // Small delay so the navigator is mounted before we push.
      setTimeout(() => {
        router.push({
          pathname: '/settings/db-backup',
          params: { importUrl: url },
        });
      }, 300);
    };

    // Cold start (app opened by tapping a file).
    void Linking.getInitialURL().then((url) => handleUrl(url ?? null));

    // Warm resume (app already running, file tapped).
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  if (!fontsLoaded && !fontError) {
    return null; // splash stays visible
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <View style={styles.flex}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.colors.background },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
            <Stack.Screen name="add-product" options={{ presentation: 'modal' }} />
            <Stack.Screen name="cart" />
            <Stack.Screen name="bill" options={{ gestureEnabled: false }} />
            <Stack.Screen name="edit-bill" />
          </Stack>
          <ToastHost />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});

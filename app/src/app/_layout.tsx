import { prepareBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { visualPrimitives } from '@calipartner/ui/tokens';
import { CoinCatalogProvider } from '@/hooks/useCoinCatalog';
import { HeaderActions } from '@/components/HeaderActions';
import { useTheme as useAppearance } from '@calipartner/ui/theme';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeProvider, space } from '@calipartner/ui';
import { secureStoreAdapter } from '@/lib/secureStore';
import { CoachSessionProvider } from '@/components/coach/CoachSessionProvider';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HardwareBackHandler } from '@/components/navigation/HardwareBackHandler';
import { ScreenAnalyticsTracker } from '@/components/navigation/ScreenAnalyticsTracker';
import { initAnalytics } from '@/services/analyticsService';
import { SessionNavigationGuard } from '@/components/SessionNavigationGuard';
import { AccountDataResetGate } from '@/components/AccountDataResetGate';
import { ErrorState } from '@/components/ErrorState';
import { OpeningVideoSplash } from '@/components/OpeningVideoSplash';
import { StepSyncController } from '@/components/StepSyncController';
import { AuthProvider } from '@/contexts/AuthContext';
import { TargetsProvider } from '@/hooks/useTargets';
import { CompanionProvider } from '@/hooks/useCompanion';
import { getDb } from '@/db';
import { createLogger } from '@/lib/logger';
import { useTheme } from '@/theme/useTheme';
import { setupNotificationListeners } from '@/lib/deepLinks';
import { loadAppFonts, hideSplashScreen } from '@/theme/fontLoader';
import { cancelRetiredActivityReminders } from '@/services/localNotificationService';

const log = createLogger('root');
const OPENING_SPLASH_SEEN_KEY = 'opening_video_splash_v1_seen';

function AppInitializationGate({ children }: { children: React.ReactNode }) {
  const { colors } = useAppearance();
  const [initError, setInitError] = useState(false);
  const [splashDone, setSplashDone] = useState<boolean | null>(null);
  const handleSplashFinished = useCallback(() => {
    setSplashDone(true);
    void secureStoreAdapter.setItem(OPENING_SPLASH_SEEN_KEY, '1').catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    void secureStoreAdapter
      .getItem(OPENING_SPLASH_SEEN_KEY)
      .then((seen) => {
        if (!active) return;
        setSplashDone(seen === '1');
      })
      .catch(() => {
        if (active) setSplashDone(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const init = useCallback(() => {
    setInitError(false);
    hideSplashScreen().catch(() => {});
    void initAnalytics();
    Promise.all([getDb(), loadAppFonts()])
      .then(([, fontsReady]) => {
        if (!fontsReady) throw new Error('Font loading failed');
      })
      .catch((e: unknown) => {
        log.error('app initialization failed', e instanceof Error ? e.message : String(e));
        setInitError(true);
      })
      .finally(() => {
        hideSplashScreen().catch(() => {});
      });
  }, []);

  useEffect(init, [init]);

  return (
    <>
      {children}
      {splashDone === null ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: colors.bg0,
          }}
        />
      ) : !splashDone ? (
        <OpeningVideoSplash onFinished={handleSplashFinished} />
      ) : null}
      {initError && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            justifyContent: 'center',
            backgroundColor: colors.splashBackground,
          }}
        >
          <ErrorState onRetry={init} />
        </View>
      )}
    </>
  );
}

prepareBrowserModalBack();

export default function RootLayout() {
  const { colors: dark } = useAppearance();

  useEffect(() => {
    const doc = (
      globalThis as unknown as {
        document?: {
          getElementById: (id: string) => unknown;
          createElement: (tag: string) => { id: string; rel: string; href: string };
          head: { appendChild: (node: unknown) => void };
        };
      }
    ).document;
    if (doc) {
      if (!doc.getElementById('brand-touch-icon')) {
        const touch = doc.createElement('link');
        touch.id = 'brand-touch-icon';
        touch.rel = 'apple-touch-icon';
        touch.href = '/icon.png';
        doc.head.appendChild(touch);
      }
      const existingManifest = doc.getElementById('pwa-manifest');
      const webNavigator = globalThis.navigator as unknown as {
        serviceWorker?: {
          register: (
            url: string,
          ) => Promise<{ active?: { postMessage: (message: unknown) => void } | null }>;
          ready: Promise<{ active?: { postMessage: (message: unknown) => void } | null }>;
        };
      };
      if (webNavigator?.serviceWorker) {
        void webNavigator.serviceWorker
          .register('/sw.js')
          .then(async () => {
            const registration = await webNavigator.serviceWorker!.ready;
            registration.active?.postMessage({
              type: 'WARM_SHELL',
              urls: performance.getEntriesByType('resource').map((entry) => entry.name),
            });
          })
          .catch(() => undefined);
      }
      if (!existingManifest) {
        const manifestLink = doc.createElement('link');
        manifestLink.id = 'pwa-manifest';
        manifestLink.rel = 'manifest';
        manifestLink.href = '/manifest.json';
        doc.head.appendChild(manifestLink);

        const themeMeta = doc.createElement('meta') as unknown as {
          id: string;
          name: string;
          content: string;
        };
        themeMeta.id = 'theme-color-meta';
        themeMeta.name = 'theme-color';
        themeMeta.content = visualPrimitives.colors.warmBlack;
        doc.head.appendChild(themeMeta as unknown);

        const mobileMeta = doc.createElement('meta') as unknown as {
          id: string;
          name: string;
          content: string;
        };
        mobileMeta.id = 'mobile-web-app-meta';
        mobileMeta.name = 'mobile-web-app-capable';
        mobileMeta.content = 'yes';
        doc.head.appendChild(mobileMeta as unknown);

        const appleMeta = doc.createElement('meta') as unknown as {
          id: string;
          name: string;
          content: string;
        };
        appleMeta.id = 'apple-mobile-web-app-meta';
        appleMeta.name = 'apple-mobile-web-app-capable';
        appleMeta.content = 'yes';
        doc.head.appendChild(appleMeta as unknown);
      }

      const existingIcons = doc.getElementById('ionicons-web-font');
      if (!existingIcons) {
        const style = doc.createElement('style') as unknown as {
          id: string;
          textContent: string;
        };
        style.id = 'ionicons-web-font';
        style.textContent = `
          @font-face {
            font-family: 'ionicons';
            src: url('https://cdn.jsdelivr.net/npm/@expo/vector-icons@14.0.0/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf') format('truetype');
          }
          @font-face {
            font-family: 'Ionicons';
            src: url('https://cdn.jsdelivr.net/npm/@expo/vector-icons@14.0.0/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf') format('truetype');
          }

          :root, html, body, #root {
            background-color: ${dark.bg0};
            color-scheme: dark;
          }
          /* Remove white browser focus ring and box-shadow from all inputs */
          input, textarea, select {
            outline: none !important;
            outline-style: none !important;
            box-shadow: none !important;
            -webkit-tap-highlight-color: transparent !important;
          }
          input:focus, textarea:focus, select:focus {
            outline: none !important;
            outline-style: none !important;
            box-shadow: none !important;
          }
          * {
            -webkit-tap-highlight-color: transparent;
          }
        `;
        doc.head.appendChild(style);
      }
    }
    const cleanup = setupNotificationListeners();
    void cancelRetiredActivityReminders();
    return cleanup;
  }, [dark.bg0]);

  return (
    <ErrorBoundary>
      <ThemeProvider initialTheme="yellow" storage={secureStoreAdapter}>
        <SafeAreaProvider>
          <AppearanceStatusBar />
          <AppInitializationGate>
            <AuthProvider>
              <AccountDataResetGate>
                <TargetsProvider>
                  <CompanionProvider>
                    <HardwareBackHandler />
                    <StepSyncController />
                    <ScreenAnalyticsTracker />
                    <SessionNavigationGuard />
                    <CoinCatalogProvider>
                      <CoachSessionProvider>
                        <AppearanceStack />
                      </CoachSessionProvider>
                    </CoinCatalogProvider>
                  </CompanionProvider>
                </TargetsProvider>
              </AccountDataResetGate>
            </AuthProvider>
          </AppInitializationGate>
        </SafeAreaProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

function AppearanceStatusBar() {
  const { colors } = useTheme();
  useEffect(() => {
    const doc = (
      globalThis as unknown as {
        document?: {
          documentElement: { style: { backgroundColor: string; colorScheme?: string } };
          body: { style: { backgroundColor: string } };
          querySelector: (
            selector: string,
          ) => { setAttribute: (name: string, value: string) => void } | null;
        };
      }
    ).document;
    if (doc) {
      doc.documentElement.style.backgroundColor = colors.bg0;
      doc.documentElement.style.colorScheme = 'dark';
      doc.body.style.backgroundColor = colors.bg0;
      doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors.bg0);
    }
  }, [colors.bg0]);
  return <StatusBar style="light" />;
}

function AppearanceStack() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Stack
      screenOptions={({ route }) => ({
        // Main tabs and avatar pages integrate the same controls alongside their own title.
        // Authentication, onboarding and actual conversations keep their focused layout.
        headerShown: /^(weekly-plan$|plan-review$)$/.test(route.name),
        header: () => (
          <View
            style={{
              paddingTop: insets.top,
              paddingHorizontal: space[4],
              alignItems: 'flex-end',
              backgroundColor: colors.bg0,
            }}
          >
            <HeaderActions
              showUpgrade={
                route.name !== 'paywall' &&
                (route.params as { setup?: string } | undefined)?.setup !== '1'
              }
            />
          </View>
        ),
        contentStyle: { backgroundColor: colors.bg0 },
      })}
    />
  );
}

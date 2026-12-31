import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs, useGlobalSearchParams, usePathname, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChartBarIcon,
  ChatBubbleIcon,
  FloatingTabBar,
  HomeIcon,
  SquadIcon,
  colors as v1Colors,
  layout as v1Layout,
  space as v1Space,
  type FloatingTabItem,
} from '@calipartner/ui/v1';
import { LogSheetModalV1, type LogFlowState } from '@/components/diary/LogSheetModalV1';
import { QuickAddOverlayV1, type QuickAddAction } from '@/components/diary/QuickAddOverlayV1';
import { HOME_TOUR_STEPS, HomeTourOverlayV1 } from '@/components/home/HomeTourOverlayV1';
import { useAuth } from '@/contexts/AuthContext';
import { closeBrowserModalsThen } from '@/hooks/useBrowserModalBack';
import { useCurrentLocalDate } from '@/hooks/useCurrentLocalDate';
import { useNavigationBadges } from '@/hooks/useNavigationBadges';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useWater } from '@/hooks/useWater';
import { OfflineRefreshPill } from '@/components/OfflineRefreshPill';
import { diaryEvents } from '@/services/diaryEvents';
import { flushOfflineQueue } from '@/services/accountDataService';
import { runWithActionRateLimit } from '@/lib/rateLimit';
import { hasSeenHomeTour, markHomeTourSeen } from '@/services/homeTourService';
import { t } from '@/i18n';

export default function TabsLayout() {
  const { user, profile } = useAuth();
  const { isOnline } = useNetworkStatus();
  const badges = useNavigationBadges();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const { chat } = useGlobalSearchParams<{ chat?: string }>();
  const { localDate } = useCurrentLocalDate();
  const water = useWater(localDate);
  const [logSheetOpen, setLogSheetOpen] = useState(false);
  const [logInitialFlow, setLogInitialFlow] = useState<LogFlowState>('picker');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);

  const isTodayRoute =
    pathname === '/' || pathname.endsWith('/today') || pathname.endsWith('/index');

  useEffect(() => {
    if (isOnline === true && user?.id) {
      void flushOfflineQueue(undefined, user.id).catch(() => undefined);
    }
  }, [isOnline, user?.id]);

  useEffect(() => {
    if (!isTodayRoute) return;
    let active = true;
    void hasSeenHomeTour(user?.id).then((seen) => {
      if (!active || seen) return;
      setTourStep((curr) => (curr === null ? 0 : curr));
    });
    return () => {
      active = false;
    };
  }, [isTodayRoute, user?.id]);

  const finishTour = () => {
    setTourStep(null);
    void markHomeTourSeen(user?.id);
  };

  const advanceTour = () => {
    setTourStep((curr) => {
      if (curr === null) return null;
      if (curr >= HOME_TOUR_STEPS.length - 1) {
        void markHomeTourSeen(user?.id);
        return null;
      }
      return curr + 1;
    });
  };

  const handleQuickAddSelect = async (action: QuickAddAction) => {
    if (action === 'water') {
      await runWithActionRateLimit('water.quickAdd', 600, async () => {
        await water.addWater(250);
        diaryEvents.emitChange();
        setQuickAddOpen(false);
      });
      return;
    }
    setQuickAddOpen(false);
    setLogInitialFlow(action === 'weight' ? 'weight' : 'photo');
    setLogSheetOpen(true);
  };

  // Hide tab bar on full-screen flows (e.g. full-screen barcode scan, onboarding, open chat)
  const isFullScreenFlow =
    pathname.includes('/scan') ||
    pathname.includes('/onboarding') ||
    (pathname.endsWith('/room') && chat === 'open');

  const v1Tabs: FloatingTabItem[] = [
    {
      id: 'today',
      label: t('homeV1.tabToday'),
      icon: (color) => <HomeIcon color={color} size={20} />,
      testID: 'tab-today',
    },
    {
      id: 'room',
      label: t('homeV1.tabSquad'),
      icon: (color) => <SquadIcon color={color} size={20} />,
      testID: 'tab-room',
    },
    {
      id: 'progress',
      label: t('homeV1.tabProgress'),
      icon: (color) => <ChartBarIcon color={color} size={20} />,
      testID: 'tab-progress',
    },
    {
      id: 'chat',
      label: t('rooms.segments.chat'),
      icon: (color) => <ChatBubbleIcon color={color} size={20} />,
      testID: 'tab-chat',
    },
  ];

  const activeTabRoute = pathname.endsWith('/chat')
    ? 'chat'
    : pathname.endsWith('/room')
      ? 'room'
      : pathname.endsWith('/me')
        ? 'me'
        : 'today';

  return (
    <View style={styles.root}>
      {isOnline === false && (activeTabRoute === 'room' || activeTabRoute === 'chat') && (
        <View style={[styles.offlineBanner, { paddingTop: insets.top + v1Space.sm }]}>
          <OfflineRefreshPill testID="offline-read-banner" />
        </View>
      )}

      <Tabs
        backBehavior="fullHistory"
        tabBar={({ state, navigation }) => {
          const currentRoute = state.routes[state.index];
          const routeName = currentRoute?.name ?? 'today';
          const normalized = routeName === 'index' ? 'today' : routeName;
          const activeId = v1Tabs.some((tab) => tab.id === normalized) ? normalized : '';

          const handleTabPress = (tabId: string) => {
            if (tabId === activeId) {
              const route = state.routes.find((r) => r.name === tabId);
              if (route) {
                navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
              }
              return;
            }
            closeBrowserModalsThen(() => router.navigate(`/(tabs)/${tabId}` as Href));
          };

          return (
            <FloatingTabBar
              tabs={v1Tabs}
              activeId={activeId}
              onSelect={handleTabPress}
              onLogPress={() =>
                closeBrowserModalsThen(() => {
                  setLogInitialFlow('picker');
                  setLogSheetOpen(true);
                })
              }
              onLogLongPress={() => closeBrowserModalsThen(() => setQuickAddOpen(true))}
              logAccessibilityLabel={t('feed.openLog')}
              logTestID="tab-log"
              bottomOffset={insets.bottom + v1Layout.floatingBottomOffset}
              badges={{
                today: badges.today,
                room: badges.room,
                progress: badges.progress,
                chat: badges.chat ?? 0,
              }}
              visible={!isFullScreenFlow}
            />
          );
        }}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: v1Colors.bg0 },
        }}
      >
        <Tabs.Screen name="today" options={{ title: t('homeV1.tabToday') }} />
        <Tabs.Screen name="room" options={{ title: t('homeV1.tabSquad') }} />
        <Tabs.Screen name="log" options={{ title: t('homeV1.logTitle') }} />
        <Tabs.Screen name="feed" options={{ href: null }} />
        <Tabs.Screen name="progress" options={{ title: t('homeV1.tabProgress') }} />
        <Tabs.Screen name="chat" options={{ title: t('rooms.segments.chat') }} />
        <Tabs.Screen name="me" options={{ href: null, title: t('tabs.me') }} />
      </Tabs>

      <LogSheetModalV1
        visible={logSheetOpen}
        initialFlow={logInitialFlow}
        onClose={() => {
          setLogSheetOpen(false);
          setLogInitialFlow('picker');
        }}
      />

      <QuickAddOverlayV1
        visible={quickAddOpen}
        bottomOffset={insets.bottom + v1Layout.floatingBottomOffset}
        onClose={() => setQuickAddOpen(false)}
        onSelectAction={handleQuickAddSelect}
      />

      <HomeTourOverlayV1
        visible={
          tourStep !== null && isTodayRoute && !isFullScreenFlow && !logSheetOpen && !quickAddOpen
        }
        stepIndex={tourStep ?? 0}
        bottomOffset={insets.bottom + v1Layout.floatingBottomOffset}
        topInset={insets.top}
        userInitial={profile?.nickname || profile?.username || 'Y'}
        onNext={advanceTour}
        onSkip={finishTour}
        onClose={finishTour}
        onTryLog={() => {
          advanceTour();
          setLogInitialFlow('picker');
          setLogSheetOpen(true);
        }}
        onOpenProfile={() => {
          finishTour();
          router.push('/(tabs)/me' as Href);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: v1Colors.bg0,
  },
  offlineBanner: {
    paddingTop: v1Space.sm,
    paddingHorizontal: v1Space.md,
    alignItems: 'center',
  },
});

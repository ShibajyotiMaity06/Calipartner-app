import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { createLogger } from '@/lib/logger';
import type { NotificationType } from '@calipartner/core';

const log = createLogger('deepLinks');

export interface NotificationDeepLinkData {
  type?: NotificationType | string;
  url?: string;
  roomId?: string;
  messageId?: string;
  workoutId?: string;
  requestId?: string;
  [key: string]: unknown;
}

/**
 * Resolves an Expo Router path from notification payload data.
 */
export function resolveNotificationRoute(data?: NotificationDeepLinkData): string {
  if (!data) return '/(tabs)/today';
  // Old delivered notifications must not reopen the retired feature.
  if (
    data.type === 'focus_session' ||
    data.type === 'fasting' ||
    /^\/(?:\(tabs\)\/)?(?:focus|friends|fasting)(?:[/?#]|$)/.test(data.url ?? '')
  )
    return '/(tabs)/today';

  // Explicit URL provided in payload (strict allowlist prevents arbitrary deep-link navigation).
  if (data.url && typeof data.url === 'string') {
    const clean = data.url.trim();
    if (clean === '/room' || clean === '/(tabs)/room') return '/(tabs)/room';
    if (clean === '/today' || clean === '/(tabs)/today') return '/(tabs)/today';
    if (clean === '/progress' || clean === '/(tabs)/progress') return '/(tabs)/progress';
    if (clean === '/me' || clean === '/(tabs)/me') return '/(tabs)/me';
    if (clean === '/log' || clean === '/(tabs)/log') return '/(tabs)/log';
    if (clean === '/chat' || clean === '/(tabs)/chat') return '/(tabs)/chat';
    if (/^\/\(tabs\)\/(?:today|room|progress|me|log|chat)(?:\?[a-zA-Z0-9_=&%-]*)?$/.test(clean)) {
      return clean;
    }
    return '/(tabs)/today';
  }

  // Type-based fallback mapping
  switch (data.type) {
    case 'chat_message':
    case 'nudge':
    case 'partner_workout':
    case 'partner_food':
    case 'room_invitation':
    case 'room_join_request':
    case 'room_request_accepted':
    case 'room_state_change':
      return '/(tabs)/room';

    case 'meal':
    case 'water':
    case 'streak_at_risk':
    case 'fasting':
      return '/(tabs)/today';

    case 'weekly_summary':
    case 'weigh_in':
      return '/(tabs)/progress';

    case 'trial_ending':
    case 'subscription_lapse':
      return '/(tabs)/me';

    default:
      return '/(tabs)/today';
  }
}

/**
 * Handles navigation when user interacts with / taps a notification.
 */
export function handleNotificationResponse(response: Notifications.NotificationResponse): void {
  try {
    const data = response.notification.request.content.data as NotificationDeepLinkData;
    const targetRoute = resolveNotificationRoute(data);
    log.info(`Navigating to ${targetRoute} from notification response`);
    router.push(targetRoute as Parameters<typeof router.push>[0]);
  } catch (err) {
    log.warn(`Failed to navigate from notification: ${err}`);
  }
}

/**
 * Initializes notification interaction listeners for deep linking.
 * Returns an unsubscribe cleanup function.
 */
let lastHandledNotificationId: string | null = null;

export function setupNotificationListeners(): () => void {
  if (
    Platform.OS === 'web' ||
    typeof Notifications.addNotificationResponseReceivedListener !== 'function'
  ) {
    return () => {};
  }

  try {
    // 1. Check if app was opened via a notification response (deduped across remounts)
    Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => {
        const id = lastResponse?.notification?.request?.identifier ?? null;
        if (lastResponse && (!id || id !== lastHandledNotificationId)) {
          lastHandledNotificationId = id;
          handleNotificationResponse(lastResponse);
        }
      })
      .catch((err) => {
        log.warn(`Failed to read last notification response: ${err}`);
      });

    // 2. Listen for interactions while app is active or in background
    const subscription = Notifications.addNotificationResponseReceivedListener(
      handleNotificationResponse,
    );

    return () => {
      subscription.remove();
    };
  } catch (err) {
    log.warn(`Error setting up notification listeners: ${err}`);
    return () => {};
  }
}

import { vi } from 'vitest';

// Setup for vitest in Node environment

interface GlobalWithExpo {
  expo?: {
    EventEmitter: unknown;
    modules: unknown;
  };
  __DEV__?: boolean;
}

const g = globalThis as unknown as GlobalWithExpo;

if (typeof g.expo === 'undefined') {
  const dummyModule = new Proxy(
    {},
    {
      get: () => () => Promise.resolve(null),
    },
  );

  g.expo = {
    EventEmitter: class {
      addListener() {
        return { remove: () => {} };
      }
      removeListener() {}
      removeAllListeners() {}
      emit() {}
    },
    modules: new Proxy(
      {},
      {
        get: () => dummyModule,
      },
    ),
  };
}

if (typeof g.__DEV__ === 'undefined') {
  g.__DEV__ = true;
}

if (typeof process !== 'undefined' && !process.env.EXPO_OS) {
  process.env.EXPO_OS = 'web';
}

vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  Line: 'Line',
  Rect: 'Rect',
  Polyline: 'Polyline',
  Text: 'SvgText',
  G: 'G',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  Stop: 'Stop',
}));

vi.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
  MaterialIcons: 'MaterialIcons',
  FontAwesome: 'FontAwesome',
  Feather: 'Feather',
}));

vi.mock('react-native-purchases', () => ({
  default: {
    configure: vi.fn(),
    logIn: vi.fn(),
    logOut: vi.fn(),
    getOfferings: vi.fn(),
    purchasePackage: vi.fn(),
    restorePurchases: vi.fn(),
    getCustomerInfo: vi.fn(),
  },
  PRORATION_MODE: {
    IMMEDIATE_WITH_TIME_PRORATION: 1,
    DEFERRED: 2,
  },
}));

vi.mock('posthog-react-native', () => {
  class MockPostHog {
    identify = vi.fn();
    capture = vi.fn();
    screen = vi.fn();
    reset = vi.fn();
    optOut = vi.fn();
    optIn = vi.fn();
    getFeatureFlag = vi.fn();
    ready = vi.fn().mockResolvedValue(undefined);
  }
  return {
    default: MockPostHog,
    PostHog: MockPostHog,
    usePostHog: () => new MockPostHog(),
    useFeatureFlag: () => undefined,
  };
});

vi.mock('expo-haptics', () => ({
  selectionAsync: vi.fn().mockResolvedValue(undefined),
  impactAsync: vi.fn().mockResolvedValue(undefined),
  notificationAsync: vi.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
    Medium: 'medium',
    Heavy: 'heavy',
  },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

vi.mock('expo-notifications', () => ({
  getPermissionsAsync: vi.fn().mockResolvedValue({ status: 'undetermined' }),
  requestPermissionsAsync: vi.fn().mockResolvedValue({ status: 'granted' }),
  getDevicePushTokenAsync: vi
    .fn()
    .mockResolvedValue({ data: 'mock-fcm-token-1234567890abcdef123' }),
  PermissionStatus: {
    UNDETERMINED: 'undetermined',
    GRANTED: 'granted',
    DENIED: 'denied',
  },
  setNotificationHandler: vi.fn(),
  addNotificationReceivedListener: vi.fn().mockReturnValue({ remove: vi.fn() }),
  addNotificationResponseReceivedListener: vi.fn().mockReturnValue({ remove: vi.fn() }),
  scheduleNotificationAsync: vi.fn().mockResolvedValue('notif-id'),
  cancelScheduledNotificationAsync: vi.fn().mockResolvedValue(undefined),
  cancelAllScheduledNotificationsAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('expo-constants', () => ({
  default: { expoConfig: { extra: {} } },
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children?: unknown }) => children ?? null,
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer: () => ({
    loop: false,
    muted: true,
    play: vi.fn(),
    pause: vi.fn(),
    replace: vi.fn(),
    replay: vi.fn(),
    addListener: vi.fn().mockReturnValue({ remove: vi.fn() }),
  }),
}));

vi.mock('expo-file-system', () => ({
  Paths: { document: 'file:///mock-docs/' },
  Directory: class {
    uri = 'file:///mock-docs/companions';
    create = vi.fn();
  },
  File: class {
    static downloadFileAsync = vi.fn().mockResolvedValue({
      uri: 'file:///mock-docs/companions/mock.mp4',
      exists: true,
      bytes: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
      delete: vi.fn(),
    });
    exists = false;
    uri = 'file:///mock-docs/companions/mock.mp4';
    bytes = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
    delete = vi.fn();
  },
}));

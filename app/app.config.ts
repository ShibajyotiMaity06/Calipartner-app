import type { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * Only EXPO_PUBLIC_* (non-secret) values are read here and exposed to the app via `extra`.
 * Never add secrets or service-role keys to this file or to the app environment.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'CaliPartner',
  slug: 'calipartner',
  owner: 'maity0602',
  version: '0.1.0',
  scheme: 'calipartner',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  ios: {
    supportsTablet: false,
    icon: './assets/ios-icon.png',
    bundleIdentifier: 'app.calipartner.mobile',
    googleServicesFile: process.env.GOOGLE_SERVICES_INFO_PLIST ?? './GoogleService-Info.plist',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSMotionUsageDescription:
        'CaliPartner uses your motion sensors to count your steps during walking and running workouts.',
      NSLocationWhenInUseUsageDescription:
        'CaliPartner uses your location to track your running distance, pace, and route.',
    },
  },
  web: { favicon: './assets/favicon.png' },
  android: {
    package: 'app.calipartner.mobile',
    allowBackup: false,
    config: { googleMaps: { apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ?? '' } },
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? './google-services.json',
    permissions: [
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.ACTIVITY_RECOGNITION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.RECORD_AUDIO',
      'android.permission.health.READ_STEPS',
      'android.permission.health.READ_DISTANCE',
    ],
    adaptiveIcon: {
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
  },
  plugins: [
    [
      'expo-notifications',
      {
        icon: './assets/android-icon-monochrome.png',
        color: '#F48C46',
        defaultChannel: 'calipartner_default',
      },
    ],
    'expo-router',
    'expo-video',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Allow CaliPartner to track your route while you record a run.',
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Allow CaliPartner to photograph food and scan product barcodes.',
        recordAudioAndroid: false,
      },
    ],
    'react-native-health-connect',
    [
      'expo-build-properties',
      { android: { minSdkVersion: 26 }, ios: { deploymentTarget: '16.4' } },
    ],
    [
      '@kingstinct/react-native-healthkit',
      {
        NSHealthShareUsageDescription:
          'CaliPartner reads your daily steps and walking distance to update your activity, including steps recorded while the app is closed.',
        NSHealthUpdateUsageDescription: false,
        background: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Choose food photos, private progress photos, product barcodes, or room media.',
        cameraPermission:
          'Photograph your food, scan a product barcode, or take a photo to share with your room.',
      },
    ],
    'expo-dev-client',
    'expo-secure-store',
    'expo-sqlite',
    'expo-status-bar',
    [
      'expo-font',
      {
        fonts: [
          require.resolve('@expo-google-fonts/fraunces/500Medium/Fraunces_500Medium.ttf'),
          require.resolve('@expo-google-fonts/fraunces/500Medium_Italic/Fraunces_500Medium_Italic.ttf'),
          require.resolve('@expo-google-fonts/manrope/400Regular/Manrope_400Regular.ttf'),
          require.resolve('@expo-google-fonts/manrope/500Medium/Manrope_500Medium.ttf'),
          require.resolve('@expo-google-fonts/manrope/600SemiBold/Manrope_600SemiBold.ttf'),
          require.resolve('@expo-google-fonts/manrope/700Bold/Manrope_700Bold.ttf'),
          require.resolve('@expo-google-fonts/manrope/800ExtraBold/Manrope_800ExtraBold.ttf'),
          './assets/fonts/PlusJakartaSans_300Light_Italic.ttf',
          './assets/fonts/PlusJakartaSans_400Regular.ttf',
          './assets/fonts/PlusJakartaSans_500Medium.ttf',
          './assets/fonts/PlusJakartaSans_600SemiBold.ttf',
          './assets/fonts/PlusJakartaSans_700Bold.ttf',
          './assets/fonts/PlusJakartaSans_800ExtraBold.ttf',
          './assets/fonts/BricolageGrotesque_600SemiBold.ttf',
          './assets/fonts/BricolageGrotesque_700Bold.ttf',
          './assets/fonts/Figtree_400Regular.ttf',
          './assets/fonts/Figtree_500Medium.ttf',
          './assets/fonts/Figtree_600SemiBold.ttf',
          './assets/fonts/AnekDevanagari_400Regular.ttf',
          './assets/fonts/AnekDevanagari_500Medium.ttf',
          './assets/fonts/AnekDevanagari_600SemiBold.ttf',
        ],
      },
    ],
    ['expo-splash-screen', { image: './assets/splash-blank.png', backgroundColor: '#421702' }],
    [
      'expo-audio',
      {
        microphonePermission:
          'Allow CaliPartner to use your microphone for voice meal, workout, and habit notes.',
        recordAudioAndroid: true,
        enableBackgroundPlayback: false,
      },
    ],
    [
      '@react-native-google-signin/google-signin',
      {
        iosUrlScheme: 'com.googleusercontent.apps.922839537961-ff6r4k6vgi5fmrc484eduk224njdr876',
      },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: {
      projectId: '2907e65f-0494-4bcb-99b1-4322f2f816b0',
    },
    appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? 'development',
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
    revenueCatAppleKey: process.env.EXPO_PUBLIC_REVENUECAT_APPLE_KEY ?? '',
    revenueCatGoogleKey: process.env.EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY ?? '',
    googleWebClientId:
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ??
      '922839537961-nr9rpof91i7548c5k2n9g2b4edenseai.apps.googleusercontent.com',
    googleIosClientId:
      process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ??
      '922839537961-ff6r4k6vgi5fmrc484eduk224njdr876.apps.googleusercontent.com',
  },
});

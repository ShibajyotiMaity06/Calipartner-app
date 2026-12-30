import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { resolveLocalUrl } from '@/lib/localUrl';

interface Extra {
  appEnv?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  revenueCatAppleKey?: string;
  revenueCatGoogleKey?: string;
  googleWebClientId?: string;
  googleIosClientId?: string;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra;

export const env = {
  // Static web exports inline EXPO_PUBLIC_* references but may have no Expo manifest.
  appEnv: process.env.EXPO_PUBLIC_APP_ENV ?? extra.appEnv ?? 'development',
  supabaseUrl: resolveLocalUrl(
    process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? '',
    Platform.OS,
  ),
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '',
  revenueCatAppleKey:
    process.env.EXPO_PUBLIC_REVENUECAT_APPLE_KEY ?? extra.revenueCatAppleKey ?? '',
  revenueCatGoogleKey:
    process.env.EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY ?? extra.revenueCatGoogleKey ?? '',
  googleWebClientId:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ??
    extra.googleWebClientId ??
    '922839537961-nr9rpof91i7548c5k2n9g2b4edenseai.apps.googleusercontent.com',
  googleIosClientId:
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ??
    extra.googleIosClientId ??
    '922839537961-ff6r4k6vgi5fmrc484eduk224njdr876.apps.googleusercontent.com',
} as const;

export function isSupabaseConfigured(): boolean {
  return env.supabaseUrl.length > 0 && env.supabaseAnonKey.length > 0;
}

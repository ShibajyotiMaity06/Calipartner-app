import { Platform } from 'react-native';

// Distribution is a build-time choice. It never grants an entitlement.
export function isDirectApk(): boolean {
  return Platform.OS === 'android' && process.env.EXPO_PUBLIC_ANDROID_DISTRIBUTION === 'direct';
}
export const webPlansUrl = 'https://app.calipartner.site/paywall';
export const webAccountUrl = 'https://app.calipartner.site/me';
export const webProgramUrl = (id: string) =>
  'https://app.calipartner.site/today?workoutProgram=' + encodeURIComponent(id);

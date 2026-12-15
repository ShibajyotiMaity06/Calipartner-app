import { Alert, Linking, Platform } from 'react-native';
import { t } from '@/i18n';
import { publicSite } from '@/i18n/publicSite';

export async function openPolicy(page: 'privacy' | 'terms') {
  const url = publicSite.origin + '/' + page;
  try {
    await Linking.openURL(url);
  } catch {
    const message = t('publicSite.linkError');
    if (Platform.OS === 'web')
      (globalThis as unknown as { alert: (message: string) => void }).alert(
        [message, url].join('\n'),
      );
    else Alert.alert(message, url);
  }
}

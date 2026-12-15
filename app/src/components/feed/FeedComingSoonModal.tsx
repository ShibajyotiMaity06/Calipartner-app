import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import {
  LockIcon,
  PrimaryButton,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface FeedComingSoonModalProps {
  visible: boolean;
  onClose: () => void;
  testID?: string;
}

export function FeedComingSoonModal({
  visible,
  onClose,
  testID = 'feed-coming-soon-modal',
}: FeedComingSoonModalProps): React.JSX.Element | null {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      accessibilityViewIsModal
      testID={testID}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
        />
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.lockMedallion}>
            <LockIcon size={22} color={colors.apricot} />
          </View>
          <Text style={styles.title} testID={`${testID}-title`}>
            {t('feedV1.comingSoonTitle')}
          </Text>
          <Text variant="body" color="textMid" style={styles.body}>
            {t('feedV1.comingSoonBody')}
          </Text>
          <View style={styles.btnWrap}>
            <PrimaryButton
              title={t('feedV1.comingSoonAction')}
              onPress={onClose}
              testID={`${testID}-close`}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function FeedLockedScreen(): React.JSX.Element {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.screen,
        {
          paddingTop: insets.top + space.xl,
          paddingBottom: insets.bottom + space.xl,
        },
      ]}
      testID="feed-locked-screen"
    >
      <View style={styles.card}>
        <View style={styles.lockMedallion}>
          <LockIcon size={24} color={colors.apricot} />
        </View>
        <Text style={styles.title}>{t('feedV1.comingSoonTitle')}</Text>
        <Text variant="body" color="textMid" style={styles.body}>
          {t('feedV1.comingSoonBody')}
        </Text>
        <View style={styles.btnWrap}>
          <PrimaryButton
            title={t('feedV1.backToToday')}
            onPress={() => router.replace('/(tabs)/today' as Href)}
            testID="feed-locked-back-today"
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(14, 11, 8, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.s1,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: borders.width,
    borderColor: colors.hairlineLit,
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.xl + space.md,
    alignItems: 'center',
    gap: space.md,
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: radius.full,
    backgroundColor: colors.hairline,
    marginBottom: space.xs,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.bg0,
    paddingHorizontal: layout.screenPaddingX,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.xl,
    alignItems: 'center',
    gap: space.md,
  },
  lockMedallion: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 30,
    color: colors.textHi,
    textAlign: 'center',
  },
  body: {
    textAlign: 'center',
    maxWidth: 320,
  },
  btnWrap: {
    width: '100%',
    paddingTop: space.xs,
  },
});

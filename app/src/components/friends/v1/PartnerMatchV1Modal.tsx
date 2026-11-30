import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import {
  ArrowRightIcon,
  HeartIcon,
  PrimaryButton,
  ScreenWrapper,
  Text,
  borders,
  colors,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface PartnerMatchV1ModalProps {
  visible: boolean;
  viewerName: string;
  partnerName: string;
  onSendMessage: () => void;
  onKeepBrowsing: () => void;
}

export function PartnerMatchV1Modal({
  visible,
  viewerName,
  partnerName,
  onSendMessage,
  onKeepBrowsing,
}: PartnerMatchV1ModalProps): React.JSX.Element {
  const viewerInitial = viewerName.trim().slice(0, 1).toUpperCase() || 'Y';
  const partnerInitial = partnerName.trim().slice(0, 1).toUpperCase() || 'P';
  const firstName = viewerName.trim().split(/\s+/)[0] || 'you';

  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onKeepBrowsing}
      testID="partner-match-modal"
    >
      <ScreenWrapper>
        <View style={styles.root}>
          <View style={styles.centerContent}>
            <View style={styles.circlesRow}>
              <View style={[styles.circle, styles.viewerCircle]}>
                <Text variant="titleM" color={colors.onBrand}>
                  {viewerInitial}
                </Text>
              </View>
              <View style={[styles.circle, styles.partnerCircle]}>
                <Text variant="titleM" color={colors.onBrand}>
                  {partnerInitial}
                </Text>
              </View>
              <View style={styles.heartBadge}>
                <HeartIcon size={16} color={colors.textHi} />
              </View>
            </View>

            <Text
              variant="displayL"
              color={colors.textHi}
              style={[styles.headline, styles.centerText]}
            >
              {t('partnerFinderV1.matchHeadlinePrefix')}
              <Text variant="displayL" italic color={colors.apricot}>
                {firstName}!
              </Text>
            </Text>

            <Text variant="body" color={colors.textMid} style={styles.centerText}>
              {t('partnerFinderV1.matchSubtitle', { name: partnerName })}
            </Text>
          </View>

          <View style={styles.footer}>
            <PrimaryButton
              title={t('partnerFinderV1.sendMessage')}
              icon={<ArrowRightIcon size={18} color={colors.onBrand} />}
              onPress={onSendMessage}
              testID="partner-match-send-message"
            />
            <Pressable
              onPress={onKeepBrowsing}
              accessibilityRole="button"
              accessibilityLabel={t('partnerFinderV1.keepBrowsing')}
              testID="partner-match-keep-browsing"
              style={styles.secondaryBtn}
            >
              <Text variant="body" color={colors.textMid}>
                {t('partnerFinderV1.keepBrowsing')}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScreenWrapper>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
    paddingVertical: space.xxl,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  circlesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
  },
  circle: {
    width: 96,
    height: 96,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCircle: {
    backgroundColor: colors.apricot,
    marginRight: -space.sm,
  },
  partnerCircle: {
    backgroundColor: colors.hairlineLit,
    marginLeft: -space.sm,
  },
  heartBadge: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.bg0,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    marginTop: space.sm,
  },
  centerText: {
    textAlign: 'center',
  },
  footer: {
    gap: space.md,
    alignItems: 'center',
  },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

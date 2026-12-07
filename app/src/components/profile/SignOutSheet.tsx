import { useTheme as useAppearance } from '@calipartner/ui/theme';
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Button, radius, space, Text } from '@calipartner/ui';
import { t } from '@/i18n';
import { playClickSound } from '@/lib/sound';

export interface SignOutSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirmSignOut: () => Promise<void> | void;
  onOpenDeleteAccount?: () => void;
  testID?: string;
}

export function SignOutSheet({
  visible,
  onClose,
  onConfirmSignOut,
  testID = 'sheet-sign-out-confirm',
}: SignOutSheetProps) {
  const { colors: dark } = useAppearance();
  const styles = createStyles(dark);

  const handleSignOut = async () => {
    playClickSound();
    await onConfirmSignOut();
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={styles.sheet}
          onPress={(e) => e.stopPropagation()}
          testID={testID}
          accessibilityRole="alert"
          accessibilityLabel={t('me.signOutSheet.title')}
        >
          <View style={styles.contentWrap}>
            <Text variant="title1" color={dark.textHi} style={styles.title}>
              {t('me.signOutSheet.title')}
            </Text>

            <Text variant="body" color={dark.textMid} style={styles.consequence}>
              {t('me.signOutSheet.consequence')}
            </Text>

            <View style={styles.actionsRow}>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t('me.signOutSheet.cancelBtn')}
                testID="btn-cancel-sign-out"
                style={({ pressed }) => [
                  styles.cancelOutlineBtn,
                  pressed ? styles.cancelOutlinePressed : null,
                ]}
              >
                <Text variant="button" color={dark.apricot}>
                  {t('me.signOutSheet.cancelBtn')}
                </Text>
              </Pressable>

              <View style={styles.halfBtn}>
                <Button
                  variant="destructiveFill"
                  label={t('me.signOutSheet.signOutBtn')}
                  onPress={handleSignOut}
                  testID="btn-confirm-sign-out"
                />
              </View>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (dark: ReturnType<typeof useAppearance>['colors']) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: dark.s1,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      borderWidth: 1,
      borderColor: dark.hairline,
      padding: space[5],
      paddingBottom: space[7],
    },
    contentWrap: {
      alignItems: 'center',
    },
    title: {
      marginBottom: space[2],
      textAlign: 'center',
    },
    consequence: {
      marginBottom: space[5],
      textAlign: 'center',
      lineHeight: 22,
      color: dark.textMid,
    },
    actionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
      width: '100%',
    },
    halfBtn: {
      flex: 1,
    },
    cancelOutlineBtn: {
      flex: 1,
      minHeight: 48,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: dark.apricot,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space[3],
      paddingVertical: space[2],
    },
    cancelOutlinePressed: {
      opacity: 0.8,
    },
  });

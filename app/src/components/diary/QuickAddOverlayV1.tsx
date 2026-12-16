import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import {
  CameraIcon,
  CloseIcon,
  DropletIcon,
  ScaleIcon,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export type QuickAddAction = 'weight' | 'water' | 'scan';

export interface QuickAddOverlayV1Props {
  visible: boolean;
  bottomOffset: number;
  onClose: () => void;
  onSelectAction: (action: QuickAddAction) => void | Promise<void>;
}

export function QuickAddOverlayV1({
  visible,
  bottomOffset,
  onClose,
  onSelectAction,
}: QuickAddOverlayV1Props): React.JSX.Element {
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    if (visible) setSaveFailed(false);
  }, [visible]);
  const select = async (action: QuickAddAction) => {
    if (action !== 'water') {
      if (!submitting.current) await onSelectAction(action);
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setSaveFailed(false);
    try {
      await onSelectAction(action);
    } catch {
      setSaveFailed(true);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };
  const options: Array<{
    id: QuickAddAction;
    label: string;
    icon: React.ReactNode;
    highlighted?: boolean;
    testID: string;
  }> = [
    {
      id: 'weight',
      label: t('quickAddV1.logWeight'),
      icon: <ScaleIcon size={18} color={colors.onBrand} />,
      testID: 'quick-add-weight',
    },
    {
      id: 'water',
      label: t('quickAddV1.waterQuick'),
      icon: <DropletIcon size={18} color={colors.onBrand} />,
      highlighted: true,
      testID: 'quick-add-water',
    },
    {
      id: 'scan',
      label: t('quickAddV1.scanMeal'),
      icon: <CameraIcon size={18} color={colors.onBrand} />,
      testID: 'quick-add-scan',
    },
  ];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop} testID="overlay-quick-add">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('quickAddV1.closeLabel')}
          testID="quick-add-scrim"
        />

        <View pointerEvents="box-none" style={[styles.anchorWrap, { bottom: bottomOffset }]}>
          <View style={styles.pillsStack}>
            <Text variant="eyebrow" color="textMid" style={styles.eyebrowText}>
              {t('quickAddV1.header')}
            </Text>

            {saveFailed ? (
              <Text
                variant="meta"
                color="danger"
                style={styles.error}
                accessibilityRole="alert"
                testID="quick-add-water-error"
              >
                {t('waterV1.saveFailed')}
              </Text>
            ) : null}
            {options.map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => void select(opt.id)}
                disabled={saving}
                accessibilityState={{ disabled: saving, busy: opt.id === 'water' && saving }}
                accessibilityRole="button"
                accessibilityLabel={opt.label}
                style={({ pressed }) => [
                  styles.actionPill,
                  opt.highlighted ? styles.actionPillHighlighted : null,
                  pressed ? styles.pressedPill : null,
                ]}
                testID={opt.testID}
              >
                <View style={styles.iconCircle}>{opt.icon}</View>
                <Text variant="label" color="textHi" style={styles.pillLabel}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.fabRow}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('quickAddV1.closeLabel')}
              style={({ pressed }) => [styles.closeFab, pressed ? styles.closeFabPressed : null]}
              testID="quick-add-close-fab"
            >
              <CloseIcon size={24} color={colors.onBrand} strokeWidth={2.4} />
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
  },
  anchorWrap: {
    position: 'absolute',
    right: layout.floatingEdge,
    left: layout.floatingEdge,
    alignItems: 'flex-end',
    gap: space.md + 2,
  },
  error: {
    borderRadius: radius.banner,
    backgroundColor: colors.s1,
    padding: space.md,
  },
  pillsStack: {
    maxWidth: '100%',
    alignItems: 'flex-end',
    gap: space.sm + 2,
  },
  eyebrowText: {
    marginRight: 2,
    letterSpacing: 1.1,
  },
  actionPill: {
    minHeight: 50,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    paddingLeft: 8,
    paddingRight: space.lg,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  actionPillHighlighted: {
    borderColor: colors.apricot,
    backgroundColor: colors.s2,
  },
  pressedPill: {
    backgroundColor: colors.s3,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillLabel: {
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  fabRow: {
    alignItems: 'flex-end',
  },
  closeFab: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeFabPressed: {
    backgroundColor: colors.apricotPressed,
  },
});

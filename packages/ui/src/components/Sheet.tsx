import { useTheme as useAppearance } from '../theme/useTheme';
import { themeDock, themeDockBorder } from '../tokens/colors';
import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  Modal,
  View,
  Pressable,
  StyleSheet,
  type ViewStyle,
  type StyleProp,
  AccessibilityInfo,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius } from '../tokens/radius';
import { space } from '../tokens/space';

function useSafeInsetsFallback() {
  try {
    return useSafeAreaInsets();
  } catch {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
}

export type SheetSnapPoint = 'half' | 'tall' | 'full';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  snapPoint?: SheetSnapPoint;
  children: React.ReactNode;
  showGrabber?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Only the Log sheet is allowed glass per CMP-04 */
  isGlass?: boolean;
  /** Force reduce transparency for testing / accessibility */
  reduceTransparency?: boolean;
}

/** Sheet stack depth context to enforce max 1 sheet over another */
export const SheetStackContext = createContext<number>(0);

export function useSheetDepth(): number {
  return useContext(SheetStackContext);
}

export function Sheet({
  visible,
  onClose,
  snapPoint = 'half',
  children,
  showGrabber = true,
  accessibilityLabel = 'Bottom sheet',
  testID,
  style,
  isGlass = false,
  reduceTransparency: forcedReduceTransparency,
}: SheetProps): React.JSX.Element | null {
  const { colors: dark, scheme } = useAppearance();
  const insets = useSafeInsetsFallback();
  const styles = createStyles(dark);

  const currentDepth = useSheetDepth();
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let current = true;
    if (typeof AccessibilityInfo.isReduceMotionEnabled === 'function') {
      void AccessibilityInfo.isReduceMotionEnabled()
        .then((enabled) => {
          if (current) setReduceMotion(enabled);
        })
        .catch(() => {});
    }
    const listener = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotion);
    return () => {
      current = false;
      listener?.remove?.();
    };
  }, []);
  const [reduceTransparency, setReduceTransparency] = useState<boolean>(
    forcedReduceTransparency ?? false,
  );

  useEffect(() => {
    if (forcedReduceTransparency !== undefined) {
      setReduceTransparency(forcedReduceTransparency);
      return;
    }

    if (AccessibilityInfo.isReduceTransparencyEnabled) {
      AccessibilityInfo.isReduceTransparencyEnabled()
        .then((enabled) => setReduceTransparency(enabled))
        .catch(() => {});
    }

    const sub = AccessibilityInfo.addEventListener?.('reduceTransparencyChanged', (enabled) => {
      setReduceTransparency(enabled);
    });

    return () => {
      sub?.remove?.();
    };
  }, [forcedReduceTransparency]);

  const getHeightStyle = (): ViewStyle => {
    switch (snapPoint) {
      case 'tall':
        return { height: '90%' };
      case 'full':
        return { height: '100%' };
      case 'half':
      default:
        return { height: '55%', maxHeight: '80%' };
    }
  };

  const isGlassActive = isGlass && !reduceTransparency;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduceMotion ? 'none' : 'slide'}
      onRequestClose={onClose}
      testID={testID}
      accessibilityViewIsModal
    >
      <View style={styles.modalRoot}>
        {/* Scrim backdrop */}
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss sheet"
        />

        {/* Sheet surface */}
        <View
          style={[
            styles.sheetSurface,
            isGlassActive
              ? [
                  styles.glassSurface,
                  {
                    backgroundColor: themeDock[scheme],
                    borderColor: themeDockBorder[scheme],
                    borderTopColor: themeDockBorder[scheme],
                  },
                ]
              : styles.opaqueSurface,
            getHeightStyle(),
            style,
          ]}
          accessibilityRole="none"
          accessibilityLabel={accessibilityLabel}
        >
          {showGrabber ? (
            <View style={styles.grabberWrap}>
              <View style={styles.grabber} />
            </View>
          ) : null}

          <View style={[styles.safeContent, { paddingBottom: insets.bottom }]}>
            <SheetStackContext.Provider value={currentDepth + 1}>
              {children}
            </SheetStackContext.Provider>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (dark: ReturnType<typeof useAppearance>['colors']) =>
  StyleSheet.create({
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    scrim: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.55)',
    },
    sheetSurface: {
      borderTopLeftRadius: radius.sheet, // 28
      borderTopRightRadius: radius.sheet, // 28
      borderWidth: 1,
      borderColor: dark.hairline,
      borderBottomWidth: 0,
      overflow: 'hidden',
    },
    opaqueSurface: {
      backgroundColor: dark.s2,
    },
    glassSurface: {
      borderColor: dark.hairlineLit,
      borderTopColor: dark.hairlineLit,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.32,
      shadowRadius: 20,
      elevation: 12,
      backgroundColor: Platform.OS === 'web' ? 'rgba(36, 30, 24, 0.86)' : dark.s2,
      ...(Platform.OS === 'web'
        ? ({
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
          } as unknown as ViewStyle)
        : {}),
    },
    grabberWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: space[2], // 8
      paddingBottom: space[3], // 12
      width: '100%',
    },
    grabber: {
      width: 36,
      height: 4,
      borderRadius: radius.full,
      backgroundColor: dark.hairlineLit,
    },
    safeContent: {
      flex: 1,
    },
  });

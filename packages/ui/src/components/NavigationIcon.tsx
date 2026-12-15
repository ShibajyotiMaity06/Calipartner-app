import { useTheme as useAppearance } from '../theme/useTheme';
import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

import { space } from '../tokens/space';

/** Decorative glyph; the enclosing button supplies the accessible action name. */
export function NavigationIcon({ action }: { action: 'back' | 'close' }) {
  const { colors: dark } = useAppearance();

  return (
    <Svg
      width={space[7]}
      height={space[7]}
      style={{ flexShrink: 0 }}
      viewBox="0 0 28 28"
      accessible={false}
    >
      {action === 'close' && (
        <Circle cx="14" cy="14" r="12" stroke={dark.textMid} strokeWidth="1.5" fill="none" />
      )}
      <Path
        d={action === 'back' ? 'M16.5 9l-5 5 5 5' : 'M10 10l8 8M18 10l-8 8'}
        stroke={dark.textHi}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../../theme';

// Likert pictogram: empty / quarter / half / full circle.
// Direct port of prototype 01 ScreeningItem.jsx ArcPicto (lines 22-51).
// Wedge math (clockwise from top): M cx cy L cx (cy-r) A r r 0 large 1 x y Z
// where (x, y) = center + r*(sin(angle), -cos(angle)) and angle = frac*2π.

interface ArcPictoProps {
  value: 0 | 1 | 2 | 3;
  size?: number;
  color?: string;
}

const FRACTIONS = [0, 0.25, 0.5, 1] as const;

export const ArcPicto = ({
  value,
  size = 28,
  color = colors.primary.base,
}: ArcPictoProps) => {
  const cx = 14;
  const cy = 14;
  const r = 11;
  const frac = FRACTIONS[value];

  const wedge = (() => {
    if (frac <= 0) return null;
    if (frac >= 1) {
      return <Circle cx={cx} cy={cy} r={r - 0.5} fill={color} />;
    }
    const angle = frac * 2 * Math.PI;
    const x = cx + (r - 0.5) * Math.sin(angle);
    const y = cy - (r - 0.5) * Math.cos(angle);
    const large = frac > 0.5 ? 1 : 0;
    const d = `M ${cx} ${cy} L ${cx} ${cy - (r - 0.5)} A ${r - 0.5} ${r - 0.5} 0 ${large} 1 ${x} ${y} Z`;
    return <Path d={d} fill={color} />;
  })();

  return (
    <Svg width={size} height={size} viewBox="0 0 28 28">
      <Circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke={color}
        strokeOpacity={0.35}
        strokeWidth={1.5}
      />
      {wedge}
    </Svg>
  );
};

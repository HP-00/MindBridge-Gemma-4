import React from 'react';
import { View, Text, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { colors, fonts, lineHeights, weights } from '../../theme';

// Two-line bilingual stack (Devanagari above, Latin below) OR inline
// row depending on `inline` prop. Devanagari at equal-or-greater
// hierarchy weight per design-system/SKILL.md.
//
// Reusable across every screen that bears bilingual content (which is
// most of them). Consumers provide both strings + optional sizes;
// per-script line-height applied automatically.

interface BilingualLabelProps {
  deva: string;
  latn: string;
  devaSize?: number;
  latnSize?: number;
  devaWeight?: '400' | '500' | '600' | '700';
  latnWeight?: '400' | '500' | '600' | '700';
  devaColor?: string;
  latnColor?: string;
  inline?: boolean; // Side-by-side instead of stacked
  align?: 'left' | 'center' | 'right';
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<TextStyle>;
}

export const BilingualLabel = ({
  deva,
  latn,
  devaSize = 17,
  latnSize = 13,
  devaWeight = weights.semi,
  latnWeight = weights.med,
  devaColor = colors.ink[900],
  latnColor = colors.ink[500],
  inline = false,
  align = 'left',
  testID,
  accessibilityLabel,
}: BilingualLabelProps) => (
  <View
    style={[
      inline ? styles.inline : styles.stack,
      align === 'center' && { alignItems: 'center' },
      align === 'right' && { alignItems: 'flex-end' },
    ]}
    testID={testID}
    accessibilityLabel={accessibilityLabel ?? `${deva} (${latn})`}
  >
    <Text
      style={{
        fontFamily: fonts.deva,
        fontWeight: devaWeight,
        fontSize: devaSize,
        lineHeight: devaSize * lineHeights.deva,
        color: devaColor,
        textAlign: align,
      }}
    >
      {deva}
    </Text>
    <Text
      style={{
        fontFamily: fonts.latn,
        fontWeight: latnWeight,
        fontSize: latnSize,
        lineHeight: latnSize * lineHeights.latn,
        color: latnColor,
        textAlign: align,
        marginLeft: inline ? 6 : 0,
        marginTop: inline ? 0 : 2,
      }}
    >
      {latn}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  stack: { flexDirection: 'column', gap: 2 },
  inline: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
});

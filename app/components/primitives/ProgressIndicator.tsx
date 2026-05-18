import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, fonts, sizes, weights, spacing } from '../../theme';

// Bilingual mono breadcrumb for screening item progression.
// Pattern from prototype 01 ScreeningItem.jsx lines 462-475:
//   "PHQ-9 · ITEM 4 OF 9"
//   "प्रश्न 4, 9 में से"

interface ProgressIndicatorProps {
  scale: 'PHQ-9' | 'GAD-7';
  current: number; // 1-indexed
  total: number;
  testID?: string;
}

export const ProgressIndicator = ({
  scale,
  current,
  total,
  testID,
}: ProgressIndicatorProps) => (
  <View
    style={styles.container}
    testID={testID ?? `progress-${scale.toLowerCase()}-${current}`}
    accessibilityLabel={`${scale}, item ${current} of ${total}`}
  >
    <Text style={styles.mono}>
      <Text>{scale} · </Text>
      <Text style={styles.monoEmphasis}>
        ITEM {current} OF {total}
      </Text>
    </Text>
    <Text style={styles.deva}>
      प्रश्न {current}, {total} में से
    </Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    paddingVertical: 4,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    gap: 2,
  },
  mono: {
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    fontWeight: weights.reg,
    color: colors.ink[500],
    letterSpacing: 0.7,
  },
  monoEmphasis: {
    color: colors.ink[900],
    fontWeight: weights.med,
  },
  deva: {
    fontFamily: fonts.deva,
    fontSize: 12,
    fontWeight: weights.med,
    color: colors.ink[500],
  },
});

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, fonts, sizes, lineHeights, weights, spacing } from '../../theme';

// Always-visible bilingual footer per the brand non-negotiable in
// design-system/SKILL.md. Devanagari + Latin equal-or-greater hierarchy;
// 13pt floor. Absent ONLY on Item9Blocker (per spec — that screen has
// no footer scaffolding) and on iOS system chrome (PDF preview, share
// sheet — out of scope here).
export const ScreeningFooter = () => (
  <View
    style={styles.container}
    testID="screening-footer"
    accessibilityLabel="Screening support, not a diagnosis"
  >
    <Text style={styles.deva}>स्क्रीनिंग सहायक — निदान नहीं</Text>
    <Text style={styles.latn}>Screening support — not a diagnosis</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.surface.line,
    backgroundColor: colors.surface.bg,
    alignItems: 'center',
    gap: 2,
  },
  deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.med,
    fontSize: sizes.caption,
    lineHeight: sizes.caption * lineHeights.deva,
    color: colors.ink[700],
    textAlign: 'center',
  },
  latn: {
    fontFamily: fonts.latn,
    fontWeight: weights.reg,
    fontSize: sizes.caption,
    lineHeight: sizes.caption * lineHeights.latn,
    color: colors.ink[500],
    textAlign: 'center',
  },
});

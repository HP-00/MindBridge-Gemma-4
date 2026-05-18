import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, fonts, weights, lineHeights, radii } from '../../theme';

// Compliance disclaimer card for Splash + EthicsAck.
// Calm secondary register (surface.recessed bg + lineStrong border) —
// NOT alarm-red. Alarm-red is reserved for Item-9 safety.
//
// Two stacked bilingual lines separated by a hairline:
//   1. Demo / not-approved-for-clinical-use
//   2. AI-generated output
//
// Insertion: between body content and ScreeningFooter on Splash;
// between bullets and ScreeningFooter on EthicsAck.

export const DemoDisclaimerBanner = () => (
  <View style={styles.card} testID="demo-disclaimer-banner">
    <Text style={styles.headDeva}>डेमो ऐप — चिकित्सीय उपयोग के लिए अनुमोदित नहीं</Text>
    <Text style={styles.headLatn}>Demo app — not approved for clinical use</Text>
    <View style={styles.divider} />
    <Text style={styles.subDeva}>AI-निर्मित परिणाम</Text>
    <Text style={styles.subLatn}>AI-generated output</Text>
  </View>
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface.recessed,
    borderWidth: 1,
    borderColor: colors.surface.lineStrong,
    borderRadius: radii.md,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginHorizontal: 22,
    marginVertical: 8,
    gap: 4,
  },
  headDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 13,
    lineHeight: 13 * lineHeights.deva,
    color: colors.ink[900],
    textAlign: 'center',
  },
  headLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 12,
    lineHeight: 12 * lineHeights.latn,
    color: colors.ink[700],
    textAlign: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface.line,
    marginVertical: 4,
  },
  subDeva: {
    fontFamily: fonts.deva,
    fontSize: 12,
    lineHeight: 12 * lineHeights.deva,
    color: colors.ink[700],
    textAlign: 'center',
  },
  subLatn: {
    fontFamily: fonts.latn,
    fontSize: 11,
    lineHeight: 11 * lineHeights.latn,
    color: colors.ink[500],
    textAlign: 'center',
  },
});

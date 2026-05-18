import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, fonts, weights, radii, lineHeights } from '../../theme';

// Day 5 — score-elision banner.
//
// Renders when the LM emitted a tool call but omitted the `score` integer
// field (typically narrating the score in rationale prose instead).
// Phase 0 measured 4/26 = 15% on base E2B; this is a pre-validated
// Week 3 fine-tune target per Phase 0 evidence.
//
// Surfaces the bug class HONESTLY — does not paper over with regex
// score-extraction or auto-retry. Frequency stays measurable for Week 3
// before/after diff. UX prompts ASHA to commit the score manually via
// the Likert row (rendered just below this banner).
//
// Visual register: same soft teal-50 family as AdaptiveFollowupBanner
// (per prototype 09 State D pattern). Different content; same chrome.

interface ScoreElisionBannerProps {
  testID?: string;
}

export const ScoreElisionBanner = ({
  testID = 'score-elision-banner',
}: ScoreElisionBannerProps) => {
  return (
    <View style={styles.banner} testID={testID} accessibilityRole="alert">
      <View style={styles.iconCircle}>
        <Text style={styles.iconChar}>↓</Text>
      </View>
      <View style={styles.textBlock}>
        <Text style={styles.eyebrow}>
          MODEL DIDN'T SCORE · मॉडल ने स्कोर नहीं दिया
        </Text>
        <Text style={styles.bodyDeva}>
          तर्क उपलब्ध है — कृपया नीचे से Likert चुनें
        </Text>
        <Text style={styles.bodyLatn}>
          Rationale available in why-drawer; score field omitted. Please
          choose a Likert below.
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.teal[50],
    borderWidth: 1.5,
    borderColor: colors.teal[200],
    borderRadius: radii.md,
    padding: 12,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  iconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary.base,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconChar: {
    color: '#fff',
    fontFamily: fonts.latn,
    fontSize: 14,
    fontWeight: weights.bold,
    lineHeight: 16,
  },
  textBlock: { flex: 1, gap: 3 },
  eyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[700],
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  bodyDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.med,
    fontSize: 13,
    lineHeight: 13 * lineHeights.deva,
    color: colors.ink[900],
  },
  bodyLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    lineHeight: 12 * lineHeights.latn,
    color: colors.ink[700],
  },
});

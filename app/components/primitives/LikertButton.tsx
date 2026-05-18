import React from 'react';
import { Pressable, View, Text, StyleSheet } from 'react-native';
import { colors, fonts, sizes, weights, radii, spacing, lineHeights } from '../../theme';
import { ArcPicto } from './ArcPicto';

// Single Likert option button. Renders ArcPicto + bilingual anchor
// (Devanagari prominent, Latin caption, mono value). Compose 4 of
// these in a 4-up grid for a Likert row, OR vertically for the
// system's ItemScreen pattern (see app/screens/ScreeningItem.tsx).
//
// Hindi anchor placeholders match Kochhar 2007 Hindi PHQ-9 validation
// (data/references/phq9-hindi-english.md). Father review post-Day-7
// locks final canonical wording.

export const LIKERT_ANCHORS = [
  { value: 0, deva: 'बिल्कुल नहीं', latn: 'Not at all' },
  { value: 1, deva: 'कई दिन', latn: 'Several days' },
  { value: 2, deva: 'आधे से ज़्यादा दिन', latn: 'More than half' },
  { value: 3, deva: 'लगभग हर दिन', latn: 'Nearly every day' },
] as const;

export type LikertValue = 0 | 1 | 2 | 3;

interface LikertButtonProps {
  value: LikertValue;
  label: { deva: string; latn: string };
  selected?: boolean;
  /**
   * Day 5: model-suggested Likert highlight. When true (and !selected),
   * adds a dashed teal border + "मॉडल · MODEL" eyebrow caption at top.
   * Visual cue that the LM proposed this score, but ASHA hasn't
   * committed yet. Suppressed when score is elided or low-confidence
   * (per Block 3 design — don't anchor ASHA to a guess we don't trust).
   */
  suggested?: boolean;
  onPress?: () => void;
}

export const LikertButton = ({
  value,
  label,
  selected = false,
  suggested = false,
  onPress,
}: LikertButtonProps) => {
  // Selected (committed) takes visual priority over suggested (advisory)
  const showSuggested = suggested && !selected;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.container,
        showSuggested && styles.suggested,
        selected && styles.selected,
      ]}
      testID={`likert-button-${value}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={
        showSuggested
          ? `Likert ${value}: ${label.deva}, ${label.latn}. Model suggests this score.`
          : `Likert ${value}: ${label.deva}, ${label.latn}`
      }
    >
      {showSuggested ? (
        <Text style={styles.suggestedEyebrow} testID={`likert-suggested-${value}`}>
          मॉडल · MODEL
        </Text>
      ) : null}
      <ArcPicto value={value} color={colors.primary.base} />
      <Text style={styles.deva} numberOfLines={2}>
        {label.deva}
      </Text>
      <Text style={styles.latn} numberOfLines={2}>
        {label.latn}
      </Text>
      <Text style={styles.value}>{value}</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.sm + 2,
    minHeight: 96,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  // Day 5 — model suggestion (advisory only, not committed)
  suggested: {
    backgroundColor: colors.teal[50],
    borderColor: colors.teal[400],
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
  // User-committed selection (overrides suggested)
  selected: {
    backgroundColor: colors.teal[100],
    borderColor: colors.primary.base,
    borderWidth: 1.5,
    borderStyle: 'solid',
  },
  suggestedEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 8.5,
    color: colors.teal[600],
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 13,
    lineHeight: 13 * lineHeights.deva,
    color: colors.ink[900],
    textAlign: 'center',
  },
  latn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 10.5,
    lineHeight: 10.5 * lineHeights.latn,
    color: colors.ink[500],
    textAlign: 'center',
    marginTop: 'auto',
  },
  value: {
    fontFamily: fonts.mono,
    fontSize: 9.5,
    color: colors.ink[400],
    letterSpacing: 0.5,
  },
});

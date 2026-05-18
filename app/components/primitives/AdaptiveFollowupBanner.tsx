import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { colors, fonts, weights, radii, lineHeights } from '../../theme';

// Day 6 M4 — LIVE adaptive-followup banner (was Day 5 stub).
//
// Renders when the LM emits low confidence (bucket 0.6) on the current
// item. Implements prototype 08's clarifying-question UX as a 2-LM-call
// + static-question flow (plan §M4 Option B locked 2026-05-11):
//
//   1. First LM call returns low confidence (this banner appears)
//   2. ASHA reads the static clarifying question aloud to the patient
//   3. ASHA taps Re-record; patient gives a more detailed response
//   4. Second LM call scores the new audio (replaces prior LMScored in
//      lmHistory[scale-itemIndex])
//   5. Banner suppressed for the rest of this screen instance — max 1
//      cycle per visit (back-navigation creates a fresh instance which
//      can re-trigger if confidence remains low)
//
// Static-question choice (vs LLM-generated): the prompt probes both
// FREQUENCY and DURATION — the two dimensions every PHQ-9/GAD-7 Likert
// anchor encodes. One generic question works for any item. Father review
// at A.7 closeout for naturalness check.
//
// Visual register: light teal-50 background + 1.5px deep teal border
// per prototype 09 light-teal pattern (NOT alarm-red — communicates
// "model is being thorough", not "system error").

const CLARIFYING_QUESTION_DEVA =
  'क्या आप अपने जवाब में थोड़ा और बता सकते हैं? कितनी बार और कब तक यह महसूस होता है?';
const CLARIFYING_QUESTION_LATN =
  'Could you say a bit more about your answer? How often and for how long do you feel this?';

interface AdaptiveFollowupBannerProps {
  onReRecord?: () => void;
  onSkip?: () => void;
  /** Hide CTAs when audio mode is likert-only (mic unavailable). */
  voiceAvailable?: boolean;
  testID?: string;
}

export const AdaptiveFollowupBanner = ({
  onReRecord,
  onSkip,
  voiceAvailable = true,
  testID = 'adaptive-followup-banner',
}: AdaptiveFollowupBannerProps) => {
  return (
    <View style={styles.banner} testID={testID} accessibilityRole="alert">
      <View style={styles.headerRow}>
        <View style={styles.iconCircle}>
          <Text style={styles.iconChar}>?</Text>
        </View>
        <View style={styles.headerTextBlock}>
          <Text style={styles.eyebrow}>
            MODEL NEEDS MORE INFO · मॉडल को और जानकारी चाहिए
          </Text>
          <Text style={styles.bodyLatn}>
            Low-confidence score. Read the clarifying question to the patient,
            then re-record their fuller response.
          </Text>
        </View>
      </View>

      <View style={styles.questionCard}>
        <Text style={styles.questionEyebrow}>
          CLARIFYING QUESTION · स्पष्ट करने वाला प्रश्न
        </Text>
        <Text style={styles.questionDeva}>{CLARIFYING_QUESTION_DEVA}</Text>
        <Text style={styles.questionLatn}>{CLARIFYING_QUESTION_LATN}</Text>
      </View>

      <View style={styles.buttonRow}>
        {voiceAvailable && onReRecord ? (
          <Pressable
            onPress={onReRecord}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
            ]}
            testID="adaptive-followup-rerecord"
            accessibilityRole="button"
            accessibilityLabel="Re-record patient response. पुनः रिकॉर्ड करें"
          >
            <Text style={styles.primaryButtonDeva}>पुनः रिकॉर्ड करें</Text>
            <Text style={styles.primaryButtonLatn}>· Re-record</Text>
          </Pressable>
        ) : null}
        {onSkip ? (
          <Pressable
            onPress={onSkip}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.secondaryButtonPressed,
            ]}
            testID="adaptive-followup-skip"
            accessibilityRole="button"
            accessibilityLabel="Skip and choose Likert manually. Likert से निर्णय लूँगा"
          >
            <Text style={styles.secondaryButtonDeva}>छोड़ें</Text>
            <Text style={styles.secondaryButtonLatn}>· I'll decide with Likert</Text>
          </Pressable>
        ) : null}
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
    gap: 10,
  },
  headerRow: {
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
  headerTextBlock: { flex: 1, gap: 3 },
  eyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[700],
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  bodyLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    lineHeight: 12 * lineHeights.latn,
    color: colors.ink[700],
  },
  questionCard: {
    backgroundColor: colors.surface.surface,
    borderRadius: radii.sm,
    padding: 10,
    gap: 4,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary.base,
  },
  questionEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 9.5,
    color: colors.ink[500],
    letterSpacing: 0.7,
  },
  questionDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 14,
    lineHeight: 14 * lineHeights.deva,
    color: colors.ink[900],
  },
  questionLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    lineHeight: 12 * lineHeights.latn,
    color: colors.ink[500],
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  primaryButton: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.primary.base,
    borderRadius: radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 4,
  },
  primaryButtonPressed: {
    backgroundColor: colors.primary.pressed,
  },
  primaryButtonDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 13,
    color: '#fff',
  },
  primaryButtonLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 12,
    color: '#fff',
  },
  secondaryButton: {
    flex: 1,
    minHeight: 44,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.primary.base,
    borderRadius: radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 4,
  },
  secondaryButtonPressed: {
    backgroundColor: colors.teal[100],
  },
  secondaryButtonDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 13,
    color: colors.primary.base,
  },
  secondaryButtonLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 12,
    color: colors.primary.base,
  },
});

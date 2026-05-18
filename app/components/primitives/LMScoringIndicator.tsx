import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import { colors, fonts, weights, radii, shadows } from '../../theme';

// Day 5 — calm pulse pill shown in why-pill area while LM is scoring.
// Bilingual "स्कोरिंग · scoring..." caption with a single pulsing dot
// (lighter than VoiceInputButton's 3-ring pulse — this is a passive
// status indicator, not an interactive element).
//
// Uses RN core Animated API (JS-thread). Reduce-motion aware.

const PULSE_DURATION = 1600;

interface LMScoringIndicatorProps {
  /** Optional override caption shown below the pulsing pill. */
  caption?: string;
  testID?: string;
}

export const LMScoringIndicator = ({
  caption,
  testID = 'lm-scoring-indicator',
}: LMScoringIndicatorProps) => {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (cancelled || reduced) return;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, {
            toValue: 1,
            duration: PULSE_DURATION / 2,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0.4,
            duration: PULSE_DURATION / 2,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
    };
  }, [opacity]);

  return (
    <View
      style={styles.wrap}
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={
        caption ?? 'Model scoring this response. मॉडल स्कोर कर रहा है'
      }
    >
      <View style={styles.pill}>
        <Animated.View style={[styles.dot, { opacity }]} />
        <Text style={styles.deva}>स्कोरिंग</Text>
        <Text style={styles.latn}>· scoring…</Text>
      </View>
      {caption ? <Text style={styles.captionText}>{caption}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 4,
  },
  pill: {
    minHeight: 40,
    paddingHorizontal: 14,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    ...shadows.s1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary.base,
  },
  deva: {
    fontFamily: fonts.deva,
    fontSize: 13,
    fontWeight: weights.semi,
    color: colors.ink[900],
  },
  latn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    fontWeight: weights.med,
    color: colors.ink[500],
  },
  captionText: {
    fontFamily: fonts.latn,
    fontSize: 11,
    color: colors.ink[500],
  },
});

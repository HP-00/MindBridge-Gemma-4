import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, AccessibilityInfo, Easing } from 'react-native';
import { colors, fonts, sizes, weights, spacing } from '../../theme';

// On-device status bar — proof-of-on-device moment. Always visible
// during inference; the literal numeric values come from
// Phase 1 validation (E2B INT8-apple, 6-run mean on
// iPhone 14 Pro Max: TTFT 1928ms, decode 9.35 tok/s, peak RAM 485MB).
//
// Day 2 ports STATIC literals; Day 5 will wire live values from
// CactusLM telemetry callbacks. The pulsing dot is decorative —
// communicates "live" without requiring real telemetry hooks yet.
//
// Uses RN core Animated API (JS-thread). Reanimated v4 + Worklets v0.8
// hit a native-init regression on RN 0.85.1 (peer-dep was 0.81-0.85).
// JS-thread is fine here — pulse runs continuously but is decorative;
// any frame drop under Cactus inference load won't be perceptible.

const TELEMETRY_TEXT = 'E2B · TTFT 1.9S · 9.4 TOK/S · RAM 485 MB · ON-DEVICE';

export const StatusTelemetry = () => {
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (cancelled || reduced) return;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, {
            toValue: 0.35,
            duration: 600,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 1,
            duration: 600,
            easing: Easing.inOut(Easing.ease),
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
      style={styles.container}
      testID="status-telemetry"
      accessibilityLabel="On-device status: E2B, TTFT 1.9 seconds, 9.4 tokens per second, 485 megabytes RAM"
    >
      <Animated.View style={[styles.dot, { opacity }]} />
      <Text style={styles.label} numberOfLines={1}>
        {TELEMETRY_TEXT}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.status.bg,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.status.dot,
    shadowColor: colors.status.dot,
    shadowOpacity: 0.6,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  label: {
    flex: 1,
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    fontWeight: weights.reg,
    color: colors.status.fg,
    letterSpacing: 0.5,
  },
});

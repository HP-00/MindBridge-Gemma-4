import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { colors, fonts, weights } from '../../theme';
import { DEMO_BANNER_HEIGHT } from '../../lib/demoModeConstants';

// Day 7 — sticky top banner shown during Demo Mode playback. Replaces
// StatusTelemetry in the same top real-estate (telemetry is hidden in
// demo per plan Batch 3). Width: full. Background: deep-teal (#0f4c5c)
// matching --teal-700 design-system primary. Text: mono uppercase
// 11pt, slightly tracked letter-spacing.
//
// Layout:
//   [ ◉ DEMO MODE · AUTO-ADVANCING · डेमो · 7s ............. × STOP ]
//
// The dot + label sit left-aligned; countdown next to label;
// × STOP is right-aligned with confirmation Alert on tap (handler is
// passed in by DemoModeRunner — keeps the primitive presentation-only).
//
// Z-indexed above the screen body but below any modal blocker (so it's
// visible during all phases EXCEPT Item9Blocker, where the alarm-red
// 8pt band sits on top of it per the design spec).

export interface DemoModeBannerProps {
  /** Seconds remaining until next auto-advance — shown after "AUTO-ADVANCING · डेमो · ". */
  countdownSeconds: number;
  /** Tap handler for × STOP chip. Caller is responsible for confirmation Alert. */
  onStop: () => void;
}

export const DemoModeBanner = ({
  countdownSeconds,
  onStop,
}: DemoModeBannerProps) => {
  // Clamp non-negative so countdown doesn't render "-1s" during edge cases.
  const display = Math.max(0, Math.floor(countdownSeconds));
  return (
    <View style={styles.bar} testID="demo-mode-banner">
      <View style={styles.dot} />
      <Text style={styles.label} numberOfLines={1} ellipsizeMode="tail">
        DEMO MODE · AUTO-ADVANCING · डेमो · {display}s
      </Text>
      <Pressable
        onPress={onStop}
        style={styles.stopChip}
        hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
        testID="demo-stop-button"
        accessibilityRole="button"
        accessibilityLabel="Stop demo and return to download"
      >
        <Text style={styles.stopText}>× STOP</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    height: DEMO_BANNER_HEIGHT,
    backgroundColor: colors.primary.base, // #0f4c5c teal-700
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.status.dot, // soft teal indicator
  },
  label: {
    flex: 1,
    fontFamily: fonts.mono,
    fontSize: 11,
    fontWeight: weights.med,
    color: '#f7f3ec', // bg color used as fg-on-teal per theme.primary.onDark
    letterSpacing: 0.7,
  },
  stopChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(247,243,236,0.4)',
  },
  stopText: {
    fontFamily: fonts.mono,
    fontSize: 10,
    fontWeight: weights.semi,
    color: '#f7f3ec',
    letterSpacing: 0.9,
  },
});

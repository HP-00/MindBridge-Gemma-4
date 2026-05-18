import React, { useEffect, useRef } from 'react';
import {
  Pressable,
  View,
  StyleSheet,
  Animated,
  AccessibilityInfo,
  Easing,
} from 'react-native';
import Svg, { Rect, Path, Line } from 'react-native-svg';
import { colors, shadows } from '../../theme';

// 96pt central voice-input button with calm 3-ring pulse animation
// during recording. Direct port of prototype 01 MicBlock (lines 158-202).
//
// Uses RN core Animated API (JS-thread). Reanimated path was attempted
// but Worklets v0.8.3 has a native-init regression on RN 0.85.1.
// Day 5+ may revisit if Cactus inference contention causes visible
// stutter on the continuous pulse.

interface VoiceInputButtonProps {
  recording: boolean;
  onPress?: () => void;
  testID?: string;
}

const PULSE_DURATION = 2400;
const RING_STAGGER = 800;

export const VoiceInputButton = ({
  recording,
  onPress,
  testID = 'voice-input-button',
}: VoiceInputButtonProps) => {
  return (
    <View style={styles.container}>
      {recording && (
        <View style={styles.ringStack} pointerEvents="none">
          <PulseRing delay={0} />
          <PulseRing delay={RING_STAGGER} />
          <PulseRing delay={RING_STAGGER * 2} />
        </View>
      )}
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
        accessibilityState={{ busy: recording }}
        style={styles.button}
      >
        {recording ? (
          <Svg width={28} height={28} viewBox="0 0 24 24">
            <Rect x="6" y="6" width="12" height="12" rx="2" fill="#fff" />
          </Svg>
        ) : (
          <Svg width={40} height={40} viewBox="0 0 24 24" fill="none">
            <Rect x="9" y="3" width="6" height="12" rx="3" fill="#fff" />
            <Path
              d="M5 11a7 7 0 0 0 14 0"
              stroke="#fff"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Line
              x1="12"
              y1="18"
              x2="12"
              y2="22"
              stroke="#fff"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </Svg>
        )}
      </Pressable>
    </View>
  );
};

interface PulseRingProps {
  delay: number;
}

const PulseRing = ({ delay }: PulseRingProps) => {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (cancelled || reduced) return;
      const loop = Animated.loop(
        Animated.timing(progress, {
          toValue: 1,
          duration: PULSE_DURATION,
          delay,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      );
      loop.start();
    });
    return () => {
      cancelled = true;
    };
  }, [delay, progress]);

  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] });
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });

  return <Animated.View style={[styles.ring, { transform: [{ scale }], opacity }]} />;
};

const styles = StyleSheet.create({
  container: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringStack: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(15,76,92,0.16)',
  },
  button: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.primary.base,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.s2,
  },
});

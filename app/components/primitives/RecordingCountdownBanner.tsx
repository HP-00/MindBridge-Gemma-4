import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, fonts, weights, radii } from '../../theme';

// 30s-cap countdown banner — port of cd-prototypes/09-audio-error-states
// State C (lines 261-277). Surfaces when useAudioCapture.countdownActive
// is true (elapsed >= 25s and < 30s). Designed to be friendly, NOT
// alarming: deep teal (NOT alarm-red) border + clock-face icon + arc-fill
// progress visualization. Communicates "heads up, time is running short"
// rather than "error."
//
// Layout: pill-shaped banner, intended to render between the
// ProgressIndicator and the question card so it doesn't obscure the
// recording mic + listening pill below.
//
// Bilingual + mono uppercase per the canonical "telemetry-style alert"
// register: "{N} SECONDS LEFT · {N} सेकंड बाकी".

interface RecordingCountdownBannerProps {
  /** Seconds remaining before auto-stop. Pass `max - elapsed`. */
  remainingSec: number;
  /** Total cap (typically AUDIO_MAX_DURATION_SEC = 30). */
  totalSec: number;
}

export const RecordingCountdownBanner = ({
  remainingSec,
  totalSec,
}: RecordingCountdownBannerProps) => {
  const elapsed = Math.max(0, totalSec - remainingSec);
  const frac = totalSec > 0 ? Math.min(elapsed / totalSec, 1) : 0;
  // Arc-fill geometry: 18×18 SVG with circle radius 7 centered at (9,9).
  // Sweep angle = frac × 2π. Path goes from (cx, cy-r) (12 o'clock)
  // around clockwise to the current angle, then closes to center.
  const r = 7;
  const cx = 9;
  const cy = 9;
  const angle = frac * 2 * Math.PI;
  const x = cx + r * Math.sin(angle);
  const y = cy - r * Math.cos(angle);
  const largeArc = frac > 0.5 ? 1 : 0;
  const arcPath = `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${largeArc} 1 ${x} ${y} Z`;

  return (
    <View
      style={styles.banner}
      testID="recording-countdown-banner"
      accessibilityRole="alert"
      accessibilityLabel={`${remainingSec} seconds left before recording stops automatically. ${remainingSec} सेकंड बाकी`}
    >
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
        <Circle
          cx={12}
          cy={12}
          r={9}
          stroke={colors.primary.base}
          strokeWidth={2}
        />
        <Path
          d="M12 7v5l3 2"
          stroke={colors.primary.base}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <Text style={styles.label}>
        <Text style={styles.labelLatn}>{remainingSec} SECONDS LEFT · </Text>
        <Text style={styles.labelDeva}>{remainingSec} सेकंड बाकी</Text>
      </Text>
      <Svg width={18} height={18} viewBox="0 0 18 18" fill="none">
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          stroke={colors.surface.line}
          strokeWidth={1.5}
          fill="none"
        />
        <Path d={arcPath} fill={colors.primary.base} />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    alignSelf: 'center',
    backgroundColor: colors.surface.surface,
    borderWidth: 1.5,
    borderColor: colors.primary.base,
    borderRadius: radii.pill,
    paddingVertical: 8,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  label: {
    fontSize: 11,
    color: colors.ink[900],
    letterSpacing: 0.7,
    fontWeight: weights.semi,
  },
  labelLatn: {
    fontFamily: fonts.mono,
    textTransform: 'uppercase',
  },
  labelDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    letterSpacing: 0,
  },
});

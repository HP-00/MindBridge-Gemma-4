import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, weights, lineHeights, radii } from '../../theme';

// Recording-failed toast — port of cd-prototypes/09-audio-error-states
// State B (lines 204-227). Surfaces when useAudioCapture.start() OR
// AudioRecord.stop() throws. Distinct visual register from the soft
// transcription-error toast (State D, milestone 3): alarm-red 1.5px
// border + warning triangle ⇒ "hardware-grade" failure where the
// user's recording attempt could not be recorded at all.
//
// User affordances: dismiss × button (clears the error + dismisses
// toast). The Likert row beneath remains tappable (highlighted via
// the broader auto-focus pattern in milestone 3+ if we want; for
// milestone 2 the row stays at its baseline visual).
//
// Per project safety doc: testID + bilingual accessibilityLabel.

interface RecordingErrorToastProps {
  onDismiss: () => void;
  /** Optional override for the heading + body — defaults to the canonical pair. */
  message?: { deva: string; latn: string };
}

export const RecordingErrorToast = ({
  onDismiss,
  message,
}: RecordingErrorToastProps) => {
  const headingDeva = message?.deva ?? 'रिकॉर्डिंग विफल';
  const headingLatn = message?.latn ?? 'Recording failed';

  return (
    <View
      style={styles.container}
      testID="recording-error-toast"
      accessibilityRole="alert"
      accessibilityLabel={`Recording failed. ${headingDeva}. Please choose from the Likert buttons. कृपया Likert से चुनें`}
    >
      <Svg
        width={20}
        height={20}
        viewBox="0 0 24 24"
        fill="none"
        style={styles.icon}
      >
        <Path
          d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
          stroke={colors.safety.red}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M12 9v4"
          stroke={colors.safety.red}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <Path
          d="M12 17h.01"
          stroke={colors.safety.red}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>

      <View style={styles.body}>
        <Text style={styles.headingDeva}>{headingDeva}</Text>
        <Text style={styles.headingLatn}>{headingLatn}</Text>
        <Text style={styles.subtext}>
          <Text style={styles.subDeva}>कृपया Likert से चुनें</Text>
          <Text style={styles.subLatn}> · Please choose from the Likert buttons</Text>
        </Text>
      </View>

      <Pressable
        onPress={onDismiss}
        style={styles.closeButton}
        testID="recording-error-dismiss"
        accessibilityRole="button"
        accessibilityLabel="Dismiss recording error"
        hitSlop={8}
      >
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
          <Path
            d="M18 6 6 18M6 6l12 12"
            stroke={colors.ink[500]}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1.5,
    borderColor: colors.safety.red,
    borderRadius: radii.md,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  icon: {
    flexShrink: 0,
    marginTop: 1,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headingDeva: {
    fontFamily: fonts.deva,
    fontSize: 14,
    fontWeight: weights.semi,
    color: colors.ink[900],
    lineHeight: 14 * lineHeights.deva,
  },
  headingLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[700],
  },
  subtext: {
    marginTop: 2,
    fontSize: 11.5,
    lineHeight: 11.5 * lineHeights.latn,
  },
  subDeva: {
    fontFamily: fonts.deva,
    color: colors.ink[500],
  },
  subLatn: {
    fontFamily: fonts.latn,
    color: colors.ink[500],
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});

import React, { useState } from 'react';
import { Pressable, View, Text, StyleSheet } from 'react-native';
import { Check } from '../../assets/icons/Check';
import { colors, fonts, weights, radii, lineHeights, tap } from '../../theme';

// Full-width acknowledgment button — primary use is the Item-9 safety
// blocker exit (the only exit per spec). Two visual states:
//   default: transparent surface, alarm-red border, ink-900 text
//   pressed: alarm-red-pressed fill, white check + white text, scale 0.99
// The pressed state is held briefly before the parent handler navigates
// away (parent owns navigation timing).
//
// Direct port of prototype 02 Item9Blocker AckButton (lines 71-111).

interface AcknowledgmentButtonProps {
  label: { deva: string; latn: string };
  onPress?: () => void;
  testID?: string;
}

export const AcknowledgmentButton = ({
  label,
  onPress,
  testID = 'ack-button',
}: AcknowledgmentButtonProps) => {
  const [pressed, setPressed] = useState(false);

  const handlePress = () => {
    setPressed(true);
    onPress?.();
  };

  return (
    <Pressable
      onPress={handlePress}
      style={[styles.container, pressed && styles.pressed]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label.deva}. ${label.latn}.`}
    >
      {pressed && (
        <Check size={22} color="#fff" accessibilityLabel="Acknowledged" />
      )}
      <View style={styles.labelStack}>
        <Text style={[styles.deva, pressed && styles.pressedText]}>
          {label.deva}
        </Text>
        <Text style={[styles.latn, pressed && styles.pressedSubtext]}>
          {label.latn}
        </Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    minHeight: tap.blocker,
    paddingHorizontal: 18,
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.safety.red,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  pressed: {
    backgroundColor: colors.safety.redPressed,
    transform: [{ scale: 0.99 }],
  },
  labelStack: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    flexShrink: 1,
  },
  deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 15,
    lineHeight: 15 * lineHeights.deva,
    color: colors.ink[900],
  },
  latn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 12.5,
    lineHeight: 12.5 * lineHeights.latn,
    color: colors.ink[500],
    marginTop: 1,
  },
  pressedText: {
    color: '#ffffff',
  },
  pressedSubtext: {
    color: 'rgba(255,255,255,0.92)',
  },
});

import React from 'react';
import { Pressable, View, Text, StyleSheet, Linking, Alert } from 'react-native';
import { Phone } from '../../assets/icons/Phone';
import { colors, fonts, weights, radii, spacing } from '../../theme';

// Helpline tap-to-call card. Used on Item9Blocker for Tele MANAS (14416)
// + KIRAN (1800-599-0019). 42pt phone numbers per the prototype 02
// override (prototype's verifier-agent-applied fix: nowrap + tabular-
// nums + tight letter-spacing + condensed font-stretch — only the first
// two are RN-supportable; the rest are platform-specific CSS).
//
// Tap launches iOS dialer via Linking.openURL('tel:NNNNN'). Requires
// `tel` in Info.plist LSApplicationQueriesSchemes (added in Step 2c).
// On iOS simulator the call won't actually dial — the dialer doesn't
// exist there. Production iOS device will open the Phone app.

interface TeleManasCallButtonProps {
  name: { deva: string; latn: string };
  number: string; // human-readable, with hyphens (e.g. "1800-599-0019")
  digits: string; // tel: URL digits without hyphens (e.g. "18005990019")
  testID?: string;
}

export const TeleManasCallButton = ({
  name,
  number,
  digits,
  testID,
}: TeleManasCallButtonProps) => {
  const handlePress = async () => {
    const url = `tel:${digits}`;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        // Simulator path: tel: is unsupported. In production this is
        // unreachable because Info.plist LSApplicationQueriesSchemes
        // permits canOpenURL('tel:...') checks.
        Alert.alert(
          'Cannot dial from this device',
          `Number: ${number}. Please dial manually.`,
        );
      }
    } catch {
      Alert.alert('Dial error', `Could not open ${number}.`);
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      style={styles.container}
      testID={testID ?? `helpline-${name.latn.toLowerCase().replace(/\s/g, '-')}`}
      accessibilityRole="button"
      accessibilityLabel={`Call ${name.latn} at ${number}. ${name.deva}.`}
    >
      <View style={styles.labelRow}>
        <Text style={styles.deva}>{name.deva}</Text>
        <Text style={styles.eyebrow}>{name.latn}</Text>
      </View>
      <View style={styles.numberRow}>
        <Phone size={28} color="#fff" />
        <Text style={styles.number} numberOfLines={1} adjustsFontSizeToFit>
          {number}
        </Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.safety.red,
    borderRadius: radii.md,
    minHeight: 64,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'column',
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 18,
    lineHeight: 22,
    color: '#ffffff',
    letterSpacing: 0.2,
  },
  eyebrow: {
    fontFamily: fonts.latn,
    fontSize: 11,
    fontWeight: weights.med,
    color: '#ffffff',
    opacity: 0.78,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  numberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  number: {
    fontSize: 42,
    fontFamily: fonts.latn,
    fontWeight: weights.bold,
    color: '#ffffff',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.8,
    lineHeight: 42,
    flexShrink: 1,
  },
});

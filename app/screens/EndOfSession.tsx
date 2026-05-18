import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreeningFooter } from '../components/primitives';
import { Check } from '../assets/icons/Check';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, tap } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { useSessionDispatch } from '../state/session/SessionContext';

// Calm post-referral confirmation. Hairline circle + teal check (NOT
// celebratory). Direct port of prototype 05 EndOfSessionScreen.
//
// Per Q11 (2026-05-08, refined): Both buttons dispatch
// RESET_SESSION + nav to Splash via popToTop (clears the back stack).
// 30s idle auto-reset DROPPED — user-driven explicit reset only.
// Single-session lifecycle is enforced here at the terminal screen.

const SHARED = [
  { l: 'Referral PDF', d: 'रेफरल PDF' },
  { l: 'Tele MANAS 14416', d: 'टेली मानस 14416' },
  { l: 'Nearest CHC', d: 'निकटतम स्वास्थ्य केंद्र' },
];

export const EndOfSession = () => {
  const navigation = useNavigation();
  const dispatch = useSessionDispatch();

  const resetAndGoHome = () => {
    dispatch({ type: 'RESET_SESSION' });
    navigation.popToTop();
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="end-of-session-screen">
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.checkCircle}>
          <Check size={28} color={colors.primary.base} accessibilityLabel="Screening complete" />
        </View>

        <View style={styles.hero}>
          <Text style={styles.headlineDeva}>स्क्रीनिंग पूर्ण</Text>
          <Text style={styles.headlineLatn}>Screening complete</Text>
        </View>

        <View style={styles.subtext}>
          <Text style={styles.subtextLatn}>
            Referral shared. Patient pseudonymised in records. Session data clears when you close this screen.
          </Text>
          <Text style={styles.subtextDeva}>
            रेफरल साझा कर दिया गया। रिकॉर्ड में रोगी की पहचान छिपाई गई। यह स्क्रीन बंद करने पर सत्र डेटा साफ़ हो जाएगा।
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.recap}>
          <Text style={styles.recapEyebrow}>SHARED · साझा किया गया</Text>
          {SHARED.map((s, i) => (
            <View key={i} style={styles.recapRow}>
              <View style={styles.recapDot} />
              <Text style={styles.recapLatn}>{s.l}</Text>
              <Text style={styles.recapDeva}>· {s.d}</Text>
            </View>
          ))}
        </View>

        <View style={styles.spacer} />

        <View style={styles.actions}>
          <Pressable
            style={styles.primaryBtn}
            onPress={resetAndGoHome}
            testID="end-back-home"
            accessibilityRole="button"
            accessibilityLabel="Back to home. होम पर वापस"
          >
            <Text style={styles.primaryDeva}>होम पर वापस</Text>
            <Text style={styles.primaryLatn}>· Back to home</Text>
          </Pressable>
        </View>

      </ScrollView>
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  body: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 52,
    paddingBottom: 8,
    gap: 18,
  },
  checkCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: colors.primary.base,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  hero: { alignItems: 'center' },
  headlineDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 28,
    lineHeight: 28 * lineHeights.deva,
    color: colors.ink[900],
  },
  headlineLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 16,
    color: colors.ink[500],
    marginTop: 2,
  },
  subtext: { gap: 6, paddingHorizontal: 4 },
  subtextLatn: {
    fontFamily: fonts.latn,
    fontSize: 13.5,
    lineHeight: 13.5 * 1.5,
    color: colors.ink[700],
    textAlign: 'center',
  },
  subtextDeva: {
    fontFamily: fonts.deva,
    fontSize: 13,
    lineHeight: 13 * lineHeights.deva,
    color: colors.ink[700],
    textAlign: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface.line,
    marginVertical: 4,
  },
  recap: { gap: 8 },
  recapEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
  },
  recapRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recapDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: colors.primary.base,
  },
  recapLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    color: colors.ink[700],
  },
  recapDeva: {
    fontFamily: fonts.deva,
    fontSize: 13,
    color: colors.ink[500],
  },
  spacer: { flex: 1 },
  actions: { gap: 10 },
  primaryBtn: {
    width: '100%',
    minHeight: tap.pref,
    paddingHorizontal: 18,
    backgroundColor: colors.primary.base,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 16,
    color: colors.primary.onDark,
  },
  primaryLatn: {
    fontFamily: fonts.latn,
    fontSize: 13.5,
    color: colors.primary.onDark,
    opacity: 0.85,
  },
});

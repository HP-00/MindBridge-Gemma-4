import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreeningFooter, DemoDisclaimerBanner } from '../components/primitives';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, tap } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep } from '../state/session/selectors';

// Ethics acknowledgment. Per Q7 (2026-05-08): shown on every session
// in MVP — no in-memory or persisted "shown this launch" flag (single-
// session lifecycle). ASHA taps "I understand" to advance to Consent.
// The persistent footer tagline ("Screening support, not a diagnosis ·
// स्क्रीनिंग सहायक — निदान नहीं") provides belt-and-braces reinforcement
// across every screening screen via ScreeningFooter primitive.

const BULLETS: { d: string; l: string }[] = [
  { d: 'यह चिकित्सा निदान नहीं है', l: 'This is not a medical diagnosis' },
  { d: 'परिणाम मार्गदर्शन के लिए हैं', l: 'Results are guidance for referral' },
  { d: 'गंभीर मामलों में डॉक्टर को रेफर करें', l: 'Refer serious cases to a doctor' },
];

export const EthicsAck = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();

  const onAcknowledge = () => {
    dispatch({ type: 'ETHICS_ACKED' });
    const next = selectNextStep({ kind: 'ethics' }, state);
    if (next) {
      const target = stepToNavTarget(next, state.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="ethics-ack-screen">
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.hero}>
          <Text style={styles.headlineDeva}>स्क्रीनिंग सहायक — निदान नहीं</Text>
          <Text style={styles.headlineLatn}>Screening support — not a diagnosis</Text>
        </View>

        <View style={styles.paragraphs}>
          <Text style={styles.paragraphLatn}>
            MindBridge helps ASHA workers screen for depression and anxiety using validated questionnaires (PHQ-9 + GAD-7). It runs entirely on this phone — no cloud, no data leaves this device.
          </Text>
          <Text style={styles.paragraphDeva}>
            मनसेतु ASHA कार्यकर्ताओं को मान्यता-प्राप्त प्रश्नावलियों (PHQ-9 + GAD-7) से अवसाद और चिंता की जाँच में मदद करता है। यह पूरी तरह से इसी फ़ोन पर चलता है — कोई क्लाउड नहीं, कोई डेटा इस डिवाइस से बाहर नहीं जाता।
          </Text>
        </View>

        <View style={styles.bulletList}>
          {BULLETS.map((b, i) => (
            <View key={i} style={styles.bulletRow}>
              <View style={styles.bulletDot} />
              <View style={styles.bulletText}>
                <Text style={styles.bulletDeva}>{b.d}</Text>
                <Text style={styles.bulletLatn}>{b.l}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <DemoDisclaimerBanner />
      <View style={styles.footerArea}>
        <Pressable
          style={styles.primaryBtn}
          onPress={onAcknowledge}
          testID="ethics-ack-button"
          accessibilityRole="button"
          accessibilityLabel="I understand. मैं समझता या समझती हूँ"
        >
          <Text style={styles.btnDeva}>मैं समझता/समझती हूँ</Text>
          <Text style={styles.btnLatn}>· I understand</Text>
        </Pressable>
      </View>
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  body: {
    paddingTop: 32,
    paddingHorizontal: 24,
    paddingBottom: 12,
    gap: 16,
  },
  hero: { gap: 4 },
  headlineDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 30,
    lineHeight: 30 * lineHeights.deva,
    color: colors.ink[900],
  },
  headlineLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 17,
    lineHeight: 17 * lineHeights.latn,
    color: colors.ink[500],
  },
  paragraphs: { gap: 10 },
  paragraphLatn: {
    fontFamily: fonts.latn,
    fontSize: 15,
    lineHeight: 15 * 1.5,
    color: colors.ink[700],
  },
  paragraphDeva: {
    fontFamily: fonts.deva,
    fontSize: 14.5,
    lineHeight: 14.5 * lineHeights.deva,
    color: colors.ink[700],
  },
  bulletList: { gap: 10 },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary.base,
    marginTop: 9,
  },
  bulletText: { flex: 1 },
  bulletDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 15,
    lineHeight: 15 * lineHeights.deva,
    color: colors.ink[900],
  },
  bulletLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    lineHeight: 13 * lineHeights.latn,
    color: colors.ink[500],
  },
  footerArea: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 6,
  },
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
  btnDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 17,
    color: colors.primary.onDark,
  },
  btnLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 14,
    color: colors.primary.onDark,
    opacity: 0.85,
  },
  firstRunStrip: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingTop: 8,
  },
  firstRunMono: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.8,
  },
  firstRunDeva: {
    fontFamily: fonts.deva,
    fontSize: 10.5,
    color: colors.ink[500],
  },
});

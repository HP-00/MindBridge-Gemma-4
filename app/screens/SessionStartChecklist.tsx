import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreeningFooter } from '../components/primitives';
import { Check } from '../assets/icons/Check';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, shadows, tap } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep } from '../state/session/selectors';
import { sessionReducer } from '../state/session/reducer';

// Session-start checklist. Two scale-selection cards (PHQ-9 + GAD-7,
// both pre-ticked). Direct port of prototype 04 SessionStartScreen.

interface ScaleCardProps {
  ticked: boolean;
  onToggle: () => void;
  eyebrowMono: string;
  eyebrowDeva: string;
  deva: string;
  latn: string;
  testID: string;
}

const ScaleCard = ({
  ticked,
  onToggle,
  eyebrowMono,
  eyebrowDeva,
  deva,
  latn,
  testID,
}: ScaleCardProps) => (
  <Pressable
    onPress={onToggle}
    style={[styles.card, ticked && styles.cardTicked]}
    testID={testID}
    accessibilityRole="checkbox"
    accessibilityState={{ checked: ticked }}
    accessibilityLabel={`${eyebrowMono}. ${deva}. ${latn}.`}
  >
    <View style={[styles.checkbox, ticked && styles.checkboxTicked]}>
      {ticked && <Check size={16} color="#fff" />}
    </View>
    <View style={styles.cardLabels}>
      <View style={styles.eyebrowRow}>
        <Text style={styles.eyebrowMono}>{eyebrowMono}</Text>
        <Text style={styles.eyebrowDeva}> · {eyebrowDeva}</Text>
      </View>
      <Text style={styles.cardDeva}>{deva}</Text>
      <Text style={styles.cardLatn}>{latn}</Text>
    </View>
  </Pressable>
);

export const SessionStartChecklist = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();
  const [phq, setPhq] = useState(true);
  const [gad, setGad] = useState(true);

  const minutes = (phq ? 8 : 0) + (gad ? 6 : 0);
  const canStart = phq || gad;

  const onStart = () => {
    if (!canStart) return;
    const action = { type: 'BEGIN_SCREENING' as const, scales: { phq9: phq, gad7: gad } };
    dispatch(action);
    // Projected state required: selectNextStep reads scalesEnabled which
    // BEGIN_SCREENING just set. Re-run reducer locally to compute.
    const projected = sessionReducer(state, action);
    const next = selectNextStep({ kind: 'sessionStart' }, projected);
    if (next) {
      const target = stepToNavTarget(next, projected.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="session-start-screen">
      <View style={styles.breadcrumb}>
        <Text style={styles.breadcrumbMono}>STEP 2 OF 2</Text>
        <Text style={styles.breadcrumbDeva}> · चरण 2, 2 में से · </Text>
        <Text style={styles.breadcrumbMono}>SESSION START</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View>
          <Text style={styles.headlineDeva}>इस सत्र के लिए चुनें</Text>
          <Text style={styles.headlineLatn}>Choose for this session</Text>
        </View>

        <View style={styles.guidance}>
          <Text style={styles.guidanceLatn}>
            Both scales are recommended for first-time screenings. Untick to skip a scale.
          </Text>
          <Text style={styles.guidanceDeva}>
            पहली बार की जाँच के लिए दोनों अनुशंसित हैं। किसी एक को छोड़ने के लिए अनटिक करें।
          </Text>
        </View>

        <View style={styles.cards}>
          <ScaleCard
            ticked={phq}
            onToggle={() => setPhq(t => !t)}
            eyebrowMono="PHQ-9 · DEPRESSION SCREEN"
            eyebrowDeva="अवसाद"
            deva="रोगी स्वास्थ्य प्रश्नावली-9"
            latn="Patient Health Questionnaire-9 · 9 items · ~8 min"
            testID="scale-card-phq9"
          />
          <ScaleCard
            ticked={gad}
            onToggle={() => setGad(t => !t)}
            eyebrowMono="GAD-7 · ANXIETY SCREEN"
            eyebrowDeva="चिंता"
            deva="सामान्यीकृत चिंता विकार-7"
            latn="Generalized Anxiety Disorder-7 · 7 items · ~6 min"
            testID="scale-card-gad7"
          />
        </View>

        <View style={styles.estimate}>
          <Text style={styles.estimateLatn}>Estimated session: ~{minutes} min</Text>
          <Text style={styles.estimateDeva}>अनुमानित समय: ~{minutes} मिनट</Text>
        </View>
      </ScrollView>

      <View style={styles.footerArea}>
        <Pressable
          style={[styles.primaryBtn, !canStart && styles.primaryBtnDisabled]}
          onPress={onStart}
          disabled={!canStart}
          testID="session-start-button"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canStart }}
          accessibilityLabel="Start screening. स्क्रीनिंग शुरू करें"
        >
          <Text style={styles.btnDeva}>स्क्रीनिंग शुरू करें</Text>
          <Text style={styles.btnLatn}>· Start screening</Text>
        </Pressable>
      </View>
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  breadcrumb: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingTop: spacing.md,
    paddingBottom: 6,
  },
  breadcrumbMono: {
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    color: colors.ink[500],
    letterSpacing: 0.7,
  },
  breadcrumbDeva: {
    fontFamily: fonts.deva,
    fontSize: 11,
    color: colors.ink[500],
  },
  body: {
    padding: 22,
    paddingTop: 8,
    gap: 16,
  },
  headlineDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: sizes.h2,
    lineHeight: sizes.h2 * lineHeights.deva,
    color: colors.ink[900],
  },
  headlineLatn: {
    fontFamily: fonts.latn,
    fontSize: 14,
    color: colors.ink[500],
    marginTop: 2,
  },
  guidance: { gap: 4 },
  guidanceLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    lineHeight: 13 * 1.5,
    color: colors.ink[700],
  },
  guidanceDeva: {
    fontFamily: fonts.deva,
    fontSize: 12.5,
    lineHeight: 12.5 * lineHeights.deva,
    color: colors.ink[500],
  },
  cards: { gap: 12 },
  card: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.lg,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    ...shadows.s1,
  },
  cardTicked: {
    borderWidth: 1.5,
    borderColor: colors.primary.base,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderColor: colors.surface.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxTicked: {
    borderWidth: 0,
    backgroundColor: colors.primary.base,
  },
  cardLabels: { flex: 1, gap: 3 },
  eyebrowRow: { flexDirection: 'row' },
  eyebrowMono: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.8,
  },
  eyebrowDeva: {
    fontFamily: fonts.deva,
    fontSize: 10.5,
    color: colors.ink[500],
  },
  cardDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 17,
    lineHeight: 17 * lineHeights.deva,
    color: colors.ink[900],
  },
  cardLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    lineHeight: 13 * lineHeights.latn,
    color: colors.ink[500],
  },
  estimate: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  estimateLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[500],
  },
  estimateDeva: {
    fontFamily: fonts.deva,
    fontSize: 12,
    color: colors.ink[500],
  },
  footerArea: {
    paddingHorizontal: 22,
    paddingBottom: 12,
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
  primaryBtnDisabled: {
    backgroundColor: colors.ink[400],
    opacity: 0.55,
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
});

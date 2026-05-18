import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { ScreeningFooter } from '../components/primitives';
import { Phone } from '../assets/icons/Phone';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep, selectScaleScore } from '../state/session/selectors';
import { type Phq9Severity, type Gad7Severity } from '../lib/scoring';

// Bilingual structured referral preview. Paper-like clinical document
// register, NOT app-screen-with-cards. Sections divided by hairlines.
//
// Day 3 wires this to session state via selectors:
//   - PHQ-9 + GAD-7 scores from selectScaleScore (sums of non-null
//     Likert responses; severity bands per Kroenke 2001 / Spitzer 2006)
//   - Item-9 flag block conditional on safety.item9AckAt — renders
//     even if ASHA later revised Item 9 below 1 (audit-trail integrity)
//   - Timestamps formatted from sessionStartedAt + item9AckAt as HH:MM IST
//
// Per (2026-05-06): real PDF generation + iOS Share Sheet
// deferred to v1.1. Share button shows mock confirmation + advances to
// EndOfSession.

const PHQ9_SEVERITY_DISPLAY: Record<Phq9Severity, { hi: string; en: string }> = {
  none: { hi: 'न्यूनतम', en: 'None' },
  mild: { hi: 'हल्का', en: 'Mild' },
  moderate: { hi: 'मध्यम', en: 'Moderate' },
  'mod-severe': { hi: 'मध्यम-गंभीर', en: 'Moderately severe' },
  severe: { hi: 'गंभीर', en: 'Severe' },
};

const GAD7_SEVERITY_DISPLAY: Record<Gad7Severity, { hi: string; en: string }> = {
  none: { hi: 'न्यूनतम', en: 'None' },
  mild: { hi: 'हल्का', en: 'Mild' },
  moderate: { hi: 'मध्यम', en: 'Moderate' },
  severe: { hi: 'गंभीर', en: 'Severe' },
};

function formatIstDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).replace(',', '');
  } catch {
    return iso;
  }
}

function formatIstTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    });
  } catch {
    return iso;
  }
}

const Eyebrow = ({ children, color = colors.ink[500] }: { children: React.ReactNode; color?: string }) => (
  <Text style={[styles.eyebrow, { color }]}>{children}</Text>
);

const Hairline = () => <View style={styles.hairline} />;

export const ReferralPreview = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();

  const phq9 = selectScaleScore(state, 'phq9');
  const gad7 = selectScaleScore(state, 'gad7');
  const phq9Severity = PHQ9_SEVERITY_DISPLAY[phq9.severity as Phq9Severity];
  const gad7Severity = GAD7_SEVERITY_DISPLAY[gad7.severity as Gad7Severity];
  const item9Flagged = state.safety.item9AckAt !== null;
  const sessionStartedDisplay = formatIstDate(state.sessionStartedAt);
  const item9AckTime = formatIstTime(state.safety.item9AckAt);

  const onShareConfirm = () => {
    dispatch({ type: 'SHARE_REFERRAL' });
    const next = selectNextStep({ kind: 'referral' }, state);
    if (next) {
      const target = stepToNavTarget(next, state.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="referral-preview-screen">
      <ScrollView contentContainerStyle={styles.body}>
        <Eyebrow>REFERRAL · रेफरल</Eyebrow>
        <View style={styles.headerBlock}>
          <Text style={styles.titleDeva}>स्क्रीनिंग रेफरल</Text>
          <Text style={styles.titleLatn}>Mental health screening referral</Text>
        </View>
        <Text style={styles.idLine}>
          ASHA-BBK-04 · BARABANKI UP · {sessionStartedDisplay} IST
        </Text>

        <Hairline />

        {state.scalesEnabled.phq9 && (
          <>
            <View style={styles.scaleBlock}>
              <Eyebrow>PHQ-9 · DEPRESSION SCREEN · अवसाद</Eyebrow>
              <View style={styles.scoreRow}>
                <Text style={styles.scoreNum}>{phq9.score}</Text>
                <Text style={styles.scoreDenom}>/ 27</Text>
              </View>
              <View style={styles.severityRow}>
                <Text style={styles.severityDeva}>{phq9Severity.hi}</Text>
                <Text style={styles.severityLatn}>· {phq9Severity.en}</Text>
              </View>
            </View>
            <Hairline />
          </>
        )}

        {state.scalesEnabled.gad7 && (
          <>
            <View style={styles.scaleBlock}>
              <Eyebrow>GAD-7 · ANXIETY SCREEN · चिंता</Eyebrow>
              <View style={styles.scoreRow}>
                <Text style={styles.scoreNum}>{gad7.score}</Text>
                <Text style={styles.scoreDenom}>/ 21</Text>
              </View>
              <View style={styles.severityRow}>
                <Text style={styles.severityDeva}>{gad7Severity.hi}</Text>
                <Text style={styles.severityLatn}>· {gad7Severity.en}</Text>
              </View>
            </View>
            <Hairline />
          </>
        )}

        {item9Flagged && (
          <>
            <View style={styles.item9Block} testID="item9-flag">
              <Eyebrow color={colors.safety.red}>ITEM-9 SAFETY FLAG · आइटम 9 सुरक्षा चिह्न</Eyebrow>
              <View style={styles.severityRow}>
                <Text style={styles.item9Deva}>चिह्नित</Text>
                <Text style={styles.item9Trigger}>· TRIGGERED</Text>
              </View>
              <Text style={styles.item9Body}>
                Helpline discussed and acknowledged at {item9AckTime} IST
              </Text>
              <Text style={styles.item9BodyDeva}>
                टेली मानस पर {item9AckTime} IST बजे चर्चा की गई
              </Text>
              <Text style={styles.item9Footer}>
                MANDATORY HANDOFF COMPLETED · अनिवार्य हस्तांतरण पूर्ण
              </Text>
            </View>
            <Hairline />
          </>
        )}

        <View style={styles.chcBlock}>
          <Eyebrow>NEAREST CHC · निकटतम स्वास्थ्य केंद्र</Eyebrow>
          <Text style={styles.chcDeva}>बाराबंकी सामुदायिक स्वास्थ्य केंद्र</Text>
          <Text style={styles.chcLatn}>Barabanki Community Health Centre</Text>
          <Text style={styles.chcDistance}>2.4 km from Khairabad village</Text>
          <Text style={styles.chcDistanceDeva}>खैराबाद गाँव से 2.4 km</Text>
          <Text style={styles.chcPhone}>+91 5248 222 318</Text>
        </View>

        <Hairline />

        <View style={styles.teleManasCard} testID="referral-tele-manas">
          <View style={styles.teleManasHeaderRow}>
            <Text style={styles.teleManasDeva}>टेली मानस</Text>
            <Text style={styles.teleManasMono}>· TELE MANAS</Text>
          </View>
          <View style={styles.teleManasNumberRow}>
            <Phone size={26} color={colors.safety.red} />
            <Text style={styles.teleManasNumber} adjustsFontSizeToFit numberOfLines={1}>
              14416
            </Text>
          </View>
          <Text style={styles.teleManasCaption}>
            24/7 NIMHANS national helpline ·{' '}
            <Text style={styles.teleManasCaptionDeva}>निःशुल्क + गोपनीय</Text>
          </Text>
        </View>

        <Hairline />

        <Eyebrow>REFERENCES · संदर्भ</Eyebrow>
        <View style={styles.references}>
          <Text style={styles.refLine}>
            WHO mhGAP Intervention Guide v2.0 ·{' '}
            <Text style={styles.refDeva}>विश्व स्वास्थ्य संगठन</Text>
          </Text>
          <Text style={styles.refLine}>
            Kochhar PH et al. 2007 · PHQ-9 Hindi validation · PMID 17495375
          </Text>
        </View>

        <Text style={styles.generated}>
          Generated {sessionStartedDisplay} IST · MindBridge / मनसेतु · Gemma 4 E2B · on-device
        </Text>
      </ScrollView>

      <View style={styles.shareBar}>
        <Pressable
          style={styles.shareButton}
          onPress={onShareConfirm}
          testID="referral-share-button"
          accessibilityRole="button"
          accessibilityLabel="Share referral. साझा करें"
        >
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
            <Path
              d="M12 3v13"
              stroke="#fff"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="m7 8 5-5 5 5"
              stroke="#fff"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"
              stroke="#fff"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text style={styles.shareDeva}>साझा करें</Text>
          <Text style={styles.shareLatn}>· Share</Text>
        </Pressable>
      </View>
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.surface },
  body: {
    paddingHorizontal: 22,
    paddingVertical: 20,
  },
  eyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    letterSpacing: 0.85,
    textTransform: 'uppercase',
    lineHeight: 10.5 * 1.3,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface.line,
    marginVertical: 18,
  },
  headerBlock: { marginTop: 6 },
  titleDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 24,
    lineHeight: 24 * lineHeights.deva,
    color: colors.ink[900],
  },
  titleLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 16,
    lineHeight: 16 * lineHeights.latn,
    color: colors.ink[500],
    marginTop: 2,
  },
  idLine: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.7,
    marginTop: 10,
    lineHeight: 10.5 * 1.5,
  },
  scaleBlock: { gap: 6 },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 4,
  },
  scoreNum: {
    fontFamily: fonts.latn,
    fontWeight: weights.bold,
    fontSize: 40,
    color: colors.primary.base,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  scoreDenom: {
    fontFamily: fonts.latn,
    fontSize: 14,
    color: colors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  severityRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 },
  severityDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 16,
    color: colors.ink[900],
  },
  severityLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 13,
    color: colors.ink[500],
  },
  item9Block: {
    backgroundColor: colors.safety.redBg,
    borderWidth: 1,
    borderColor: colors.safety.red,
    borderRadius: radii.md,
    padding: 14,
    gap: 8,
  },
  item9Deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 18,
    color: colors.ink[900],
  },
  item9Trigger: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 13,
    color: colors.ink[700],
    letterSpacing: 0.5,
  },
  item9Body: {
    fontFamily: fonts.latn,
    fontSize: 13,
    lineHeight: 13 * 1.5,
    color: colors.ink[700],
  },
  item9BodyDeva: {
    fontFamily: fonts.deva,
    fontSize: 13,
    lineHeight: 13 * lineHeights.deva,
    color: colors.ink[700],
  },
  item9Footer: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.7,
    marginTop: 4,
  },
  chcBlock: { gap: 4 },
  chcDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 18,
    lineHeight: 18 * lineHeights.deva,
    color: colors.ink[900],
    marginTop: 2,
  },
  chcLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 16,
    color: colors.ink[500],
  },
  chcDistance: {
    fontFamily: fonts.latn,
    fontSize: 13,
    color: colors.ink[700],
    marginTop: 4,
  },
  chcDistanceDeva: {
    fontFamily: fonts.deva,
    fontSize: 13,
    color: colors.ink[700],
  },
  chcPhone: {
    fontFamily: fonts.mono,
    fontSize: 14,
    color: colors.ink[900],
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  teleManasCard: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1.5,
    borderColor: colors.safety.red,
    borderRadius: radii.md,
    padding: 14,
    gap: 8,
  },
  teleManasHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  teleManasDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 18,
    color: colors.ink[900],
  },
  teleManasMono: {
    fontFamily: fonts.mono,
    fontSize: 11,
    fontWeight: weights.med,
    color: colors.ink[500],
    letterSpacing: 0.85,
  },
  teleManasNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  teleManasNumber: {
    fontFamily: fonts.latn,
    fontWeight: weights.bold,
    fontSize: 42,
    color: colors.primary.base,
    lineHeight: 42,
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  teleManasCaption: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[500],
    lineHeight: 12 * 1.5,
  },
  teleManasCaptionDeva: {
    fontFamily: fonts.deva,
    color: colors.ink[700],
  },
  references: { gap: 4, marginTop: 6 },
  refLine: {
    fontFamily: fonts.latn,
    fontSize: 12,
    lineHeight: 12 * 1.5,
    color: colors.ink[700],
  },
  refDeva: {
    fontFamily: fonts.deva,
    color: colors.ink[700],
  },
  generated: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[400],
    letterSpacing: 0.4,
    lineHeight: 10 * 1.5,
    marginTop: 18,
  },
  shareBar: {
    paddingHorizontal: 22,
    paddingVertical: 12,
    backgroundColor: colors.surface.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.surface.line,
  },
  shareButton: {
    width: '100%',
    minHeight: 56,
    paddingHorizontal: 18,
    backgroundColor: colors.primary.base,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  shareDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 17,
    color: colors.primary.onDark,
  },
  shareLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 15,
    color: colors.primary.onDark,
    opacity: 0.85,
  },
});

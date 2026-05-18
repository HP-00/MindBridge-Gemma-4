import React, { useEffect } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreeningFooter } from '../components/primitives';
import { Download } from '../assets/icons/Download';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, tap } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep } from '../state/session/selectors';
import { useCactusLM } from '../state/lm/CactusLMContext';

// First-launch on-device model preparation. (2026-05-16) shipped
// the runtime-download pivot for TestFlight: Apple's 4 GB uncompressed
// bundle cap blocked the sideloaded ~5.95 GB bundle approach, so the model
// (~5.25 GB) now downloads from Cactus-Compute/gemma-4-E2B-it on HuggingFace
// at first launch via CactusLM.download({ onProgress }). The native side
// handles URLSession + extraction + caching. Idempotent: second launch
// short-circuits at CactusFileSystem.modelExists() and is instant.
//
// strategic pivot (2026-05-10) collapsed this from a Gemma + Whisper
// combined-progress screen to a Gemma-only init screen. Native Gemma 4 audio
// is the only audio path; no separate Whisper STT model to download.
//
// Phase progression (single source of truth = CactusLMContext.status):
//   idle (first paint) → downloading (0% → 100%) → initializing (binary)
//   → ready (Continue enables) | failed (error caption + retry)
//
// (2026-05-06): "Run demo while downloading · डेमो चलाएँ" CTA
// rendered alongside the progress card. (Day 7) wired the
// DemoModeRunner with the Lakshmi vignette — bundled audio is decoupled
// from the LM, so demo plays fine during the ~5.25 GB download window.

export const ModelDownload = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();

  // LM init = download (runtime, from HF) + warm. Idempotent +
  // dedup'd via internal promise refs, so re-renders during init don't
  // refire it. downloadProgress is 0.0 → 1.0 during the download phase.
  const {
    status: lmStatus,
    downloadProgress,
    initError: lmError,
    initIfNeeded: initLM,
  } = useCactusLM();

  useEffect(() => {
    // Fire-and-forget. Errors land in lmError state via the context; we
    // surface them inline below. Awaiting here would block navigation if
    // it fails — better to let the user see the error and decide.
    void initLM().catch(() => {
      /* swallowed — surfaced via lmError */
    });
  }, [initLM]);

  const lmReady = lmStatus === 'ready';
  // Real bytes-on-wire progress from Cactus's onProgress callback during
  // the download phase. Snap to 100 once init completes (downloadProgress
  // may have stopped at 0.99 due to native rounding).
  const progress = lmReady ? 100 : Math.round(downloadProgress * 100);

  // Continue gates on LM ready (download + init both complete).
  const done = lmReady;

  // Stage caption — describes what's happening RIGHT NOW based on phase.
  const stageCaption = (() => {
    if (lmError) return { deva: 'मॉडल विफल', latn: 'Model load failed' };
    if (lmStatus === 'downloading')
      return {
        deva: 'मॉडल डाउनलोड हो रहा है',
        latn: 'Downloading model (~5.25 GB)',
      };
    if (lmStatus === 'initializing')
      return { deva: 'मॉडल लोड हो रहा है', latn: 'Loading model' };
    if (lmReady) return { deva: 'तैयार', latn: 'Ready' };
    // 'idle' — transient, only on first paint before useEffect fires
    return { deva: 'तैयारी हो रही है', latn: 'Preparing' };
  })();

  const onContinue = () => {
    if (!done) return;
    dispatch({ type: 'MODEL_READY' });
    const next = selectNextStep({ kind: 'modelDownload' }, state);
    if (next) {
      const target = stepToNavTarget(next, state.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }
  };

  // Day 7: navigates to DemoModeRunner with the Lakshmi vignette. The
  // runner internally calls initIfNeeded() during its preparing phase
  // so the CTA stays available even if LM isn't ready yet; the demo's
  // first real-LM item (PHQ-9 item 0) will wait for LM readiness before
  // its lm.complete() fires.
  const onRunDemo = () => {
    navigation.navigate('DemoMode');
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.headlineDeva}>ऑन-डिवाइस AI तैयार हो रहा है</Text>
        <Text style={styles.headlineLatn}>Preparing on-device AI</Text>

        <View style={styles.card} testID="model-download-card">
          <View style={styles.cardHeader}>
            <View style={styles.cardLabels}>
              <Text style={styles.eyebrow}>ON-DEVICE AI · ऑन-डिवाइस AI</Text>
              <Text style={styles.cardTitle}>Loading the model</Text>
              <Text style={styles.cardSubtext}>
                Downloads once · runs entirely on this phone
              </Text>
            </View>
            <View style={styles.cardIcon}>
              <Download size={20} color={colors.primary.base} />
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View
              style={[styles.progressFill, { width: `${progress}%` }]}
              testID="model-download-progress-fill"
            />
          </View>
          <View style={styles.progressLabels}>
            <View style={styles.stageRow}>
              <Text style={styles.stageDeva}>{stageCaption.deva}</Text>
              <Text style={styles.stageLatn}>{stageCaption.latn}</Text>
            </View>
            <Text style={styles.progressMono} testID="model-download-progress-pct">
              {progress}%
            </Text>
          </View>
        </View>

        {/* Run demo while downloading CTA. Visible during
            download progress; surfaces useful activity during the
            ~5 GB first-launch wait (15-20 min on cellular). Day 7
            wires real DemoModeRunner content. */}
        <Pressable
          style={styles.demoCard}
          onPress={onRunDemo}
          testID="model-download-run-demo"
          accessibilityRole="button"
          accessibilityLabel="Run demo while downloading. डेमो चलाएँ"
        >
          <View style={styles.demoCardLabels}>
            <Text style={styles.demoEyebrow}>WHILE YOU WAIT · डाउनलोड के दौरान</Text>
            <Text style={styles.demoTitleDeva}>डेमो चलाएँ</Text>
            <Text style={styles.demoTitleLatn}>Run demo while model downloads</Text>
          </View>
          <Text style={styles.demoChevron}>›</Text>
        </Pressable>

        <Text style={styles.footnote}>
          One-time download. Once installed, the screening runs entirely on this phone — no network needed.
        </Text>
      </View>
      <View style={styles.footer}>
        <Pressable
          style={[styles.button, !done && styles.buttonDisabled]}
          onPress={onContinue}
          disabled={!done}
          testID="model-download-continue"
          accessibilityRole="button"
          accessibilityState={{ disabled: !done }}
          accessibilityLabel={
            done ? 'Continue. जारी रखें' : 'Loading. लोड हो रहा है'
          }
        >
          <Text style={styles.buttonText}>
            {done ? 'जारी रखें · Continue' : 'लोड हो रहा है…'}
          </Text>
        </Pressable>
      </View>
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  body: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    gap: 16,
    justifyContent: 'center',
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
    fontWeight: weights.med,
    fontSize: 15,
    color: colors.ink[500],
  },
  card: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.lg,
    padding: 18,
    gap: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 14,
  },
  cardLabels: { flex: 1, gap: 4 },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.teal[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    color: colors.ink[500],
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: sizes.body,
    color: colors.ink[900],
  },
  cardSubtext: {
    fontFamily: fonts.latn,
    fontSize: 14,
    color: colors.ink[500],
  },
  progressTrack: {
    height: 6,
    backgroundColor: colors.surface.recessed,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary.base,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  stageRow: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  stageDeva: {
    fontFamily: fonts.deva,
    fontSize: 12,
    color: colors.ink[700],
    fontWeight: weights.med,
  },
  stageLatn: {
    fontFamily: fonts.latn,
    fontSize: 11,
    color: colors.ink[500],
  },
  progressMono: {
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    color: colors.ink[500],
  },
  footnote: {
    fontFamily: fonts.latn,
    fontSize: 13,
    color: colors.ink[500],
    lineHeight: 13 * lineHeights.latn,
    marginTop: 8,
  },
  demoCard: {
    marginTop: 4,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  demoCardLabels: { flex: 1, gap: 2 },
  demoEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
  },
  demoTitleDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 16,
    lineHeight: 16 * lineHeights.deva,
    color: colors.ink[900],
  },
  demoTitleLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    lineHeight: 13 * lineHeights.latn,
    color: colors.ink[500],
  },
  demoChevron: {
    fontFamily: fonts.latn,
    fontSize: 22,
    color: colors.ink[400],
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
  },
  button: {
    width: '100%',
    minHeight: tap.pref,
    paddingHorizontal: 18,
    backgroundColor: colors.primary.base,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    backgroundColor: colors.ink[400],
    opacity: 0.6,
  },
  buttonText: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 17,
    color: colors.primary.onDark,
  },
});

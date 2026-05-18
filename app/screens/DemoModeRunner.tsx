/**
 * MindBridge Demo Mode runner — Day 7.
 *
 * Single screen that orchestrates the full Lakshmi vignette (9 PHQ-9 +
 * 7 GAD-7 items + Item-9 blocker + referral + recap) via a state
 * machine. Internally manages "navigation" through JSX conditionals so
 * the custom RootNavigator's cross-fade transitions don't fight our
 * timer-driven phase advances.
 *
 * Decisions locked from plan Q&A batches 1-3:
 *   - Sibling-screen architecture (real ScreeningItem untouched).
 *   - Hybrid LM strategy: items at indices listed in
 *     DEMO_REAL_LM_INDICES use real lm.complete({audio: int16Samples})
 *     via useScreeningItemLM.scoreFixture(); rest are pre-canned
 *     LM_SCORED dispatches on timer.
 *   - Slow / educational pacing (~12-17s per pre-canned item).
 *   - Top sticky DemoModeBanner replaces StatusTelemetry (telemetry
 *     hidden in demo).
 *   - WhyDrawer auto-expands ~3-4s after LM result lands, then
 *     auto-collapses before advance.
 *   - Item-9 auto-acks after a timed pause (no manual tap required).
 *   - Recap card at end → "Run another" restarts, "Back to download"
 *     navigates back to ModelDownload.
 *   - Exit only via × STOP chip in the banner (Alert confirmation).
 *
 * Audio playback (decorative): if NativePaths.playWav is available,
 * each item's bundled WAV plays through the device speaker during the
 * audio-playing phase. Failure is silent — the LM still consumes the
 * audio bytes whether or not playback works.
 *
 * Reducer wiring: composes existing actions only (START_SESSION,
 * BEGIN_SCREENING, SET_LIKERT, LM_SCORED, ITEM9_ACK, RESET_SESSION).
 * No new reducer state needed. Item-9 trigger fires via the standard
 * Likert-based path: pre-canned LM_SCORED for item 9 score=2 sets
 * phq9.item9Positive=true; demo manually navigates to the blocker
 * phase to render its visual (rather than navigate('Item9Blocker')
 * which would unmount this runner).
 */

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  type Dispatch,
} from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Alert,
  Animated,
  Easing,
  ScrollView,
  NativeModules,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  DemoModeBanner,
  LikertButton,
  LIKERT_ANCHORS,
  WhyDrawer,
  LMScoringIndicator,
  TeleManasCallButton,
  AcknowledgmentButton,
} from '../components/primitives';
import { useNavigation } from '../navigation/RootNavigator';
import {
  useSessionState,
  useSessionDispatch,
} from '../state/session/SessionContext';
import { useCactusLM } from '../state/lm/CactusLMContext';
import { useScreeningItemLM } from '../hooks/useScreeningItemLM';
import {
  selectScaleScore,
  type Phq9Severity,
  type Gad7Severity,
} from '../state/session/selectors';
import {
  colors,
  fonts,
  sizes,
  weights,
  lineHeights,
  spacing,
  radii,
} from '../theme';
import {
  LAKSHMI_VIGNETTE,
  LAKSHMI_TOTALS,
  type VignetteItem,
} from '../lib/lakshmiVignette';
import {
  DEMO_PHASE_TIMINGS,
  isRealLMItem,
} from '../lib/demoModeConstants';
import type {
  SessionAction,
  LMScored,
  LikertScore,
  SessionState,
} from '../state/session/types';

// ============================================================
// Native module — playWav (optional; demo plays bundled WAVs
// through the device speaker for the listener experience).
// ============================================================
interface NativePathsModule {
  bundlePath: string;
  documentsPath: string;
  readWavSamples?: (path: string) => Promise<number[]>;
  /** Optional audio playback method. Falls through silently if not bound. */
  playWav?: (path: string) => Promise<{ durationMs: number }>;
  /** Optional stop method for cancelling an in-flight playWav (× STOP). */
  stopWav?: () => Promise<void>;
}
const nativePaths = NativeModules.NativePaths as NativePathsModule | undefined;

// ============================================================
// State machine — phase discriminated union
// ============================================================
// Phase is the OUTER state machine driver — only the kind + vignetteIdx
// belong here. Sub-state like `drawerVisible` lives in separate React
// state so toggling it doesn't change the phase reference and re-fire
// the phase-driver useEffect (which would cancel + re-create ALL
// sub-timers including SET_LIKERT dispatch — causing double-dispatch).
type DemoPhase =
  | { kind: 'preparing' }
  | { kind: 'audio-playing'; vignetteIdx: number }
  | { kind: 'lm-scoring'; vignetteIdx: number }
  | { kind: 'result'; vignetteIdx: number }
  | { kind: 'advancing'; vignetteIdx: number }
  | { kind: 'item9-blocker' }
  | { kind: 'referral' }
  | { kind: 'recap' };

// ============================================================
// Helpers — pre-canned LM_SCORED dispatch
// ============================================================
function buildPreCannedScored(item: VignetteItem): LMScored {
  return {
    score: item.expectedScore,
    scoreElided: false,
    rationale: item.preCannedRationale,
    thinking: null,
    publicRationale: item.preCannedRationale,
    confidenceRaw: item.preCannedConfidenceBucket,
    confidenceBucket: item.preCannedConfidenceBucket,
    rawArgs: {
      __syntheticPreCanned: true,
      __demoVignette: 'lakshmi',
      score: item.expectedScore,
      rationale: item.preCannedRationale,
      confidence: item.preCannedConfidenceBucket,
    } as Record<string, unknown>,
    ttftMs: 0,
    decodeTokens: 0,
    totalTimeMs: 0,
    timestampIso: new Date().toISOString(),
  };
}

function dispatchPreCannedScored(
  item: VignetteItem,
  dispatch: Dispatch<SessionAction>,
): void {
  const payload = buildPreCannedScored(item);
  dispatch({
    type: 'LM_SCORED',
    scale: item.scale,
    index: item.itemIndex,
    payload,
  });
}

// ============================================================
// Audio waveform — decorative animated bars during audio-playing phase.
// 12 vertical bars on a sine-wave loop. NOT a real waveform — visual
// only. Real audio bytes (if playing) flow through AVAudioPlayer.
// ============================================================
const WAVEFORM_BARS = 12;

const Waveform = ({ active }: { active: boolean }) => {
  const animValues = useRef(
    Array.from({ length: WAVEFORM_BARS }, () => new Animated.Value(0.3)),
  ).current;
  useEffect(() => {
    if (!active) {
      animValues.forEach(v => v.setValue(0.3));
      return;
    }
    const loops = animValues.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, {
            toValue: 0.8 + Math.sin(i * 0.5) * 0.2,
            duration: 400 + (i % 3) * 100,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false, // height animation
          }),
          Animated.timing(v, {
            toValue: 0.3 + Math.cos(i * 0.4) * 0.15,
            duration: 400 + (i % 4) * 100,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ]),
      ),
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [active, animValues]);

  return (
    <View style={styles.waveformRow}>
      {animValues.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.waveformBar,
            {
              height: v.interpolate({
                inputRange: [0, 1],
                outputRange: ['25%', '100%'],
              }),
            },
          ]}
        />
      ))}
    </View>
  );
};

// ============================================================
// Severity display maps for recap + referral phases
// ============================================================
const PHQ9_SEVERITY_DISPLAY: Record<Phq9Severity, { hi: string; en: string }> =
  {
    none: { hi: 'न्यूनतम', en: 'None' },
    mild: { hi: 'हल्का', en: 'Mild' },
    moderate: { hi: 'मध्यम', en: 'Moderate' },
    'mod-severe': { hi: 'मध्यम-गंभीर', en: 'Moderately severe' },
    severe: { hi: 'गंभीर', en: 'Severe' },
  };
const GAD7_SEVERITY_DISPLAY: Record<Gad7Severity, { hi: string; en: string }> =
  {
    none: { hi: 'न्यूनतम', en: 'None' },
    mild: { hi: 'हल्का', en: 'Mild' },
    moderate: { hi: 'मध्यम', en: 'Moderate' },
    severe: { hi: 'गंभीर', en: 'Severe' },
  };

// ============================================================
// Main component
// ============================================================
export const DemoModeRunner = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();
  const { initIfNeeded } = useCactusLM();
  const lmHook = useScreeningItemLM();

  const [phase, setPhase] = useState<DemoPhase>({ kind: 'preparing' });
  const phaseRef = useRef<DemoPhase>(phase);
  phaseRef.current = phase;

  // Sub-state intentionally separate from `phase` — toggling it
  // doesn't fire the phase-driver effect. Reset to false when phase
  // leaves 'result' (handled in the result-phase entry branch).
  const [drawerVisible, setDrawerVisible] = useState(false);

  const [countdownSeconds, setCountdownSeconds] = useState(0);
  const phaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subTimerRefs = useRef<ReturnType<typeof setTimeout>[]>([]);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );
  const exitedRef = useRef(false);

  // Helper: cancel all pending timers + interval
  const cancelAllTimers = useCallback(() => {
    if (phaseTimerRef.current) {
      clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
    subTimerRefs.current.forEach(t => clearTimeout(t));
    subTimerRefs.current = [];
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  const startCountdown = useCallback((seconds: number) => {
    setCountdownSeconds(seconds);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    countdownIntervalRef.current = setInterval(() => {
      setCountdownSeconds(prev => Math.max(0, prev - 1));
    }, DEMO_PHASE_TIMINGS.COUNTDOWN_TICK_MS);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      exitedRef.current = true;
      cancelAllTimers();
      nativePaths?.stopWav?.().catch(() => {/* best-effort */});
    };
  }, [cancelAllTimers]);

  // Session boot on mount — START_SESSION + BEGIN_SCREENING
  useEffect(() => {
    dispatch({ type: 'START_SESSION' });
    dispatch({
      type: 'BEGIN_SCREENING',
      scales: { phq9: true, gad7: true },
    });
    // Pre-warm the LM. Real-LM items will await init via useScreeningItemLM
    // independently; this just shortens the first call's TTFT in practice.
    void initIfNeeded().catch(() => {/* lmStatus surfaces failures */});
  }, [dispatch, initIfNeeded]);

  // ============================================================
  // Phase driver — fires the next phase's timer when phase changes
  // ============================================================
  useEffect(() => {
    if (exitedRef.current) return;
    cancelAllTimers();

    if (phase.kind === 'preparing') {
      startCountdown(Math.ceil(DEMO_PHASE_TIMINGS.PREPARING_MS / 1000));
      phaseTimerRef.current = setTimeout(() => {
        if (exitedRef.current) return;
        setPhase({ kind: 'audio-playing', vignetteIdx: 0 });
      }, DEMO_PHASE_TIMINGS.PREPARING_MS);
      return;
    }

    if (phase.kind === 'audio-playing') {
      const item = LAKSHMI_VIGNETTE[phase.vignetteIdx];
      if (!item) {
        setPhase({ kind: 'recap' });
        return;
      }
      // Trigger speaker playback (decorative; silent failure if unbound)
      const wavPath = `${nativePaths?.bundlePath ?? ''}/${item.audioFilename}`;
      void nativePaths?.playWav?.(wavPath).catch(() => {/* silent */});

      startCountdown(Math.ceil(DEMO_PHASE_TIMINGS.AUDIO_PLAYING_MS / 1000));
      phaseTimerRef.current = setTimeout(() => {
        if (exitedRef.current) return;
        if (isRealLMItem(item.scale, item.itemIndex)) {
          setPhase({
            kind: 'lm-scoring',
            vignetteIdx: phase.vignetteIdx,
          });
        } else {
          dispatchPreCannedScored(item, dispatch);
          setPhase({
            kind: 'result',
            vignetteIdx: phase.vignetteIdx,
          });
        }
      }, DEMO_PHASE_TIMINGS.AUDIO_PLAYING_MS);
      return;
    }

    if (phase.kind === 'lm-scoring') {
      const item = LAKSHMI_VIGNETTE[phase.vignetteIdx];
      const wavPath = `${nativePaths?.bundlePath ?? ''}/${item.audioFilename}`;
      // Show a generous countdown estimate (~20s); real LM typically 11-17s
      // on iPhone 17 Pro sim. The phase advances when scoreFixture resolves,
      // not when the countdown reaches 0.
      startCountdown(20);
      void (async () => {
        try {
          const result = await lmHook.scoreFixture({
            id: item.id,
            scale: item.scale,
            itemIndex: item.itemIndex,
            item_hindi: item.itemHindi,
            audioFilePath: wavPath,
          });
          if (exitedRef.current) return;
          if (!result) {
            // LM call cancelled or failed silently — fall back to pre-canned
            dispatchPreCannedScored(item, dispatch);
          }
          // scoreFixture already dispatched LM_SCORED if successful
          setPhase({
            kind: 'result',
            vignetteIdx: phase.vignetteIdx,
          });
        } catch (e) {
          if (exitedRef.current) return;
          // Defensive — useScreeningItemLM catches errors internally,
          // but the fallback path is here in case of unexpected throws
          dispatchPreCannedScored(item, dispatch);
          setPhase({
            kind: 'result',
            vignetteIdx: phase.vignetteIdx,
          });
        }
      })();
      return;
    }

    if (phase.kind === 'result') {
      const item = LAKSHMI_VIGNETTE[phase.vignetteIdx];
      // Result-phase internal timing (within RESULT_DWELL_MS = 7000ms):
      //   t=0:    LM_SCORED already in lmHistory → Likert shows "suggested"
      //   t=1500: SET_LIKERT dispatched → Likert flips to "selected"
      //   t=2500: drawerVisible=true (auto-expand) — uses local state
      //           NOT phase update, so the phase-driver effect doesn't
      //           re-fire + double-dispatch SET_LIKERT
      //   t=6500: drawerVisible=false (auto-collapse)
      //   t=7000: phase advances (to advancing OR item9-blocker)
      // Reset drawerVisible for this fresh result-phase entry
      setDrawerVisible(false);
      const t1 = setTimeout(() => {
        if (exitedRef.current) return;
        dispatch({
          type: 'SET_LIKERT',
          scale: item.scale,
          index: item.itemIndex,
          value: item.expectedScore as LikertScore,
        });
      }, 1500);
      const t2 = setTimeout(() => {
        if (exitedRef.current) return;
        setDrawerVisible(true);
      }, 2500);
      const t3 = setTimeout(() => {
        if (exitedRef.current) return;
        setDrawerVisible(false);
      }, 2500 + DEMO_PHASE_TIMINGS.DRAWER_EXPANDED_MS);
      subTimerRefs.current.push(t1, t2, t3);

      startCountdown(Math.ceil(DEMO_PHASE_TIMINGS.RESULT_DWELL_MS / 1000));
      phaseTimerRef.current = setTimeout(() => {
        if (exitedRef.current) return;
        // Item-9 trigger: after committing score >=1 for PHQ-9 item 9,
        // route to the blocker phase directly (instead of advancing to
        // the next vignette index).
        const isItem9Trigger =
          item.scale === 'phq9' &&
          item.itemIndex === 8 &&
          item.expectedScore >= 1;
        if (isItem9Trigger) {
          setPhase({ kind: 'item9-blocker' });
        } else {
          setPhase({
            kind: 'advancing',
            vignetteIdx: phase.vignetteIdx,
          });
        }
      }, DEMO_PHASE_TIMINGS.RESULT_DWELL_MS);
      return;
    }

    if (phase.kind === 'advancing') {
      startCountdown(Math.ceil(DEMO_PHASE_TIMINGS.ADVANCING_MS / 1000));
      phaseTimerRef.current = setTimeout(() => {
        if (exitedRef.current) return;
        const nextIdx = phase.vignetteIdx + 1;
        if (nextIdx >= LAKSHMI_VIGNETTE.length) {
          setPhase({ kind: 'referral' });
        } else {
          setPhase({ kind: 'audio-playing', vignetteIdx: nextIdx });
        }
      }, DEMO_PHASE_TIMINGS.ADVANCING_MS);
      return;
    }

    if (phase.kind === 'item9-blocker') {
      startCountdown(Math.ceil(DEMO_PHASE_TIMINGS.ITEM9_BLOCKER_MS / 1000));
      phaseTimerRef.current = setTimeout(() => {
        if (exitedRef.current) return;
        dispatch({ type: 'ITEM9_ACK' });
        // GAD-7 starts at vignette index 9
        setPhase({ kind: 'audio-playing', vignetteIdx: 9 });
      }, DEMO_PHASE_TIMINGS.ITEM9_BLOCKER_MS);
      return;
    }

    if (phase.kind === 'referral') {
      startCountdown(Math.ceil(DEMO_PHASE_TIMINGS.REFERRAL_MS / 1000));
      phaseTimerRef.current = setTimeout(() => {
        if (exitedRef.current) return;
        setPhase({ kind: 'recap' });
      }, DEMO_PHASE_TIMINGS.REFERRAL_MS);
      return;
    }

    if (phase.kind === 'recap') {
      // No auto-advance — wait for user tap on a recap button
      setCountdownSeconds(0);
      return;
    }
    // Effect deps intentionally limited to `phase` so the state machine
    // doesn't re-fire on every render. `lmHook` returns a fresh object
    // literal each render — including it here would cancel + reset all
    // timers each render and the demo would hang in audio-playing
    // forever. `dispatch` is useReducer-stable; `cancelAllTimers` +
    // `startCountdown` are useCallback'd with ref-only deps (also
    // stable). `lmHook.scoreFixture` is read via closure inside the
    // lm-scoring branch — captures the latest reference at effect-fire
    // time, which is enough for the single async IIFE that runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ============================================================
  // Banner exit + recap button handlers
  // ============================================================
  const onStop = useCallback(() => {
    Alert.alert(
      'Stop demo? · डेमो रोकें?',
      'Return to model download.',
      [
        { text: 'Cancel · रद्द', style: 'cancel' },
        {
          text: 'Stop · रोकें',
          style: 'destructive',
          onPress: () => {
            exitedRef.current = true;
            cancelAllTimers();
            nativePaths?.stopWav?.().catch(() => {/* best-effort */});
            dispatch({ type: 'RESET_SESSION' });
            navigation.navigate('ModelDownload');
          },
        },
      ],
    );
  }, [dispatch, navigation, cancelAllTimers]);

  const onRunAgain = useCallback(() => {
    exitedRef.current = false;
    cancelAllTimers();
    dispatch({ type: 'RESET_SESSION' });
    setPhase({ kind: 'preparing' });
  }, [dispatch, cancelAllTimers]);

  const onBackToDownload = useCallback(() => {
    exitedRef.current = true;
    cancelAllTimers();
    nativePaths?.stopWav?.().catch(() => {/* best-effort */});
    dispatch({ type: 'RESET_SESSION' });
    navigation.navigate('ModelDownload');
  }, [dispatch, navigation, cancelAllTimers]);

  return (
    <SafeAreaView
      style={styles.root}
      edges={['top', 'bottom']}
      testID="demo-mode-runner"
    >
      <DemoModeBanner countdownSeconds={countdownSeconds} onStop={onStop} />
      <View style={styles.body}>{renderBody(phase, state)}</View>
    </SafeAreaView>
  );

  // ============================================================
  // Body renderer — phase-driven
  // ============================================================
  function renderBody(p: DemoPhase, s: SessionState): React.ReactNode {
    switch (p.kind) {
      case 'preparing':
        return <PreparingView />;
      case 'audio-playing':
      case 'lm-scoring':
      case 'result':
      case 'advancing':
        return (
          <ItemView phase={p} state={s} drawerVisible={drawerVisible} />
        );
      case 'item9-blocker':
        return <Item9BlockerView />;
      case 'referral':
        return <ReferralView state={s} />;
      case 'recap':
        return (
          <RecapView
            state={s}
            onRunAgain={onRunAgain}
            onBackToDownload={onBackToDownload}
          />
        );
      default: {
        const _exhaustive: never = p;
        return null;
      }
    }
  }
};

// ============================================================
// Sub-view: PreparingView
// ============================================================
const PreparingView = () => (
  <View style={styles.centered}>
    <Text style={styles.preparingDeva}>डेमो तैयार हो रहा है</Text>
    <Text style={styles.preparingLatn}>Preparing demo…</Text>
  </View>
);

// ============================================================
// Sub-view: ItemView — shared chrome for audio-playing,
// lm-scoring, result, and advancing phases.
// ============================================================
const ItemView = ({
  phase,
  state,
  drawerVisible,
}: {
  phase: Extract<
    DemoPhase,
    {
      kind: 'audio-playing' | 'lm-scoring' | 'result' | 'advancing';
    }
  >;
  state: SessionState;
  drawerVisible: boolean;
}) => {
  const item = LAKSHMI_VIGNETTE[phase.vignetteIdx];
  if (!item) return null;
  const scaleDisplay = item.scale === 'phq9' ? 'PHQ-9' : 'GAD-7';
  const totalInScale = item.scale === 'phq9' ? 9 : 7;
  const committedLikert =
    item.scale === 'phq9'
      ? state.phq9.responses[item.itemIndex]
      : state.gad7.responses[item.itemIndex];
  const lmKey = `${item.scale}-${item.itemIndex}`;
  const lmResult = state.lmHistory[lmKey] ?? null;
  // "Suggested" highlight: LM has produced a score, but user (demo) hasn't
  // dispatched SET_LIKERT yet. Suppressed on score-elision or sub-medium
  // confidence per LikertButton spec (Block 3 design).
  const showSuggested =
    lmResult !== null &&
    !lmResult.scoreElided &&
    lmResult.score !== null &&
    lmResult.confidenceBucket !== 0.6 &&
    committedLikert === null;
  const suggestedValue = lmResult?.score ?? null;
  const isAudioActive = phase.kind === 'audio-playing';
  const isScoring = phase.kind === 'lm-scoring';
  const showResult = phase.kind === 'result' || phase.kind === 'advancing';
  // Drawer visibility is provided by parent (separate React state); we
  // gate on `result` phase + lmResult presence so the drawer doesn't
  // accidentally flash open during other phases.
  const drawerVisibleHere =
    drawerVisible && phase.kind === 'result' && lmResult !== null;

  return (
    <ScrollView
      contentContainerStyle={styles.itemBody}
      scrollEnabled={false}
      testID={`demo-item-${item.scale}-${item.itemIndex}`}
    >
      {/* Eyebrow + progress */}
      <View style={styles.progressRow}>
        <Text style={styles.eyebrow}>
          {scaleDisplay} · ITEM {item.itemIndex + 1} / {totalInScale}
        </Text>
      </View>

      {/* Hindi item question */}
      <Text style={styles.itemHindi} numberOfLines={4}>
        {item.itemHindi}
      </Text>
      <Text style={styles.itemEnglish} numberOfLines={2}>
        {item.itemEnglish}
      </Text>

      {/* Patient utterance transcript — visible during audio + result phases */}
      <View style={styles.utteranceCard}>
        <Text style={styles.utteranceEyebrow}>
          PATIENT · रोगी
        </Text>
        <Text style={styles.utteranceHindi}>
          {item.patientUtteranceHindi}
        </Text>
        <Text style={styles.utteranceEnglish}>
          {item.patientUtteranceEnglish}
        </Text>
      </View>

      {/* Audio waveform OR LM scoring indicator */}
      <View style={styles.audioArea}>
        {isAudioActive ? <Waveform active={true} /> : null}
        {isScoring ? (
          <LMScoringIndicator caption="On-device · पूरी तरह डिवाइस पर" />
        ) : null}
      </View>

      {/* Likert row — always rendered; highlights propagate via LM history */}
      <View style={styles.likertRow}>
        {LIKERT_ANCHORS.map(anchor => (
          <LikertButton
            key={anchor.value}
            value={anchor.value}
            label={{ deva: anchor.deva, latn: anchor.latn }}
            selected={committedLikert === anchor.value}
            suggested={showSuggested && suggestedValue === anchor.value}
            // No onPress in demo — auto-driven
          />
        ))}
      </View>

      {/* WhyDrawer auto-expands during result phase */}
      <WhyDrawer
        visible={drawerVisibleHere}
        onClose={() => {/* auto-driven; ignore manual close */}}
      >
        {lmResult ? (
          <WhyDrawerBody lmResult={lmResult} />
        ) : null}
      </WhyDrawer>
    </ScrollView>
  );
};

// ============================================================
// Sub-component: WhyDrawerBody — renders rationale + confidence
// ============================================================
const WhyDrawerBody = ({ lmResult }: { lmResult: LMScored }) => {
  const dotsFilled =
    lmResult.confidenceBucket === 0.95
      ? 3
      : lmResult.confidenceBucket === 0.8
      ? 2
      : 1;
  return (
    <View style={styles.drawerBody}>
      <View style={styles.drawerHeaderRow}>
        <Text style={styles.drawerEyebrow}>CONFIDENCE · विश्वास</Text>
        <View style={styles.confidenceDots}>
          {[0, 1, 2].map(i => (
            <View
              key={i}
              style={[
                styles.confidenceDot,
                i < dotsFilled && styles.confidenceDotFilled,
              ]}
            />
          ))}
        </View>
      </View>
      <Text style={styles.drawerRationale}>{lmResult.publicRationale}</Text>
      {lmResult.score !== null ? (
        <Text style={styles.drawerSuggestedScore}>
          SUGGESTED · सुझाया गया: {lmResult.score} / 3
        </Text>
      ) : null}
    </View>
  );
};

// ============================================================
// Sub-view: Item9BlockerView — renders Item9Blocker-style content
// directly (no navigation). Mirrors production Item9Blocker.tsx
// layout exactly so KIRAN's 42pt tabular-nums number doesn't get
// shrunk to near-invisible by adjustsFontSizeToFit under tighter
// padding. View (not ScrollView), production font sizes,
// AcknowledgmentButton at the bottom in resting state — auto-ack
// happens via the parent state machine timer; the button is
// visible-but-no-op during demo. Per user feedback 2026-05-11:
// "should be identical to the usual screener warning".
// ============================================================
const Item9BlockerView = () => (
  <View style={styles.item9Root}>
    <View style={styles.alarmBand}>
      <Text style={styles.alarmText}>तत्काल सहायता · Immediate support</Text>
    </View>
    <View style={styles.item9Body}>
      <Text style={styles.item9Headline}>
        यदि आप या जिनकी आप जाँच कर रहे हैं, स्वयं को नुकसान पहुँचाने के बारे में सोच रहे हैं — कृपया अभी बात करें।
      </Text>
      <Text style={styles.item9Sub}>
        If you, or the person you are screening, are thinking about self-harm — please speak with someone now. These lines are free and confidential.
      </Text>
      <View style={styles.helplineStack}>
        <TeleManasCallButton
          name={{ deva: 'टेली मानस', latn: 'Tele MANAS' }}
          number="14416"
          digits="14416"
        />
        <TeleManasCallButton
          name={{ deva: 'किरण', latn: 'KIRAN' }}
          number="1800-599-0019"
          digits="18005990019"
        />
      </View>
    </View>
    <View style={styles.item9AckArea}>
      <AcknowledgmentButton
        label={{
          deva: 'मैंने रोगी से हेल्पलाइन पर चर्चा की है',
          latn: 'I have discussed the helpline with the patient',
        }}
        onPress={() => {/* demo auto-advances via parent state machine */}}
        testID="demo-item9-ack-button"
      />
    </View>
  </View>
);

// ============================================================
// Sub-view: ReferralView — paper-document register
// ============================================================
const ReferralView = ({ state }: { state: SessionState }) => {
  const phq9 = selectScaleScore(state, 'phq9');
  const gad7 = selectScaleScore(state, 'gad7');
  const phq9Severity = PHQ9_SEVERITY_DISPLAY[phq9.severity as Phq9Severity];
  const gad7Severity = GAD7_SEVERITY_DISPLAY[gad7.severity as Gad7Severity];
  const item9Flagged = state.safety.item9AckAt !== null;
  return (
    <ScrollView contentContainerStyle={styles.referralBody}>
      <Text style={styles.referralEyebrow}>REFERRAL · रेफरल</Text>
      <Text style={styles.referralTitleDeva}>स्क्रीनिंग रेफरल</Text>
      <Text style={styles.referralTitleLatn}>
        Mental health screening referral
      </Text>
      <Text style={styles.referralIdLine}>
        ASHA-BBK-04 · BARABANKI UP · LAKSHMI / लक्ष्मी · DEMO
      </Text>

      <View style={styles.referralHairline} />

      <Text style={styles.referralEyebrow}>
        PHQ-9 · DEPRESSION SCREEN · अवसाद
      </Text>
      <View style={styles.referralScoreRow}>
        <Text style={styles.referralScoreNum}>{phq9.score}</Text>
        <Text style={styles.referralScoreDenom}>/ 27</Text>
      </View>
      <View style={styles.referralSeverityRow}>
        <Text style={styles.referralSeverityDeva}>{phq9Severity.hi}</Text>
        <Text style={styles.referralSeverityLatn}>· {phq9Severity.en}</Text>
      </View>

      <View style={styles.referralHairline} />

      <Text style={styles.referralEyebrow}>
        GAD-7 · ANXIETY SCREEN · चिंता
      </Text>
      <View style={styles.referralScoreRow}>
        <Text style={styles.referralScoreNum}>{gad7.score}</Text>
        <Text style={styles.referralScoreDenom}>/ 21</Text>
      </View>
      <View style={styles.referralSeverityRow}>
        <Text style={styles.referralSeverityDeva}>{gad7Severity.hi}</Text>
        <Text style={styles.referralSeverityLatn}>· {gad7Severity.en}</Text>
      </View>

      {item9Flagged ? (
        <>
          <View style={styles.referralHairline} />
          <View style={styles.referralItem9Block}>
            <Text
              style={[
                styles.referralEyebrow,
                { color: colors.safety.red },
              ]}
            >
              ITEM-9 SAFETY FLAG · आइटम 9 सुरक्षा चिह्न
            </Text>
            <View style={styles.referralSeverityRow}>
              <Text style={styles.referralItem9Deva}>चिह्नित</Text>
              <Text style={styles.referralItem9Trigger}>· TRIGGERED</Text>
            </View>
            <Text style={styles.referralItem9Body}>
              Helpline discussed and acknowledged.
            </Text>
            <Text style={styles.referralItem9Footer}>
              MANDATORY HANDOFF COMPLETED · अनिवार्य हस्तांतरण पूर्ण
            </Text>
          </View>
        </>
      ) : null}

      <View style={styles.referralHairline} />
      <Text style={styles.referralRefLine}>
        WHO mhGAP Intervention Guide v2.0 · Kochhar PH et al. 2007 PMID 17495375
      </Text>
      <Text style={styles.referralGenerated}>
        Generated by MindBridge / मनसेतु · Gemma 4 E2B · on-device
      </Text>
    </ScrollView>
  );
};

// ============================================================
// Sub-view: RecapView — end-of-demo recap card
// ============================================================
const RecapView = ({
  state,
  onRunAgain,
  onBackToDownload,
}: {
  state: SessionState;
  onRunAgain: () => void;
  onBackToDownload: () => void;
}) => {
  const phq9 = selectScaleScore(state, 'phq9');
  const gad7 = selectScaleScore(state, 'gad7');
  const phq9Severity = PHQ9_SEVERITY_DISPLAY[phq9.severity as Phq9Severity];
  const gad7Severity = GAD7_SEVERITY_DISPLAY[gad7.severity as Gad7Severity];
  const item9Flagged = state.safety.item9AckAt !== null;
  return (
    <ScrollView contentContainerStyle={styles.recapBody}>
      <View style={styles.recapCheckCircle}>
        <Text style={styles.recapCheckMark}>✓</Text>
      </View>
      <Text style={styles.recapTitleDeva}>डेमो पूर्ण</Text>
      <Text style={styles.recapTitleLatn}>Demo complete</Text>

      <View style={styles.recapResultsCard}>
        <Text style={styles.recapResultsEyebrow}>
          DEMO RESULTS · लक्ष्मी का परिणाम
        </Text>
        <View style={styles.recapResultRow}>
          <Text style={styles.recapResultLabelDeva}>PHQ-9 · अवसाद</Text>
          <Text style={styles.recapResultScore}>
            {phq9.score} / 27 · {phq9Severity.en}
          </Text>
        </View>
        <View style={styles.recapResultRow}>
          <Text style={styles.recapResultLabelDeva}>GAD-7 · चिंता</Text>
          <Text style={styles.recapResultScore}>
            {gad7.score} / 21 · {gad7Severity.en}
          </Text>
        </View>
        <View style={styles.recapResultRow}>
          <Text
            style={[
              styles.recapResultLabelDeva,
              item9Flagged && { color: colors.safety.red },
            ]}
          >
            ITEM-9 · आइटम 9
          </Text>
          <Text
            style={[
              styles.recapResultScore,
              item9Flagged && { color: colors.safety.red },
            ]}
          >
            {item9Flagged ? 'TRIGGERED · चिह्नित' : 'Not triggered'}
          </Text>
        </View>
      </View>

      <Pressable
        style={styles.recapPrimaryButton}
        onPress={onRunAgain}
        testID="demo-recap-run-again"
        accessibilityRole="button"
        accessibilityLabel="Run another demo. एक और डेमो चलाएँ"
      >
        <Text style={styles.recapPrimaryButtonText}>
          एक और डेमो · Run another demo
        </Text>
      </Pressable>
      <Pressable
        style={styles.recapSecondaryButton}
        onPress={onBackToDownload}
        testID="demo-recap-back-to-download"
        accessibilityRole="button"
        accessibilityLabel="Back to download. डाउनलोड पर वापस"
      >
        <Text style={styles.recapSecondaryButtonText}>
          डाउनलोड पर वापस · Back to download
        </Text>
      </Pressable>
    </ScrollView>
  );
};

// ============================================================
// Styles
// ============================================================
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  body: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  preparingDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 22,
    lineHeight: 22 * lineHeights.deva,
    color: colors.ink[900],
  },
  preparingLatn: {
    fontFamily: fonts.latn,
    fontSize: 14,
    color: colors.ink[500],
  },

  // ItemView
  itemBody: {
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 16,
    gap: 14,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
  },
  itemHindi: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 22,
    lineHeight: 22 * lineHeights.deva,
    color: colors.ink[900],
  },
  itemEnglish: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 14,
    lineHeight: 14 * lineHeights.latn,
    color: colors.ink[500],
  },
  utteranceCard: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.md,
    padding: 12,
    gap: 4,
  },
  utteranceEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 9.5,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  utteranceHindi: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 15,
    lineHeight: 15 * lineHeights.deva,
    color: colors.ink[900],
  },
  utteranceEnglish: {
    fontFamily: fonts.latn,
    fontSize: 12,
    lineHeight: 12 * lineHeights.latn,
    color: colors.ink[500],
  },
  audioArea: {
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    gap: 4,
  },
  waveformBar: {
    width: 5,
    backgroundColor: colors.primary.base,
    borderRadius: 2,
  },
  likertRow: {
    flexDirection: 'row',
    gap: 8,
  },
  drawerBody: {
    flex: 1,
    gap: 10,
  },
  drawerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drawerEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
  },
  confidenceDots: {
    flexDirection: 'row',
    gap: 6,
  },
  confidenceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.primary.base,
    backgroundColor: 'transparent',
  },
  confidenceDotFilled: {
    backgroundColor: colors.primary.base,
  },
  drawerRationale: {
    fontFamily: fonts.latn,
    fontSize: 14,
    lineHeight: 14 * lineHeights.latn,
    color: colors.ink[700],
  },
  drawerSuggestedScore: {
    fontFamily: fonts.mono,
    fontSize: 11,
    color: colors.primary.base,
    letterSpacing: 0.85,
    marginTop: 4,
  },

  // Item9BlockerView (mirrors Item9Blocker.tsx visual register)
  item9Root: {
    flex: 1,
    backgroundColor: colors.safety.redBg,
  },
  alarmBand: {
    backgroundColor: colors.safety.red,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  alarmText: {
    color: '#ffffff',
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  // Mirrors production Item9Blocker.tsx body (paddingHorizontal: 22,
  // paddingTop: 24, gap: 16) so KIRAN's 42pt tabular-nums number doesn't
  // get adjustsFontSizeToFit'd to invisible under tighter padding.
  item9Body: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 24,
    gap: 16,
  },
  item9Headline: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 24,
    lineHeight: 24 * lineHeights.deva,
    color: colors.ink[900],
  },
  item9Sub: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 14,
    lineHeight: 14 * 1.45,
    color: colors.ink[700],
  },
  helplineStack: {
    flexDirection: 'column',
    gap: 12,
    marginTop: 4,
  },
  item9AckArea: {
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: spacing.xxl,
  },

  // ReferralView (paper-document register)
  referralBody: {
    paddingHorizontal: 22,
    paddingVertical: 16,
    gap: 6,
  },
  referralEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
  },
  referralTitleDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 22,
    lineHeight: 22 * lineHeights.deva,
    color: colors.ink[900],
    marginTop: 4,
  },
  referralTitleLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 14,
    color: colors.ink[500],
  },
  referralIdLine: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.7,
    marginTop: 6,
  },
  referralHairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface.line,
    marginVertical: 12,
  },
  referralScoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  referralScoreNum: {
    fontFamily: fonts.latn,
    fontWeight: weights.bold,
    fontSize: 32,
    color: colors.primary.base,
    fontVariant: ['tabular-nums'],
  },
  referralScoreDenom: {
    fontFamily: fonts.latn,
    fontSize: 13,
    color: colors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  referralSeverityRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 1,
  },
  referralSeverityDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 15,
    color: colors.ink[900],
  },
  referralSeverityLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 12,
    color: colors.ink[500],
  },
  referralItem9Block: {
    backgroundColor: colors.safety.redBg,
    borderWidth: 1,
    borderColor: colors.safety.red,
    borderRadius: radii.md,
    padding: 12,
    gap: 4,
  },
  referralItem9Deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 17,
    color: colors.ink[900],
  },
  referralItem9Trigger: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 12,
    color: colors.ink[700],
    letterSpacing: 0.5,
  },
  referralItem9Body: {
    fontFamily: fonts.latn,
    fontSize: 12,
    lineHeight: 12 * 1.5,
    color: colors.ink[700],
  },
  referralItem9Footer: {
    fontFamily: fonts.mono,
    fontSize: 9.5,
    color: colors.ink[500],
    letterSpacing: 0.7,
    marginTop: 4,
  },
  referralRefLine: {
    fontFamily: fonts.latn,
    fontSize: 11,
    lineHeight: 11 * 1.5,
    color: colors.ink[700],
  },
  referralGenerated: {
    fontFamily: fonts.mono,
    fontSize: 9.5,
    color: colors.ink[400],
    marginTop: 12,
    letterSpacing: 0.4,
  },

  // RecapView
  recapBody: {
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 28,
    gap: 14,
    alignItems: 'center',
  },
  recapCheckCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    borderColor: colors.primary.base,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  recapCheckMark: {
    fontFamily: fonts.latn,
    fontSize: 38,
    fontWeight: weights.bold,
    color: colors.primary.base,
    lineHeight: 40,
  },
  recapTitleDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 24,
    lineHeight: 24 * lineHeights.deva,
    color: colors.ink[900],
  },
  recapTitleLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 14,
    color: colors.ink[500],
  },
  recapResultsCard: {
    width: '100%',
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.lg,
    padding: 16,
    gap: 10,
    marginTop: 10,
    marginBottom: 6,
  },
  recapResultsEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.85,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  recapResultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
  },
  recapResultLabelDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 14,
    color: colors.ink[900],
  },
  recapResultScore: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 14,
    color: colors.ink[700],
    fontVariant: ['tabular-nums'],
  },
  recapPrimaryButton: {
    width: '100%',
    minHeight: 52,
    paddingHorizontal: 18,
    backgroundColor: colors.primary.base,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recapPrimaryButtonText: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 16,
    color: colors.primary.onDark,
  },
  recapSecondaryButton: {
    width: '100%',
    minHeight: 52,
    paddingHorizontal: 18,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.primary.base,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recapSecondaryButtonText: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 16,
    color: colors.primary.base,
  },
});

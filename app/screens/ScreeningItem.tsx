import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ScreeningFooter,
  ProgressIndicator,
  VoiceInputButton,
  LikertButton,
  WhyDrawer,
  LMScoringIndicator,
  AdaptiveFollowupBanner,
  ScoreElisionBanner,
  RecordingErrorToast,
  RecordingCountdownBanner,
  type LikertValue,
} from '../components/primitives';
import { ChevronLeft } from '../assets/icons/ChevronLeft';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, shadows } from '../theme';
import { useNavigation, useRoute } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import {
  selectNextStep,
  selectPrevStep,
  selectLikertAt,
  selectLMResult,
  selectMicPermission,
  selectAudioMode,
} from '../state/session/selectors';
import { sessionReducer } from '../state/session/reducer';
import { type LikertScore, type ScaleKey, type LMScored, SCALE_DISPLAY } from '../state/session/types';
import { PHQ9_ITEMS } from '../data/phq9-items';
import { GAD7_ITEMS } from '../data/gad7-items';
import { SCALE_ANCHORS } from '../data/likert-anchors';
import { useScreeningItemLM, type FixtureInput } from '../hooks/useScreeningItemLM';
import {
  shouldShowAdaptiveFollowupBanner,
  shouldShowScoreElisionBanner,
} from '../lib/screeningItemBanners';
import { useMicrophonePermission } from '../hooks/useMicrophonePermission';
import {
  useAudioCapture,
  AUDIO_MAX_DURATION_SEC,
} from '../hooks/useAudioCapture';
import phase0Fixtures from '../spike/fixtures.json';
import { SHOW_DEV_TOOLS } from '../lib/devFlags';

// Most-used screen — 16 instances per session. Direct port of
// prototype 01 ScreeningItemScreen. 3 linked states:
//   A) IDLE: mic resting, Likert + Why pill below
//   B) RECORDING: mic in 3-ring pulse, listening pill counting up
//   C) DRAWER: WhyDrawer slides up, scrim covers below status bar
//
// Day 3 wires this to session state:
//   - Item content: PHQ9_ITEMS / GAD7_ITEMS (canonical Hindi from
//     phqscreeners.com via data/references/phq9-hindi-english.md)
//   - Likert dispatch: SET_LIKERT to reducer; navigation handles
//     Item-9 trigger routing (PHQ-9 item 9 with Likert ≥ 1 →
//     Item9Blocker via selectNextStep)
//   - Back nav: chevron-left in header; selectPrevStep handles
//     cross-scale back (gad7-0 → phq9-8 per Q-new3)
//   - Selected Likert read from reducer (back-revisit shows prior value)
//
// Day 5 additions:
//   - useScreeningItemLM hook fires lm.complete() against Phase 0
//     fixtures via DEV-only replay buttons. Hook dispatches LM_SCORED
//     (NOT SET_LIKERT — user still taps Likert manually).
//   - Renders LMScoringIndicator in why-pill area while scoring.
//   - Renders ScoreElisionBanner (priority) or AdaptiveFollowupBanner
//     above the Likert row when LM result has elision or low confidence.
//   - WhyDrawer body shows real Cactus rationale + thinking trace +
//     confidence dots when lmResult exists; placeholder when null.
//   - DEV row below WhyPill exposes Phase 0 fixtures matching the
//     current (scale, itemIndex). Stripped from production via __DEV__.

const TOTAL_PHQ9 = 9;
const TOTAL_GAD7 = 7;

/** Day 5 — type-safe Phase 0 fixture extracted into FixtureInput shape. */
type Phase0LikertFixture = {
  id: string;
  item_index: number;
  item_hindi: string;
  patient_utterance: string;
  expected_likert: number;
  expected_severity: string;
};

/** Map Phase 0 fixtures to Day 5 FixtureInput (adds scale + itemIndex camelCase). */
const ALL_PHQ9_FIXTURES: (FixtureInput & { expected_likert: number })[] = (
  phase0Fixtures.likert_classification as Phase0LikertFixture[]
).map(f => ({
  id: f.id,
  scale: 'phq9' as const,
  itemIndex: f.item_index,
  item_hindi: f.item_hindi,
  patient_utterance: f.patient_utterance,
  expected_likert: f.expected_likert,
}));

function fixturesForItem(scale: ScaleKey, itemIndex: number): typeof ALL_PHQ9_FIXTURES {
  return ALL_PHQ9_FIXTURES.filter(
    f => f.scale === scale && f.itemIndex === itemIndex,
  );
}

/** Confidence bucket → number of filled dots (1, 2, or 3). */
function confidenceBucketDots(b: 0.6 | 0.8 | 0.95): 1 | 2 | 3 {
  if (b === 0.6) return 1;
  if (b === 0.8) return 2;
  return 3;
}

/** Confidence bucket → bilingual label. */
function confidenceLabel(b: 0.6 | 0.8 | 0.95): { deva: string; latn: string } {
  if (b === 0.6) return { deva: 'कम', latn: 'low' };
  if (b === 0.8) return { deva: 'मध्यम', latn: 'medium' };
  return { deva: 'उच्च', latn: 'high' };
}

/** Map LM-suggested score (or null if elided) → Hindi anchor label. */
function suggestedAnchorForScore(score: LikertScore | null, scale: ScaleKey): { deva: string; latn: string } | null {
  if (score === null) return null;
  const anchors = SCALE_ANCHORS[scale];
  const a = anchors.find(x => x.value === score);
  if (!a) return null;
  return { deva: a.hi, latn: a.en };
}

export const ScreeningItem = () => {
  const route = useRoute<'ScreeningItem'>();
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();
  const { itemIndex, scale } = route.params;

  const total = scale === 'phq9' ? TOTAL_PHQ9 : TOTAL_GAD7;
  const items = scale === 'phq9' ? PHQ9_ITEMS : GAD7_ITEMS;
  const item = items[itemIndex];
  const anchors = SCALE_ANCHORS[scale];

  const [phase, setPhase] = useState<'idle' | 'recording' | 'drawer'>('idle');

  // M4: max-1-cycle adaptive-followup guard. Set to true on EITHER
  // Skip or Re-record start; banner suppressed thereafter for this
  // screen instance. Back-nav + return creates a fresh component
  // instance so followup can be retried on revisit (acceptable for
  // MVP per plan §M4). Audit also via lmResult.rawArgs.__isFollowup
  // (handles the case where a prior followup result is restored from
  // lmHistory).
  const [followupUsed, setFollowupUsed] = useState(false);

  // M4: ref read by onComplete to set isFollowup=true on the second
  // scoreFixture call. ScreeningItem owns the followup gate; the hook
  // doesn't need to know about cycle counts.
  const isFollowupRecordingRef = useRef(false);

  // Read CURRENT Likert from reducer — back-revisit highlights prior selection.
  const selected = selectLikertAt(state, scale, itemIndex);

  // Day 5: LM hook + persistent LM result for this item
  const { callStatus, scoreFixture } = useScreeningItemLM();
  const lmResult: LMScored | null = selectLMResult(state, scale, itemIndex);

  // Banner priority + M4 suppression conditions live in pure helpers at
  // app/lib/screeningItemBanners.ts (banner pure-function module) with exhaustive
  // Jest coverage at app/__tests__/lib/screeningItemBanners.test.ts. The
  // priority rule (elision > M4) and the three M4 suppression conditions
  // (elision priority / local followupUsed / lmResult is a followup) are
  // documented in that module's docstring.
  const bannerInput = { lmResult, followupUsed };
  const showElisionBanner = shouldShowScoreElisionBanner(bannerInput);
  const showAdaptiveFollowupBanner = shouldShowAdaptiveFollowupBanner(bannerInput);

  // Day 5 Option C — pre-highlight the suggested Likert button.
  // Skip suggestion when:
  //   - no LM result yet (nothing to suggest)
  //   - score elided (no integer to anchor on)
  //   - confidence is low (don't anchor ASHA to a guess we don't trust)
  // The user's manual Likert tap still commits via SET_LIKERT — model
  // suggestion is purely visual; never auto-commits.
  const suggestedScore: LikertScore | null =
    lmResult !== null &&
    !lmResult.scoreElided &&
    lmResult.confidenceBucket !== 0.6 &&
    lmResult.score !== null
      ? lmResult.score
      : null;

  // WhyPill "ready" badge fires when an LM result is available for review,
  // including elided + low-confidence cases (rationale is still useful
  // even when the score itself isn't trusted).
  const lmResultReady = lmResult !== null && callStatus !== 'scoring';

  // Day 6 Milestone 1 — mic permission gating + audio mode flag. The hook
  // re-syncs from native AVAudioSession on mount + AppState 'active'.
  const micPermission = selectMicPermission(state);
  const audioMode = selectAudioMode(state);
  const mic = useMicrophonePermission();

  // Cancellation safety for async onMicTap below: if the screen unmounts
  // while the iOS mic prompt is up (or while the request promise is in
  // flight), don't navigate-into a stale tree post-unmount.
  const mountedRef = useRef(true);
  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Day 6 Milestone 2 — useAudioCapture hook owns the audio session lifecycle:
  // init/start/stop/cancel + the 30-second elapsed timer + auto-stop at the
  // Cactus/Gemma 4 USM encoder cap. onComplete fires on natural stop (user-tap
  // OR auto-stop) with { filePath, durationSec }.
  //
  // strategic pivot (2026-05-10): onComplete now fires the native
  // Gemma 4 audio path directly — single multimodal forward pass via
  // lm.complete({ messages, tools, audio: [filePath] }) per Phase 0 evidence
  // empirical proof. NO Whisper STT step. The WAV file produced by
  // useAudioCapture is 16 kHz mono int16 — exactly the format the USM
  // conformer encoder expects, no conversion needed.
  //
  // useScreeningItemLM.scoreFixture(...audioFilePath...) handles:
  //   - Lazy CactusLM init via initIfNeeded()
  //   - safeReset() between calls (Phase 0 single-turn discipline)
  //   - Privacy tripwire (throws if cloudHandoff: true)
  //   - LM_SCORED action dispatch on success
  //   - Cancellation closure on rapid re-fire / unmount
  //
  // onError fires if AudioRecord.start/stop throws — we reset phase to idle so
  // the mic button returns to its resting state, and the RecordingErrorToast
  // (rendered via audio.error below) gives the user a dismiss affordance.
  const audio = useAudioCapture({
    onComplete: result => {
      if (!mountedRef.current) return;
      setPhase('idle');
      // direct native Gemma audio call. fire-and-forget; the hook
      // dispatches LM_SCORED on success and the screen re-renders with
      // banners + suggested-Likert highlight. mountedRef + the hook's
      // cancelled-flag closure handle navigation-during-scoring cleanly.
      //
      // M4: read isFollowupRecordingRef once (and reset it) so the call
      // is marked as a followup if it was kicked off via the banner's
      // Re-record button. The marker travels into the resulting
      // LMScored.rawArgs.__isFollowup so the banner stays suppressed
      // even if confidence is still low on the second pass.
      const isFollowup = isFollowupRecordingRef.current;
      isFollowupRecordingRef.current = false;
      const runStartedAtMs = Date.now();
      void scoreFixture({
        id: `live-audio${isFollowup ? '-followup' : ''}-${scale}-${itemIndex}-${runStartedAtMs}`,
        scale,
        itemIndex,
        item_hindi: item.hi,
        audioFilePath: result.filePath,
        isFollowup,
      });
    },
    onError: () => {
      // audio.error is set by the hook; rendered below as RecordingErrorToast.
      // M4: clear the followup ref so a fresh mic-tap doesn't get falsely
      // marked as a followup after a recording error.
      isFollowupRecordingRef.current = false;
      if (mountedRef.current) {
        setPhase('idle');
      }
    },
  });

  // DEV-only fixtures matching this screen's (scale, itemIndex)
  const devFixtures = fixturesForItem(scale, itemIndex);

  // Day 6 Milestone 1 — permission-gated mic tap.
  //   - 'likert-only' mode: button is hidden; defense-in-depth no-op here.
  //   - 'recording' phase: tap toggles back to idle (no permission check).
  //   - 'granted' permission: enter recording phase directly.
  //   - 'undetermined' permission: trigger the iOS one-prompt dialog. On
  //     resolve (granted/denied), either enter recording or route to the
  //     MicPermissionDenied screen.
  //   - 'denied' permission: route directly to MicPermissionDenied. The
  //     iOS one-prompt-per-install rule means re-calling request() resolves
  //     'denied' silently without prompting, which would be confusing UX.
  const onMicTap = async () => {
    if (audioMode === 'likert-only') return;
    // Stop branch — fire-and-forget the audio session stop. onComplete handler
    // will reset phase + dispatch the WAV path consumer (milestone 3).
    if (phase === 'recording') {
      setPhase('idle');
      void audio.stop();
      return;
    }
    // De-bounce concurrent taps during the 'stopping' transition window.
    if (audio.status === 'stopping') return;
    if (micPermission === 'granted') {
      setPhase('recording');
      await audio.start();
      // If start threw, hook fires onError which resets phase back to idle
      // + populates audio.error (renders RecordingErrorToast).
      return;
    }
    if (micPermission === 'undetermined') {
      const result = await mic.request();
      if (!mountedRef.current) return;
      if (result === 'granted') {
        setPhase('recording');
        await audio.start();
      } else {
        navigation.navigate('MicPermissionDenied', {
          fromScale: scale,
          fromIndex: itemIndex,
        });
      }
      return;
    }
    // 'denied' — route to recovery surface
    navigation.navigate('MicPermissionDenied', {
      fromScale: scale,
      fromIndex: itemIndex,
    });
  };

  const onLikertSelect = (v: LikertValue) => {
    // If the user taps a Likert mid-recording, the recording is irrelevant
    // (they made the decision themselves). Cancel — discards the WAV without
    // firing onComplete, so milestone 3's transcribe pipeline isn't invoked.
    if (phase === 'recording') {
      setPhase('idle');
      void audio.cancel();
    }
    const action = {
      type: 'SET_LIKERT' as const,
      scale,
      index: itemIndex,
      value: v as LikertScore,
    };
    dispatch(action);
    // Projected state required: selectNextStep reads phq9.item9Positive
    // which the reducer just (potentially) flipped on this dispatch.
    const projected = sessionReducer(state, action);
    const next = selectNextStep(
      { kind: 'screeningItem', scale, index: itemIndex },
      projected,
    );
    if (!next) return;
    const target = stepToNavTarget(next, projected.sessionStartedAt ?? 'session');
    // v2: removed the post-tap setTimeout entirely. The
    // navigator's 300 ms cross-fade transition is the visual
    // "tap registered" feedback. A frozen pause before the
    // transition fires reads as stutter; immediate transition reads
    // as a continuous motion settling into the next screen.
    navigation.navigate(target.name, target.params as any);
  };

  // Day 5 — fire LM against a Phase 0 fixture (DEV-only). Hook handles
  // init + reset + dispatch + cancellation. Result lands in
  // state.lmHistory[`${scale}-${itemIndex}`] for current-screen rendering.
  const onReplayFixture = (fixture: FixtureInput) => {
    // Fire-and-forget; hook persists state internally + dispatches LM_SCORED.
    void scoreFixture(fixture);
  };

  // — M4 banner verification (DEV-only). Injects a synthetic
  // LM_SCORED with confidenceBucket=0.6 to exercise the AdaptiveFollowup
  // banner trigger path without depending on real audio + real model
  // confidence emission. Two flavours:
  //   - asFollowup=false: simulates a first-pass low-confidence result.
  //     Banner SHOULD appear (no suppression conditions met).
  //   - asFollowup=true:  simulates a second-pass low-confidence result
  //     restored from prior screen visit. Banner SHOULD suppress via
  //     priorWasFollowup (rawArgs.__isFollowup === true).
  // Pure-function coverage at app/__tests__/lib/screeningItemBanners.test.ts.
  const onInjectLowConfidenceSynthetic = (asFollowup: boolean) => {
    const synthetic: LMScored = {
      score: 1,
      scoreElided: false,
      rationale:
        '[DEV-SYNTHETIC] Forced low-confidence result for M4 banner verification. No lm.complete() call was made.',
      thinking: null,
      publicRationale:
        'DEV: forced low confidence — verify AdaptiveFollowupBanner ' +
        (asFollowup ? 'SUPPRESSES (priorWasFollowup).' : 'APPEARS.'),
      confidenceRaw: 0.6,
      confidenceBucket: 0.6,
      rawArgs: asFollowup
        ? { __devSynthetic: true, __isFollowup: true }
        : { __devSynthetic: true },
      ttftMs: 0,
      decodeTokens: 0,
      totalTimeMs: 0,
      timestampIso: new Date().toISOString(),
    };
    dispatch({
      type: 'LM_SCORED',
      scale,
      index: itemIndex,
      payload: synthetic,
    });
  };

  // M4 — AdaptiveFollowupBanner Re-record handler. Starts a fresh audio
  // capture marked as a followup (via isFollowupRecordingRef). The second
  // LM call replaces the prior LMScored in lmHistory; banner stays
  // suppressed for the rest of this screen instance regardless of the
  // new call's confidence (max 1 cycle per visit). Permission re-check
  // path is skipped — if the first recording succeeded, permission is
  // granted; if permission was revoked between calls (rare), audio.error
  // surfaces via RecordingErrorToast and the followup ref clears.
  const onReRecordFollowup = async () => {
    setFollowupUsed(true);
    isFollowupRecordingRef.current = true;
    // Cancel any in-flight scoring on the prior call (the cancelled-flag
    // closure in useScreeningItemLM handles this internally on next call).
    // If a recording is somehow still active, stop it cleanly before
    // starting a new one (shouldn't happen — banner is only rendered
    // after callStatus settles, but defense-in-depth).
    if (phase === 'recording') {
      void audio.stop();
    }
    setPhase('recording');
    await audio.start();
  };

  // M4 — AdaptiveFollowupBanner Skip handler. ASHA decides via Likert
  // manually; suppress banner for the rest of this screen instance.
  const onSkipFollowup = () => {
    setFollowupUsed(true);
  };

  const prevStep = selectPrevStep(
    { kind: 'screeningItem', scale, index: itemIndex },
    state,
  );
  const canGoBack = prevStep !== null;
  const onBack = () => {
    if (!prevStep) return;
    const target = stepToNavTarget(prevStep, state.sessionStartedAt ?? 'session');
    navigation.navigate(target.name, target.params as any);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="screening-item-screen">
      <View style={styles.headerRow}>
        {canGoBack ? (
          <Pressable
            onPress={onBack}
            style={styles.backButton}
            testID="screening-item-back"
            accessibilityRole="button"
            accessibilityLabel="Back to previous item. पिछले प्रश्न पर वापस"
          >
            <ChevronLeft size={20} color={colors.primary.base} />
            <Text style={styles.backLabel}>Back</Text>
          </Pressable>
        ) : (
          <View style={styles.backSpacer} />
        )}
        <View style={styles.progressContainer}>
          <ProgressIndicator scale={SCALE_DISPLAY[scale]} current={itemIndex + 1} total={total} />
        </View>
        <View style={styles.backSpacer} />
      </View>

      <ScrollView
        style={styles.bodyScroll}
        contentContainerStyle={styles.bodyScrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {audio.error ? (
          <RecordingErrorToast onDismiss={audio.dismissError} />
        ) : null}

        {audio.countdownActive ? (
          <RecordingCountdownBanner
            remainingSec={Math.max(0, AUDIO_MAX_DURATION_SEC - audio.elapsed)}
            totalSec={AUDIO_MAX_DURATION_SEC}
          />
        ) : null}

        <View style={styles.questionCard}>
          <View style={styles.eyebrowRow}>
            <Text style={styles.eyebrowDeva}>पिछले 2 हफ़्तों में, आप कितनी बार…</Text>
          </View>
          <Text style={styles.eyebrowLatn}>Over the last 2 weeks, how often…</Text>
          <Text style={styles.questionDeva}>{item.hi}</Text>
          <Text style={styles.questionLatn}>{item.en}</Text>
        </View>

        <View style={styles.micArea}>
          {audioMode === 'voice' ? (
            <VoiceInputButton
              recording={phase === 'recording'}
              onPress={onMicTap}
            />
          ) : null}
          {phase === 'recording' ? (
            <View style={styles.recordingCaption}>
              <Text style={styles.recordingDeva}>सुन रहा हूँ</Text>
              <Text style={styles.recordingMono}>
                {' · LISTENING · 0:'}{String(audio.elapsed).padStart(2, '0')}
              </Text>
            </View>
          ) : audioMode === 'likert-only' ? (
            <View style={styles.idleCaption}>
              <Text style={styles.idleDeva}>केवल Likert मोड</Text>
              <Text style={styles.idleLatn}>Likert-only mode</Text>
            </View>
          ) : (
            <View style={styles.idleCaption}>
              <Text style={styles.idleDeva}>बोलिए या नीचे से चुनिए</Text>
              <Text style={styles.idleLatn}>Speak — or choose below</Text>
            </View>
          )}
        </View>

        {showElisionBanner ? <ScoreElisionBanner /> : null}
        {showAdaptiveFollowupBanner ? (
          <AdaptiveFollowupBanner
            onReRecord={onReRecordFollowup}
            onSkip={onSkipFollowup}
            voiceAvailable={audioMode === 'voice'}
          />
        ) : null}

        <View style={styles.likertRow}>
          {anchors.map(a => (
            <LikertButton
              key={a.value}
              value={a.value as LikertValue}
              label={{ deva: a.hi, latn: a.en }}
              selected={selected === a.value}
              suggested={suggestedScore === a.value}
              onPress={() => onLikertSelect(a.value as LikertValue)}
            />
          ))}
        </View>

        {callStatus === 'scoring' ? (
          <LMScoringIndicator />
        ) : (
          <Pressable
            style={[styles.whyPill, lmResultReady && styles.whyPillReady]}
            onPress={() => setPhase('drawer')}
            testID="why-pill"
            accessibilityRole="button"
            accessibilityLabel={
              lmResultReady
                ? 'Model reasoning ready. Tap to review. क्यों?'
                : 'Why this score? क्यों?'
            }
          >
            {lmResultReady ? (
              <View style={styles.whyPillReadyDot} testID="why-pill-ready-dot" />
            ) : null}
            <Text style={styles.whyDeva}>क्यों?</Text>
            <Text style={styles.whyLatn}>· Why this?</Text>
          </Pressable>
        )}

        {__DEV__ && SHOW_DEV_TOOLS && devFixtures.length > 0 ? (
          <View style={styles.devRow} testID="day5-dev-row">
            <Text style={styles.devEyebrow}>DAY 5 DEV · FIXTURE REPLAY</Text>
            <View style={styles.devButtonRow}>
              {devFixtures.map((f, i) => (
                <Pressable
                  key={f.id}
                  onPress={() => onReplayFixture(f)}
                  style={styles.devButton}
                  testID={`replay-fixture-${f.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Replay Phase 0 fixture ${f.id} (expected Likert ${f.expected_likert})`}
                  disabled={callStatus === 'scoring'}
                >
                  <Text style={styles.devButtonText}>
                    {`#${i + 1} · L${f.expected_likert}`}
                  </Text>
                  <Text style={styles.devButtonSub}>{f.id.split('-').slice(2, 4).join('-')}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {__DEV__ && SHOW_DEV_TOOLS ? (
          <View style={styles.devRow} testID="round22-m4-inject-row">
            <Text style={styles.devEyebrow}>DEV · M4 SYNTHETIC INJECT</Text>
            <View style={styles.devButtonRow}>
              <Pressable
                onPress={() => onInjectLowConfidenceSynthetic(false)}
                style={styles.devButton}
                testID="inject-low-conf"
                accessibilityRole="button"
                accessibilityLabel="Inject synthetic low-confidence LM result. AdaptiveFollowupBanner should appear."
                disabled={callStatus === 'scoring'}
              >
                <Text style={styles.devButtonText}>Inject 0.6</Text>
                <Text style={styles.devButtonSub}>banner appears</Text>
              </Pressable>
              <Pressable
                onPress={() => onInjectLowConfidenceSynthetic(true)}
                style={styles.devButton}
                testID="inject-low-conf-followup"
                accessibilityRole="button"
                accessibilityLabel="Inject synthetic low-confidence followup LM result. AdaptiveFollowupBanner should suppress via priorWasFollowup."
                disabled={callStatus === 'scoring'}
              >
                <Text style={styles.devButtonText}>Inject 0.6 + followup</Text>
                <Text style={styles.devButtonSub}>banner suppresses</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <ScreeningFooter />

      <WhyDrawer visible={phase === 'drawer'} onClose={() => setPhase('idle')}>
        <WhyDrawerBody lmResult={lmResult} scale={scale} />
      </WhyDrawer>
    </SafeAreaView>
  );
};

interface WhyDrawerBodyProps {
  lmResult: LMScored | null;
  scale: ScaleKey;
}

/**
 * Day 5 — drawer body. Renders LM rationale + thinking + confidence
 * dots when lmResult exists; placeholder when null. Splits out for
 * readability + future testability.
 */
const WhyDrawerBody = ({ lmResult, scale }: WhyDrawerBodyProps) => {
  if (!lmResult) {
    return (
      <View style={styles.drawerBody}>
        <Text style={styles.drawerParagraph}>
          No model run for this item yet. {__DEV__ && SHOW_DEV_TOOLS ? 'Tap a fixture button below the Likert row to score this item, or use the Day 5 batch button in Phase 0 Harness.' : 'The model will score the patient response once recording stops. CPU prefill can take 15–30 seconds in this build.'}
        </Text>
      </View>
    );
  }

  const suggested = suggestedAnchorForScore(lmResult.score, scale);
  const dots = confidenceBucketDots(lmResult.confidenceBucket);
  const confLabel = confidenceLabel(lmResult.confidenceBucket);

  return (
    <View style={styles.drawerBody}>
      <View style={styles.suggestedCard}>
        <Text style={styles.suggestedEyebrow}>
          {lmResult.scoreElided ? 'SCORE NOT EMITTED · स्कोर नहीं' : 'SUGGESTED · सुझाव'}
        </Text>
        {suggested ? (
          <>
            <Text style={styles.suggestedDeva}>{suggested.deva}</Text>
            <Text style={styles.suggestedLatn}>
              {`${suggested.latn} · score ${lmResult.score}`}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.suggestedDeva}>—</Text>
            <Text style={styles.suggestedLatn}>
              Model emitted rationale only — please choose Likert below
            </Text>
          </>
        )}
      </View>

      <Text style={styles.drawerParagraph}>{lmResult.publicRationale}</Text>

      {lmResult.thinking ? (
        <View style={styles.thinkingSection} testID="thinking-section">
          <Text style={styles.thinkingEyebrow}>
            REASONING · तर्क (fine-tune trace)
          </Text>
          <Text style={styles.thinkingText}>{lmResult.thinking}</Text>
        </View>
      ) : null}

      <View style={styles.confidenceRow}>
        {[0, 1, 2].map(i => (
          <View
            key={i}
            style={[
              styles.confidenceDot,
              i < dots ? styles.confidenceDotActive : styles.confidenceDotPlaceholder,
            ]}
          />
        ))}
        <Text style={styles.confidenceDeva}>{confLabel.deva}</Text>
        <Text style={styles.confidenceLatn}>
          {`· ${confLabel.latn} (${lmResult.confidenceBucket})`}
          {lmResult.confidenceRaw !== lmResult.confidenceBucket
            ? ` · raw ${lmResult.confidenceRaw}`
            : ''}
        </Text>
      </View>

      <Text style={styles.metaLine}>
        {`${Math.round(lmResult.totalTimeMs)}ms · ${lmResult.decodeTokens} tokens · TTFT ${Math.round(lmResult.ttftMs)}ms`}
      </Text>

      <Text style={styles.drawerFootnote}>
        Reasoning generated locally. The ASHA worker selects the final response — model output is advisory only.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 4,
  },
  backButton: {
    minWidth: 60,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
  },
  backLabel: {
    color: colors.primary.base,
    fontFamily: fonts.latn,
    fontSize: 14,
    fontWeight: weights.med,
  },
  backSpacer: { width: 60, height: 40 },
  progressContainer: { flex: 1, alignItems: 'center' },
  bodyScroll: {
    flex: 1,
  },
  bodyScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  questionCard: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.lg,
    padding: 18,
    gap: 6,
    ...shadows.s1,
  },
  eyebrowRow: { flexDirection: 'row' },
  eyebrowDeva: {
    fontFamily: fonts.deva,
    fontSize: 11,
    color: colors.ink[500],
  },
  eyebrowLatn: {
    fontFamily: fonts.latn,
    fontSize: 11,
    color: colors.ink[400],
    marginBottom: 4,
  },
  questionDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 28,
    lineHeight: 28 * lineHeights.deva,
    color: colors.ink[900],
  },
  questionLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 16,
    lineHeight: 16 * lineHeights.latn,
    color: colors.ink[500],
  },
  micArea: {
    alignItems: 'center',
    gap: 14,
    paddingVertical: 4,
  },
  recordingCaption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  recordingDeva: {
    fontFamily: fonts.deva,
    fontSize: 12,
    fontWeight: weights.med,
    color: colors.ink[900],
  },
  recordingMono: {
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    color: colors.ink[500],
    letterSpacing: 0.7,
  },
  idleCaption: { alignItems: 'center', gap: 2 },
  idleDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.med,
    fontSize: 14,
    lineHeight: 14 * lineHeights.deva,
    color: colors.ink[700],
  },
  idleLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[500],
  },
  likertRow: {
    flexDirection: 'row',
    gap: 10,
  },
  whyPill: {
    alignSelf: 'center',
    minHeight: 56,
    paddingHorizontal: 18,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...shadows.s1,
  },
  // Day 5 Option C — "ready" state when an LM result is available
  whyPillReady: {
    borderColor: colors.primary.base,
    borderWidth: 1.5,
    backgroundColor: colors.teal[50],
  },
  whyPillReadyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary.base,
  },
  whyDeva: {
    fontFamily: fonts.deva,
    fontSize: 14,
    fontWeight: weights.semi,
    color: colors.ink[900],
  },
  whyLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    fontWeight: weights.med,
    color: colors.ink[500],
  },
  // Day 5 DEV row
  devRow: {
    backgroundColor: colors.surface.recessed,
    borderRadius: radii.md,
    padding: 10,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.surface.lineStrong,
    borderStyle: 'dashed',
  },
  devEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 9,
    color: colors.ink[500],
    letterSpacing: 0.7,
  },
  devButtonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  devButton: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 72,
    alignItems: 'center',
  },
  devButtonText: {
    fontFamily: fonts.mono,
    fontSize: 11,
    color: colors.ink[700],
    fontWeight: weights.semi,
  },
  devButtonSub: {
    fontFamily: fonts.mono,
    fontSize: 9,
    color: colors.ink[500],
    marginTop: 1,
  },
  // Drawer body
  drawerBody: { flex: 1, gap: 12 },
  drawerParagraph: {
    fontFamily: fonts.latn,
    fontSize: 14.5,
    lineHeight: 14.5 * 1.5,
    color: colors.ink[700],
  },
  drawerFootnote: {
    fontFamily: fonts.latn,
    fontSize: 11.5,
    lineHeight: 11.5 * 1.5,
    color: colors.ink[500],
  },
  metaLine: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.5,
  },
  suggestedCard: {
    backgroundColor: colors.surface.recessed,
    borderRadius: radii.sm + 2,
    padding: 12,
    gap: 4,
  },
  suggestedEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.ink[500],
    letterSpacing: 0.7,
  },
  suggestedDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 15,
    lineHeight: 15 * lineHeights.deva,
    color: colors.ink[900],
  },
  suggestedLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[500],
  },
  thinkingSection: {
    backgroundColor: colors.teal[50],
    borderRadius: radii.sm + 2,
    padding: 10,
    gap: 4,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary.base,
  },
  thinkingEyebrow: {
    fontFamily: fonts.mono,
    fontSize: 9.5,
    color: colors.ink[700],
    letterSpacing: 0.7,
  },
  thinkingText: {
    fontFamily: fonts.latn,
    fontSize: 12.5,
    fontStyle: 'italic',
    lineHeight: 12.5 * 1.55,
    color: colors.ink[700],
  },
  confidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  confidenceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  confidenceDotActive: {
    backgroundColor: colors.primary.base,
  },
  confidenceDotPlaceholder: {
    backgroundColor: colors.surface.lineStrong,
  },
  confidenceDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 13,
    color: colors.ink[900],
    marginLeft: 6,
  },
  confidenceLatn: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[500],
  },
});

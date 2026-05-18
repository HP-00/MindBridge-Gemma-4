import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, NativeModules } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect, Path } from 'react-native-svg';
import { ScreeningFooter } from '../components/primitives';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, shadows } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep } from '../state/session/selectors';
import { CONSENT_SCRIPT } from '../lib/consentContent';

// Pre-recorded Hindi consent screen. Two states: paused / playing.
// Real audio playback via NativePaths.playWav (AVAudioPlayer bridge —
// see app/ios/MindBridge/NativePaths.swift). The consent WAV is
// synthesized by scripts/generate-consent-audio.ts and bundled into
// the app via the consent-audio PBXFileSystemSynchronizedRootGroup.

type NativePathsModule = {
  bundlePath: string;
  playWav?: (path: string) => Promise<{ durationMs: number }>;
  stopWav?: () => Promise<void>;
};
const NativePaths = NativeModules.NativePaths as NativePathsModule;
const CONSENT_AUDIO_PATH = `${NativePaths?.bundlePath ?? ''}/${CONSENT_SCRIPT.audioFilename}`;

export const Consent = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();
  const [playing, setPlaying] = useState(false);
  const [posMs, setPosMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);

  const onConfirm = () => {
    dispatch({ type: 'CONSENT_CONFIRMED' });
    const next = selectNextStep({ kind: 'consent' }, state);
    if (next) {
      const target = stepToNavTarget(next, state.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }
  };

  useEffect(() => {
    if (!playing) return;
    const startedAt = Date.now() - posMs;
    const t = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (durationMs > 0 && elapsed >= durationMs) {
        setPlaying(false);
        setPosMs(durationMs);
      } else {
        setPosMs(elapsed);
      }
    }, 100);
    return () => clearInterval(t);
    // posMs intentionally omitted from deps — captured on play-start,
    // tick recomputes from startedAt to avoid re-creating the interval.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, durationMs]);

  const onTogglePlay = async () => {
    if (playing) {
      try {
        await NativePaths.stopWav?.();
      } catch {
        // best-effort; ignore stopWav failures
      }
      setPlaying(false);
      return;
    }
    // AVAudioPlayer bridge plays from start each time (no seek)
    setPosMs(0);
    setPlaying(true);
    try {
      const result = await NativePaths.playWav?.(CONSENT_AUDIO_PATH);
      if (result?.durationMs) setDurationMs(result.durationMs);
    } catch {
      setPlaying(false);
    }
  };

  const pct = durationMs > 0 ? Math.min(100, (posMs / durationMs) * 100) : 0;
  const completed = durationMs > 0 && posMs >= durationMs && !playing;
  const fmt = (ms: number) => `0:${String(Math.floor(ms / 1000)).padStart(2, '0')}`;
  const totalDisplay = durationMs > 0 ? fmt(durationMs) : '0:00';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="consent-screen">
      <View style={styles.breadcrumb}>
        <Text style={styles.breadcrumbMono}>STEP 1 OF 2</Text>
        <Text style={styles.breadcrumbDeva}> · चरण 1, 2 में से · </Text>
        <Text style={styles.breadcrumbMono}>CONSENT</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View>
          <Text style={styles.headlineDeva}>रोगी को सहमति का पाठ</Text>
          <Text style={styles.headlineLatn}>Patient consent · pre-recorded</Text>
        </View>

        <View style={styles.playerCard}>
          <Pressable
            style={styles.playButton}
            onPress={onTogglePlay}
            testID={playing ? 'consent-pause' : 'consent-play'}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause consent audio' : 'Play consent audio'}
          >
            {playing ? (
              <Svg width={26} height={26} viewBox="0 0 24 24">
                <Rect x="6" y="5" width="4" height="14" rx="1" fill="#fff" />
                <Rect x="14" y="5" width="4" height="14" rx="1" fill="#fff" />
              </Svg>
            ) : (
              <Svg width={28} height={28} viewBox="0 0 24 24">
                <Path d="M7 4.5v15l13-7.5z" fill="#fff" />
              </Svg>
            )}
          </Pressable>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>
          <View style={styles.timeRow}>
            <Text style={styles.timeMono}>{fmt(posMs)}</Text>
            <Text style={styles.timeMono}>{totalDisplay}</Text>
          </View>
          {playing && (
            <View style={styles.playingPill}>
              <Text style={styles.playingDeva}>सुना जा रहा है</Text>
              <Text style={styles.playingMono}> · PLAYING</Text>
            </View>
          )}
        </View>

        <View style={styles.captionCard}>
          <Text style={styles.captionDeva}>{CONSENT_SCRIPT.hindi}</Text>
          <Text style={styles.captionLatn}>{CONSENT_SCRIPT.english}</Text>
        </View>
      </ScrollView>

      <View style={styles.footerArea}>
        <Pressable
          style={styles.secondaryBtn}
          onPress={onConfirm}
          testID="consent-advance"
          accessibilityRole="button"
          accessibilityLabel={
            playing
              ? 'Confirm consent now. अभी सहमति दर्ज करें'
              : completed
              ? 'Confirm consent. सहमति दर्ज करें'
              : 'Skip playback and record consent. पाठ छोड़ें और सहमति दर्ज करें'
          }
        >
          <Text style={styles.secondaryDeva}>
            {playing
              ? 'अभी सहमति दर्ज करें'
              : completed
              ? 'सहमति दर्ज करें'
              : 'पाठ छोड़ें और सहमति दर्ज करें'}
          </Text>
          <Text style={styles.secondaryLatn}>
            {playing
              ? 'Confirm consent now'
              : completed
              ? 'Confirm consent'
              : 'Skip playback and record consent'}
          </Text>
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
  playerCard: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.lg,
    padding: 20,
    alignItems: 'center',
    gap: 14,
    ...shadows.s1,
  },
  playButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primary.base,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.s2,
  },
  progressTrack: {
    width: '100%',
    height: 4,
    backgroundColor: colors.surface.recessed,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary.base,
  },
  timeRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeMono: {
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    color: colors.ink[500],
  },
  playingPill: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  playingDeva: {
    fontFamily: fonts.deva,
    fontSize: 11,
    color: colors.ink[700],
  },
  playingMono: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.8,
  },
  captionCard: {
    backgroundColor: colors.surface.recessed,
    borderRadius: radii.sm + 2,
    padding: 14,
    gap: 8,
  },
  captionDeva: {
    fontFamily: fonts.deva,
    fontSize: 15,
    fontWeight: weights.med,
    lineHeight: 15 * 1.6,
    color: colors.ink[900],
  },
  captionLatn: {
    fontFamily: fonts.latn,
    fontSize: 12.5,
    lineHeight: 12.5 * 1.5,
    color: colors.ink[500],
  },
  footerArea: {
    paddingHorizontal: 22,
    paddingBottom: 6,
  },
  secondaryBtn: {
    width: '100%',
    minHeight: 64,
    paddingVertical: 8,
    paddingHorizontal: 18,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.lineStrong,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  secondaryDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 15,
    lineHeight: 15 * lineHeights.deva,
    color: colors.ink[900],
  },
  secondaryLatn: {
    fontFamily: fonts.latn,
    fontSize: 12.5,
    color: colors.ink[500],
  },
});

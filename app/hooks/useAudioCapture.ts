/**
 * MindBridge — useAudioCapture hook (Day 6 Milestone 2).
 *
 * Wraps `react-native-audio-record@0.2.2` in a state-machine hook with:
 *   - 30-second auto-stop at the Gemma 4 USM encoder limit (40ms frame
 *     duration × 750 frames = 30s context window). Cap is shared with
 *     Whisper-small via CactusSTT in milestone 3.
 *   - Countdown signal (`countdownActive`) at 25s so the UI can surface
 *     prototype 09 State C's banner before the auto-stop fires.
 *   - Single-recording-at-a-time invariant via status state machine
 *     (idle → recording → stopping → idle, plus error transitions).
 *   - Best-effort cleanup on unmount: fires a no-await `stop()` to avoid
 *     leaking the iOS audio session if the screen unmounts mid-record.
 *   - Callback-ref pattern for `onComplete` / `onError` so the hook's
 *     internal timer always sees the latest handler without re-registering
 *     on every render (critical because handlers typically close over
 *     reducer state that changes per render).
 *
 * Format: 16 kHz mono int16 WAV. Matches Whisper-small's expected input
 * format (CactusSTT consumes 16 kHz mono PCM directly) and the USM
 * conformer encoder's frame-rate assumption. Don't change without
 * coordinating with the milestone 3 transcribe pipeline.
 *
 * iOS sim caveat: AudioRecord.start() runs cleanly on iPhone 17 Pro sim,
 * but the WAV file may be silent (sim has no real mic by default — host
 * Mac's mic is used if available). State machine + timer + auto-stop
 * are all sim-testable; actual audio quality requires iPhone 14 Pro Max
 * device verification (milestone 2b).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import AudioRecord from 'react-native-audio-record';

/** Cactus/Gemma 4 USM encoder frame-budget cap. */
export const AUDIO_MAX_DURATION_SEC = 30;

/** Surface countdown UI this many seconds before max. */
export const AUDIO_COUNTDOWN_THRESHOLD_SEC = 25;

const AUDIO_OPTIONS = {
  sampleRate: 16000,
  channels: 1,
  bitsPerSample: 16,
  audioSource: 6,
  wavFile: 'mindbridge-capture.wav',
};

export type AudioCaptureStatus = 'idle' | 'recording' | 'stopping' | 'error';

export type AudioCaptureResult = {
  /** Absolute path to the produced WAV file. */
  filePath: string;
  /** Wall-clock recording duration in seconds (clamped to AUDIO_MAX_DURATION_SEC). */
  durationSec: number;
};

export type AudioCaptureError = {
  code: 'start_failed' | 'stop_failed';
  message: string;
};

export type UseAudioCaptureOptions = {
  /** Fired on natural completion (user-stop OR 30s auto-stop). */
  onComplete?: (result: AudioCaptureResult) => void;
  /** Fired when start() or stop() throws. */
  onError?: (err: AudioCaptureError) => void;
};

export type UseAudioCaptureResult = {
  status: AudioCaptureStatus;
  /** Seconds elapsed in current recording; always 0 when status is 'idle'. */
  elapsed: number;
  /** True when elapsed has reached the countdown threshold but not yet max. */
  countdownActive: boolean;
  /** Last error, or null. Cleared when start() is called again. */
  error: AudioCaptureError | null;
  start: () => Promise<void>;
  /**
   * Stop and resolve the WAV path + duration. Returns null if not currently
   * recording (e.g. concurrent stop, or already auto-stopped). onComplete
   * also fires on the resolved result; both surface the same payload.
   */
  stop: () => Promise<AudioCaptureResult | null>;
  /** Stop without firing onComplete. For unmount / navigation cleanup. */
  cancel: () => Promise<void>;
  /** Clear the error state (e.g. when the user dismisses an error toast). */
  dismissError: () => void;
};

export function useAudioCapture(options: UseAudioCaptureOptions = {}): UseAudioCaptureResult {
  const [status, setStatusState] = useState<AudioCaptureStatus>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<AudioCaptureError | null>(null);

  /**
   * Synchronous mirror of `status` for decision logic. React 18+ defers
   * setState updaters to the commit phase, so the `setStatusState(prev => ...)`
   * pattern can't be used for synchronous control-flow checks (e.g. "if
   * already recording, bail"). statusRef + the updateStatus helper keep
   * ref + state in lockstep so synchronous reads via statusRef.current
   * reflect the latest dispatched value immediately.
   */
  const statusRef = useRef<AudioCaptureStatus>('idle');
  const setStatus = useCallback((next: AudioCaptureStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const initializedRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Latest user-supplied callbacks; refs so the timer's auto-stop closure stays current. */
  const onCompleteRef = useRef(options.onComplete);
  const onErrorRef = useRef(options.onError);
  onCompleteRef.current = options.onComplete;
  onErrorRef.current = options.onError;
  /** Self-reference for the stop callback so the auto-stop timer can call it. */
  const stopRef = useRef<(() => Promise<AudioCaptureResult | null>) | null>(null);

  const clearTimerInterval = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  // Cleanup on unmount: best-effort stop + clear timer. Don't await — caller
  // is unmounting so the result is unwanted regardless.
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      clearTimerInterval();
      if (initializedRef.current) {
        try {
          void AudioRecord.stop();
        } catch {
          // best-effort
        }
      }
    };
  }, [clearTimerInterval]);

  const ensureInit = useCallback(() => {
    if (initializedRef.current) return;
    AudioRecord.init(AUDIO_OPTIONS);
    // Register a no-op 'data' listener. The package's iOS implementation
    // emits buffer chunks via NativeEventEmitter regardless of whether
    // we use them — without a registered listener, RN's emitter logs
    // "Sending 'data' with no listeners registered" once per emit. We
    // use the file-path approach (AudioRecord.stop() resolves to the
    // WAV path) so the chunks are unused; the no-op listener silences
    // the noise without changing functional behavior.
    AudioRecord.on('data', () => {});
    initializedRef.current = true;
  }, []);

  const stop = useCallback(async (): Promise<AudioCaptureResult | null> => {
    clearTimerInterval();
    // Synchronous read via statusRef — React 18 setState updaters defer
    // to the commit phase, so we can't rely on `setStatus(prev => ...)` for
    // synchronous control flow. statusRef + setStatus stay in lockstep
    // via the updateStatus helper at the top of the hook.
    if (statusRef.current !== 'recording') {
      return null;
    }
    setStatus('stopping');

    try {
      const filePath = await AudioRecord.stop();
      const startedAt = startedAtRef.current;
      const durationSec = startedAt
        ? Math.min((Date.now() - startedAt) / 1000, AUDIO_MAX_DURATION_SEC)
        : 0;
      startedAtRef.current = null;
      if (mountedRef.current) {
        setStatus('idle');
        setElapsed(0);
      }
      const result: AudioCaptureResult = { filePath, durationSec };
      onCompleteRef.current?.(result);
      return result;
    } catch (e) {
      const err: AudioCaptureError = {
        code: 'stop_failed',
        message: e instanceof Error ? e.message : String(e),
      };
      startedAtRef.current = null;
      if (mountedRef.current) {
        setStatus('error');
        setError(err);
        setElapsed(0);
      }
      onErrorRef.current?.(err);
      return null;
    }
  }, [clearTimerInterval, setStatus]);

  // Keep stopRef pointing at the latest stop callback so the timer's
  // auto-stop can invoke it without stale closures.
  stopRef.current = stop;

  const startTimer = useCallback(() => {
    clearTimerInterval();
    setElapsed(0);
    intervalRef.current = setInterval(() => {
      if (!mountedRef.current) return;
      setElapsed(prev => {
        const next = Math.min(prev + 1, AUDIO_MAX_DURATION_SEC);
        if (next >= AUDIO_MAX_DURATION_SEC) {
          // Auto-stop. Fire-and-forget — stop() handles status transition,
          // onComplete dispatch, and cleanup. Stale-closure-safe via stopRef.
          void stopRef.current?.();
        }
        return next;
      });
    }, 1000);
  }, [clearTimerInterval]);

  const start = useCallback(async () => {
    setError(null);
    try {
      ensureInit();
      AudioRecord.start();
      startedAtRef.current = Date.now();
      if (!mountedRef.current) {
        // Unmounted between init and now — best-effort stop, swallow the recording.
        try {
          await AudioRecord.stop();
        } catch {
          // ignore
        }
        return;
      }
      setStatus('recording');
      startTimer();
    } catch (e) {
      const err: AudioCaptureError = {
        code: 'start_failed',
        message: e instanceof Error ? e.message : String(e),
      };
      if (mountedRef.current) {
        setStatus('error');
        setError(err);
      }
      onErrorRef.current?.(err);
    }
  }, [ensureInit, startTimer, setStatus]);

  const cancel = useCallback(async () => {
    clearTimerInterval();
    const wasRecording = statusRef.current === 'recording';
    if (wasRecording) {
      setStatus('stopping');
      try {
        await AudioRecord.stop();
      } catch {
        // Ignore stop errors on cancel — caller is bailing out anyway.
      }
    }
    startedAtRef.current = null;
    if (mountedRef.current) {
      setStatus('idle');
      setElapsed(0);
      setError(null);
    }
  }, [clearTimerInterval, setStatus]);

  const dismissError = useCallback(() => {
    setError(null);
    if (statusRef.current === 'error') {
      setStatus('idle');
    }
  }, [setStatus]);

  const countdownActive =
    status === 'recording' &&
    elapsed >= AUDIO_COUNTDOWN_THRESHOLD_SEC &&
    elapsed < AUDIO_MAX_DURATION_SEC;

  return {
    status,
    elapsed,
    countdownActive,
    error,
    start,
    stop,
    cancel,
    dismissError,
  };
}

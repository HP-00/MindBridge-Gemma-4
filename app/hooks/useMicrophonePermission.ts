/**
 * MindBridge — useMicrophonePermission hook (Day 6 Milestone 1).
 *
 * Bridges the iOS native MicrophonePermission module to the SessionState
 * reducer slice. Provides three operations:
 *
 *   - status: live read of state.permissions.microphone (kept in sync with
 *     AVAudioSession.recordPermission via mount + AppState 'active' listener)
 *   - request(): fire the iOS one-prompt-per-install dialog. Dedupes
 *     concurrent re-taps via inFlight ref. Dispatches SET_MICROPHONE_PERMISSION
 *     on resolve. Returns the resulting status.
 *   - openSettings(): wraps Linking.openSettings() for the
 *     MicPermissionDenied recovery affordance. Lands at the app's root
 *     Settings page (iOS 18 broke App-prefs:Privacy direct deep-links).
 *
 * Three refs guard against React lifecycle hazards:
 *
 *   - mounted: cleanup ref. Cleared on unmount; gates dispatch into a
 *     stale tree if request() resolves after the component is gone.
 *     Mirrors the cancelled-flag closure pattern in useScreeningItemLM.
 *
 *   - inFlight: dedupes concurrent re-taps. iOS only ever fires one
 *     prompt at a time, so a second tap during in-flight is a no-op
 *     that returns current status.
 *
 *   - statusRef: holds the latest reducer status without forcing the
 *     mount-effect to re-run on every change. The mount-effect's
 *     [dispatch] dep array makes it a one-time setup; statusRef lets
 *     the inner sync() callback compare against fresh reducer state
 *     even though the closure was captured on first render.
 *
 * AppState 'active' listener handles the user-grants-via-Settings-then-
 * returns flow: when the user accepts after rejecting in-app, leaves to
 * Settings, flips the toggle, and returns, the foreground transition
 * triggers a fresh checkStatus() and the reducer updates.
 *
 * INITIAL_STATE.permissions.microphone is 'undetermined'; the mount
 * effect re-syncs from native on first ScreeningItem mount, so on
 * fresh session START_SESSION the cycle restarts cleanly without
 * flicker visible to the user.
 */

import { useCallback, useEffect, useRef } from 'react';
import { AppState, Linking, type AppStateStatus } from 'react-native';
import {
  checkMicrophoneStatus,
  requestMicrophonePermission,
  type MicPermissionStatus,
} from '../lib/microphonePermission';
import {
  useSessionState,
  useSessionDispatch,
} from '../state/session/SessionContext';

export type UseMicrophonePermissionResult = {
  status: MicPermissionStatus;
  request: () => Promise<MicPermissionStatus>;
  openSettings: () => void;
};

export function useMicrophonePermission(): UseMicrophonePermissionResult {
  const dispatch = useSessionDispatch();
  const state = useSessionState();
  const status = state.permissions.microphone;

  const inFlight = useRef(false);
  const mounted = useRef(true);
  const statusRef = useRef(status);
  statusRef.current = status;

  // Lifetime: clear mounted flag on unmount so any in-flight native
  // promise resolution doesn't dispatch into a stale tree.
  useEffect(() => {
    return () => {
      mounted.current = false;
    };
  }, []);

  // Re-sync from native on mount + AppState 'active'. Handles the user-
  // grants-via-Settings-then-returns flow: foreground transition triggers
  // a fresh native read, dispatches if reducer is out of date.
  useEffect(() => {
    let active = true;
    const sync = async () => {
      try {
        const native = await checkMicrophoneStatus();
        if (active && mounted.current && native !== statusRef.current) {
          dispatch({ type: 'SET_MICROPHONE_PERMISSION', status: native });
        }
      } catch {
        // Silent: native module may not be linked during HMR before a
        // rebuild; UI guards against this case by treating status as the
        // reducer value (which is 'undetermined' on first mount).
      }
    };
    void sync();
    const onChange = (s: AppStateStatus) => {
      if (s === 'active') void sync();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => {
      active = false;
      sub.remove();
    };
  }, [dispatch]);

  const request = useCallback(async (): Promise<MicPermissionStatus> => {
    // Dedupe concurrent re-taps: iOS fires one prompt at a time; a
    // second tap during in-flight is a no-op that returns current status.
    if (inFlight.current) return statusRef.current;
    inFlight.current = true;
    try {
      const result = await requestMicrophonePermission();
      if (mounted.current) {
        dispatch({ type: 'SET_MICROPHONE_PERMISSION', status: result });
      }
      return result;
    } catch {
      // Native module not linked — surface as current status, let caller
      // route to MicPermissionDenied via a separate path.
      return statusRef.current;
    } finally {
      inFlight.current = false;
    }
  }, [dispatch]);

  const openSettings = useCallback(() => {
    void Linking.openSettings().catch(() => {
      // Linking.openSettings is supported on all iOS versions we target;
      // catch is purely defensive against unforeseen platform issues.
    });
  }, []);

  return { status, request, openSettings };
}

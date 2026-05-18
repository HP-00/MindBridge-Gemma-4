/**
 * MindBridge — JS-side bindings for the iOS MicrophonePermission native module.
 *
 * Wraps the Swift module at app/ios/MindBridge/MicrophonePermission.swift
 * via NativeModules. The module is registered through the Interop Layer
 * (Bridgeless mode in RN 0.85.1) — same pathway as react-native-audio-record.
 *
 * Defensive `native` guard tolerates pre-rebuild HMR runs where the JS
 * bundle has updated but the native binary hasn't relinked yet — mirrors
 * the `lib/scoring.ts` and other module-loading patterns.
 *
 * Status enum maps verbatim to AVAudioSession.RecordPermission:
 *   - 'undetermined' = .undetermined (iOS has not yet prompted)
 *   - 'granted'      = .granted      (user authorized)
 *   - 'denied'       = .denied       (user explicitly denied; one-prompt rule
 *                                     applies — re-grant requires Settings)
 *
 * Per project safety doc: NO new external dependencies. This wrapper is the
 * sole bridge between RN and AVAudioSession; no react-native-permissions.
 */

import { NativeModules } from 'react-native';

export type MicPermissionStatus = 'undetermined' | 'granted' | 'denied';

type MicrophonePermissionNativeModule = {
  checkStatus(): Promise<MicPermissionStatus>;
  requestPermission(): Promise<'granted' | 'denied'>;
};

const native = NativeModules.MicrophonePermission as
  | MicrophonePermissionNativeModule
  | undefined;

/**
 * Synchronously read the current AVAudioSession.recordPermission value.
 * Never prompts; safe to call repeatedly. Resolves with the current status.
 *
 * Throws if the native module is not linked (e.g., HMR run after a JS-only
 * rebuild without re-running `pod install` + Xcode build). Callers should
 * surface this as a non-fatal error and fall back to a sensible default
 * (typically routing to MicPermissionDenied or treating as 'denied').
 */
export async function checkMicrophoneStatus(): Promise<MicPermissionStatus> {
  if (!native) {
    throw new Error('MicrophonePermission native module not linked');
  }
  return native.checkStatus();
}

/**
 * Fire the iOS one-prompt-per-install system dialog. Apple guarantees the
 * Promise resolves to a terminal state — never 'undetermined' post-call.
 *
 * If the user has already denied previously, this resolves with 'denied'
 * immediately without prompting (iOS rule). Callers should prefer
 * `checkMicrophoneStatus()` first and skip request when already 'denied'
 * to avoid the silent re-call.
 */
export async function requestMicrophonePermission(): Promise<'granted' | 'denied'> {
  if (!native) {
    throw new Error('MicrophonePermission native module not linked');
  }
  return native.requestPermission();
}

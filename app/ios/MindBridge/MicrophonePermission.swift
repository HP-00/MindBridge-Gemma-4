import Foundation
#if os(iOS)
import AVFoundation
#endif

// React Native promise callback signatures, declared explicitly so SourceKit
// resolves them without needing <React/RCTBridgeModule.h> visible at index
// time. @convention(block) makes them ABI-compatible with ObjC blocks, which
// is what RCT_EXTERN_METHOD in MicrophonePermission.m actually passes at
// runtime. Same pattern as NativePaths.swift:8-9.
typealias MicResolveBlock = @convention(block) (Any?) -> Void
typealias MicRejectBlock = @convention(block) (String?, String?, Error?) -> Void

// Bridge module via Interop Layer (RCT_EXTERN_MODULE in .m file). Bridgeless
// mode in RN 0.85.1 + New Architecture accepts this pattern via the Interop
// Layer (verified with react-native-audio-record's similar setup).
//
// AVFoundation is auto-linked at the framework level; no Podfile change.
// Class wrapped in #if os(iOS) since AVAudioSession.recordPermission is
// unavailable on macOS — without the guard, SourceKit indexes the file
// against the macOS SDK and emits noisy diagnostics. Production app target
// is iOS-only, so the guard reflects build reality.
//
// Two methods exposed:
//   - checkStatus(resolver, rejecter) — synchronous read of current
//     AVAudioSession.recordPermission. Maps Apple enum to string. Resolves
//     "undetermined" | "granted" | "denied". Safe to call any number of
//     times, never prompts.
//   - requestPermission(resolver, rejecter) — fires the iOS one-prompt-per-
//     install system dialog. Apple's completion fires on a background
//     thread; we wrap resolver dispatch in DispatchQueue.main.async for
//     thread-safety with the React Native JS thread. Resolves "granted"
//     or "denied" — iOS guarantees a terminal state post-prompt.
#if os(iOS)
@objc(MicrophonePermission)
class MicrophonePermission: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { return false }

  @objc(checkStatus:rejecter:)
  func checkStatus(
    _ resolver: @escaping MicResolveBlock,
    rejecter _: @escaping MicRejectBlock
  ) {
    let permission = AVAudioSession.sharedInstance().recordPermission
    resolver(Self.permissionToString(permission))
  }

  @objc(requestPermission:rejecter:)
  func requestPermission(
    _ resolver: @escaping MicResolveBlock,
    rejecter _: @escaping MicRejectBlock
  ) {
    AVAudioSession.sharedInstance().requestRecordPermission { granted in
      DispatchQueue.main.async {
        resolver(granted ? "granted" : "denied")
      }
    }
  }

  private static func permissionToString(_ permission: AVAudioSession.RecordPermission) -> String {
    switch permission {
    case .granted: return "granted"
    case .denied: return "denied"
    case .undetermined: return "undetermined"
    @unknown default: return "undetermined"
    }
  }
}
#endif

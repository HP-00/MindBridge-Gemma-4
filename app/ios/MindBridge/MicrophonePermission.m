#import <React/RCTBridgeModule.h>

// Bridge declarations for the Swift MicrophonePermission module. RN's
// Interop Layer (Bridgeless mode in RN 0.85.1 + New Architecture) reads
// these RCT_EXTERN_METHOD entries to expose the Swift class to JS via
// NativeModules.MicrophonePermission.
//
// Mirrors NativePaths.m — same Bridge-module pattern verified clean
// under Bridgeless mode by's react-native-audio-record canary.

@interface RCT_EXTERN_MODULE(MicrophonePermission, NSObject)

RCT_EXTERN_METHOD(checkStatus:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

RCT_EXTERN_METHOD(requestPermission:(RCTPromiseResolveBlock)resolver
                  rejecter:(RCTPromiseRejectBlock)rejecter)

@end

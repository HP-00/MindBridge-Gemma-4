/**
 * MindBridge — Production navigation root.
 *
 * Custom JS-state navigator replaces @react-navigation/native +
 * @react-navigation/native-stack + react-native-screens. The latter's
 * Fabric components fail to register on RN 0.85.1 — we sidestep
 * entirely by managing screen state in React state. See
 * navigation/RootNavigator.tsx for the bypass rationale.
 *
 * Phase 0 spike harness (BatchTester) preserved at app/spike/
 * BatchTester.tsx; reachable from Settings → long-press App Version
 * → Demo Mode reveal → Phase 0 Spike CTA in __DEV__ builds (via
 * navigation.navigate('Phase0Harness') routing).
 */

import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootNavigator } from './navigation/RootNavigator';
import { SessionProvider } from './state/session/SessionContext';
import { CactusLMProvider } from './state/lm/CactusLMContext';

export default function App() {
  return (
    <SafeAreaProvider>
      <CactusLMProvider>
        <SessionProvider>
          <RootNavigator />
        </SessionProvider>
      </CactusLMProvider>
    </SafeAreaProvider>
  );
}

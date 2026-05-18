import React, {
  useState,
  useCallback,
  useMemo,
  useContext,
  createContext,
  useRef,
} from 'react';
import { Animated, Dimensions, Easing, View, StyleSheet } from 'react-native';
import { Splash } from '../screens/Splash';
import { ModelDownload } from '../screens/ModelDownload';
import { EthicsAck } from '../screens/EthicsAck';
import { Consent } from '../screens/Consent';
import { SessionStartChecklist } from '../screens/SessionStartChecklist';
import { ScreeningItem } from '../screens/ScreeningItem';
import { Item9Blocker } from '../screens/Item9Blocker';
import { ReferralPreview } from '../screens/ReferralPreview';
import { EndOfSession } from '../screens/EndOfSession';
import { Settings } from '../screens/Settings';
import { MicPermissionDenied } from '../screens/MicPermissionDenied';
import { Phase0Harness } from '../dev/Phase0Harness';
import { DemoModeRunner } from '../screens/DemoModeRunner';
import type { ScaleKey } from '../state/session/types';

// Custom JS-state-based navigator with cross-fade + subtle Y-translation
// transition. Replaces
// @react-navigation/native + native-stack + react-native-screens because
// RNS Fabric components fail to register on RN 0.85.1.
//
// Transition: 240 ms cross-fade with outgoing translateY 0 → -4 and
// incoming translateY +4 → 0 (forward direction). Backward direction
// reverses Y signs. easeInOut. useNativeDriver: true so the animation
// runs on the UI thread (the JS thread stays free for state updates).
//
// RN 0.85.1's Shared Animation Backend (April 2026, built with Software
// Mansion) makes the built-in Animated API equivalent to Reanimated for
// our use case (no shared values, no gestures, no layout animations) —
// sidesteps the Reanimated v4.3.0 + Worklets v0.8.3 native-init
// regression documented in the deep-research-mandate audit.
//
// Two-layer alternation pattern: layerA and layerB swap which one is
// "current". On every navigation, the new screen mounts in the
// currently-empty layer slot; the old screen's React instance stays in
// its original slot through the fade-out, only unmounting after the
// transition completes. This preserves screen-local state (e.g.,
// ModelDownload's mock progress, ScreeningItem's phase/elapsed/voice
// recording) across the fade — no flicker artifacts.

export type RootStackParamList = {
  Splash: undefined;
  ModelDownload: undefined;
  EthicsAck: undefined;
  Consent: undefined;
  SessionStartChecklist: undefined;
  ScreeningItem: { itemIndex: number; scale: ScaleKey };
  Item9Blocker: undefined;
  ReferralPreview: { sessionId: string };
  EndOfSession: undefined;
  Settings: undefined;
  // Day 6 — side-trip from ScreeningItem when iOS mic permission is denied.
  // NOT part of the AppStep state machine; reached imperatively via
  // navigation.navigate('MicPermissionDenied', {fromScale, fromIndex}).
  // Returns to the source ScreeningItem with the same params after either
  // 'Open Settings' or 'Use Likert only' is tapped.
  MicPermissionDenied: { fromScale: ScaleKey; fromIndex: number };
  Phase0Harness: undefined;
  // Day 7 — Demo Mode runner. Reached via the "Run demo while
  // downloading" CTA on ModelDownload. Single-screen state machine
  // internally orchestrates the full Lakshmi vignette (16 items +
  // Item-9 blocker + referral + recap). Returns to ModelDownload
  // on completion or × STOP exit.
  DemoMode: undefined;
};

export type ScreenName = keyof RootStackParamList;

interface NavigationProp {
  navigate: <K extends ScreenName>(name: K, params?: RootStackParamList[K]) => void;
  goBack: () => void;
  popToTop: () => void;
}

interface RouteState<K extends ScreenName = ScreenName> {
  name: K;
  params?: RootStackParamList[K];
}

interface NavContext {
  navigation: NavigationProp;
}

interface RouteCtx {
  current: RouteState;
}

const NavigationContext = createContext<NavContext | null>(null);
const RouteContext = createContext<RouteCtx | null>(null);

export const useNavigation = (): NavigationProp => {
  const ctx = useContext(NavigationContext);
  if (!ctx) {
    throw new Error('useNavigation must be used inside <RootNavigator>');
  }
  return ctx.navigation;
};

export const useRoute = <K extends ScreenName>(): { params: RootStackParamList[K] } => {
  const ctx = useContext(RouteContext);
  if (!ctx) {
    throw new Error('useRoute must be used inside a screen rendered by <RootNavigator>');
  }
  return { params: ctx.current.params as RootStackParamList[K] };
};

const SCREEN_COMPONENTS: Record<ScreenName, React.ComponentType> = {
  Splash,
  ModelDownload,
  EthicsAck,
  Consent,
  SessionStartChecklist,
  ScreeningItem,
  Item9Blocker,
  ReferralPreview,
  EndOfSession,
  Settings,
  MicPermissionDenied,
  Phase0Harness,
  DemoMode: DemoModeRunner,
};

// Per-transition durations: cross-fade uses 300ms (settled empirically
// in v2 device testing); slide-x uses 400ms because the motion is much
// larger (full screen width vs 10px Y) and benefits from more time for
// the eye to track. Settled at 400ms after device walk feedback (v4).
const TRANSITION_MS_FADE = 300;
const TRANSITION_MS_SLIDE = 400;
const TRANSLATE_Y_PX = 10;
// Cross-fade uses asymmetric Material-spec easing: outgoing accelerates
// as it leaves (mimics objects gathering speed as they exit), incoming
// decelerates as it arrives (mimics settling into place). This
// asymmetry is right for context shifts where two different screen
// archetypes are exchanging — they read as separate motions.
const easeAccelerate = Easing.bezier(0.4, 0.0, 1, 1);
const easeDecelerate = Easing.bezier(0.0, 0.0, 0.2, 1);
// Slide-x uses a SYMMETRIC decelerate curve for both incoming and
// outgoing. Because both screens move on the same axis at the same
// magnitude (offset by screenWidth), they should read as a single
// rigid filmstrip sliding past — using asymmetric easing makes the
// two halves visually "pull apart" mid-transition, which the brain
// reads as a rubber-band / stretch artifact.
const easeSlide = Easing.out(Easing.cubic);

// differential transition.
// ScreeningItem → ScreeningItem uses a horizontal slide (iOS push
// pattern) because the screens share identical chrome — only the
// content changes. Cross-fading identical-layout screens reads as
// "everything blanks out and re-emerges" rather than "next item
// arriving." Horizontal slide matches the page-turn mental model for
// screening progression. Every OTHER transition (Splash→ModelDownload,
// Ethics→Consent, Item-9 trigger, ScreeningItem→ReferralPreview,
// EndOfSession etc.) stays as cross-fade since those are context
// shifts, not item-to-item progression.
type TransitionType = 'fade-y' | 'slide-x';

// Flat index for ScreeningItem ordering. Used to detect forward vs
// backward direction when both `from` and `to` are ScreeningItems:
//   phq9.0..phq9.8 = 0..8
//   gad7.0..gad7.6 = 9..15
// Forward direction = toIndex > fromIndex.
function screeningFlatIndex(scale: ScaleKey, itemIndex: number): number {
  return scale === 'phq9' ? itemIndex : 9 + itemIndex;
}

type LayerKey = 'A' | 'B';

export const RootNavigator = () => {
  // Stack tracks logical navigation history (used by goBack/popToTop).
  const [stack, setStack] = useState<RouteState[]>([{ name: 'Splash' }]);
  // Two-layer alternation: each layer holds a route or null. The "current"
  // layer is the one currently fully visible (or fading in). The other
  // layer holds the outgoing screen during a transition, or null when idle.
  const [layerA, setLayerA] = useState<RouteState | null>({ name: 'Splash' });
  const [layerB, setLayerB] = useState<RouteState | null>(null);
  const [current, setCurrent] = useState<LayerKey>('A');
  const [transitioning, setTransitioning] = useState(false);

  // Per-layer animated values. Layer A starts visible; layer B starts hidden.
  // Each layer carries opacity + translateY (for cross-fade) + translateX
  // (for horizontal slide). All neutral when idle (1, 0, 0).
  const layerAOpacity = useRef(new Animated.Value(1)).current;
  const layerATransY = useRef(new Animated.Value(0)).current;
  const layerATransX = useRef(new Animated.Value(0)).current;
  const layerBOpacity = useRef(new Animated.Value(0)).current;
  const layerBTransY = useRef(new Animated.Value(0)).current;
  const layerBTransX = useRef(new Animated.Value(0)).current;

  // Refs mirror state so the navigation methods (memoized once) read the
  // latest values without invalidating the memo on every render. Stable
  // navigation prop = no needless re-renders of useNavigation consumers.
  const stackRef = useRef(stack);
  const layerARef = useRef(layerA);
  const layerBRef = useRef(layerB);
  const currentRef = useRef(current);
  const transitioningRef = useRef(transitioning);
  stackRef.current = stack;
  layerARef.current = layerA;
  layerBRef.current = layerB;
  currentRef.current = current;
  transitioningRef.current = transitioning;

  const runTransition = useCallback(
    (
      to: RouteState,
      direction: 'forward' | 'backward',
      newStack: RouteState[],
      transitionType: TransitionType,
    ) => {
      const incomingLayer: LayerKey = currentRef.current === 'A' ? 'B' : 'A';
      const outgoingLayer: LayerKey = currentRef.current;

      const incomingOpacity = incomingLayer === 'A' ? layerAOpacity : layerBOpacity;
      const incomingTransY = incomingLayer === 'A' ? layerATransY : layerBTransY;
      const incomingTransX = incomingLayer === 'A' ? layerATransX : layerBTransX;
      const outgoingOpacity = outgoingLayer === 'A' ? layerAOpacity : layerBOpacity;
      const outgoingTransY = outgoingLayer === 'A' ? layerATransY : layerBTransY;
      const outgoingTransX = outgoingLayer === 'A' ? layerATransX : layerBTransX;

      // Mount the incoming route into its layer slot. The outgoing's
      // route stays in its slot through the fade — instance preserved.
      if (incomingLayer === 'A') setLayerA(to);
      else setLayerB(to);

      setStack(newStack);
      setTransitioning(true);

      // Build animation list per transition type. Reset values explicitly
      // before animation start so the first frame is deterministic.
      let animations: Animated.CompositeAnimation[] = [];

      if (transitionType === 'slide-x') {
        // Horizontal slide (iOS push pattern). Both layers stay at
        // opacity 1 and translateY 0; only translateX animates. Forward:
        // outgoing slides left off-screen, incoming slides in from
        // right. Backward reverses. SYMMETRIC easeOut(cubic) on both
        // halves so the two screens read as a single rigid filmstrip
        // sliding past — asymmetric easing here makes them rubber-band
        // mid-transition.
        const screenWidth = Dimensions.get('window').width;
        const outFinalX = direction === 'forward' ? -screenWidth : screenWidth;
        const inStartX = direction === 'forward' ? screenWidth : -screenWidth;

        outgoingOpacity.setValue(1);
        outgoingTransY.setValue(0);
        outgoingTransX.setValue(0);
        incomingOpacity.setValue(1);
        incomingTransY.setValue(0);
        incomingTransX.setValue(inStartX);

        animations = [
          Animated.timing(outgoingTransX, {
            toValue: outFinalX,
            duration: TRANSITION_MS_SLIDE,
            easing: easeSlide,
            useNativeDriver: true,
          }),
          Animated.timing(incomingTransX, {
            toValue: 0,
            duration: TRANSITION_MS_SLIDE,
            easing: easeSlide,
            useNativeDriver: true,
          }),
        ];
      } else {
        // Cross-fade with subtle Y-translation. Forward: outgoing slides
        // up (-10), incoming arrives from below (+10 → 0). Backward
        // reverses. ASYMMETRIC easing per Material/iOS standard for
        // context-shift transitions.
        const outFinalY = direction === 'forward' ? -TRANSLATE_Y_PX : TRANSLATE_Y_PX;
        const inStartY = direction === 'forward' ? TRANSLATE_Y_PX : -TRANSLATE_Y_PX;

        outgoingOpacity.setValue(1);
        outgoingTransY.setValue(0);
        outgoingTransX.setValue(0);
        incomingOpacity.setValue(0);
        incomingTransY.setValue(inStartY);
        incomingTransX.setValue(0);

        animations = [
          Animated.timing(outgoingOpacity, {
            toValue: 0,
            duration: TRANSITION_MS_FADE,
            easing: easeAccelerate,
            useNativeDriver: true,
          }),
          Animated.timing(outgoingTransY, {
            toValue: outFinalY,
            duration: TRANSITION_MS_FADE,
            easing: easeAccelerate,
            useNativeDriver: true,
          }),
          Animated.timing(incomingOpacity, {
            toValue: 1,
            duration: TRANSITION_MS_FADE,
            easing: easeDecelerate,
            useNativeDriver: true,
          }),
          Animated.timing(incomingTransY, {
            toValue: 0,
            duration: TRANSITION_MS_FADE,
            easing: easeDecelerate,
            useNativeDriver: true,
          }),
        ];
      }

      // Defer animation start by one frame so React commits the
      // incoming-layer mount cleanly before the animation begins. Without
      // this, the first frame can hitch as the layout pass for the freshly
      // mounted incoming Animated.View races with the animation start.
      requestAnimationFrame(() => {
        Animated.parallel(animations).start(() => {
          // Promote incoming to current; unmount the outgoing's route.
          setCurrent(incomingLayer);
          if (outgoingLayer === 'A') setLayerA(null);
          else setLayerB(null);
          setTransitioning(false);
        });
      });
    },
    [layerAOpacity, layerATransY, layerATransX, layerBOpacity, layerBTransY, layerBTransX],
  );

  const navigation = useMemo<NavigationProp>(
    () => ({
      navigate: (name, params) => {
        if (transitioningRef.current) return;
        const to = { name, params } as RouteState;
        const fromRoute = stackRef.current[stackRef.current.length - 1];
        // ScreeningItem → ScreeningItem uses horizontal slide; everything
        // else uses cross-fade with Y-translation. Direction inferred from
        // flat index (phq9.0..8, gad7.9..15).
        let transitionType: TransitionType = 'fade-y';
        let direction: 'forward' | 'backward' = 'forward';
        if (fromRoute.name === 'ScreeningItem' && name === 'ScreeningItem') {
          const fromParams = fromRoute.params as RootStackParamList['ScreeningItem'];
          const toParams = params as RootStackParamList['ScreeningItem'];
          const fromIdx = screeningFlatIndex(fromParams.scale, fromParams.itemIndex);
          const toIdx = screeningFlatIndex(toParams.scale, toParams.itemIndex);
          transitionType = 'slide-x';
          direction = toIdx >= fromIdx ? 'forward' : 'backward';
        }
        runTransition(to, direction, [...stackRef.current, to], transitionType);
      },
      goBack: () => {
        if (transitioningRef.current) return;
        const s = stackRef.current;
        if (s.length <= 1) return;
        const to = s[s.length - 2];
        const from = s[s.length - 1];
        let transitionType: TransitionType = 'fade-y';
        if (from.name === 'ScreeningItem' && to.name === 'ScreeningItem') {
          transitionType = 'slide-x';
        }
        runTransition(to, 'backward', s.slice(0, -1), transitionType);
      },
      popToTop: () => {
        if (transitioningRef.current) return;
        const s = stackRef.current;
        if (s.length <= 1) return;
        const to = s[0];
        runTransition(to, 'backward', [s[0]], 'fade-y');
      },
    }),
    [runTransition],
  );

  return (
    <NavigationContext.Provider value={{ navigation }}>
      <View style={styles.root}>
        {layerA && (
          <Animated.View
            key={`layerA-${layerA.name}`}
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: layerAOpacity,
                transform: [
                  { translateX: layerATransX },
                  { translateY: layerATransY },
                ],
              },
            ]}
            pointerEvents={transitioning || current !== 'A' ? 'none' : 'auto'}
          >
            <RouteContext.Provider value={{ current: layerA }}>
              {React.createElement(SCREEN_COMPONENTS[layerA.name])}
            </RouteContext.Provider>
          </Animated.View>
        )}
        {layerB && (
          <Animated.View
            key={`layerB-${layerB.name}`}
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: layerBOpacity,
                transform: [
                  { translateX: layerBTransX },
                  { translateY: layerBTransY },
                ],
              },
            ]}
            pointerEvents={transitioning || current !== 'B' ? 'none' : 'auto'}
          >
            <RouteContext.Provider value={{ current: layerB }}>
              {React.createElement(SCREEN_COMPONENTS[layerB.name])}
            </RouteContext.Provider>
          </Animated.View>
        )}
      </View>
    </NavigationContext.Provider>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
});

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Rect, Path, Line } from 'react-native-svg';
import { useNavigation, useRoute } from '../navigation/RootNavigator';
import { useSessionDispatch } from '../state/session/SessionContext';
import { ScreeningFooter } from '../components/primitives';
import { colors, fonts, weights, lineHeights, radii } from '../theme';
import { useMicrophonePermission } from '../hooks/useMicrophonePermission';

// Mic permission denied — full-screen recovery surface (Day 6 Milestone 1).
//
// Direct port of cd-prototypes/09-audio-error-states/components/AudioErrors.jsx
// State A (lines 126-191). Reached imperatively via
// navigation.navigate('MicPermissionDenied', { fromScale, fromIndex }) from
// ScreeningItem.onMicTap when:
//   - permission status is 'denied' (one-prompt-per-install rule means
//     re-grant requires Settings; calling request() again resolves
//     'denied' silently which is confusing)
//   - the user just denied via the iOS prompt within the same tap
//
// NOT in the AppStep state machine (selectors.ts AppStep union, untouched)
// — this is a side-trip outside the clinical flow. Return path: tap one of
// two buttons, navigate back to source ScreeningItem with the same scale +
// itemIndex params. Selector-driven nav stays clean.
//
// Two affordances, both bilingual:
//
//   1. "Open Settings" — Linking.openSettings() lands at app's root
//      Settings page. The user navigates Privacy → Microphone manually
//      from there (iOS 18 broke App-prefs:Privacy direct deep-links).
//      The mono footer caption tells them where to tap. Load-bearing UX.
//
//   2. "Use Likert only" — dispatches SET_AUDIO_MODE 'likert-only' and
//      navigates back to source ScreeningItem. Mic disappears from all
//      subsequent items for the rest of the session. v1.1 may add a
//      Settings-screen toggle to revert mid-session.
//
// Per project safety doc: every interactive element has bilingual
// accessibilityLabel + English kebab-case testID.
//
// Per project safety doc: StatusTelemetry stays visible at top — proof-of-on-
// device invariant holds even on this side-trip. ScreeningFooter at
// bottom mirrors prototype 09 State A.

export const MicPermissionDenied = () => {
  const navigation = useNavigation();
  const { params } = useRoute<'MicPermissionDenied'>();
  const dispatch = useSessionDispatch();
  const { openSettings } = useMicrophonePermission();

  const onOpenSettings = () => {
    openSettings();
  };

  const onUseLikertOnly = () => {
    dispatch({ type: 'SET_AUDIO_MODE', mode: 'likert-only' });
    navigation.navigate('ScreeningItem', {
      scale: params.fromScale,
      itemIndex: params.fromIndex,
    });
  };

  return (
    <SafeAreaView
      style={styles.root}
      edges={['top', 'bottom']}
      testID="mic-permission-denied-screen"
    >
      <View style={styles.body}>
        <View
          style={styles.iconContainer}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="crossed-mic-icon"
        >
          <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
            <Rect
              x={9}
              y={2}
              width={6}
              height={13}
              rx={3}
              stroke={colors.ink[700]}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M5 11a7 7 0 0 0 14 0"
              stroke={colors.ink[700]}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <Path
              d="M12 18v4"
              stroke={colors.ink[700]}
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <View style={styles.iconCross} pointerEvents="none">
            <Svg width={64} height={64} viewBox="0 0 64 64">
              <Line
                x1={14}
                y1={14}
                x2={50}
                y2={50}
                stroke={colors.safety.red}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            </Svg>
          </View>
        </View>

        <View style={styles.headingBlock}>
          <Text style={styles.headingDeva}>माइक्रोफ़ोन अनुमति आवश्यक</Text>
          <Text style={styles.headingLatn}>Microphone permission needed</Text>
        </View>

        <View style={styles.paragraphBlock}>
          <Text style={styles.paragraphLatn}>
            Voice input requires microphone access. You can still complete this
            screening using the Likert buttons — voice input is optional.
          </Text>
          <Text style={styles.paragraphDeva}>
            आवाज़ इनपुट के लिए माइक्रोफ़ोन की पहुँच चाहिए। आप Likert बटन का उपयोग करके स्क्रीनिंग पूरी कर सकते हैं — आवाज़ इनपुट वैकल्पिक है।
          </Text>
        </View>

        <View style={styles.buttonStack}>
          <Pressable
            onPress={onOpenSettings}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
            ]}
            testID="open-settings-button"
            accessibilityRole="button"
            accessibilityLabel="Open Settings to enable microphone access. सेटिंग्स खोलें"
          >
            <Text style={styles.primaryButtonDeva}>सेटिंग्स खोलें</Text>
            <Text style={styles.primaryButtonLatn}>· Open Settings</Text>
          </Pressable>

          <Pressable
            onPress={onUseLikertOnly}
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.secondaryButtonPressed,
            ]}
            testID="use-likert-only-button"
            accessibilityRole="button"
            accessibilityLabel="Use Likert buttons only without voice input. केवल Likert"
          >
            <Text style={styles.secondaryButtonDeva}>केवल Likert</Text>
            <Text style={styles.secondaryButtonLatn}>· Use Likert only</Text>
          </Pressable>
        </View>

        <Text style={styles.footerCaption}>
          Permission can be re-enabled in
          {'\n'}
          Settings → MindBridge → Microphone
        </Text>
      </View>

      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surface.bg,
  },
  body: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 16,
    alignItems: 'center',
    gap: 16,
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: colors.surface.line,
    backgroundColor: colors.surface.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCross: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  headingBlock: {
    alignItems: 'center',
    gap: 4,
  },
  headingDeva: {
    fontFamily: fonts.deva,
    fontSize: 24,
    fontWeight: weights.bold,
    color: colors.ink[900],
    lineHeight: 24 * lineHeights.deva,
    textAlign: 'center',
  },
  headingLatn: {
    fontFamily: fonts.latn,
    fontSize: 16,
    fontWeight: weights.reg,
    color: colors.ink[500],
    textAlign: 'center',
  },
  paragraphBlock: {
    gap: 6,
    paddingHorizontal: 4,
  },
  paragraphLatn: {
    fontFamily: fonts.latn,
    fontSize: 14,
    color: colors.ink[700],
    lineHeight: 14 * lineHeights.latn,
  },
  paragraphDeva: {
    fontFamily: fonts.deva,
    fontSize: 13.5,
    color: colors.ink[500],
    lineHeight: 13.5 * lineHeights.deva,
  },
  buttonStack: {
    width: '100%',
    gap: 10,
    marginTop: 6,
  },
  primaryButton: {
    minHeight: 56,
    backgroundColor: colors.primary.base,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  primaryButtonPressed: {
    backgroundColor: colors.primary.pressed,
  },
  primaryButtonDeva: {
    fontFamily: fonts.deva,
    fontSize: 16,
    fontWeight: weights.semi,
    color: colors.primary.onDark,
  },
  primaryButtonLatn: {
    fontFamily: fonts.latn,
    fontSize: 14,
    fontWeight: weights.med,
    color: colors.primary.onDark,
    opacity: 0.9,
  },
  secondaryButton: {
    minHeight: 56,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.lineStrong,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  secondaryButtonPressed: {
    backgroundColor: colors.surface.recessed,
  },
  secondaryButtonDeva: {
    fontFamily: fonts.deva,
    fontSize: 16,
    fontWeight: weights.semi,
    color: colors.ink[900],
  },
  secondaryButtonLatn: {
    fontFamily: fonts.latn,
    fontSize: 14,
    fontWeight: weights.med,
    color: colors.ink[500],
  },
  footerCaption: {
    marginTop: 4,
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.4,
    lineHeight: 10 * 1.5,
    textAlign: 'center',
  },
});

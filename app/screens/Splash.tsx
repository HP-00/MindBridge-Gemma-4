import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreeningFooter, DemoDisclaimerBanner } from '../components/primitives';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, tap } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep } from '../state/session/selectors';
import { sessionReducer } from '../state/session/reducer';
import { SHOW_DEV_TOOLS } from '../lib/devFlags';

// Splash / launch — first screen on cold start. Wordmark + tagline +
// Begin button. Per design-system Screens.jsx SplashScreen pattern.
//
// Begin tap dispatches START_SESSION (records sessionStartedAt) and
// navigates via selectNextStep — for Splash that's always ModelDownload.
// DEV-only direct-nav shortcuts retained for fast iteration through
// Days 4-7; stripped from production via __DEV__ → Babel dead-code.

export const Splash = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();

  const onBegin = () => {
    const action = { type: 'START_SESSION' as const };
    dispatch(action);
    const projected = sessionReducer(state, action);
    const next = selectNextStep({ kind: 'splash' }, projected);
    if (next) {
      const target = stepToNavTarget(next, projected.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <View style={styles.wordmarkBlock}>
          <Text style={styles.wordmark} testID="splash-wordmark">
            मनसेतु
          </Text>
          <Text style={styles.wordmarkLatn} testID="splash-wordmark-latn">
            MindBridge
          </Text>
        </View>
        <Text style={styles.taglineDeva}>हर जेब में मन की जाँच</Text>
        <Text style={styles.taglineLatn}>A mind-check in every pocket</Text>
      </View>
      <View style={styles.footer}>
        <Pressable
          style={styles.button}
          onPress={onBegin}
          testID="splash-begin-button"
          accessibilityRole="button"
          accessibilityLabel="Begin. शुरू करें"
        >
          <Text style={styles.buttonDeva}>शुरू करें</Text>
          <Text style={styles.buttonLatn}>· Begin</Text>
        </Pressable>
        {/* DEV-only direct navigation shortcuts. Day 4 will wire the
            Item-9 trigger from the screening flow + a settings entry
            point on the screening item header. Stripped from production
            via __DEV__ → Babel dead-code elimination. */}
        {__DEV__ && SHOW_DEV_TOOLS && (
          <View style={styles.devNavRow}>
            <Pressable
              style={styles.devButton}
              onPress={() => navigation.navigate('Settings')}
              testID="dev-nav-settings"
              accessibilityRole="button"
              accessibilityLabel="DEV: Settings"
            >
              <Text style={styles.devButtonText}>DEV: Settings</Text>
            </Pressable>
            <Pressable
              style={styles.devButton}
              onPress={() => navigation.navigate('Item9Blocker')}
              testID="dev-nav-item9"
              accessibilityRole="button"
              accessibilityLabel="DEV: Item-9 Blocker"
            >
              <Text style={styles.devButtonText}>DEV: Item-9</Text>
            </Pressable>
            <Pressable
              style={styles.devButton}
              onPress={() => navigation.navigate('ReferralPreview', { sessionId: 'mock' })}
              testID="dev-nav-referral"
              accessibilityRole="button"
              accessibilityLabel="DEV: Referral Preview"
            >
              <Text style={styles.devButtonText}>DEV: Referral</Text>
            </Pressable>
          </View>
        )}
      </View>
      <DemoDisclaimerBanner />
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: 18,
  },
  wordmarkBlock: {
    alignItems: 'center',
    gap: 4,
  },
  wordmark: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 56,
    lineHeight: 56 * 1.2,
    color: colors.primary.base,
  },
  wordmarkLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 22,
    letterSpacing: 0.5,
    color: colors.ink[700],
  },
  taglineDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.med,
    fontSize: sizes.body,
    lineHeight: sizes.body * lineHeights.deva,
    color: colors.ink[700],
    textAlign: 'center',
  },
  taglineLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.reg,
    fontSize: sizes.caption,
    color: colors.ink[500],
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
  },
  button: {
    width: '100%',
    minHeight: tap.pref,
    paddingHorizontal: 18,
    backgroundColor: colors.primary.base,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  buttonDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 17,
    color: colors.primary.onDark,
  },
  buttonLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.semi,
    fontSize: 14,
    color: colors.primary.onDark,
    opacity: 0.85,
  },
  devNavRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
    justifyContent: 'center',
  },
  devButton: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: colors.surface.recessed,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.surface.line,
  },
  devButtonText: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.ink[500],
    letterSpacing: 0.5,
  },
});

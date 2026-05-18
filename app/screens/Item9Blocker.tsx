import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  TeleManasCallButton,
  AcknowledgmentButton,
} from '../components/primitives';
import { colors, fonts, sizes, weights, lineHeights, spacing } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';
import { stepToNavTarget } from '../navigation/stepNavigation';
import { useSessionState, useSessionDispatch } from '../state/session/SessionContext';
import { selectNextStep } from '../state/session/selectors';
import { sessionReducer } from '../state/session/reducer';

// Item-9 safety blocker. Highest-stakes screen. Direct port of
// prototype 02 Item9Blocker. Spec compliance:
//   - NO swipe-dismiss (gestureEnabled: false at the navigator level)
//   - NO back button (no header)
//   - NO progress indicator (outside normal flow)
//   - NO ScreeningFooter (per spec)
//   - Alarm-red ONLY here in the entire app
//   - AcknowledgmentButton is the ONLY exit
//
// Day 3 wiring: ITEM9_ACK dispatch sets safety.item9AckAt ISO timestamp
// (set-once monotonic per Q-extra). After 600ms ack-hold animation,
// navigates to selectNextStep — typically gad7-item-0 if GAD-7 enabled,
// else referral. The ack timestamp persists into the eventual referral
// even if ASHA later revises Item 9 below 1 (audit-trail integrity per
// FDA digital-health norms).

const ACK_HOLD_MS = 600;

export const Item9Blocker = () => {
  const navigation = useNavigation();
  const state = useSessionState();
  const dispatch = useSessionDispatch();

  const handleAcknowledge = () => {
    const action = { type: 'ITEM9_ACK' as const };
    dispatch(action);
    const projected = sessionReducer(state, action);
    setTimeout(() => {
      const next = selectNextStep({ kind: 'item9Blocker' }, projected);
      if (!next) return;
      const target = stepToNavTarget(next, projected.sessionStartedAt ?? 'session');
      navigation.navigate(target.name, target.params as any);
    }, ACK_HOLD_MS);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="item9-blocker-screen">
      <View style={styles.alarmBand}>
        <Text style={styles.alarmText}>तत्काल सहायता · Immediate support</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.headlineDeva}>
          यदि आप या जिनकी आप जाँच कर रहे हैं, स्वयं को नुकसान पहुँचाने के बारे में सोच रहे हैं — कृपया अभी बात करें।
        </Text>
        <Text style={styles.subheadingLatn}>
          If you, or the person you are screening, are thinking about self-harm — please speak with someone now. These lines are free and confidential.
        </Text>

        <View style={styles.helplineStack}>
          <TeleManasCallButton
            name={{ deva: 'टेली मानस', latn: 'Tele MANAS' }}
            number="14416"
            digits="14416"
          />
          <TeleManasCallButton
            name={{ deva: 'किरण', latn: 'KIRAN' }}
            number="1800-599-0019"
            digits="18005990019"
          />
        </View>
      </View>

      <View style={styles.ackArea}>
        <AcknowledgmentButton
          label={{
            deva: 'मैंने रोगी से हेल्पलाइन पर चर्चा की है',
            latn: 'I have discussed the helpline with the patient',
          }}
          onPress={handleAcknowledge}
          testID="item9-ack-button"
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.safety.redBg },
  alarmBand: {
    backgroundColor: colors.safety.red,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  alarmText: {
    color: '#ffffff',
    fontFamily: fonts.mono,
    fontSize: sizes.mono,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  body: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 24,
    gap: 16,
  },
  headlineDeva: {
    fontFamily: fonts.deva,
    fontWeight: weights.bold,
    fontSize: 24,
    lineHeight: 24 * lineHeights.deva,
    color: colors.ink[900],
  },
  subheadingLatn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 14,
    lineHeight: 14 * 1.45,
    color: colors.ink[700],
  },
  helplineStack: {
    flexDirection: 'column',
    gap: 12,
    marginTop: 4,
  },
  ackArea: {
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: spacing.xxl,
  },
});

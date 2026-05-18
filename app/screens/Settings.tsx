import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView, Switch, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreeningFooter } from '../components/primitives';
import { ChevronLeft } from '../assets/icons/ChevronLeft';
import { colors, fonts, sizes, weights, lineHeights, spacing, radii, shadows } from '../theme';
import { useNavigation } from '../navigation/RootNavigator';

// Settings — minimal preferences. Per (2026-05-06): Demo Mode
// reveal block removed; Demo Mode now lives as a "Run demo while
// downloading" CTA on the ModelDownload screen. Long-press App Version
// in DEV builds navigates directly to Phase0Harness (the BatchTester
// preserved at app/spike/BatchTester.tsx + app/dev/Phase0Harness.tsx).
// In production builds the long-press is a no-op.

const LONG_PRESS_MS = 600;

interface SettingsRowProps {
  deva: string;
  latn: string;
  right?: React.ReactNode;
  highlight?: boolean;
  onLongPress?: () => void;
  onPress?: () => void;
  testID?: string;
}

const SettingsRow = ({
  deva,
  latn,
  right,
  highlight,
  onLongPress,
  onPress,
  testID,
}: SettingsRowProps) => (
  <Pressable
    onLongPress={onLongPress}
    onPress={onPress}
    delayLongPress={LONG_PRESS_MS}
    style={[styles.row, highlight && styles.rowHighlight]}
    testID={testID}
    accessibilityRole={onPress || onLongPress ? 'button' : 'text'}
    accessibilityLabel={`${deva}. ${latn}.`}
  >
    <View style={styles.rowLabels}>
      <Text style={styles.rowDeva}>{deva}</Text>
      <Text style={styles.rowLatn}>{latn}</Text>
    </View>
    {right}
  </Pressable>
);

export const Settings = () => {
  const navigation = useNavigation();
  const [sound, setSound] = useState(true);
  const [highlightVersion, setHighlightVersion] = useState(false);

  const onVersionLongPress = () => {
    setHighlightVersion(true);
    setTimeout(() => setHighlightVersion(false), 600);
    if (__DEV__) {
      navigation.navigate('Phase0Harness');
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']} testID="settings-screen">
      <View style={styles.topBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.backButton}
          testID="settings-back"
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={20} color={colors.primary.base} />
          <Text style={styles.backLabel}>Back</Text>
        </Pressable>
        <View style={styles.titleStack}>
          <Text style={styles.titleDeva}>सेटिंग्स</Text>
          <Text style={styles.titleLatn}>Settings</Text>
        </View>
        <View style={styles.spacer60} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.card}>
          <SettingsRow
            deva="ध्वनि"
            latn="Sound · button taps and audio playback"
            testID="settings-row-sound"
            right={
              <Switch
                value={sound}
                onValueChange={setSound}
                trackColor={{ false: '#cdc6b5', true: colors.primary.base }}
                thumbColor="#ffffff"
                testID="settings-sound-toggle"
                accessibilityLabel="Sound toggle"
              />
            }
          />
          <View style={styles.innerDivider} />
          <SettingsRow
            deva="भाषा"
            latn="Language · Hindi-first (locked)"
            testID="settings-row-language"
            right={
              <View style={styles.lockedBadge}>
                <Text style={styles.lockedText}>Locked</Text>
              </View>
            }
          />
          <View style={styles.innerDivider} />
          <SettingsRow
            deva="डेटा गोपनीयता"
            latn="Data privacy · No cloud, no telemetry, single-session"
            testID="settings-row-privacy"
            right={<Text style={styles.infoBadge}>i</Text>}
          />
          <View style={styles.innerDivider} />
          <SettingsRow
            deva="ऐप संस्करण"
            latn="App version · 1.0.0 · MindBridge / मनसेतु"
            highlight={highlightVersion}
            onLongPress={onVersionLongPress}
            testID="settings-row-version"
            right={<Text style={styles.versionText}>1.0.0</Text>}
          />
        </View>

        <View style={styles.flexSpacer} />

        {__DEV__ && (
          <View style={styles.helperText}>
            <Text style={styles.helperLatn}>
              DEV: long-press App version → Phase 0 harness
            </Text>
          </View>
        )}
      </ScrollView>
      <ScreeningFooter />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface.bg },
  topBar: {
    height: 52,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.surface.line,
  },
  backButton: {
    width: 60,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
  },
  backLabel: {
    color: colors.primary.base,
    fontFamily: fonts.latn,
    fontSize: 15,
    fontWeight: weights.med,
  },
  titleStack: { flex: 1, alignItems: 'center' },
  titleDeva: {
    fontFamily: fonts.deva,
    fontSize: 16,
    fontWeight: weights.bold,
    color: colors.ink[900],
  },
  titleLatn: {
    fontFamily: fonts.latn,
    fontSize: 11,
    color: colors.ink[500],
  },
  spacer60: { width: 60 },
  body: {
    flexGrow: 1,
    padding: 16,
    gap: 16,
  },
  card: {
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    borderRadius: radii.lg,
    overflow: 'hidden',
    ...shadows.s1,
  },
  row: {
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface.surface,
  },
  rowHighlight: {
    backgroundColor: colors.teal[100],
  },
  rowLabels: { flex: 1, gap: 2 },
  rowDeva: {
    fontFamily: fonts.deva,
    fontSize: 16,
    fontWeight: weights.semi,
    lineHeight: 16 * lineHeights.deva,
    color: colors.ink[900],
  },
  rowLatn: {
    fontFamily: fonts.latn,
    fontSize: 13,
    lineHeight: 13 * lineHeights.latn,
    color: colors.ink[500],
  },
  innerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface.line,
    marginLeft: 16,
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lockedText: {
    fontFamily: fonts.latn,
    fontSize: 12,
    color: colors.ink[500],
  },
  infoBadge: {
    fontFamily: fonts.latn,
    fontSize: 14,
    fontWeight: weights.bold,
    color: colors.ink[500],
  },
  versionText: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.ink[500],
  },
  flexSpacer: { flex: 1 },
  helperText: { alignItems: 'center', gap: 1, paddingHorizontal: 8 },
  helperLatn: {
    fontFamily: fonts.latn,
    fontSize: 11,
    color: colors.ink[400],
    textAlign: 'center',
  },
});

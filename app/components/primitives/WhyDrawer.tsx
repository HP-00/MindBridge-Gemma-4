import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Dimensions,
  AccessibilityInfo,
  Animated,
  Easing,
} from 'react-native';
import { Close } from '../../assets/icons/Close';
import { colors, fonts, weights, radii, spacing, lineHeights, shadows } from '../../theme';

// Bottom-rising drawer surfacing model reasoning ("why-drawer"). Direct
// port of prototype 01 WhyDrawer (lines 260-421).
//
// Uses RN core Animated API (JS-thread). Reanimated path was attempted
// but Worklets v0.8.3 has a native-init regression on RN 0.85.1.
// The slide animation is short (~220ms) and not on a contested thread,
// so JS-thread Animated works smoothly here.

interface WhyDrawerProps {
  visible: boolean;
  onClose: () => void;
  children?: React.ReactNode;
  heightFraction?: number; // 0-1; default 0.46 per prototype 01
}

const SCREEN_HEIGHT = Dimensions.get('window').height;
const ANIMATION_DURATION = 220;

export const WhyDrawer = ({
  visible,
  onClose,
  children,
  heightFraction = 0.46,
}: WhyDrawerProps) => {
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (cancelled) return;
      const duration = reduced ? 0 : ANIMATION_DURATION;
      const easing = Easing.out(Easing.ease);
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: visible ? 0 : SCREEN_HEIGHT,
          duration,
          easing,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: visible ? 1 : 0,
          duration,
          easing,
          useNativeDriver: true,
        }),
      ]).start();
    });
    return () => {
      cancelled = true;
    };
  }, [visible, translateY, opacity]);

  return (
    <View
      style={[StyleSheet.absoluteFill, { zIndex: visible ? 10 : -1 }]}
      pointerEvents={visible ? 'auto' : 'none'}
      testID="why-drawer-root"
    >
      <Animated.View style={[styles.scrim, { opacity }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          testID="why-drawer-scrim"
          accessibilityLabel="Close model reasoning drawer"
          accessibilityRole="button"
        />
      </Animated.View>
      <Animated.View
        style={[
          styles.drawer,
          { height: SCREEN_HEIGHT * heightFraction, transform: [{ translateY }] },
        ]}
        testID="why-drawer"
      >
        <Pressable
          onPress={onClose}
          style={styles.handle}
          testID="why-drawer-close-handle"
          accessibilityLabel="Close drawer"
          accessibilityRole="button"
        />
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.deva}>मॉडल का तर्क</Text>
            <Text style={styles.latn}>Model reasoning</Text>
          </View>
          <Pressable
            onPress={onClose}
            style={styles.closeButton}
            testID="why-drawer-close-button"
            accessibilityLabel="Close"
            accessibilityRole="button"
          >
            <Close size={14} color={colors.ink[700]} />
          </Pressable>
        </View>
        <View style={styles.divider} />
        <View style={styles.body}>{children}</View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  scrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(28,26,22,0.4)',
  },
  drawer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface.bg,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 16,
    ...shadows.sheet,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surface.lineStrong,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'column',
    gap: 2,
  },
  deva: {
    fontFamily: fonts.deva,
    fontWeight: weights.semi,
    fontSize: 20,
    lineHeight: 20 * lineHeights.deva,
    color: colors.ink[900],
  },
  latn: {
    fontFamily: fonts.latn,
    fontWeight: weights.med,
    fontSize: 13,
    color: colors.ink[500],
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface.surface,
    borderWidth: 1,
    borderColor: colors.surface.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.surface.line,
    marginVertical: 12,
  },
  body: {
    flex: 1,
  },
});

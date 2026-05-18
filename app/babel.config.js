// Worklets plugin removed — Reanimated v4 + Worklets v0.8.3 had a
// native-init regression on RN 0.85.1 (peer-dep ceiling was 0.85.0).
// Day 2 primitives use RN core Animated API instead. If we revisit
// Reanimated post-Day-5 (e.g., after a Worklets nightly that targets
// RN 0.85.1), restore: plugins: ['react-native-worklets/plugin']
module.exports = {
  presets: ['module:@react-native/babel-preset'],
};

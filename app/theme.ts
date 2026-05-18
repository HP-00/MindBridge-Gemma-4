// app/theme.ts
//
// Design tokens for MindBridge / मनसेतु.
// Ported from the project design system
// (canonical Day 1 design system, MD5 faad857f3b651d28b6b161c4b85416e4).
//
// Convention (per project safety doc): every interactive element
// rendered with these tokens MUST set BOTH `accessibilityLabel`
// (bilingual when text-bearing, English when icon-only) AND `testID`
// (kebab-case English, never localized).
//
// Brand non-negotiables (per design-system/SKILL.md):
//   - Devanagari at equal-or-greater hierarchy than Latin in every
//     bilingual block. Per-script line-height (deva 1.55, latn 1.45).
//   - Reserved alarm-red (#b3261e) — Item-9 blocker only. Anywhere
//     else is a bug.
//   - StatusTelemetry literal: 'E2B · TTFT 1.9S · 9.4 TOK/S · RAM 485 MB · ON-DEVICE'.
//   - 13pt floor for footers; 17pt iOS body baseline; 36pt+ for
//     Item-9 tap-to-call.

export const colors = {
  teal: {
    900: '#082932',
    800: '#0a3942', // pressed / active
    700: '#0f4c5c', // PRIMARY — actions, headlines on light
    600: '#176074',
    500: '#22788e', // secondary actions, links
    400: '#4f9eb0',
    300: '#88c0cd',
    200: '#bcdae1',
    100: '#dde9ec',
    50: '#eef4f5',
  },
  ink: {
    900: '#1c1a16', // charcoal — primary text (warm, never pure black)
    700: '#3a3630', // body
    500: '#6b665d', // secondary text, captions
    400: '#8c8678', // tertiary, helper
    300: '#b3ad9f', // placeholders
  },
  surface: {
    bg: '#f7f3ec', // warm off-white, page background
    surface: '#fbf8f2', // cards, sheets — slightly lighter than bg
    recessed: '#efe9df', // recessed wells, selected rows
    line: '#d9d2c4', // hairline dividers
    lineStrong: '#b8af9d',
  },
  primary: {
    base: '#0f4c5c', // teal-700
    pressed: '#0a3942', // teal-800
    soft: '#dde9ec', // teal-100
    onDark: '#f7f3ec', // bg color used as fg-on-teal
  },
  // RESERVED — Item-9 only. Anywhere else is a bug.
  safety: {
    red: '#b3261e',
    redPressed: '#8e1c17',
    redBg: '#fbecea',
  },
  status: {
    bg: '#1c1a16', // status telemetry bar background
    fg: '#d9d2c4',
    dot: '#5ba6ab',
  },
} as const;

// Font family names (PostScript / iOS family). Bundled as 3 variable
// TTFs via Info.plist UIAppFonts:
//   NotoSansDevanagari.ttf (variable: wdth + wght axes, 647 KB)
//   Inter.ttf              (variable: opsz + wght axes, 876 KB)
//   JetBrainsMono.ttf      (variable: wght axis,        187 KB)
// All weights are selected via the `fontWeight` style prop, which iOS
// 13+ + RN 0.85 map to the variable wght axis. Google Fonts ships
// variable-only for these three families (no static weights available).
export const fonts = {
  deva: 'NotoSansDevanagari',
  latn: 'Inter',
  mono: 'JetBrainsMono',
} as const;

export const sizes = {
  display: 44, // splash wordmark
  h1: 28,
  h2: 22,
  h3: 18,
  body: 17, // iOS body baseline
  bodySm: 15,
  caption: 13, // footer tagline floor
  mono: 11, // status bar literal values
  tap: 20, // button labels
  blocker: 36, // Item-9 tap-to-call minimum
} as const;

// Per-script line-height. Devanagari needs more vertical room for
// matras and headstroke; Latin sits closer.
export const lineHeights = {
  deva: 1.55,
  latn: 1.45,
  tight: 1.2,
} as const;

export const weights = {
  reg: '400',
  med: '500',
  semi: '600',
  bold: '700',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  xxxxl: 64,
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

// iOS HIG floors. 44pt = HIG minimum; 56pt = preferred for primary
// actions; 64pt = Item-9 acknowledgment (highest-stakes screen).
export const tap = {
  min: 44,
  pref: 56,
  blocker: 64,
} as const;

// Soft, low-elevation shadow scale. Clinical, not floaty.
export const shadows = {
  s1: {
    shadowColor: '#1c1a16',
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  s2: {
    shadowColor: '#1c1a16',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  sheet: {
    shadowColor: '#1c1a16',
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 8,
  },
} as const;

export const theme = {
  colors,
  fonts,
  sizes,
  lineHeights,
  weights,
  spacing,
  radii,
  tap,
  shadows,
} as const;

export type Theme = typeof theme;
export default theme;

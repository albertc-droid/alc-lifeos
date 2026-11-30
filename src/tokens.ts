// Design tokens: Notion × Stoic × Liquid Glass. See programs/design.md.
// Components read these only, so light, dark and evening are one switch.
import type { TextStyle } from 'react-native';

const light = {
  dark: false,
  ground: '#FFFFFF', // page
  block: '#F6F5F2', // callouts, forms, soft surfaces
  ink: '#1F1E1C',
  ink2: '#57554F', // secondary ink (meta values, inactive nav)
  mute: '#6F6D68', // labels, hints
  faint: '#9B9993', // done text, placeholders
  line: '#EDECE9', // hairline dividers
  lineSoft: '#F1F0EE', // row dividers, neutral tags
  field: '#E3E2DE', // input and pill borders
  box: '#B5B3AD', // empty checkbox
  ember: '#C2492A', // the one accent: spark, "now" on the wheel, overdue
  onInk: '#FFFFFF', // text on an ink fill
  selected: 'rgba(31,30,28,0.08)',
  backdrop: 'rgba(15,15,15,0.22)',
  glass: {
    fill: 'rgba(255,255,255,0.58)',
    fillStrong: 'rgba(255,255,255,0.86)',
    border: 'rgba(255,255,255,0.75)',
    edge: 'rgba(31,30,28,0.07)',
    highlight: 'rgba(255,255,255,0.95)',
    shadow: 'rgba(15,15,15,0.12)',
    solid: '#FBFBFA', // Android fallback and Reduce Transparency
    tint: 'rgba(255,255,255,0.35)', // iOS GlassView tint for legibility
  },
};

export type Theme = typeof light;

const dark: Theme = {
  dark: true,
  ground: '#0C0C0D',
  block: '#161618',
  ink: '#EDECE9',
  ink2: '#C9C7C1',
  mute: '#A09E98',
  faint: '#7E7C77',
  line: '#26262A',
  lineSoft: '#1E1E21',
  field: '#2E2E33',
  box: '#55555B',
  ember: '#E26A45',
  onInk: '#0C0C0D',
  selected: 'rgba(255,255,255,0.12)',
  backdrop: 'rgba(0,0,0,0.5)',
  glass: {
    fill: 'rgba(40,40,42,0.55)',
    fillStrong: 'rgba(28,28,30,0.88)',
    border: 'rgba(255,255,255,0.12)',
    edge: 'rgba(255,255,255,0.06)',
    highlight: 'rgba(255,255,255,0.14)',
    shadow: 'rgba(0,0,0,0.5)',
    solid: '#1C1C1F',
    tint: 'rgba(20,20,22,0.35)',
  },
};

export const palettes = { light, dark };

/** Bundled font families (loaded in the root layout). Weight lives in the family, never in fontWeight. */
export const font = {
  serif: 'Newsreader_400Regular',
  serifItalic: 'Newsreader_400Regular_Italic',
  serifMedium: 'Newsreader_500Medium',
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemi: 'Inter_600SemiBold',
  sansBold: 'Inter_700Bold',
};

/** Type scale. Colour is applied by the component. */
export const type = {
  display: { fontFamily: font.serif, fontSize: 38, lineHeight: 42, letterSpacing: -0.6 },
  displayWide: { fontFamily: font.serif, fontSize: 48, lineHeight: 54, letterSpacing: -0.8 },
  title: { fontFamily: font.serif, fontSize: 24, lineHeight: 30, letterSpacing: -0.3 },
  prompt: { fontFamily: font.serif, fontSize: 27, lineHeight: 34, letterSpacing: -0.2 },
  quote: { fontFamily: font.serif, fontSize: 19, lineHeight: 25 },
  number: { fontFamily: font.serif, fontSize: 28, lineHeight: 32 },
  label: { fontFamily: font.sansSemi, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase' },
  eyebrow: { fontFamily: font.sansMedium, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase' },
  body: { fontFamily: font.sans, fontSize: 16, lineHeight: 22 },
  bodyMedium: { fontFamily: font.sansMedium, fontSize: 16, lineHeight: 22 },
  small: { fontFamily: font.sans, fontSize: 14, lineHeight: 20 },
  smallMedium: { fontFamily: font.sansMedium, fontSize: 14, lineHeight: 20 },
  smallSemi: { fontFamily: font.sansSemi, fontSize: 14, lineHeight: 20 },
  meta: { fontFamily: font.sans, fontSize: 12, lineHeight: 16 },
  metaMedium: { fontFamily: font.sansMedium, fontSize: 12, lineHeight: 16 },
  nav: { fontFamily: font.sansMedium, fontSize: 10, lineHeight: 12 },
  navActive: { fontFamily: font.sansSemi, fontSize: 10, lineHeight: 12 },
} satisfies Record<string, TextStyle>;

export const radius = { s: 6, m: 10, l: 12, xl: 22, pill: 999 };
export const space = (n: number) => n * 4;

/** Width at which the bottom bar becomes a sidebar and pages get a side column. */
export const WIDE = 900;
/** Page column width (Notion-like reading measure). */
export const PAGE = 680;

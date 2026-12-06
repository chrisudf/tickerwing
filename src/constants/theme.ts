/**
 * 颜色、间距、字号。页面只从这里取，不写散落的色值。
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  // 浅色：白底、白卡片加细边。深色：纯黑底、卡片略浮起。
  // 卡片底色（#FFFFFF / #16181D）是图表配色验过的底，改它要重新跑 dataviz 的 validate_palette。
  light: {
    text: '#0A0A0B',
    textSecondary: '#5B5F67',
    textMuted: '#8B8F98',
    background: '#FFFFFF',
    card: '#FFFFFF',
    backgroundElement: '#F1F2F4',
    backgroundSelected: '#E3E5EA',
    border: '#E4E6EB',
    accent: '#1F5FE0',
    up: '#0A8A5F',
    down: '#D43A2F',
    warn: '#B26A00',
    urgent: '#D43A2F',
  },
  dark: {
    text: '#F5F5F7',
    textSecondary: '#A3A7B0',
    textMuted: '#6F747E',
    background: '#000000',
    card: '#16181D',
    backgroundElement: '#1E2026',
    backgroundSelected: '#2C2F37',
    border: '#24272E',
    accent: '#7AA7FF',
    up: '#3DD68C',
    down: '#FF6B6B',
    warn: '#F2B544',
    urgent: '#FF6B6B',
  },
} as const;

/**
 * 涨跌用哪种颜色。up / down 是「好 / 坏」的意思（确认、报错、危险按钮），不跟着变；
 * 价格涨跌用 rise / fall，默认绿涨红跌，设置里可以换成红涨绿跌。
 */
export type ColorConvention = 'green-up' | 'red-up';

export type ThemeColors = { [K in keyof typeof Colors.light | 'rise' | 'fall']: string };
export type ThemeColor = keyof ThemeColors;

function build(scheme: 'light' | 'dark', convention: ColorConvention): ThemeColors {
  const c = Colors[scheme];
  const redUp = convention === 'red-up';
  return { ...c, rise: redUp ? c.down : c.up, fall: redUp ? c.up : c.down };
}

// 四份都先算好：同一种模式每次拿到的是同一个对象，依赖它的样式不会白白重算
const THEMES = {
  light: { 'green-up': build('light', 'green-up'), 'red-up': build('light', 'red-up') },
  dark: { 'green-up': build('dark', 'green-up'), 'red-up': build('dark', 'red-up') },
} as const;

export function themeFor(scheme: 'light' | 'dark', convention: ColorConvention): ThemeColors {
  return THEMES[scheme][convention];
}

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', mono: 'ui-monospace' },
  default: { sans: 'normal', mono: 'monospace' },
  web: { sans: 'var(--font-display)', mono: 'var(--font-mono)' },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = { card: 18, control: 12, pill: 999 } as const;

/** 网页版的顶栏是浮在内容上面的，列表要让出这段高度；原生 tab 栏由系统自己处理。 */
export const WebTabBarHeight = 64;
export const MaxContentWidth = 720;

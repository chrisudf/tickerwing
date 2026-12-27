/**
 * 页面共用的小件：文字、卡片、状态标签、加载 / 出错占位。
 */
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';

import { Fonts, Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { StateCode } from '@/lib/api';
import { stateColor } from '@/lib/format';

type Variant =
  | 'display'
  | 'title'
  | 'heading'
  | 'body'
  | 'bodyBold'
  | 'small'
  | 'caption'
  | 'number'
  | 'meta';

export function T({
  variant = 'body',
  color = 'text',
  style,
  ...rest
}: TextProps & { variant?: Variant; color?: ThemeColor }) {
  const theme = useTheme();
  return <Text style={[text[variant], { color: theme[color] }, style]} {...rest} />;
}

export function Card({
  children,
  style,
  onLayout,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const theme = useTheme();
  return (
    <View
      onLayout={onLayout}
      style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <T variant="small" color="textSecondary">
        {children}
      </T>
      {right}
    </View>
  );
}

export function StateBadge({
  state,
  label,
  color: override,
}: {
  state: StateCode | null;
  label: string | null;
  /** 不按 state 取色时传（比如跌破价值区用 down） */
  color?: ThemeColor;
}) {
  const theme = useTheme();
  if (!label) return null;
  const color = theme[override ?? stateColor(state)];
  return (
    // 底色 = 同一个颜色的 ~14% 不透明度
    <View style={[styles.badge, { backgroundColor: `${color}24` }]}>
      <Text style={[text.caption, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  busy?: boolean;
}) {
  const theme = useTheme();
  // 主按钮用正文色做底（浅色下黑、深色下白），不用彩色
  const bg = kind === 'primary' ? theme.text : theme.backgroundElement;
  const fg = kind === 'primary' ? theme.background : kind === 'danger' ? theme.down : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled || busy ? 0.5 : pressed ? 0.75 : 1 },
      ]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[text.bodyBold, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

/** 整屏占位：加载中 / 出错（带重试）/ 空。 */
export function Placeholder({
  loading,
  message,
  onRetry,
}: {
  loading?: boolean;
  message?: string;
  onRetry?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.placeholder}>
      {loading ? <ActivityIndicator color={theme.textSecondary} /> : null}
      {message ? (
        <T color="textSecondary" style={styles.center}>
          {message}
        </T>
      ) : null}
      {onRetry ? <Button title="重试" kind="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />;
}

const text = StyleSheet.create({
  display: { fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.6 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  bodyBold: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  small: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  number: { fontSize: 16, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
  // 时间戳、来源这类附注：等宽小字
  meta: { fontSize: 11, lineHeight: 16, fontWeight: '500', letterSpacing: 0.3, fontFamily: Fonts?.mono },
});

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    borderRadius: Radius.pill,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  button: {
    minHeight: 48,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  center: { textAlign: 'center' },
});

/**
 * 网页版的时刻输入：没有系统的时间选择器，手打 HH:MM。网页版只用来在电脑上调试界面，
 * 手机上的见 time-field.tsx。格式对不对由用它的页面检查。
 */
import { StyleSheet, TextInput } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function TimeField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const theme = useTheme();
  return (
    <TextInput
      style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]}
      value={value}
      onChangeText={onChange}
      placeholder="22:00"
      placeholderTextColor={theme.textMuted}
      keyboardType="numbers-and-punctuation"
      maxLength={5}
      accessibilityLabel={label}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    width: 84,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
    textAlign: 'center',
  },
});

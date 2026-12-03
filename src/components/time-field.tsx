/**
 * 选一个时刻（HH:MM）。手机上用系统自己的时间选择器：安卓点一下弹出对话框，iOS 是一个
 * 紧凑的按钮、点开是滚轮。网页版没有系统选择器，见 time-field.web.tsx（手打 HH:MM）。
 */
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, useColorScheme } from 'react-native';

import { T } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dateToTime, timeToDate } from '@/lib/format';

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
  const scheme = useColorScheme();
  const date = timeToDate(value) ?? timeToDate('00:00')!;

  if (Platform.OS === 'android') {
    const open = () =>
      DateTimePickerAndroid.open({
        value: date,
        mode: 'time',
        is24Hour: true,
        // 点「取消」时 type 是 dismissed，不改值
        onChange: (event, picked) => {
          if (event.type === 'set' && picked) onChange(dateToTime(picked));
        },
      });
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} ${value}`}
        accessibilityHint="点一下改时间"
        onPress={open}
        style={[styles.button, { backgroundColor: theme.background, borderColor: theme.border }]}>
        <T variant="number">{value}</T>
      </Pressable>
    );
  }

  return (
    <DateTimePicker
      accessibilityLabel={label}
      value={date}
      mode="time"
      display="compact"
      // iOS 按地区决定 12 / 24 小时制；这里固定成 24 小时，和服务器存的 HH:MM 一个写法
      locale="en_GB"
      themeVariant={scheme === 'dark' ? 'dark' : 'light'}
      accentColor={theme.accent}
      onChange={(_event, picked) => {
        if (picked) onChange(dateToTime(picked));
      }}
    />
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: 84,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

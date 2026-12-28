import { Pressable, StyleSheet, View } from 'react-native';

import { Card, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { usePushNudge, useTogglePush } from '@/lib/queries';

const TEXT = {
  other: ['这台手机还没给这个账号开通知', '之前开着通知的是另一个账号，换了账号要重新开一次。'],
  permission: ['通知没能自动恢复', '系统设置里关掉了这个 app 的通知权限，打开后才收得到。'],
} as const;

/** 自选页顶上的提醒：这台手机以前收得到通知，现在这个账号收不到 */
export function PushNudge() {
  const { nudge, dismiss } = usePushNudge();
  const toggle = useTogglePush();
  if (!nudge) return null;
  const [title, body] = TEXT[nudge];

  return (
    <Card style={styles.card}>
      <T variant="bodyBold">{title}</T>
      <T variant="small" color="textSecondary">
        {body}
      </T>
      {toggle.error ? (
        <T variant="small" color="down">
          {toggle.error.message}
        </T>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="开启通知"
          hitSlop={8}
          disabled={toggle.isPending}
          onPress={() => toggle.mutate(true)}>
          <T variant="bodyBold" color="accent">
            {toggle.isPending ? '正在开启…' : '开启通知'}
          </T>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="不再提醒开通知" hitSlop={8} onPress={dismiss}>
          <T color="textSecondary">不再提醒</T>
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.one, marginBottom: Spacing.three },
  actions: { flexDirection: 'row', gap: Spacing.four, marginTop: Spacing.one },
});

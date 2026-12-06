import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { dismissNudge, isNudgeDismissed, nudgeKey, shouldNudge } from '@/lib/email-nudge';
import { useAuthConfig, useMe } from '@/lib/queries';
import { useSession } from '@/lib/session';

/** 自选页顶上的「绑定邮箱」提醒：没绑邮箱的人看到，可以去绑，也可以不再提醒 */
export function EmailNudge() {
  const router = useRouter();
  const { session } = useSession();
  const me = useMe();
  const config = useAuthConfig();
  const name = me.data?.user.name;
  const key = session && name ? nudgeKey(session.serverUrl, name) : null;
  /** 本机记的「关过没有」，连同是哪个 key 读到的：换了账号旧的就不算数 */
  const [dismissed, setDismissed] = useState<{ key: string; value: boolean } | null>(null);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void isNudgeDismissed(key).then((value) => alive && setDismissed({ key, value }));
    return () => {
      alive = false;
    };
  }, [key]);

  const known = dismissed && dismissed.key === key ? dismissed.value : null;
  if (!key || !shouldNudge(me.data?.user, config.data?.mail, known)) return null;

  return (
    <Card style={styles.card}>
      <T variant="bodyBold">绑定邮箱，忘了密码能自己找回</T>
      <T variant="small" color="textSecondary">
        在设置里填邮箱、收一个验证码就绑好了。
      </T>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="去绑定邮箱"
          hitSlop={8}
          onPress={() => router.navigate({ pathname: '/settings', params: { bind: 'email' } })}>
          <T variant="bodyBold" color="accent">
            去绑定
          </T>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="不再提醒绑定邮箱"
          hitSlop={8}
          onPress={() => {
            setDismissed({ key, value: true });
            void dismissNudge(key);
          }}>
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

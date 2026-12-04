/**
 * 推送在手机上的那一半：要权限、拿 Expo 推送 token、点通知后跳到对应页面。
 * 网页版见 push.web.ts（不支持推送）。
 *
 * 推送在 Expo Go 里用不了，要装开发版（development build）；还要在 app.json 里有
 * EAS 项目 id（extra.eas.projectId，`eas init` 会写进去）。
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

export type PushAvailability =
  | { ok: true }
  | { ok: false; reason: string };

/** 这台设备 / 这个安装包能不能用推送；不能时给一句人话。 */
export function pushAvailability(): PushAvailability {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return { ok: false, reason: '调试用的 Expo Go 里收不到推送，要装开发版或正式安装包。' };
  }
  // 安装包里没有 EAS 项目 id（app.json 的 extra.eas.projectId）。这句是给用户看的，不提配置
  if (!projectId()) {
    return { ok: false, reason: '这个安装包还没配置好推送，要管理员配置好、重新出包后才能用。' };
  }
  return { ok: true };
}

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/** app 在前台时也显示通知。模块加载时调一次。 */
export function configureNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function hasPushPermission(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).status === 'granted';
}

/**
 * 要权限并拿 token。ask=false 时不弹权限框（启动时悄悄同步用）。
 * 拿不到就抛 Error，message 可以直接给用户看。
 */
export async function getPushToken(ask: boolean): Promise<{ token: string; platform: 'ios' | 'android' }> {
  const available = pushAvailability();
  if (!available.ok) throw new Error(available.reason);
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') throw new Error('这个平台不支持推送。');

  // 安卓 13 起，要先有通知渠道才会弹权限框；服务器发的 channelId 也是 default
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: '默认',
      importance: AndroidImportance.DEFAULT,
    });
  }

  let granted = await hasPushPermission();
  if (!granted && ask) {
    granted = (await Notifications.requestPermissionsAsync()).status === 'granted';
  }
  if (!granted) throw new Error('没有通知权限。到系统设置里给这个 app 打开通知，再回来点一次。');

  const token = (await Notifications.getExpoPushTokenAsync({ projectId: projectId() })).data;
  return { token, platform: Platform.OS };
}

/** 服务器只会发这两种地址；别的一律不跳。 */
export function safeTarget(url: unknown): Href | null {
  if (typeof url !== 'string') return null;
  if (url === '/feed') return '/feed';
  const m = /^\/ticker\/([A-Z.\-]{1,10})$/.exec(url);
  return m ? { pathname: '/ticker/[symbol]', params: { symbol: m[1] } } : null;
}

/** 点通知后跳到通知里带的页面。包括「app 没开着，点通知把它拉起来」的那一下。 */
export function useNotificationRouting(enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;

    const open = (response: Notifications.NotificationResponse | null) => {
      const target = safeTarget(response?.notification.request.content.data?.url);
      if (!target) return;
      router.push(target);
      Notifications.clearLastNotificationResponseAsync().catch(() => {});
    };

    Notifications.getLastNotificationResponseAsync()
      .then((response) => alive && open(response))
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => {
      alive = false;
      sub.remove();
    };
  }, [enabled, router]);
}

/**
 * 推送在手机上的那一半：要权限、拿推送 token、点通知后跳到对应页面。
 *
 * 安卓除了 Expo 的 token 还报一个 Firebase 设备号：服务器有它就直接经 Firebase 发
 * 「通知消息」，由 Firebase 库直接弹出、不用等 JS 起来。小米 / 红米会冻住后台的 app，Expo 发来的
 * 数据消息要等打开 app 才弹出来（2026-12 红米 Note 15 实测）。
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

import { focusCard } from '@/lib/scroll-focus';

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
export type PushToken = { token: string; platform: 'ios' | 'android'; fcm?: string };

/** 高重要性的渠道（会弹横幅），服务器直发时用它。老的 default 渠道是默认重要性，只进通知栏。 */
export const ALERT_CHANNEL = 'alerts';

export async function getPushToken(ask: boolean): Promise<PushToken> {
  const available = pushAvailability();
  if (!available.ok) throw new Error(available.reason);
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') throw new Error('这个平台不支持推送。');

  // 安卓 13 起，要先有通知渠道才会弹权限框。default 给经 Expo 发的（老服务器 / 没配直发），
  // alerts 给 Firebase 直发的。渠道建好后重要性改不了，所以弹横幅的要另起一个
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: '默认',
      importance: AndroidImportance.DEFAULT,
    });
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
      name: '提醒',
      importance: AndroidImportance.HIGH,
    });
  }

  let granted = await hasPushPermission();
  if (!granted && ask) {
    granted = (await Notifications.requestPermissionsAsync()).status === 'granted';
  }
  if (!granted) throw new Error('没有通知权限。到系统设置里给这个 app 打开通知，再回来点一次。');

  if (Platform.OS !== 'android') {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: projectId() })).data;
    return { token, platform: Platform.OS };
  }
  // 安卓先读一次 Firebase 设备号，再拿同一个去换 Expo token：不传的话 Expo 内部会再读一次，
  // 两次之间设备号换了，两条路就对不上同一个注册。读不到不算失败：服务器照旧走 Expo
  const device = await Notifications.getDevicePushTokenAsync().catch(() => undefined);
  const fcm = typeof device?.data === 'string' && device.data ? device.data : undefined;
  const token = (
    await Notifications.getExpoPushTokenAsync({
      projectId: projectId(),
      ...(fcm && device ? { devicePushToken: device } : {}),
    })
  ).data;
  return fcm ? { token, platform: 'android', fcm } : { token, platform: 'android' };
}

/**
 * 通知里带的跳转地址。经 Expo 发的在 data.url；Firebase 直发的通知消息被点开时，
 * 有的版本只给一个 JSON 字符串 dataString（expo/expo#28656），两处都看。
 */
export function notificationLink(content: { data?: unknown; dataString?: unknown } | undefined): {
  url?: unknown;
  focus?: unknown;
} {
  const data = content?.data;
  if (data && typeof data === 'object' && 'url' in data) return data;
  if (typeof content?.dataString === 'string') {
    try {
      return (JSON.parse(content.dataString) as object | null) ?? {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * 服务器只会发这两种地址；别的一律不跳。
 * 要滚到哪张卡片放在单独的 focus 里，不接在地址后面：装着旧版的手机遇到不认识的地址会完全不跳。
 */
export function safeTarget(url: unknown, focus?: unknown): Href | null {
  if (typeof url !== 'string') return null;
  if (url === '/feed') return '/feed';
  const m = /^\/ticker\/([A-Z.\-]{1,10})$/.exec(url);
  if (!m) return null;
  const card = focusCard(focus);
  const params = card ? { symbol: m[1], focus: card } : { symbol: m[1] };
  return { pathname: '/ticker/[symbol]', params };
}

/** 点通知后跳到通知里带的页面。包括「app 没开着，点通知把它拉起来」的那一下。 */
export function useNotificationRouting(enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;

    const open = (response: Notifications.NotificationResponse | null) => {
      const { url, focus } = notificationLink(response?.notification.request.content);
      const target = safeTarget(url, focus);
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

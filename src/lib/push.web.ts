/**
 * 网页版不支持推送（网页版只用来在电脑上调界面）。接口和 push.ts 一样，全是空实现。
 */
export type PushAvailability = { ok: true } | { ok: false; reason: string };

export function pushAvailability(): PushAvailability {
  return { ok: false, reason: '网页版不支持推送，在手机上的 app 里开。' };
}

export function configureNotifications() {}

export async function hasPushPermission(): Promise<boolean> {
  return false;
}

export async function getPushToken(_ask: boolean): Promise<{ token: string; platform: 'ios' | 'android' }> {
  throw new Error('网页版不支持推送。');
}

export function useNotificationRouting(_enabled: boolean) {}

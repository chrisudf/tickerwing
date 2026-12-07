/**
 * 这台设备在服务器上的推送登记。登记过的 token 记在本机（不是秘密，放 AsyncStorage），
 * 退出登录时要靠它把这台设备从账号上摘下来。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { request, type Notify, type Session } from '@/lib/api';
import { getPushToken, hasPushPermission, pushAvailability } from '@/lib/push';

const KEY = 'push-token';

export async function registeredToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** 用户点「开启通知」：要权限、拿 token、登记到服务器。失败抛 Error（message 可直接显示）。 */
export async function enablePush(session: Session): Promise<Notify> {
  const body = await getPushToken(true);
  const notify = await request<Notify>(session, '/me/devices', { method: 'PUT', body });
  const { token } = body;
  await AsyncStorage.setItem(KEY, token);
  return notify;
}

/** 把这台设备从账号上摘下来。服务器那边失败也清本机记录：宁可少推，不要退出后还收到。 */
export async function disablePush(session: Session): Promise<Notify | null> {
  const token = await registeredToken();
  if (!token) return null;
  try {
    return await request<Notify>(session, `/me/devices/${encodeURIComponent(token)}`, { method: 'DELETE' });
  } catch {
    return null;
  } finally {
    await AsyncStorage.removeItem(KEY).catch(() => {});
  }
}

/**
 * 只清本机的登记记录，不通知服务器。删号以后用：服务器上的设备已经跟着账号删了，本机这条
 * 不清的话，下一个在这台手机上登录的账号会被 syncPush 悄悄登记上推送（他没点过「开启通知」）。
 */
export async function forgetPushToken(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}

/**
 * 启动时悄悄对一次账：之前开过通知、权限还在，就重新登记一遍。
 * 系统偶尔会换 token，重新登记是幂等的。不弹权限框，任何失败都不打扰用户。
 */
export async function syncPush(session: Session): Promise<void> {
  try {
    if (!(await registeredToken()) || !pushAvailability().ok || !(await hasPushPermission())) return;
    const body = await getPushToken(false);
    await request<Notify>(session, '/me/devices', { method: 'PUT', body });
    await AsyncStorage.setItem(KEY, body.token);
  } catch {
    // 下次启动再试
  }
}

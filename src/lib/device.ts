/**
 * 这台设备在服务器上的推送登记。登记过的 token 记在本机（不是秘密，放 AsyncStorage），
 * 退出登录时要靠它把这台设备从账号上摘下来。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { cacheScope, request, type Notify, type Session } from '@/lib/api';
import { getPushToken, hasPushPermission, pushAvailability } from '@/lib/push';

const KEY = 'push-token';
/**
 * 退出登录时通知还开着的那个账号（服务器 + 用户名）。同一个账号再登录进来时自动恢复；
 * 换成别的账号不自动开，只提示一句。自己关掉通知的人退出时没有登记，不会记在这里。
 */
const LEFT_ON = 'push-left-on';
const NUDGE_OFF = 'push-nudge-dismissed:';

async function read(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 登记成功以后：记下 token，「上次退出时开着」这件事也就了结了 */
async function markRegistered(token: string): Promise<void> {
  await AsyncStorage.setItem(KEY, token);
  await AsyncStorage.removeItem(LEFT_ON);
}

export async function registeredToken(): Promise<string | null> {
  return read(KEY);
}

/** 用户点「开启通知」：要权限、拿 token、登记到服务器。失败抛 Error（message 可直接显示）。 */
export async function enablePush(session: Session): Promise<Notify> {
  const body = await getPushToken(true);
  const notify = await request<Notify>(session, '/me/devices', { method: 'PUT', body });
  await markRegistered(body.token);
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
 * 退出登录（自己点的，或者登录过期被退出）：先记下这个账号开着通知，再把设备摘下来。
 * 不摘的话，退出后这台手机还会收到这个账号的通知。
 */
export async function leavePush(session: Session): Promise<void> {
  if (!(await registeredToken())) return;
  if (session.user) await AsyncStorage.setItem(LEFT_ON, cacheScope(session)).catch(() => {});
  await disablePush(session);
}

/**
 * 只清本机的登记记录，不通知服务器。删号以后用：服务器上的设备已经跟着账号删了，本机这条
 * 不清的话，下一个在这台手机上登录的账号会被 syncPush 悄悄登记上推送（他没点过「开启通知」）。
 */
export async function forgetPushToken(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => {});
}

/** 这个账号上次退出时开着通知，现在是同一个账号回来了 */
async function leftOnHere(session: Session): Promise<boolean> {
  return !!session.user && (await read(LEFT_ON)) === cacheScope(session);
}

/**
 * 启动和登录时悄悄对一次账：之前开过通知（或者同一个账号退出时开着）、权限还在，就重新登记一遍。
 * 系统偶尔会换 token，重新登记是幂等的。不弹权限框，任何失败都不打扰用户。
 */
export async function syncPush(session: Session): Promise<void> {
  try {
    if (!(await registeredToken()) && !(await leftOnHere(session))) return;
    if (!pushAvailability().ok || !(await hasPushPermission())) return;
    const body = await getPushToken(false);
    await request<Notify>(session, '/me/devices', { method: 'PUT', body });
    await markRegistered(body.token);
  } catch {
    // 下次启动再试
  }
}

/**
 * 登录后要不要提醒「这台手机现在收不到通知」：
 *   other       上次在这台手机上开着通知的是另一个账号
 *   permission  同一个账号回来了，但系统里关掉了通知权限，恢复不了
 * 从没开过通知的手机不提醒；点过「不再提醒」的账号也不提醒。
 */
export type PushNudge = 'other' | 'permission';

export async function pushNudge(session: Session): Promise<PushNudge | null> {
  if (!session.user || !pushAvailability().ok || (await registeredToken())) return null;
  if (!(await read(LEFT_ON)) || (await read(NUDGE_OFF + cacheScope(session)))) return null;
  if (!(await leftOnHere(session))) return 'other';
  // 权限还在：syncPush 正在（或下次启动会）恢复，不用用户动手
  return (await hasPushPermission().catch(() => true)) ? null : 'permission';
}

export async function dismissPushNudge(session: Session): Promise<void> {
  await AsyncStorage.setItem(NUDGE_OFF + cacheScope(session), '1').catch(() => {});
}

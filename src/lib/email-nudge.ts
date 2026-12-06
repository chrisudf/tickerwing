/**
 * 没绑邮箱的人，自选页顶上提醒一次「绑定邮箱，忘了密码能自己找回」。
 * 点了「不再提醒」就记在本机（AsyncStorage，按服务器 + 用户名分开），这台设备上这个账号不再提。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { User } from '@/lib/api';

export function nudgeKey(serverUrl: string, name: string): string {
  return `email-nudge-dismissed:${serverUrl}:${name}`;
}

/**
 * 要不要提醒：服务器开了邮件、这个人确实没绑（email === null；undefined 是老服务器，不知道）、
 * 本机读过了而且没关过（dismissed 为 null = 还没读出来，先不显示，免得闪一下）。
 */
export function shouldNudge(
  user: User | undefined,
  mail: boolean | undefined,
  dismissed: boolean | null,
): boolean {
  return !!user && user.email === null && !!mail && dismissed === false;
}

export async function isNudgeDismissed(key: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(key)) === '1';
  } catch {
    return false;
  }
}

export async function dismissNudge(key: string): Promise<void> {
  await AsyncStorage.setItem(key, '1').catch(() => {});
}

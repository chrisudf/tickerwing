/**
 * 网页版没有钥匙串，登录信息放 localStorage。网页版只用来在电脑上调试界面，
 * 不是给人日常用的入口。
 */
const KEY = 'session';

export async function loadSession(): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

export async function saveSession(value: string): Promise<void> {
  try {
    globalThis.localStorage?.setItem(KEY, value);
  } catch {
    // 隐私模式下写不进去：这次会话照常能用，刷新后要重新登录
  }
}

export async function clearSession(): Promise<void> {
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // 同上
  }
}

/**
 * 登录信息（服务器地址 + token）的存取。原生端放系统钥匙串 / Keystore；
 * 网页版见 storage.web.ts。
 */
import * as SecureStore from 'expo-secure-store';

const KEY = 'session';

export async function loadSession(): Promise<string | null> {
  return SecureStore.getItemAsync(KEY);
}

export async function saveSession(value: string): Promise<void> {
  await SecureStore.setItemAsync(KEY, value);
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}

/**
 * Google 登录：弹出系统的 Google 账号选择，拿到 ID token 交给我们的服务器去验。
 *
 * 原生模块只在自己打的包（CI 的 APK、本机 prebuild）里有；Expo Go 里没有，
 * 这时 googleAvailable() 为 false，登录页和设置页不显示 Google 按钮。
 * webClientId 来自服务器的 /auth/config（服务器没开 Google 登录就是 null）。
 */
import { Platform } from 'react-native';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let cached: GoogleModule | null | undefined;

function load(): GoogleModule | null {
  if (cached === undefined) {
    try {
      // 静态 import 在 Expo Go 里加载就会抛（找不到原生模块），所以按需 require 并兜住
      cached =
        Platform.OS === 'web'
          ? null
          : // eslint-disable-next-line @typescript-eslint/no-require-imports
            (require('@react-native-google-signin/google-signin') as GoogleModule);
    } catch {
      cached = null;
    }
  }
  return cached;
}

/** 这个包里有没有 Google 登录的原生模块 */
export function googleAvailable(): boolean {
  return load() !== null;
}

/** 测试用：换掉（或清掉）模块 */
export function setGoogleModuleForTest(mod: GoogleModule | null | undefined): void {
  cached = mod;
}

export class GoogleCancelled extends Error {
  constructor() {
    super('已取消');
  }
}

/**
 * 让用户选一个 Google 账号，返回 ID token。用户取消抛 GoogleCancelled，别的失败抛 Error（中文原因）。
 * 每次先 signOut：不然系统会直接沿用上次选的账号，换不了号。
 */
export async function googleIdToken(webClientId: string): Promise<string> {
  const g = load();
  if (!g) throw new Error('这个版本的 app 不支持 Google 登录');
  const { GoogleSignin, isErrorWithCode, statusCodes } = g;
  GoogleSignin.configure({ webClientId });
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    await GoogleSignin.signOut().catch(() => {});
    const res = await GoogleSignin.signIn();
    if (res.type !== 'success') throw new GoogleCancelled();
    const token = res.data.idToken;
    if (!token) throw new Error('Google 没给出登录凭据，请重试');
    return token;
  } catch (e) {
    if (e instanceof GoogleCancelled) throw e;
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) throw new GoogleCancelled();
      if (e.code === statusCodes.IN_PROGRESS) throw new Error('Google 登录还在进行中');
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('这台手机没有可用的 Google Play 服务，用不了 Google 登录');
      }
    }
    throw new Error(
      e instanceof Error && e.message ? `Google 登录失败：${e.message}` : 'Google 登录失败',
    );
  }
}

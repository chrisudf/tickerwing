/**
 * Google 登录：弹出系统的 Google 账号选择，拿到 ID token 交给我们的服务器去验。
 *
 * 原生模块只在自己打的包（CI 的 APK、本机 prebuild）里有；Expo Go 里没有，
 * 这时 googleAvailable() 为 false，登录页和设置页不显示 Google 按钮。
 * webClientId 来自服务器的 /auth/config（服务器没开 Google 登录就是 null）。
 *
 * iOS 上默认关着（googleEnabledOn），按钮不显示。
 */
import { Platform } from 'react-native';

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

let cached: GoogleModule | null | undefined;

/**
 * 这个平台上给不给用 Google 登录。网页版没有原生模块；iOS 默认不给，两个原因：
 *   - app.json 里插件没传 iosUrlScheme：原生模块在包里，按钮会显示，但一点就失败；
 *   - App Store 的规定（审核指南 4.8）：app 里有第三方登录，就必须同时提供 Sign in with Apple
 *     或同等的选项，现在没有。
 * 两样都做好以后，出 iOS 包时设 EXPO_PUBLIC_GOOGLE_IOS=1 打开（步骤见 README「上架」）。
 * 参数只为了好测（EXPO_PUBLIC_* 要写成完整的 process.env.XXX，打包时才会被换成字面量）。
 */
export function googleEnabledOn(
  os: string = Platform.OS,
  iosFlag: string | undefined = process.env.EXPO_PUBLIC_GOOGLE_IOS,
): boolean {
  if (os === 'web') return false;
  return os !== 'ios' || iosFlag === '1';
}

function load(): GoogleModule | null {
  if (cached === undefined) {
    try {
      // 静态 import 在 Expo Go 里加载就会抛（找不到原生模块），所以按需 require 并兜住
      cached = googleEnabledOn()
        ? // eslint-disable-next-line @typescript-eslint/no-require-imports
          (require('@react-native-google-signin/google-signin') as GoogleModule)
        : null;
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

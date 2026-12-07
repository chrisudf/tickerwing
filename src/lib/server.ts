/**
 * 服务器地址从哪来、哪些地址不让填。
 *
 * 正式包里地址是写死的（出包时的环境变量 EXPO_PUBLIC_API_URL），登录页不显示输入框。原因：
 * 地址能随便填的话，有人架一个假服务器、哄用户填进来，用户点「用 Google 登录」拿到的凭据就交给了
 * 假服务器，它可以转手拿去真服务器登录这个人的账号；密码登录同理。
 *
 * 仍然显示输入框的情况：开发环境（Expo Go、expo start、网页版）、出包时没设 EXPO_PUBLIC_API_URL、
 * 或者显式设了 EXPO_PUBLIC_ALLOW_CUSTOM_SERVER=1（自己架服务器、想让一个包连不同地址的人用）。
 */
import { normalizeServerUrl } from '@/lib/api';

// 明文 http 只放行这些：本机和局域网（Expo Go 连电脑上的开发后端）
const LOCAL_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|[a-z0-9-]+\.local)$/i;

/** 这个地址能不能用；不能时返回一句给用户看的原因。传进来的是 normalizeServerUrl 之后的。 */
export function serverUrlProblem(url: string): string | null {
  if (!url) return '请填服务器地址';
  const m = /^(https?):\/\/([^/?#]+)/i.exec(url);
  if (!m) return '服务器地址格式不对';
  if (m[1].toLowerCase() === 'https') return null;
  const host = m[2].replace(/:\d+$/, '');
  return LOCAL_HOST.test(host)
    ? null
    : '服务器地址要用 https://。明文的 http:// 只能连本机和局域网地址（调试用），不然密码会在网络上裸奔。';
}

/**
 * 写死的服务器地址；null = 让用户自己填。参数只为了好测，平时都用默认值
 * （EXPO_PUBLIC_* 要写成完整的 process.env.XXX，打包时才会被换成字面量）。
 */
export function pinnedServer(
  raw: string | undefined = process.env.EXPO_PUBLIC_API_URL,
  dev: boolean = __DEV__,
  allowCustom: string | undefined = process.env.EXPO_PUBLIC_ALLOW_CUSTOM_SERVER,
): string | null {
  if (dev || allowCustom === '1') return null;
  const url = normalizeServerUrl(raw ?? '');
  // 写死的只认 https：http 的地址正式包里系统本来也不让连
  return /^https:\/\//i.test(url) ? url : null;
}

/** 登录页输入框的初值：开发时预填环境变量里的地址，省得每次手打 */
export function defaultServer(raw: string | undefined = process.env.EXPO_PUBLIC_API_URL): string {
  return raw ?? '';
}

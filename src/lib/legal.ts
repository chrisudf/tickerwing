/**
 * 隐私政策网页的地址。页面是服务器上的静态页（后端 app/mobile_legal.py），不用登录就能看。
 *
 * 两家应用商店都要求 app 里能点到隐私政策，所以登录页（没登录、要注册的人）和设置 → 关于各放一个链接。
 * 地址跟着这个 app 连的服务器走；地址不合规矩（空的、非本机的明文 http）时不给链接。
 */
import { normalizeServerUrl } from '@/lib/api';
import { serverUrlProblem } from '@/lib/server';

export function privacyUrl(serverUrl: string | null | undefined): string | null {
  const url = normalizeServerUrl(serverUrl ?? '');
  return serverUrlProblem(url) ? null : `${url}/api/m/legal/privacy`;
}

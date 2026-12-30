import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import { ApiError, normalizeServerUrl, publicPost, request, type AuthResult, type Me, type Session } from '@/lib/api';
import { forgetPushToken, leavePush } from '@/lib/device';
import { serverUrlProblem } from '@/lib/server';
import { clearSession, loadSession, saveSession } from '@/lib/storage';

type SessionContextValue = {
  session: Session | null;
  /** 还在从本机读上次的登录信息 */
  isLoading: boolean;
  /** 用户名 + 密码登录；失败抛 ApiError */
  signInWithPassword: (serverUrl: string, username: string, password: string) => Promise<void>;
  /** 用邀请码注册，成功后直接登录；失败抛 ApiError（服务器要先验邮箱时 code=need_email） */
  register: (serverUrl: string, invite: string, username: string, password: string) => Promise<void>;
  /** 邮箱注册第一步：服务器查过邀请码、用户名、邮箱后发验证码，还不开号。返回发到的邮箱和有效分钟数 */
  startSignup: (
    serverUrl: string,
    invite: string,
    username: string,
    password: string,
    email: string,
  ) => Promise<{ sent: string; minutes: number }>;
  /** 邮箱注册第二步：验证码对了才开号，成功后直接登录 */
  verifySignup: (serverUrl: string, email: string, code: string) => Promise<void>;
  /** 凭重置码（管理员给的或邮件收到的）设新密码，成功后直接登录；失败抛 ApiError。username 也可填邮箱 */
  resetPassword: (serverUrl: string, username: string, code: string, password: string) => Promise<void>;
  /**
   * 用 Google 的 ID token 登录。这个 Google 账号还没有对应的用户时抛 ApiError（409, code=need_invite），
   * 再带上邀请码和用户名调一次就开号。
   */
  signInWithGoogle: (serverUrl: string, idToken: string, invite?: string, username?: string) => Promise<void>;
  /** 忘记密码：让服务器往这个用户名 / 邮箱绑定的邮箱发重置码。返回有效分钟数 */
  forgotPassword: (serverUrl: string, login: string) => Promise<number>;
  /** 用服务器上发的 token 登录：先向服务器验一遍，通过了才存；失败抛 ApiError */
  signInWithToken: (serverUrl: string, token: string) => Promise<void>;
  /** 退出：摘掉这台设备的推送（同一个账号再登录会恢复）、让服务器作废这个 token、清本机 */
  signOut: () => Promise<void>;
  /** 只清本机（账号已经在服务器上删掉了，没什么可通知的） */
  forget: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession 要在 SessionProvider 里面用');
  return value;
}

/** 本机存的登录信息。坏了、缺字段、不是 JSON 都当成没登录。 */
export function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (typeof v?.serverUrl !== 'string' || typeof v?.token !== 'string') return null;
    const session: Session = { serverUrl: v.serverUrl, token: v.token };
    if (typeof v.user === 'string' && v.user) session.user = v.user;
    return session;
  } catch {
    return null;
  }
}

function serverOrThrow(raw: string): string {
  const url = normalizeServerUrl(raw);
  const problem = serverUrlProblem(url);
  if (problem) throw new ApiError(0, problem);
  return url;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    loadSession()
      .then((raw) => alive && setSession(parseSession(raw)))
      .catch(() => {})
      .finally(() => alive && setIsLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const adopt = async (next: Session) => {
    await saveSession(JSON.stringify(next));
    setSession(next);
  };

  // 老版本存下来的登录信息里没有用户名：问一次服务器补上（本机缓存要按人分开）。
  // 问不到就算了，下次启动再试；token 失效的话别的请求会回 401，走正常的退出
  const serverUrl = session?.serverUrl;
  const token = session?.token;
  const needsUser = !!session && !session.user;
  useEffect(() => {
    if (!needsUser || !serverUrl || !token) return;
    let alive = true;
    request<Me>({ serverUrl, token }, '/me')
      .then(async (me) => {
        if (!alive) return;
        const next: Session = { serverUrl, token, user: me.user.name };
        await saveSession(JSON.stringify(next));
        if (alive) setSession((cur) => (cur && cur.token === token && !cur.user ? next : cur));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [needsUser, serverUrl, token]);

  const signInWithPassword = async (serverUrl: string, username: string, password: string) => {
    const url = serverOrThrow(serverUrl);
    if (!username.trim() || !password) throw new ApiError(0, '请填用户名和密码');
    const result = await publicPost<AuthResult>(url, '/auth/login', { username: username.trim(), password });
    await adopt({ serverUrl: url, token: result.token, user: result.user.name });
  };

  const register = async (serverUrl: string, invite: string, username: string, password: string) => {
    const url = serverOrThrow(serverUrl);
    if (!invite.trim()) throw new ApiError(0, '请填邀请码');
    const result = await publicPost<AuthResult>(url, '/auth/register', {
      invite: invite.trim(),
      username: username.trim(),
      password,
    });
    await adopt({ serverUrl: url, token: result.token, user: result.user.name });
  };

  const startSignup = async (
    serverUrl: string,
    invite: string,
    username: string,
    password: string,
    email: string,
  ) => {
    const url = serverOrThrow(serverUrl);
    if (!invite.trim()) throw new ApiError(0, '请填邀请码');
    if (!email.trim()) throw new ApiError(0, '请填邮箱');
    return publicPost<{ sent: string; minutes: number }>(url, '/auth/register/start', {
      invite: invite.trim(),
      username: username.trim(),
      password,
      email: email.trim(),
    });
  };

  const verifySignup = async (serverUrl: string, email: string, code: string) => {
    const url = serverOrThrow(serverUrl);
    if (!code.trim()) throw new ApiError(0, '请填验证码');
    const result = await publicPost<AuthResult>(url, '/auth/register/verify', {
      email,
      code: code.trim(),
    });
    // 带上用户名：本机缓存马上按这个账号分开，不用等 /me 回来
    await adopt({ serverUrl: url, token: result.token, user: result.user.name });
  };

  const resetPassword = async (serverUrl: string, username: string, code: string, password: string) => {
    const url = serverOrThrow(serverUrl);
    if (!username.trim() || !code.trim()) throw new ApiError(0, '请填用户名和重置码');
    const result = await publicPost<AuthResult>(url, '/auth/reset', {
      username: username.trim(),
      code: code.trim(),
      password,
    });
    await adopt({ serverUrl: url, token: result.token, user: result.user.name });
  };

  const signInWithGoogle = async (serverUrl: string, idToken: string, invite?: string, username?: string) => {
    const url = serverOrThrow(serverUrl);
    const body: Record<string, string> = { id_token: idToken };
    if (invite !== undefined) {
      if (!invite.trim() || !username?.trim()) throw new ApiError(0, '请填邀请码和用户名');
      body.invite = invite.trim();
      body.username = username.trim();
    }
    const result = await publicPost<AuthResult>(url, '/auth/google', body);
    await adopt({ serverUrl: url, token: result.token, user: result.user.name });
  };

  const forgotPassword = async (serverUrl: string, login: string) => {
    const url = serverOrThrow(serverUrl);
    if (!login.trim()) throw new ApiError(0, '请填用户名或邮箱');
    const r = await publicPost<{ ok: boolean; minutes: number }>(url, '/auth/forgot', {
      login: login.trim(),
    });
    return r.minutes;
  };

  const signInWithToken = async (serverUrl: string, token: string) => {
    const next: Session = { serverUrl: serverOrThrow(serverUrl), token: token.trim() };
    if (!next.token) throw new ApiError(0, '请填 token');
    const me = await request<Me>(next, '/me');
    await adopt({ ...next, user: me.user.name });
  };

  const forget = async () => {
    await clearSession();
    // 推送的登记记录也清掉：正常退出时 leavePush 已经清过；删号走的是这里
    await forgetPushToken();
    setSession(null);
  };

  const signOut = async () => {
    if (session) {
      // 先把这台设备从账号上摘下来，否则退出后还会收到这个账号的通知；
      // 再让服务器作废这个 token。两步都是尽力而为：没网、token 已失效也照样退出。
      // 开着通知这件事记在本机，同一个账号再登录进来时恢复。
      await leavePush(session).catch(() => {});
      await request(session, '/auth/logout', { method: 'POST' }).catch(() => {});
    }
    await forget();
  };

  return (
    <SessionContext
      value={{
        session,
        isLoading,
        signInWithPassword,
        register,
        startSignup,
        verifySignup,
        resetPassword,
        signInWithGoogle,
        forgotPassword,
        signInWithToken,
        signOut,
        forget,
      }}>
      {children}
    </SessionContext>
  );
}

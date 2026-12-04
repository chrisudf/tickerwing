import { createContext, use, useEffect, useState, type ReactNode } from 'react';

import { ApiError, normalizeServerUrl, publicPost, request, type AuthResult, type Me, type Session } from '@/lib/api';
import { disablePush } from '@/lib/device';
import { clearSession, loadSession, saveSession } from '@/lib/storage';

type SessionContextValue = {
  session: Session | null;
  /** 还在从本机读上次的登录信息 */
  isLoading: boolean;
  /** 用户名 + 密码登录；失败抛 ApiError */
  signInWithPassword: (serverUrl: string, username: string, password: string) => Promise<void>;
  /** 用邀请码注册，成功后直接登录；失败抛 ApiError */
  register: (serverUrl: string, invite: string, username: string, password: string) => Promise<void>;
  /** 凭管理员给的重置码设新密码，成功后直接登录；失败抛 ApiError */
  resetPassword: (serverUrl: string, username: string, code: string, password: string) => Promise<void>;
  /** 用服务器上发的 token 登录：先向服务器验一遍，通过了才存；失败抛 ApiError */
  signInWithToken: (serverUrl: string, token: string) => Promise<void>;
  /** 退出：摘掉这台设备的推送、让服务器作废这个 token、清本机 */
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
    return typeof v?.serverUrl === 'string' && typeof v?.token === 'string' ? v : null;
  } catch {
    return null;
  }
}

function serverOrThrow(raw: string): string {
  const url = normalizeServerUrl(raw);
  if (!url) throw new ApiError(0, '请填服务器地址');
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

  const signInWithPassword = async (serverUrl: string, username: string, password: string) => {
    const url = serverOrThrow(serverUrl);
    if (!username.trim() || !password) throw new ApiError(0, '请填用户名和密码');
    const result = await publicPost<AuthResult>(url, '/auth/login', { username: username.trim(), password });
    await adopt({ serverUrl: url, token: result.token });
  };

  const register = async (serverUrl: string, invite: string, username: string, password: string) => {
    const url = serverOrThrow(serverUrl);
    if (!invite.trim()) throw new ApiError(0, '请填邀请码');
    const result = await publicPost<AuthResult>(url, '/auth/register', {
      invite: invite.trim(),
      username: username.trim(),
      password,
    });
    await adopt({ serverUrl: url, token: result.token });
  };

  const resetPassword = async (serverUrl: string, username: string, code: string, password: string) => {
    const url = serverOrThrow(serverUrl);
    if (!username.trim() || !code.trim()) throw new ApiError(0, '请填用户名和重置码');
    const result = await publicPost<AuthResult>(url, '/auth/reset', {
      username: username.trim(),
      code: code.trim(),
      password,
    });
    await adopt({ serverUrl: url, token: result.token });
  };

  const signInWithToken = async (serverUrl: string, token: string) => {
    const next: Session = { serverUrl: serverOrThrow(serverUrl), token: token.trim() };
    if (!next.token) throw new ApiError(0, '请填 token');
    await request<Me>(next, '/me');
    await adopt(next);
  };

  const forget = async () => {
    await clearSession();
    setSession(null);
  };

  const signOut = async () => {
    if (session) {
      // 先把这台设备从账号上摘下来，否则退出后还会收到这个账号的通知；
      // 再让服务器作废这个 token。两步都是尽力而为：没网、token 已失效也照样退出。
      await disablePush(session).catch(() => {});
      await request(session, '/auth/logout', { method: 'POST' }).catch(() => {});
    }
    await forget();
  };

  return (
    <SessionContext
      value={{ session, isLoading, signInWithPassword, register, resetPassword, signInWithToken, signOut, forget }}>
      {children}
    </SessionContext>
  );
}

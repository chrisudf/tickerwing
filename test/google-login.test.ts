import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { ApiError, fetchAuthConfig } from '@/lib/api';
import {
  GoogleCancelled,
  googleAvailable,
  googleEnabledOn,
  googleIdToken,
  setGoogleModuleForTest,
} from '@/lib/google';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  setGoogleModuleForTest(undefined);
});

const statusCodes = {
  SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
  IN_PROGRESS: 'IN_PROGRESS',
  PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
};

/** 假的 google-signin 模块：signIn 按给的函数回 */
function fakeGoogle(signIn: () => Promise<unknown>) {
  const GoogleSignin = {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signOut: jest.fn(async () => null),
    signIn: jest.fn(signIn),
  };
  const mod = {
    GoogleSignin,
    statusCodes,
    isErrorWithCode: (e: unknown) => typeof (e as { code?: unknown })?.code === 'string',
  };
  setGoogleModuleForTest(mod as never);
  return GoogleSignin;
}

describe('哪些平台给用 Google 登录', () => {
  test('安卓给；网页版不给', () => {
    expect(googleEnabledOn('android', undefined)).toBe(true);
    expect(googleEnabledOn('web', '1')).toBe(false);
  });

  test('iOS 默认不给（没配 URL scheme、没有 Sign in with Apple），出包时设了开关才给', () => {
    expect(googleEnabledOn('ios', undefined)).toBe(false);
    expect(googleEnabledOn('ios', '')).toBe(false);
    expect(googleEnabledOn('ios', '0')).toBe(false);
    expect(googleEnabledOn('ios', '1')).toBe(true);
  });
});

describe('Google 登录封装', () => {
  test('没有原生模块（Expo Go）时不可用', () => {
    setGoogleModuleForTest(null);
    expect(googleAvailable()).toBe(false);
    return expect(googleIdToken('web-id')).rejects.toThrow('不支持');
  });

  test('成功：用服务器给的 webClientId 配置，先 signOut 让人能换号，返回 ID token', async () => {
    const g = fakeGoogle(async () => ({ type: 'success', data: { idToken: 'jwt', user: {} } }));
    expect(googleAvailable()).toBe(true);
    await expect(googleIdToken('web-id')).resolves.toBe('jwt');
    expect(g.configure).toHaveBeenCalledWith({ webClientId: 'web-id' });
    expect(g.signOut).toHaveBeenCalled();
  });

  test('用户取消（两种形式）都是 GoogleCancelled', async () => {
    fakeGoogle(async () => ({ type: 'cancelled', data: null }));
    await expect(googleIdToken('w')).rejects.toBeInstanceOf(GoogleCancelled);
    fakeGoogle(async () => {
      throw Object.assign(new Error('x'), { code: 'SIGN_IN_CANCELLED' });
    });
    await expect(googleIdToken('w')).rejects.toBeInstanceOf(GoogleCancelled);
  });

  test('没有 Play 服务、没给 token、别的错误：中文原因', async () => {
    fakeGoogle(async () => {
      throw Object.assign(new Error('x'), { code: 'PLAY_SERVICES_NOT_AVAILABLE' });
    });
    await expect(googleIdToken('w')).rejects.toThrow('Google Play 服务');
    fakeGoogle(async () => ({ type: 'success', data: { idToken: null } }));
    await expect(googleIdToken('w')).rejects.toThrow('没给出登录凭据');
    fakeGoogle(async () => {
      throw new Error('DEVELOPER_ERROR');
    });
    await expect(googleIdToken('w')).rejects.toThrow('Google 登录失败：DEVELOPER_ERROR');
  });
});

describe('/auth/config', () => {
  const reply = (status: number, body: unknown) =>
    (globalThis.fetch = (async () => ({
      ok: status < 300,
      status,
      json: async () => body,
    })) as unknown as typeof fetch);

  test('照服务器说的', async () => {
    reply(200, { google_client_id: 'web-id', mail: true });
    await expect(fetchAuthConfig('https://x.test')).resolves.toEqual({ google_client_id: 'web-id', mail: true });
  });

  test('老服务器没有这个接口（404）就当都没开', async () => {
    reply(404, { detail: 'Not Found' });
    await expect(fetchAuthConfig('https://x.test')).resolves.toEqual({ google_client_id: null, mail: false });
  });

  test('别的错误照常抛', async () => {
    reply(500, { detail: 'boom' });
    await expect(fetchAuthConfig('https://x.test')).rejects.toBeInstanceOf(ApiError);
  });
});

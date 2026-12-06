import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { ApiError, normalizeServerUrl, publicPost, request, requestOrOld } from '@/lib/api';
import { pinnedServer, serverUrlProblem } from '@/lib/server';

const session = { serverUrl: 'https://example.test', token: 'tok' };

type FetchArgs = [url: string, init: RequestInit];
let calls: FetchArgs[];
const realFetch = globalThis.fetch;

/** 假的 fetch：记下每次请求，按给的函数回 */
function stubFetch(reply: (url: string, init: RequestInit) => Promise<unknown> | unknown) {
  calls = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return reply(url, init);
  }) as unknown as typeof fetch;
}

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const fail = (status: number, body?: unknown) => ({
  ok: false,
  status,
  json: async () => {
    if (body === undefined) throw new SyntaxError('not json');
    return body;
  },
});

beforeEach(() => {
  calls = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

describe('服务器地址', () => {
  test('去空格和结尾的斜杠，没写协议补 https', () => {
    expect(normalizeServerUrl('  example.com/  ')).toBe('https://example.com');
    expect(normalizeServerUrl('http://localhost:8756///')).toBe('http://localhost:8756');
    expect(normalizeServerUrl('HTTPS://Example.com')).toBe('HTTPS://Example.com');
    expect(normalizeServerUrl('   ')).toBe('');
  });

  test('https 都行；明文 http 只放行本机和局域网', () => {
    for (const ok of [
      'https://example.com',
      'HTTPS://Example.com:8443',
      'http://localhost:8756',
      'http://127.0.0.1:8756',
      'http://10.0.2.2:8756',
      'http://192.168.1.20:8756',
      'http://172.20.0.3',
      'http://[::1]:8756',
      'http://macbook.local:8756',
    ]) {
      expect(serverUrlProblem(ok)).toBeNull();
    }
    for (const bad of [
      'http://example.com',
      'http://172.32.0.1',
      'http://11.0.0.1',
      // 用户名部分冒充本机的写法
      'http://localhost@evil.example',
      'http://localhost.evil.example',
      'http://evil.example/localhost',
    ]) {
      expect(serverUrlProblem(bad)).toContain('https');
    }
    expect(serverUrlProblem('')).toBe('请填服务器地址');
    expect(serverUrlProblem('ftp://example.com')).toBe('服务器地址格式不对');
  });

  test('正式包设了 https 地址才写死；开发环境、没设、显式放开都让用户填', () => {
    expect(pinnedServer('https://api.example.com/', false, undefined)).toBe('https://api.example.com');
    expect(pinnedServer('api.example.com', false, undefined)).toBe('https://api.example.com');
    expect(pinnedServer('https://api.example.com', true, undefined)).toBeNull();
    expect(pinnedServer('https://api.example.com', false, '1')).toBeNull();
    expect(pinnedServer(undefined, false, undefined)).toBeNull();
    expect(pinnedServer('', false, undefined)).toBeNull();
    expect(pinnedServer('http://192.168.1.2:8756', false, undefined)).toBeNull();
  });
});

describe('请求', () => {
  test('GET：带 token，不带 Content-Type 和 body', async () => {
    stubFetch(() => ok({ hello: 1 }));
    await expect(request(session, '/me')).resolves.toEqual({ hello: 1 });
    const [url, init] = calls[0];
    expect(url).toBe('https://example.test/api/m/me');
    expect(init.method).toBe('GET');
    expect(init.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(init.body).toBeUndefined();
  });

  test('带 body 的请求：JSON 编码，带 Content-Type', async () => {
    stubFetch(() => ok({}));
    await request(session, '/me/watchlist', { method: 'PUT', body: { tickers: ['QQQ', 'NVDA'] } });
    const [, init] = calls[0];
    expect(init.method).toBe('PUT');
    expect(init.headers).toEqual({ Authorization: 'Bearer tok', 'Content-Type': 'application/json' });
    expect(init.body).toBe('{"tickers":["QQQ","NVDA"]}');
  });

  test('注册和登录不带 Authorization', async () => {
    stubFetch(() => ok({ token: 't' }));
    await publicPost('https://example.test', '/auth/login', { username: 'a', password: 'b' });
    const [url, init] = calls[0];
    expect(url).toBe('https://example.test/api/m/auth/login');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  test('服务器报错：用它给的说明和机器可读的原因', async () => {
    stubFetch(() => fail(404, { detail: '这家公司只有年度数据', code: 'annual_only' }));
    const error = await request(session, '/financials/TSM').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, message: '这家公司只有年度数据', code: 'annual_only' });
  });

  test('报错的内容不是 JSON（反代的错误页）：给通用说明', async () => {
    stubFetch(() => fail(502));
    const error = await request(session, '/me').catch((e) => e);
    expect(error).toMatchObject({ status: 502, message: '请求失败（502）', code: undefined });
  });

  test('报错的 JSON 里没有 detail：也给通用说明', async () => {
    stubFetch(() => fail(401, { error: 'nope' }));
    await expect(request(session, '/me')).rejects.toMatchObject({ status: 401, message: '请求失败（401）' });
  });

  test('连不上', async () => {
    stubFetch(() => {
      throw new TypeError('Network request failed');
    });
    await expect(request(session, '/me')).rejects.toMatchObject({ status: 0, message: '连不上服务器' });
  });

  test('超时：到点掐断，说的是超时而不是连不上', async () => {
    jest.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const pending = request(session, '/segments/NVDA', { timeoutMs: 5000 }).catch((e) => e);
    await jest.advanceTimersByTimeAsync(4999);
    expect(calls[0][1].signal?.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ status: 0, message: '服务器没有响应（超时）' });
  });

  test('正常回来以后计时器已经清掉，不会晚些时候再去掐', async () => {
    jest.useFakeTimers();
    stubFetch(() => ok({}));
    await request(session, '/me');
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('新接口在老服务器上不存在时退回老接口', () => {
  const next = { path: '/me/email/remove', init: { method: 'POST' as const, body: { password: 'pw' } } };
  const old = { path: '/me/email', init: { method: 'DELETE' as const } };

  test('新服务器：只打新接口，凭据在请求体里', async () => {
    stubFetch(() => ok({ user: { name: 'dana' } }));
    await requestOrOld(session, next, old);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('https://example.test/api/m/me/email/remove');
    expect(calls[0][1].method).toBe('POST');
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ password: 'pw' });
  });

  test('老服务器回 404 / 405：改打老的 DELETE', async () => {
    for (const status of [404, 405]) {
      stubFetch((url) => (url.endsWith('/remove') ? fail(status) : ok({ user: { name: 'dana' } })));
      await requestOrOld(session, next, old);
      expect(calls.map(([url, init]) => `${init.method} ${url.split('/api/m')[1]}`)).toEqual([
        'POST /me/email/remove',
        'DELETE /me/email',
      ]);
    }
  });

  test('密码不对（400）照常抛，带着服务器给的 code，不退回老接口', async () => {
    stubFetch(() => fail(400, { detail: '密码不对', code: 'reauth_failed' }));
    await expect(requestOrOld(session, next, old)).rejects.toMatchObject({
      status: 400,
      code: 'reauth_failed',
      message: '密码不对',
    });
    expect(calls).toHaveLength(1);
  });
});

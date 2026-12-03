import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { Quote, Quotes, Session } from '@/lib/api';
import { QUOTE_BATCH, quotesKey } from '@/lib/queries';
import { CLOSE, mergeQuotes, retryDelay, streamUrl, useQuoteStream } from '@/lib/stream';

let mockSession: Session | null = { serverUrl: 'https://example.test', token: 'tok' };
jest.mock('@/lib/session', () => ({
  useSession: () => ({ session: mockSession }),
}));

const q = (price: number): Quote => ({
  price,
  prev_close: 100,
  change: price - 100,
  change_pct: price - 100,
  time: 1,
  ext: null,
  market: 'regular',
});

describe('纯函数', () => {
  test('地址：http -> ws，https -> wss', () => {
    expect(streamUrl('https://a.test')).toBe('wss://a.test/api/m/stream');
    expect(streamUrl('http://127.0.0.1:8756')).toBe('ws://127.0.0.1:8756/api/m/stream');
  });

  test('重连：退避到 30 秒封顶；token 不对或服务器关了推送就不连了；满了等一分钟', () => {
    expect([0, 1, 2, 10].map((a) => retryDelay(1006, a))).toEqual([1000, 2000, 4000, 30000]);
    expect(retryDelay(CLOSE.auth, 0)).toBeNull();
    expect(retryDelay(CLOSE.off, 0)).toBeNull();
    expect(retryDelay(CLOSE.full, 0)).toBe(60000);
  });

  test('推来的叠到已有的上面，名单外的丢掉', () => {
    const old: Quotes = { quotes: { AAA: q(101), BBB: q(102), OLD: q(1) }, source: 'yahoo' };
    const out = mergeQuotes(old, { BBB: q(110), ZZZ: q(5) }, ['AAA', 'BBB', 'CCC']);
    expect(out.quotes).toEqual({ AAA: q(101), BBB: q(110) });
    expect(mergeQuotes(undefined, { AAA: null }, ['AAA'])).toEqual({ quotes: { AAA: null }, source: 'yahoo' });
  });
});

// ---- 连接 ----

class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.readyState = 3;
  }
  // 测试里用：模拟服务器那头
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
  push(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  drop(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

const realWebSocket = globalThis.WebSocket;
let qc: QueryClient;

beforeEach(() => {
  jest.useFakeTimers();
  FakeSocket.all = [];
  (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
  mockSession = { serverUrl: 'https://example.test', token: 'tok' };
  qc = new QueryClient();
});

afterEach(() => {
  jest.useRealTimers();
  (globalThis as { WebSocket: unknown }).WebSocket = realWebSocket;
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('useQuoteStream', () => {
  test('连上先发 token 再发名单；推来的价写进报价缓存', async () => {
    const { result } = await renderHook(() => useQuoteStream(['AAA', 'BBB'], true), { wrapper });
    const ws = FakeSocket.all[0];
    expect(ws.url).toBe('wss://example.test/api/m/stream');
    await act(async () => ws.open());
    expect(ws.sent).toEqual([{ token: 'tok' }, { tickers: ['AAA', 'BBB'] }]);
    expect(result.current.connected).toBe(false); // 收到第一份报价之前还算没通

    await act(async () => ws.push({ type: 'quotes', live: true, quotes: { AAA: q(101), BBB: null } }));
    expect(result.current).toEqual({ connected: true, live: true });
    const key = quotesKey('https://example.test', 'AAA,BBB');
    expect(qc.getQueryData<Quotes>(key)?.quotes).toEqual({ AAA: q(101), BBB: null });

    await act(async () => ws.push({ type: 'quotes', live: true, quotes: { BBB: q(99) } }));
    expect(qc.getQueryData<Quotes>(key)?.quotes).toEqual({ AAA: q(101), BBB: q(99) });

    await act(async () => ws.push({ type: 'status', live: false }));
    expect(result.current).toEqual({ connected: true, live: false });
  });

  test('名单变了：不重连，直接发新名单', async () => {
    const { rerender } = await renderHook(({ t }: { t: string[] }) => useQuoteStream(t, true), {
      wrapper,
      initialProps: { t: ['AAA'] },
    });
    const ws = FakeSocket.all[0];
    await act(async () => ws.open());
    await rerender({ t: ['AAA', 'CCC'] });
    expect(FakeSocket.all).toHaveLength(1);
    expect(ws.sent.at(-1)).toEqual({ tickers: ['AAA', 'CCC'] });
  });

  test('断了退避重连；token 不对就不再连', async () => {
    const { result } = await renderHook(() => useQuoteStream(['AAA'], true), { wrapper });
    await act(async () => FakeSocket.all[0].open());
    await act(async () => FakeSocket.all[0].push({ type: 'quotes', live: true, quotes: {} }));
    await act(async () => FakeSocket.all[0].drop(1006));
    expect(result.current.connected).toBe(false); // 退回轮询
    await act(async () => jest.advanceTimersByTime(999));
    expect(FakeSocket.all).toHaveLength(1);
    await act(async () => jest.advanceTimersByTime(1));
    expect(FakeSocket.all).toHaveLength(2);

    await act(async () => FakeSocket.all[1].drop(CLOSE.auth));
    await act(async () => jest.advanceTimersByTime(120_000));
    expect(FakeSocket.all).toHaveLength(2);
  });

  test('页面不在前台、没登录、名单是空的：不连', async () => {
    await renderHook(() => useQuoteStream(['AAA'], false), { wrapper });
    await renderHook(() => useQuoteStream([], true), { wrapper });
    mockSession = null;
    await renderHook(() => useQuoteStream(['AAA'], true), { wrapper });
    expect(FakeSocket.all).toHaveLength(0);
  });

  test('服务器回 error（名单不合法 / 太频繁 / 满了）：先退回轮询，等下一帧报价再算连上', async () => {
    const { result } = await renderHook(() => useQuoteStream(['AAA'], true), { wrapper });
    const ws = FakeSocket.all[0];
    await act(async () => ws.open());
    await act(async () => ws.push({ type: 'quotes', live: true, quotes: { AAA: q(101) } }));
    expect(result.current.connected).toBe(true);
    await act(async () => ws.push({ type: 'error', message: '太频繁' }));
    expect(result.current).toEqual({ connected: false, live: false });
    await act(async () => ws.push({ type: 'quotes', live: true, quotes: { AAA: q(102) } }));
    expect(result.current.connected).toBe(true);
  });

  test('名单超过一条连接的上限：不连，只走轮询', async () => {
    const many = Array.from({ length: QUOTE_BATCH + 1 }, (_, i) => `T${i}`);
    await renderHook(() => useQuoteStream(many, true), { wrapper });
    expect(FakeSocket.all).toHaveLength(0);
  });

  test('换了新连接以后，旧连接排着队的报价和关闭事件都不理', async () => {
    const { result, rerender } = await renderHook(({ on }: { on: boolean }) => useQuoteStream(['AAA'], on), {
      wrapper,
      initialProps: { on: true },
    });
    const old = FakeSocket.all[0];
    await act(async () => old.open());
    await rerender({ on: false });
    await rerender({ on: true });
    const ws = FakeSocket.all[1];
    await act(async () => ws.open());
    await act(async () => ws.push({ type: 'quotes', live: true, quotes: { AAA: q(105) } }));

    await act(async () => old.push({ type: 'quotes', live: false, quotes: { AAA: q(1) } }));
    await act(async () => old.drop(1006));
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(result.current).toEqual({ connected: true, live: true });
    expect(qc.getQueryData<Quotes>(quotesKey('https://example.test', 'AAA'))?.quotes.AAA).toEqual(q(105));
    expect(FakeSocket.all).toHaveLength(2);
  });

  test('推送来了，路上那次轮询晚回来也不会把新价盖掉', async () => {
    const key = quotesKey('https://example.test', 'AAA');
    let reply: (v: Quotes) => void = () => {};
    const poll = qc.fetchQuery({ queryKey: key, queryFn: () => new Promise<Quotes>((r) => (reply = r)) });
    await renderHook(() => useQuoteStream(['AAA'], true), { wrapper });
    const ws = FakeSocket.all[0];
    await act(async () => ws.open());
    await act(async () => ws.push({ type: 'quotes', live: true, quotes: { AAA: q(110) } }));
    await act(async () => {
      reply({ quotes: { AAA: q(90) }, source: 'yahoo' });
      await poll.catch(() => {});
    });
    expect(qc.getQueryData<Quotes>(key)?.quotes.AAA).toEqual(q(110));
  });

  test('离开页面就断开，也不再重连', async () => {
    const { rerender } = await renderHook(({ on }: { on: boolean }) => useQuoteStream(['AAA'], on), {
      wrapper,
      initialProps: { on: true },
    });
    const ws = FakeSocket.all[0];
    await act(async () => ws.open());
    await rerender({ on: false });
    expect(ws.readyState).toBe(3);
    await act(async () => ws.drop(1000));
    await act(async () => jest.advanceTimersByTime(60_000));
    expect(FakeSocket.all).toHaveLength(1);
  });
});

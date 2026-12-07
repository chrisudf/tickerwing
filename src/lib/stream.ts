/**
 * 自选页的推送报价：连服务器的 WS /api/m/stream，有成交就推（每秒最多一次）。
 *
 * 推来的报价直接写进 useQuotes 的那份缓存，页面不用管价是轮询来的还是推来的。连着的时候
 * useQuotes 不轮询；连不上、被断开、app 切到后台，就退回 15 秒轮询。协议见服务器
 * app/mobile_stream.py 的文件头。
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { cacheScope, type Quote, type Quotes } from '@/lib/api';
import { QUOTE_BATCH, quotesKey } from '@/lib/queries';
import { useSession } from '@/lib/session';

/** 服务器关闭连接的原因（WebSocket 关闭码） */
export const CLOSE = { auth: 4401, off: 4403, full: 4429 } as const;
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;
const FULL_RETRY_MS = 60_000;

export function streamUrl(serverUrl: string): string {
  return `${serverUrl.replace(/^http/i, 'ws')}/api/m/stream`;
}

/** 第 attempt 次重连前等多久；null = 别再连了（token 不对、服务器关了推送）。 */
export function retryDelay(code: number | undefined, attempt: number): number | null {
  if (code === CLOSE.auth || code === CLOSE.off) return null;
  if (code === CLOSE.full) return FULL_RETRY_MS;
  return Math.min(RETRY_MIN_MS * 2 ** attempt, RETRY_MAX_MS);
}

/** 推来的几只票叠到已有的那份上；只留名单上的。 */
export function mergeQuotes(
  old: Quotes | undefined,
  incoming: Record<string, Quote | null>,
  tickers: string[],
): Quotes {
  const quotes: Record<string, Quote | null> = {};
  for (const t of tickers) {
    if (t in incoming) quotes[t] = incoming[t];
    else if (old && t in old.quotes) quotes[t] = old.quotes[t];
  }
  return { quotes, source: old?.source ?? 'yahoo' };
}

export type StreamState = {
  /** 和服务器的推送连接是通的：这时 useQuotes 不轮询 */
  connected: boolean;
  /** 服务器那头的上游推送流也连着（否则服务器在按 15 秒校价） */
  live: boolean;
};

/** app 在前台。只认 background 为后台：iOS 下拉通知栏时的 inactive 很短，不值得断了重连。 */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s !== 'background'));
    return () => sub.remove();
  }, []);
  return active;
}

/** enabled = 页面在前台。app 切到后台时自己断开。 */
export function useQuoteStream(tickers: string[], enabled: boolean): StreamState {
  const { session } = useSession();
  const qc = useQueryClient();
  const appActive = useAppActive();
  const [state, setState] = useState<StreamState>({ connected: false, live: false });
  const list = tickers.join(',');
  const listRef = useRef(list);
  const sockRef = useRef<WebSocket | null>(null);
  // 服务器一条连接最多看 QUOTE_BATCH 只；名单更长就只走轮询（轮询会分批）
  const on = enabled && appActive && !!session && tickers.length > 0 && tickers.length <= QUOTE_BATCH;

  // 名单变了：连着就直接换，不用重连
  useEffect(() => {
    listRef.current = list;
    const ws = sockRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && list) {
      ws.send(JSON.stringify({ tickers: list.split(',') }));
    }
  }, [list]);

  const serverUrl = session?.serverUrl;
  const token = session?.token;
  const scope = session ? cacheScope(session) : '';
  useEffect(() => {
    if (!on || !serverUrl || !token) return;
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      const ws = new WebSocket(streamUrl(serverUrl));
      sockRef.current = ws;
      // 这次 effect 已经收尾、或者已经换了新连接：旧连接排着队的回调一律不理
      const current = () => !stopped && sockRef.current === ws;
      ws.onopen = () => {
        if (!current()) return;
        ws.send(JSON.stringify({ token }));
        ws.send(JSON.stringify({ tickers: listRef.current.split(',') }));
      };
      ws.onmessage = (ev) => {
        if (!current()) return;
        let msg: { type?: string; live?: boolean; quotes?: Record<string, Quote | null> };
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (msg.type === 'quotes' && msg.quotes) {
          attempt = 0;
          const cur = listRef.current;
          const incoming = msg.quotes;
          const key = quotesKey(scope, cur);
          // 轮询可能还有一次在路上：取消掉，免得它晚回来把推来的新价盖成旧的
          void qc.cancelQueries({ queryKey: key });
          qc.setQueryData<Quotes>(key, (old) =>
            mergeQuotes(old, incoming, cur.split(',')),
          );
          setState({ connected: true, live: !!msg.live });
        } else if (msg.type === 'status') {
          setState((s) => ({ ...s, live: !!msg.live }));
        } else if (msg.type === 'error') {
          // 名单不合法 / 太频繁 / 服务器满了：连接不断，但这份名单可能等不到推送。
          // 先退回轮询，等下一帧报价来了再算连上。
          setState({ connected: false, live: false });
        }
      };
      ws.onclose = (ev) => {
        if (!current()) return;
        sockRef.current = null;
        setState({ connected: false, live: false });
        const wait = retryDelay(ev.code, attempt++);
        if (wait != null) timer = setTimeout(connect, wait);
      };
      ws.onerror = () => {
        // onclose 紧跟着会来，在那里重连
      };
    };

    connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sockRef.current?.close();
      sockRef.current = null;
      setState({ connected: false, live: false });
    };
  }, [on, serverUrl, token, scope, qc]);

  return state;
}

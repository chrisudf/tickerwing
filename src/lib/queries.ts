/**
 * 每屏一个查询。键的第一段是 cacheScope（服务器地址 + 用户名）：换服务器或换账号后
 * 不会读到上一个的缓存。
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import {
  ApiError,
  cacheScope,
  fetchAuthConfig,
  request,
  requestOrOld,
  type AdminEarnings,
  type AdminEarningsRun,
  type AdminInvite,
  type AdminInvites,
  type AdminUsers,
  type Alerts,
  type ResetCode,
  SLOW_TIMEOUT_MS,
  type Card,
  type ChartRange,
  type Company,
  type CompanySearch,
  type Earnings,
  type Feed,
  type Financials,
  type Freq,
  type Insider,
  type LoginSession,
  type Me,
  type Notify,
  type NotifyChanges,
  type F13,
  type Offering,
  type PriceChart,
  type Quote,
  type Quotes,
  type Segments,
  type Session,
  type User,
  type Watchlist,
} from '@/lib/api';
import { disablePush, dismissPushNudge, enablePush, pushNudge, registeredToken, syncPush } from '@/lib/device';
import { parseSearch, searchTerm, withTicker } from '@/lib/search';
import { useSession } from '@/lib/session';
import { noteFeed, unreadIds, useFeedSeen } from '@/lib/unread';

function useAuthed(): Session {
  const { session } = useSession();
  if (!session) throw new Error('这个页面要登录后才能用');
  return session;
}

export const keys = {
  me: (s: Session) => [cacheScope(s), 'me'] as const,
  authConfig: (s: Session) => [cacheScope(s), 'auth-config'] as const,
  watchlist: (s: Session) => [cacheScope(s), 'watchlist'] as const,
  feed: (s: Session) => [cacheScope(s), 'feed'] as const,
  card: (s: Session, ticker: string) => [cacheScope(s), 'card', ticker] as const,
  notify: (s: Session) => [cacheScope(s), 'notify'] as const,
  financials: (s: Session, ticker: string, freq: Freq) => [cacheScope(s), 'financials', ticker, freq] as const,
  segments: (s: Session, ticker: string, freq: Freq) => [cacheScope(s), 'segments', ticker, freq] as const,
  insider: (s: Session, ticker: string) => [cacheScope(s), 'insider', ticker] as const,
  offering: (s: Session, ticker: string) => [cacheScope(s), 'offering', ticker] as const,
  f13: (s: Session, ticker: string) => [cacheScope(s), 'f13', ticker] as const,
  chart: (s: Session, ticker: string, range: ChartRange) => [cacheScope(s), 'chart', ticker, range] as const,
  thisDevice: (s: Session) => [cacheScope(s), 'this-device'] as const,
  adminInvites: (s: Session) => [cacheScope(s), 'admin', 'invites'] as const,
  adminUsers: (s: Session) => [cacheScope(s), 'admin', 'users'] as const,
  sessions: (s: Session) => [cacheScope(s), 'sessions'] as const,
  alerts: (s: Session) => [cacheScope(s), 'alerts'] as const,
  companySearch: (s: Session, q: string) => [cacheScope(s), 'company-search', q] as const,
  adminEarnings: (s: Session) => [cacheScope(s), 'admin', 'earnings'] as const,
  earnings: (s: Session, ticker: string) => [cacheScope(s), 'earnings', ticker] as const,
  quotes: (s: Session, tickers: string) => quotesKey(cacheScope(s), tickers),
};

export function useMe() {
  const s = useAuthed();
  return useQuery({ queryKey: keys.me(s), queryFn: () => request<Me>(s, '/me') });
}

/** 有票的 PE 正在服务器上现算（刚加进名单）时，隔这么久重取一次，算完就显示。每只约 5–10 秒。 */
export const PE_POLL_MS = 4_000;

/** 名单里还有 PE 在算的票就继续轮询，没有就停。 */
export function watchlistPePoll(data: Watchlist | undefined): number | false {
  return data?.rows.some((r) => r.pe_pending) ? PE_POLL_MS : false;
}

export function useWatchlist() {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.watchlist(s),
    queryFn: () => request<Watchlist>(s, '/me/watchlist'),
    refetchInterval: (q) => watchlistPePoll(q.state.data),
  });
}

/** 报价的查询键里带这个：持久化时跳过它（离线打开时不该把几天前的报价当成实时的）。 */
export const QUOTES_KEY = 'quotes';
export const QUOTE_POLL_MS = 15_000;          // 盘前、盘中、盘后
export const QUOTE_IDLE_MS = 5 * 60_000;      // 休市时

/** 一份名单的报价缓存键。推送（lib/stream）收到的价也写进这里。 */
export function quotesKey(scope: string, tickers: string) {
  return [scope, QUOTES_KEY, tickers] as const;
}

/**
 * 哪些查询的结果存到本机（没网时还能看到上一份）。不存的：
 * - 实时报价：离线打开时不该把几天前的报价当成实时的
 * - 管理页（别人的用户名、登录情况）和 /me（邮箱）：离线用不上，没必要明文留在手机上
 */
const NO_PERSIST: ReadonlySet<unknown> = new Set([QUOTES_KEY, 'admin', 'me', 'sessions', 'company-search']);

export function shouldPersistQuery(queryKey: readonly unknown[], status: string): boolean {
  return status === 'success' && !NO_PERSIST.has(queryKey[1]);
}

/** 服务器 /quotes 一次最多问这么多只（名单最多 100 只，所以要分批）。 */
export const QUOTE_BATCH = 60;

/**
 * 按 QUOTE_BATCH 分批取报价再拼起来。某一批没取到，那几只记成 null（页面上退回扫描价）；
 * 全都没取到才算这次失败。
 */
export async function fetchQuotesBatched(
  tickers: string[],
  get: (part: string[]) => Promise<Quotes>,
): Promise<Quotes> {
  const parts: string[][] = [];
  for (let i = 0; i < tickers.length; i += QUOTE_BATCH) parts.push(tickers.slice(i, i + QUOTE_BATCH));
  const results = await Promise.allSettled(parts.map(get));
  const ok = results.find((r): r is PromiseFulfilledResult<Quotes> => r.status === 'fulfilled');
  if (!ok) throw (results[0] as PromiseRejectedResult).reason;
  const quotes: Record<string, Quote | null> = {};
  results.forEach((r, i) => {
    for (const t of parts[i]) quotes[t] = r.status === 'fulfilled' ? (r.value.quotes[t] ?? null) : null;
  });
  return { quotes, source: ok.value.source };
}

/** 自选页的实时报价（轮询）。active = 页面在前台、而且推送没连上；app 切到后台时 react-query 自己会停。 */
export function useQuotes(tickers: string[], active: boolean) {
  const s = useAuthed();
  const list = tickers.join(',');
  return useQuery({
    queryKey: keys.quotes(s, list),
    queryFn: () =>
      fetchQuotesBatched(tickers, (part) =>
        request<Quotes>(s, `/quotes?tickers=${encodeURIComponent(part.join(','))}`),
      ),
    enabled: active && tickers.length > 0,
    // 0：切回这一页、app 回到前台都立刻刷一次；平时靠 refetchInterval
    staleTime: 0,
    gcTime: 10 * 60_000,
    placeholderData: (prev) => prev,          // 名单改了，新的一份回来之前先显示旧的
    refetchInterval: (q) =>
      Object.values(q.state.data?.quotes ?? {}).some((x) => x && x.market !== 'closed')
        ? QUOTE_POLL_MS
        : q.state.data
          ? QUOTE_IDLE_MS
          : QUOTE_POLL_MS,
  });
}

// 日线一天只变一次，服务器也缓存半小时
const CHART_STALE_MS = 30 * 60 * 1000;

/** 个股页的价格走势。切区间时先显示上一份，新的回来再换。 */
export function usePriceChart(ticker: string, range: ChartRange) {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.chart(s, ticker, range),
    queryFn: () => request<PriceChart>(s, `/chart/${encodeURIComponent(ticker)}?range=${range}`),
    staleTime: CHART_STALE_MS,
    // 只有同一只票才拿上一份占位，换票时不能显示别的票的走势
    placeholderData: (prev) => (prev?.ticker.toUpperCase() === ticker.toUpperCase() ? prev : undefined),
  });
}

/** 动态留几天的历史（服务器最多 14 天）。老服务器不认识这个参数，照旧只回最近一份扫描 */
export const FEED_DAYS = 14;

export function useFeed() {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.feed(s),
    queryFn: () => request<Feed>(s, `/feed?days=${FEED_DAYS}`),
  });
}

/**
 * 动态里没看过的有几条（tab 上的数字）。顺手把「第一次用，现有的全算看过」记下来。
 * 只有 tab 栏用：它一直挂着，所以这里的 useEffect 每来一份新动态都会跑到。
 */
export function useFeedUnread(): number {
  const s = useAuthed();
  const scope = cacheScope(s);
  const { data } = useFeed();
  const state = useFeedSeen(scope);
  useEffect(() => {
    if (data && state.first) noteFeed(scope, data.items.map((i) => i.id), false);
  }, [data, state.first, scope]);
  if (!data || !state.loaded || state.first) return 0;
  return unreadIds(
    data.items.map((i) => i.id),
    state.seenSet,
  ).length;
}

export function useCard(ticker: string) {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.card(s, ticker),
    queryFn: () => request<Card>(s, `/ticker/${encodeURIComponent(ticker)}`),
    refetchInterval: (q) => (q.state.data?.valuation?.pending ? PE_POLL_MS : false),
  });
}

/** 老服务器没有这个接口（404）：当成「没有」，页面上不显示这一块，不算出错。 */
export async function orNullOn404<T>(get: () => Promise<T>): Promise<T | null> {
  try {
    return await get();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * 财报速看：这只票最近一份业绩新闻稿的实际数和预期差距，以及下次财报前的预期。
 * 服务器只读存好的文件，很快；没有内容的票（ETF、指数）回来的 brief 和 upcoming 都是 null。
 */
export function useEarnings(ticker: string) {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.earnings(s, ticker),
    queryFn: () => orNullOn404(() => request<Earnings>(s, `/earnings/${encodeURIComponent(ticker)}`)),
  });
}

/** 整份替换名单；传 null = 回到默认名单。名单变了，动态也跟着变。 */
export function useSaveWatchlist() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tickers: string[] | null) =>
      tickers === null
        ? request<Watchlist>(s, '/me/watchlist', { method: 'DELETE' })
        : request<Watchlist>(s, '/me/watchlist', { method: 'PUT', body: { tickers } }),
    onSuccess: (data) => {
      qc.setQueryData(keys.watchlist(s), data);
      qc.invalidateQueries({ queryKey: keys.feed(s) });
      qc.invalidateQueries({ queryKey: [cacheScope(s), 'card'] });
    },
  });
}

/** 把名单的行按给定的代码顺序重排。给的顺序里没有的行丢掉，名单里没有的代码跳过。 */
export function reorderRows(list: Watchlist, tickers: string[]): Watchlist {
  const byTicker = new Map(list.rows.map((r) => [r.ticker, r]));
  return { ...list, rows: tickers.flatMap((t) => byTicker.get(t) ?? []) };
}

/**
 * 自选页拖动排序。先把本机的顺序换了（松手后列表不跳回去），再存到服务器；
 * 没存上就退回原来的顺序。存的是整份名单，所以排过序以后名单就算「自己改过」。
 */
export function useReorderWatchlist() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tickers: string[]) =>
      request<Watchlist>(s, '/me/watchlist', { method: 'PUT', body: { tickers } }),
    onMutate: async (tickers) => {
      await qc.cancelQueries({ queryKey: keys.watchlist(s) });
      const before = qc.getQueryData<Watchlist>(keys.watchlist(s));
      if (before) qc.setQueryData<Watchlist>(keys.watchlist(s), reorderRows(before, tickers));
      return { before };
    },
    onError: (_error, _tickers, context) => {
      if (context?.before) qc.setQueryData(keys.watchlist(s), context.before);
    },
    onSuccess: (data) => {
      qc.setQueryData(keys.watchlist(s), data);
      qc.invalidateQueries({ queryKey: keys.me(s) });
    },
  });
}

/** 填自己的价值区；传 null = 清掉，回到默认区间。状态标签会跟着重贴。 */
export function useSaveZone(ticker: string) {
  const s = useAuthed();
  const qc = useQueryClient();
  const path = `/me/zones/${encodeURIComponent(ticker)}`;
  return useMutation({
    mutationFn: (zone: { lo: number; hi: number } | null) =>
      zone === null
        ? request<Card>(s, path, { method: 'DELETE' })
        : request<Card>(s, path, { method: 'PUT', body: zone }),
    onSuccess: (data) => {
      qc.setQueryData(keys.card(s, ticker), data);
      qc.invalidateQueries({ queryKey: keys.watchlist(s) });
      qc.invalidateQueries({ queryKey: keys.feed(s) });
    },
  });
}

export function useNotify() {
  const s = useAuthed();
  return useQuery({ queryKey: keys.notify(s), queryFn: () => request<Notify>(s, '/me/notify') });
}

/**
 * 我设的价格提醒（所有票的）。老服务器没有这个接口（404）：data 一直是 undefined，
 * 页面上不显示价格提醒那一块。
 */
export function useAlerts() {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.alerts(s),
    queryFn: () => request<Alerts>(s, '/me/alerts'),
    staleTime: 30_000,
  });
}

/** 加一个 / 删一个 / 把触发过的重新开启。服务器每次都回改完以后的整份列表 */
export function useAlertActions() {
  const s = useAuthed();
  const qc = useQueryClient();
  const options = {
    onSuccess: (data: Alerts) => {
      if (Array.isArray(data?.alerts)) qc.setQueryData(keys.alerts(s), data);
    },
    // 失败了（比如那条已经在别的设备上删掉）也重新取一遍，别留着过时的列表
    onError: () => qc.invalidateQueries({ queryKey: keys.alerts(s) }),
  };
  const add = useMutation({
    mutationFn: (body: { ticker: string; kind: 'above' | 'below'; price: number }) =>
      request<Alerts>(s, '/me/alerts', { method: 'POST', body }),
    ...options,
  });
  const remove = useMutation({
    mutationFn: (id: number | string) =>
      request<Alerts>(s, `/me/alerts/${encodeURIComponent(String(id))}`, { method: 'DELETE' }),
    ...options,
  });
  const rearm = useMutation({
    mutationFn: (id: number | string) =>
      request<Alerts>(s, `/me/alerts/${encodeURIComponent(String(id))}/rearm`, { method: 'POST' }),
    ...options,
  });
  return { add, remove, rearm };
}

/** 这台设备有没有登记过推送（看本机记录）。 */
export function useThisDeviceRegistered() {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.thisDevice(s),
    queryFn: async () => (await registeredToken()) !== null,
    staleTime: 0,
  });
}

/** 登录后要不要提醒开通知（见 pushNudge）。键接在 thisDevice 后面：开关通知时一起重读。 */
export function usePushNudge() {
  const s = useAuthed();
  const qc = useQueryClient();
  const key = [...keys.thisDevice(s), 'nudge'];
  const nudge = useQuery({ queryKey: key, queryFn: () => pushNudge(s), staleTime: 0 });
  const dismiss = () => {
    qc.setQueryData(key, null);
    void dismissPushNudge(s);
  };
  return { nudge: nudge.data ?? null, dismiss };
}

/** 改通知类别的开关和静音时段：先在界面上改，失败再退回去。 */
export function useSaveNotifyPrefs() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (changes: NotifyChanges) =>
      request<Notify>(s, '/me/notify', { method: 'PUT', body: changes }),
    onMutate: async (changes) => {
      await qc.cancelQueries({ queryKey: keys.notify(s) });
      const before = qc.getQueryData<Notify>(keys.notify(s));
      if (before) {
        const { quiet, ...prefs } = changes;
        qc.setQueryData<Notify>(keys.notify(s), {
          ...before,
          prefs: { ...before.prefs, ...prefs },
          quiet: quiet === undefined ? before.quiet : quiet,
        });
      }
      return { before };
    },
    onError: (_error, _changes, context) => {
      if (context?.before) qc.setQueryData(keys.notify(s), context.before);
    },
    onSuccess: (data) => qc.setQueryData(keys.notify(s), data),
  });
}

/** 开 / 关这台设备的推送。 */
export function useTogglePush() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => (on ? enablePush(s) : disablePush(s)),
    onSuccess: (data) => {
      if (data) qc.setQueryData(keys.notify(s), data);
      else qc.invalidateQueries({ queryKey: keys.notify(s) });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.thisDevice(s) }),
  });
}

/** 季度看 3 年（12 根柱），年度看 5 年。手机屏宽再多就挤了。 */
const YEARS: Record<Freq, number> = { quarterly: 3, annual: 5 };
// 财报一个季度才变一次，服务器自己也缓存 6 小时
const FINANCIALS_STALE_MS = 60 * 60 * 1000;
const F13_STALE_MS = 6 * 60 * 60 * 1000;

/**
 * 外国发行人（年报 20-F）在 SEC 只有年度数据，按季度要会被拒（code = annual_only）。
 * 这时直接改要年度的：返回里的 freq 说的是实际拿到的口径，页面按它显示。
 */
export async function withAnnualFallback<T>(freq: Freq, get: (f: Freq) => Promise<T>): Promise<T> {
  try {
    return await get(freq);
  } catch (e) {
    if (freq === 'quarterly' && e instanceof ApiError && e.code === 'annual_only') return get('annual');
    throw e;
  }
}

export function useFinancials(ticker: string, freq: Freq) {
  const s = useAuthed();
  const path = (f: Freq) => `/financials/${encodeURIComponent(ticker)}?freq=${f}&years=${YEARS[f]}`;
  return useQuery({
    queryKey: keys.financials(s, ticker, freq),
    queryFn: () =>
      withAnnualFallback(freq, (f) => request<Financials>(s, path(f), { timeoutMs: SLOW_TIMEOUT_MS })),
    staleTime: FINANCIALS_STALE_MS,
    // 切季度 / 年度时先留着上一份，不闪一下空白
    placeholderData: (previous) => (previous?.ticker === ticker ? previous : undefined),
  });
}

export function useSegments(ticker: string, freq: Freq) {
  const s = useAuthed();
  const path = (f: Freq) => `/segments/${encodeURIComponent(ticker)}?freq=${f}&years=${YEARS[f]}`;
  return useQuery({
    queryKey: keys.segments(s, ticker, freq),
    queryFn: () =>
      withAnnualFallback(freq, (f) => request<Segments>(s, path(f), { timeoutMs: SLOW_TIMEOUT_MS })),
    staleTime: FINANCIALS_STALE_MS,
    placeholderData: (previous) => (previous?.ticker === ticker ? previous : undefined),
  });
}

/** 内部人交易明细。第一次要逐份下载 Form 4，10–60 秒。 */
export function useInsider(ticker: string) {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.insider(s, ticker),
    queryFn: () => request<Insider>(s, `/insider/${encodeURIComponent(ticker)}`, { timeoutMs: SLOW_TIMEOUT_MS }),
    staleTime: FINANCIALS_STALE_MS,
  });
}

/** 最近一次定价增发和 ATM。enabled=false 时不取（ETF 没有这些）。 */
export function useOffering(ticker: string, enabled: boolean) {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.offering(s, ticker),
    queryFn: () => request<Offering>(s, `/offering/${encodeURIComponent(ticker)}`, { timeoutMs: SLOW_TIMEOUT_MS }),
    staleTime: FINANCIALS_STALE_MS,
    enabled,
  });
}

/** 13F 大佬动向。服务器读批量跑好的文件，很快；一季才变一次，缓存久一点。
 * 503 = 服务器还没有 13F 数据（没部署或还没跑过），不重试，卡片不显示。 */
export function useF13(ticker: string) {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.f13(s, ticker),
    queryFn: () => request<F13>(s, `/13f/${encodeURIComponent(ticker)}`),
    staleTime: F13_STALE_MS,
    retry: (count, e) => !(e instanceof ApiError && (e.status === 503 || e.status === 404)) && count < 2,
  });
}

/** 加票前查一下公司名。按需调用，不是随页面加载的查询。 */
export function useCompanyLookup() {
  const s = useAuthed();
  return useMutation({
    mutationFn: (ticker: string) => request<Company>(s, `/company/${encodeURIComponent(ticker)}`),
  });
}

/**
 * 按公司名或代码找票。raw 是搜索框里的字（调用方先做防抖）；空的不查。
 * 换词时先留着上一份结果，列表不会闪成空白。
 */
export function useCompanySearch(raw: string) {
  const s = useAuthed();
  const q = searchTerm(raw);
  return useQuery({
    queryKey: keys.companySearch(s, q.toLowerCase()),
    queryFn: async (): Promise<CompanySearch> =>
      parseSearch(await request<unknown>(s, `/company/search?q=${encodeURIComponent(q)}&limit=10`)),
    enabled: q.length > 0,
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * 个股页的「加入名单 / 移出名单」：在现在的名单上加一只（放最后）或去掉一只，整份存回去。
 * 跟随默认名单的人这样一改，就变成自己的名单了（和编辑名单页保存一样）。
 */
export function useToggleWatchlist() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ ticker, add }: { ticker: string; add: boolean }) => {
      // 以服务器现在的名单为准，不用手上可能过时的那份
      const now = await qc.fetchQuery({
        queryKey: keys.watchlist(s),
        queryFn: () => request<Watchlist>(s, '/me/watchlist'),
        staleTime: 0,
      });
      const tickers = withTicker(
        now.rows.map((r) => r.ticker),
        ticker,
        add,
      );
      return request<Watchlist>(s, '/me/watchlist', { method: 'PUT', body: { tickers } });
    },
    onSuccess: (data, { ticker }) => {
      qc.setQueryData(keys.watchlist(s), data);
      qc.invalidateQueries({ queryKey: keys.feed(s) });
      qc.invalidateQueries({ queryKey: keys.me(s) });
      return qc.invalidateQueries({ queryKey: keys.card(s, ticker) });
    },
  });
}

/** 改密码。成功后别的设备的登录会失效，这台不受影响。 */
/** 改密码。没设过密码的 Google 用户不带 old，带刚拿到的 Google id_token 代替 */
export function useChangePassword() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { old?: string; new: string; id_token?: string }) =>
      request<{ ok: boolean }>(s, '/me/password', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me(s) }),
  });
}

/** 服务器开了哪些登录方式（设置页决定显示绑定 Google / 绑定邮箱） */
export function useAuthConfig() {
  const s = useAuthed();
  return useQuery({ queryKey: keys.authConfig(s), queryFn: () => fetchAuthConfig(s.serverUrl) });
}

/** 改账号绑定（Google / 邮箱）后服务器回新的 user，直接写进 /me 的缓存 */
function useAccountMutation<V>(fn: (s: Session, v: V) => Promise<{ user: User }>) {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(s, v),
    onSuccess: ({ user }) =>
      qc.setQueryData<Me>(keys.me(s), (old) => (old ? { ...old, user } : old)),
  });
}

/**
 * 再确认一次是本人的凭据：有密码的带 password；没密码、绑了 Google 的带刚重新登录拿到的
 * Google ID token。既没密码也没绑 Google 的账号（命令行建的）服务器不设这道关，什么都不带。
 * 老服务器不认识这几个字段，会直接忽略。
 */
export type Proof = { password?: string; id_token?: string };

/** 绑定 Google。idToken 是要绑上来的那个账号；password 是再确认身份用的 */
export function useLinkGoogle() {
  return useAccountMutation((s, v: { idToken: string; password?: string }) =>
    request<{ user: User }>(s, '/me/google', {
      method: 'POST',
      body: { id_token: v.idToken, ...(v.password ? { password: v.password } : {}) },
    }),
  );
}

/** 解绑 Google（服务器要求先有密码）。老服务器没有带凭据的接口，退回老的 DELETE */
export function useUnlinkGoogle() {
  return useAccountMutation((s, proof: Proof) =>
    requestOrOld<{ user: User }>(
      s,
      { path: '/me/google/unlink', init: { method: 'POST', body: proof } },
      { path: '/me/google', init: { method: 'DELETE' } },
    ),
  );
}

/** 绑定邮箱第一步：发验证码 */
export function useSendEmailCode() {
  const s = useAuthed();
  return useMutation({
    mutationFn: ({ email, ...proof }: { email: string } & Proof) =>
      request<{ sent: string; minutes: number }>(s, '/me/email', {
        method: 'POST',
        body: { email, ...proof },
      }),
  });
}

export function useVerifyEmail() {
  return useAccountMutation((s, code: string) =>
    request<{ user: User }>(s, '/me/email/verify', { method: 'POST', body: { code } }),
  );
}

/** 解绑邮箱。老服务器没有带凭据的接口，退回老的 DELETE */
export function useRemoveEmail() {
  return useAccountMutation((s, proof: Proof) =>
    requestOrOld<{ user: User }>(
      s,
      { path: '/me/email/remove', init: { method: 'POST', body: proof } },
      { path: '/me/email', init: { method: 'DELETE' } },
    ),
  );
}

// --------------------------------------------------------------------------
// 管理员（is_owner）：邀请码、重置码、让人退出登录
// --------------------------------------------------------------------------

export function useAdminInvites() {
  const s = useAuthed();
  // 管理页的数据别人随时在改（有人注册、有人登录），每次进来都重新读
  return useQuery({
    queryKey: keys.adminInvites(s),
    queryFn: () => request<AdminInvites>(s, '/admin/invites'),
    staleTime: 0,
  });
}

export function useAdminUsers() {
  const s = useAuthed();
  return useQuery({ queryKey: keys.adminUsers(s), queryFn: () => request<AdminUsers>(s, '/admin/users'), staleTime: 0 });
}

/** 发一个邀请码；返回里带明文 code，只有这一次 */
export function useCreateInvite() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ note, permanent }: { note: string; permanent: boolean }) =>
      request<AdminInvite>(s, '/admin/invites', { method: 'POST', body: { note, permanent } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.adminInvites(s) }),
  });
}

/** 没用过的码在「永久」和「按天过期」之间切换（改回时仍从生成那天算） */
export function useSetInvitePermanent() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, permanent }: { id: string; permanent: boolean }) =>
      request<AdminInvite>(s, `/admin/invites/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { permanent },
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.adminInvites(s) }),
  });
}

export function useRevokeInvite() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<{ ok: boolean }>(s, `/admin/invites/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.adminInvites(s) }),
  });
}

export function useResetCode() {
  const s = useAuthed();
  return useMutation({
    mutationFn: (uid: number) => request<ResetCode>(s, `/admin/users/${uid}/reset-code`, { method: 'POST' }),
  });
}

export function useSignOutUser() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (uid: number) =>
      request<{ ok: boolean; revoked: number }>(s, `/admin/users/${uid}/sign-out`, { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.adminUsers(s) }),
  });
}

/** 停用 / 恢复一个用户。停用后他登录不了，名单和设置留着 */
export function useDisableUser() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ uid, disabled }: { uid: number; disabled: boolean }) =>
      request<{ ok: boolean; disabled: boolean; revoked: number }>(s, `/admin/users/${uid}/disable`, {
        method: 'POST',
        body: { disabled },
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.adminUsers(s) }),
  });
}

/** 删掉一个用户：和他自己在 app 里删号删的是同一批东西，找不回来 */
export function useDeleteUser() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (uid: number) =>
      request<{ ok: boolean; name: string }>(s, `/admin/users/${uid}/delete`, { method: 'POST' }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.adminUsers(s) }),
  });
}

/**
 * 再确认一次是本人：对了以后当前这个登录在 minutes 分钟内算「刚确认过」，管理员的写操作要它。
 */
export const REAUTH_KEY = ['reauth'] as const;

export function useReauth() {
  const s = useAuthed();
  return useMutation({
    mutationKey: REAUTH_KEY,
    mutationFn: (proof: Proof) =>
      request<{ ok: boolean; minutes: number }>(s, '/me/reauth', { method: 'POST', body: proof }),
  });
}

// --------------------------------------------------------------------------
// 登录设备：自己在哪些设备上登录着，让某一台或别的全部退出
// --------------------------------------------------------------------------

/** 老服务器没有这个接口（404）：data 一直是 undefined，页面上整块不显示 */
export function useSessions() {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.sessions(s),
    queryFn: () => request<{ sessions: LoginSession[] }>(s, '/me/sessions'),
    staleTime: 0,
  });
}

/** 财报速看的状态：轮询在不在跑、模型配了哪家、最近处理过的几份。老服务器没有就是 null。 */
export function useAdminEarnings() {
  const s = useAuthed();
  return useQuery({
    queryKey: keys.adminEarnings(s),
    queryFn: () => orNullOn404(() => request<AdminEarnings>(s, '/admin/earnings')),
    staleTime: 0,
  });
}

/** 让某一台退出（不是当前这台；当前这台用「退出登录」） */
export function useRevokeSession() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<{ ok: boolean }>(s, `/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.sessions(s) });
      void qc.invalidateQueries({ queryKey: keys.notify(s) });
    },
  });
}

/**
 * 除了这一台全部退出。服务器回 reregister = true 时，本机的推送登记可能也被一起摘了
 * （升级前登记的分不清是哪台的）：悄悄重新登记一次。
 */
export function useRevokeOtherSessions() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const r = await request<{ ok: boolean; revoked: number; reregister?: boolean }>(
        s,
        '/me/sessions/revoke-others',
        { method: 'POST' },
      );
      if (r.reregister) await syncPush(s);
      return r;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.sessions(s) });
      void qc.invalidateQueries({ queryKey: keys.notify(s) });
    },
  });
}

/** 模型那一步服务器最多等 180 秒，再加上取文件 */
export const RUN_EARNINGS_TIMEOUT_MS = 240_000;

/** 现在就把一只票最近一份业绩公告跑一遍（不推送）。要去 SEC 取文件再调一次模型，可能要一两分钟。 */
export function useRunEarnings() {
  const s = useAuthed();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ticker: string) =>
      request<AdminEarningsRun>(s, '/admin/earnings/run', {
        method: 'POST',
        body: { ticker },
        timeoutMs: RUN_EARNINGS_TIMEOUT_MS,
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: keys.adminEarnings(s) });
      qc.invalidateQueries({ queryKey: keys.earnings(s, data.record.ticker) });
      qc.invalidateQueries({ queryKey: keys.feed(s) });
    },
  });
}

/** 删除账号：服务器上这个人的数据全部删掉。调用方负责之后清本机登录信息。 */
export function useDeleteAccount() {
  const s = useAuthed();
  return useMutation({
    mutationFn: (proof: { password?: string; id_token?: string }) =>
      request<{ ok: boolean }>(s, '/me/delete', { method: 'POST', body: proof }),
  });
}

/**
 * 后端 /api/m/* 的类型和请求函数。字段和 sec-filing-downloader 的 app/mobile_service.py 一一对应，
 * 那边改了返回形状，这里要跟着改。
 */
import type { Risk } from '@/lib/risk';

export type Session = {
  serverUrl: string;
  token: string;
  /** 登录的是谁（用户名）。只用来给本机缓存分区；老版本存下来的登录信息里没有，启动时补上 */
  user?: string;
};

/**
 * 本机缓存按「哪台服务器上的哪个人」分开：同一台手机先后登录两个账号，后一个人读不到前一个人
 * 缓存里的名单和价值区。还不知道用户名时（老版本留下的登录信息）只按服务器分。
 */
export function cacheScope(s: Pick<Session, 'serverUrl' | 'user'>): string {
  return s.user ? `${s.serverUrl}#${s.user}` : s.serverUrl;
}

export type StateCode =
  | 'UPTREND'
  | 'PULLBACK'
  | 'NEAR_ZONE'
  | 'LEFT_ZONE'
  | 'CONFIRMED'
  | 'TREND'
  | 'NO_DATA';

export type Zone = { lo: number; hi: number; asof: string | null; source: 'user' | 'default' };
export type ZonePos = { where: 'above' | 'in' | 'below'; pct: number; label: string };

export type Regime = {
  vix: number | null;
  vix3m: number | null;
  ratio: number | null;
  stage: string | null;
  stage_label: string | null;
  as_of: string | null;
};

export type ScanMeta = {
  generated_et: string | null;
  mode: 'open' | 'close' | string | null;
  manual: boolean;
  regime: Regime | null;
};

export type Row = {
  ticker: string;
  /** SEC 代码表里的公司名；ETF、指数或表没取到时为空 */
  name: string | null;
  in_scan: boolean;
  error: boolean;
  close: number | null;
  change_pct: number | null;
  as_of: string | null;
  state: StateCode | null;
  state_label: string | null;
  state_since: string | null;
  zone: Zone | null;
  zone_pos: ZonePos | null;
  below_floor: boolean;
  earnings: string | null;
  exdiv: string | null;
  pe: {
    ttm_pe: number | null;
    r10: number | null;
    fy2_pe: number | null;
    /** 未来 12 个月 PE；旧服务器没有 */
    ntm_pe?: number | null;
    /** 下财年预期在被下修（家数和幅度都朝下）；旧服务器没有 */
    fy2_down?: boolean;
    asof: string | null;
  } | null;
  /** 服务器正在后台现算这只票的 PE（刚加进名单、表里还没有）；旧服务器没有这个字段 */
  pe_pending?: boolean;
  /** 风险灯（scanner 算、服务器转过来）；旧服务器没有这个字段 */
  risk?: Risk | null;
};

export type Watchlist = { scan: ScanMeta | null; custom: boolean; rows: Row[] };

/** 盘前 / 盘后最新成交；change_pct 相对常规时段的价 */
export type ExtQuote = { session: 'pre' | 'post'; price: number; change_pct: number | null; time: number };

/** 实时报价（服务器向 Yahoo 取，缓存 15 秒）。price 是常规时段最新价，收盘后 = 收盘价 */
export type Quote = {
  price: number;
  prev_close: number | null;
  change: number | null;
  change_pct: number | null;
  time: number | null;
  ext: ExtQuote | null;
  market: 'pre' | 'regular' | 'post' | 'closed';
};

/** 取不到的票是 null */
export type Quotes = { quotes: Record<string, Quote | null>; source: string };

export type User = {
  name: string;
  is_owner: boolean;
  /** 命令行建的、用 Google 注册的账号没有密码 */
  has_password: boolean;
  /** 验证过的邮箱（找回密码发到这里）；老服务器没有这个字段 */
  email?: string | null;
  /** 绑定的 Google 账号的邮箱；没绑是 null */
  google?: string | null;
};

/**
 * 登录页开哪些按钮：服务器给的 Google Web 客户端 ID（没开是 null）、能不能发邮件、
 * 注册要不要先验证邮箱（signup_email；老服务器没有这个字段 = 走老的直接注册）
 */
export type AuthConfig = { google_client_id: string | null; mail: boolean; signup_email?: boolean };

/** 注册、密码登录、重置密码的返回 */
export type AuthResult = { token: string; user: User };

/** 管理员看的邀请码。明文 code 只在刚生成时有 */
export type AdminInvite = {
  id: string;
  note: string;
  created: number;
  /** 永久码：不过期，但仍然只能注册一个账号。老服务器没有这个字段 */
  permanent?: boolean;
  expires: number;
  used_by: string | null;
  used_at: number | null;
  code?: string;
};

export type AdminInvites = { invites: AdminInvite[]; days: number };

export type AdminUser = {
  id: number;
  name: string;
  is_owner: boolean;
  created: number;
  /** 最近一次用 token 的时间（一小时内的不细分）；从没登录过是 null */
  last_seen: number | null;
  /** 登录着的设备数 */
  sessions: number;
  /** 登记了推送的设备数 */
  devices: number;
  has_password: boolean;
  /** 停用了：登录不了，数据留着。老服务器没有这个字段（也就没有停用和删除） */
  disabled?: boolean;
  /** 是不是正在看的这个管理员自己 */
  me: boolean;
};

export type AdminUsers = { users: AdminUser[]; token_idle_days: number };

export type ResetCode = { code: string; name: string; minutes: number };

/** 一台登录着的设备（一个 token）。服务器不知道设备型号，只有时间；时间是 Unix 秒 */
export type LoginSession = {
  /** token 摘要的前 12 位，只用来指明退出哪一台 */
  id: string;
  created: number;
  /** 最近一次用的时间，一小时最多刷新一次；刚登录还没用过是 null */
  last_used: number | null;
  /** 发请求的这一台 */
  current: boolean;
};

export type Me = {
  user: User;
  scan: ScanMeta | null;
  default_zones: boolean;
};

export type NotifyPrefs = {
  state: boolean;
  filing: boolean;
  insider: boolean;
  calendar: boolean;
  /** 盘中按实时价进入 / 跌破价值区就提醒（不等扫描）。老服务器没有这一项 */
  zone_live?: boolean;
  /** 财报速看：业绩新闻稿一出就推。老服务器没有这一项 */
  brief?: boolean;
};

/** 价格提醒：涨到（above）或跌到（below）某个价时推一条。触发一次就停，可以重新开启 */
export type PriceAlert = {
  id: number | string;
  ticker: string;
  kind: 'above' | 'below';
  price: number;
  /** Unix 秒 */
  created: number;
  /** 触发的时间；还等着是 null */
  triggered_at: number | null;
};

export type Alerts = {
  alerts: PriceAlert[];
  /** 一个账号最多设几个 */
  max: number;
  /** 服务器有没有开价格提醒 */
  server_enabled: boolean;
};

/** 静音时段：start / end 是 tz 那个时区的 HH:MM，start 晚于 end 就是跨午夜 */
export type Quiet = { start: string; end: string; tz: string };

export type Notify = {
  /** 服务器有没有开推送轮询（MOBILE_PUSH） */
  server_enabled: boolean;
  /** 服务器有没有开盘中提醒（价格提醒、盘中进出价值区）。老服务器没有这个字段 */
  alerts_enabled?: boolean;
  /** 这个账号登记了几台设备 */
  devices: number;
  prefs: NotifyPrefs;
  quiet: Quiet | null;
};

/** 改通知设置：只带要改的项。quiet 给 null 是取消静音时段，不带是不动 */
export type NotifyChanges = Partial<NotifyPrefs> & { quiet?: Quiet | null };

export type Tier = 'urgent' | 'important' | 'headline';

export type FeedItem = {
  id: string;
  kind: 'stop' | 'state' | 'floor' | 'filing' | 'insider' | 'earnings' | 'exdiv' | 'brief';
  ticker: string;
  date: string | null;
  title: string;
  detail: string | null;
  tier: Tier;
  url: string | null;
  /** 点开后滚到个股页的哪张卡片；null 是停在顶部，老服务器没有这个字段 */
  focus?: string | null;
  /** 这件事第一次出现的那份扫描的时间（Unix 秒）。只有带历史的服务器给 */
  ts?: number;
};

export type Feed = {
  scan: ScanMeta | null;
  items: FeedItem[];
  /** 这份动态包含最近几天的扫描。老服务器没有这个字段：只有最近一份扫描 */
  history_days?: number;
  /** 算进来的最早一份扫描的时间（Unix 秒）；一份都没有是 null */
  history_from?: number | null;
};

// --------------------------------------------------------------------------
// 财报速看：业绩新闻稿里的实际数、和预期差多少、要点。数字服务器都排好版了，这里只管摆
// --------------------------------------------------------------------------

export type BriefVerdict = 'beat' | 'miss' | 'inline';

/** 一项指标：实际、预期、差多少。没有预期可比时 expected / diff / verdict 是 null */
export type BriefRow = {
  key: string;
  label: string;
  actual: string | null;
  expected: string | null;
  diff: string | null;
  verdict: BriefVerdict | null;
  verdict_text: string | null;
  yoy: string | null;
  /** 默认就摆出来的行；false 的收在「更多指标」里。老服务器没有这一项，当成都摆 */
  primary?: boolean;
};

/** 一个业务板块。数字都排好版了；占比（0–100）另给数值，画条用。新闻稿没给利润时 profit 那几项是 null */
export type BriefSegment = {
  key: string;
  label: string;
  revenue: string;
  revenue_share: number | null;
  revenue_yoy: string | null;
  profit: string | null;
  /** 有板块亏损时占比没有意义，是 null */
  profit_share: number | null;
  profit_yoy: string | null;
  margin: string | null;
  margin_change: string | null;
};

export type BriefSegments = { source: string; rows: BriefSegment[]; note: string };

export type BriefStatus = 'complete' | 'no_llm' | 'no_exhibit' | 'no_text' | 'too_long' | 'failed' | 'processing';

export type Brief = {
  accession: string;
  ticker: string;
  company: string | null;
  form: string | null;
  filed: string | null;
  /** 文件到 SEC 的时间（ISO，带时区） */
  accepted_at: string;
  /** 不是 complete 时没有 rows，title / body 里是事先存的预期和原因 */
  status: BriefStatus;
  title: string;
  body: string;
  report_type: string | null;
  fiscal_period: string | null;
  summary: string | null;
  rows: BriefRow[];
  /** 模型挑的要点，每条的出处都在新闻稿里核对过 */
  points: { text: string; quote: string }[];
  /** 这家公司最受关注的几个经营数字（分部营收、交付量……） */
  highlights: { label: string; raw: string; unit: string; quote: string }[];
  /** 营收和利润由哪几个板块组成。没有是 null，老服务器没有这一项 */
  segments?: BriefSegments | null;
  notes: string[];
  sources: { label: string; raw: string; quote: string }[];
  urls: { index: string | null; exhibit: string | null };
  /** 用来比的那份预期是什么时候存的 */
  consensus_at: string | null;
  model: string | null;
};

/** 下次财报之前的一致预期 */
export type EarningsUpcoming = {
  date: string | null;
  taken_at: string | null;
  revenue: string | null;
  eps: string | null;
  analysts: number | null;
};

export type Earnings = {
  ticker: string;
  brief: Brief | null;
  upcoming: EarningsUpcoming | null;
  /** 服务器有没有在盯业绩公告 */
  watching: boolean;
  /** 服务器配没配模型 */
  llm: boolean;
};

export type LlmSpec = {
  provider: string;
  model: string | null;
  base_url: string | null;
  has_key: boolean;
  problem: string | null;
};

export type AdminEarningsRow = {
  accession: string;
  ticker: string;
  accepted_at: string | null;
  completed_at: string | null;
  status: BriefStatus;
  error: string | null;
  title: string | null;
  body: string | null;
  provider: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  /** 没成功的那几次尝试，各一句话 */
  attempts: { provider: string; model: string | null; error: string }[];
  dropped: { field: string; reason: string }[];
};

export type AdminEarnings = {
  enabled: boolean;
  watching: boolean;
  status: { last_tick?: string; tickers?: number; hot?: string[]; poll_failures?: number; error?: string };
  llm: { enabled: boolean; primary: LlmSpec | null; fallback: LlmSpec | null; problem: string | null };
  heartbeat: { configured: boolean; last_ok: string | null; error: string | null };
  recent: AdminEarningsRow[];
};

export type AdminEarningsRun = { record: AdminEarningsRow; brief: Brief };

export type Valuation = {
  asof?: string | null;
  missing?: string;
  /** 服务器正在后台现算这只票的 PE；这时 missing 是「正在算…」 */
  pending?: boolean;
  px_date?: string | null;
  ttm_pe?: number | null;
  ttm_clean?: boolean;
  ttm_loss?: boolean;
  r10?: number | null;
  r5?: number | null;
  r3?: number | null;
  /** 近 3 年 PE 的 P10 / P50 / P90（倍数） */
  p3?: { '10'?: number | null; '50'?: number | null; '90'?: number | null } | null;
  fy1_pe?: number | null;
  /** 未来 12 个月 PE：本财年 / 下财年按剩余月份加权 */
  ntm_pe?: number | null;
  /** EPS 增速 = 下财年 ÷ 本财年 − 1 */
  growth?: number | null;
  fy1_suspect?: boolean;
  fy2_down?: boolean;
  /** 增速高、TTM 分位低：分位低来自盈利涨得快，不是历史级别的便宜 */
  hg_low?: boolean;
  /** 市销率（市值 ÷ TTM 营收）及其 10 年分位 */
  ps?: number | null;
  ps_r10?: number | null;
  /** 下财年 30 天修正 */
  rev?: { up30?: number | null; down30?: number | null; eps?: number | null; eps_30d?: number | null; err?: string } | null;
  fy2_pe?: number | null;
  fy2_lo?: number | null;
  fy2_hi?: number | null;
  fy_labels?: string[] | null;
  notes?: string[];
};

export type FilingEvent = {
  tier: Tier | null;
  mark: string;
  form: string | null;
  filed: string | null;
  labels: string;
  snippet: string | null;
  url: string | null;
};

export type VolumeProfile = {
  start: string | null;
  end: string | null;
  low: number | null;
  high: number | null;
  poc: number | null;
  val: number | null;
  vah: number | null;
  partial: boolean | null;
};

/** 价格走势的区间（服务器 mobile_chart.RANGES） */
export type ChartRange = '3M' | '6M' | '1Y' | '5Y';

/** /chart/{ticker}：日线收盘（按拆股调整）和 20 / 200 日线，四个数组一样长 */
export type PriceChart = {
  ticker: string;
  range: ChartRange;
  dates: string[];
  close: number[];
  sma20: (number | null)[];
  sma200: (number | null)[];
};

export type Card = {
  ticker: string;
  scan: ScanMeta | null;
  in_watchlist: boolean;
  row: Row;
  default_zone: Zone | null;
  zone_invalid: string | null;
  tech: {
    sma20: number | null;
    sma200: number | null;
    vs_sma20_pct: number | null;
    vs_sma200_pct: number | null;
    from_52w_high_pct: number | null;
  } | null;
  valuation: Valuation | null;
  events: FilingEvent[];
  events_error: string | null;
  insider: {
    n: number;
    n_buyers: number | null;
    value: number | null;
    avg_price: number | null;
    cluster: boolean | null;
    window_days: number | null;
  } | null;
  /** 内部人这次没查或没查成时的说明；真没有买入时是 null。旧服务器没有这个字段 */
  insider_error?: string | null;
  vp: Partial<Record<'3M' | '6M' | '12M', VolumeProfile>> | null;
};

type Column = (number | null)[];
export type Freq = 'quarterly' | 'annual';
export type Period = { end: string; label: string };

export type Financials = {
  ticker: string;
  name: string;
  freq: Freq;
  years: number;
  periods: Period[];
  /** 银行格式报表：没有毛利，也不给自由现金流 */
  bank_format: boolean;
  taxonomy: string | null;
  adr_ratio: number | null;
  income: {
    revenue: Column;
    op_income: Column;
    net_income: Column;
    eps_diluted: Column;
    margins: { gross: Column; operating: Column; net: Column };
  };
  cashflow: { ocf: Column; fcf: Column | null; buyback: Column; dividends: Column };
  balance: { cash: Column; securities: Column; total_debt: Column };
  /** 每一期一份利润瀑布，和 periods 等长；那一期科目不全时是 null */
  waterfall: (WaterfallItem[] | null)[];
  ttm: { revenue: number | null; net_income: number | null; fcf: number | null; eps_diluted: number | null };
  /** 口径提示，直接显示 */
  notes: string[];
};

/** total=true 是小计（营收 / 营业利润 / 净利润），其余是增减项，val 带正负号 */
export type WaterfallItem = { name: string; val: number; total: boolean };

export type Concentration = {
  risk: { level: string; top_pct: number; top_party: string; last_end: string } | null;
  latest: {
    party: string;
    type: string;
    /** 占的是什么：营收、应收账款…… 占应收 ≠ 占营收 */
    benchmark: string;
    aggregate: boolean;
    pct: number;
    pct_lo: number | null;
    end: string;
    annual: boolean;
  }[];
};

export type InsiderKind =
  | 'buy' | 'private' | 'sell' | 'sell_plan' | 'espp' | 'tax' | 'exercise' | 'grant' | 'gift' | 'other';

export type InsiderRow = {
  date: string;
  filed: string | null;
  owner: string;
  role: string | null;
  kind: InsiderKind;
  kind_label: string;
  shares: number | null;
  price: number | null;
  value: number | null;
  indirect: boolean | null;
  url: string | null;
};

type InsiderBucket = { n: number; people: number; value: number };

export type Insider = {
  ticker: string;
  name: string;
  since: string;
  summary: {
    buy: InsiderBucket & { cluster: boolean };
    private: InsiderBucket;
    sell: InsiderBucket;
    sell_plan: InsiderBucket;
    other_n: number;
  };
  rows: InsiderRow[];
  warning: string | null;
};

export type Offering = {
  ticker: string;
  headline: string;
  lines: { text: string; url: string | null }[];
  caveats: string[];
  warning: string | null;
};

export type F13ActionKind = 'new' | 'add' | 'reduce' | 'sold' | 'hold';

export type F13Action = {
  manager: string;
  firm: string;
  action: F13ActionKind;
  /** 股数变化百分比（已按拆股修正）；建仓为 null，清仓为 -100 */
  pct: number | null;
  /** 加减不到 5%，或仓位两季都不到组合 0.1%：列出来，但不进家数和结论 */
  minor: boolean;
  /** 占这家组合的百分比（清仓的是上一季的占比） */
  weight: number | null;
  /** 这笔动作占组合多少（排序用） */
  impact: number;
  shares: number;
};

/** 13F 大佬动向：跟踪的管理人上一季对这只票做了什么 */
export type F13 = {
  ticker: string;
  /** 季末日期，如 2026-09-30 */
  period: string;
  prev_period: string;
  next_deadline: string;
  generated_at: string | null;
  /** 跟踪多少家 / 本季可比多少家（交了本季和上季 13F-HR 的） */
  tracked: number;
  reported: number;
  /** 本季末还持有的家数 */
  holders: number;
  counts: Record<F13ActionKind | 'minor', number>;
  summary: string;
  /** 拆股：factor = 两季之间的拆股比例；checked=false 是没查到，当没拆算 */
  split: { factor: number | null; checked: boolean };
  top: F13Action[];
  actions: F13Action[];
  /** 抢先看：下一季已结束、截止日未到时，已交下一季的那几家（和他们自己的本季比）。
   * 不在申报期里是 null；老服务器没有这个字段。不进上面的家数。 */
  early?: F13Early | null;
};

export type F13Early = {
  /** 下一季的季末，如 2026-12-31 */
  period: string;
  /** 这一季的 13F 截止日 */
  deadline: string;
  /** 已交、而且本季也交了（能比）的家数 */
  filed: number;
  holders: number;
  counts: Record<F13ActionKind | 'minor', number>;
  summary: string;
  split: { factor: number | null; checked: boolean };
  top: F13Action[];
  actions: F13Action[];
};

/** 按公司名或代码搜到的一只 */
export type CompanyHit = { ticker: string; name: string | null };

export type CompanySearch = {
  results: CompanyHit[];
  /** false = 服务器的公司表还没加载，搜不到不代表没有 */
  table_loaded: boolean;
  /** false = 服务器是老版本，没有搜索接口 */
  supported: boolean;
};

export type Company = {
  ticker: string;
  name: string | null;
  found: boolean;
  in_scan: boolean;
  /** false = SEC 的代码表这次没取到，查不到不代表代码不存在 */
  table_loaded: boolean;
};

export type SegmentAxis = {
  key: 'product' | 'segment' | 'geo';
  label: string;
  periods: (Period & { placeholder: boolean })[];
  members: { key: string; label: string }[];
  /** 和 members 一一对应，每个成员一列 */
  series: Column[];
  other: Column | null;
  total: Column;
};

export type Segments = {
  ticker: string;
  name: string;
  freq: Freq;
  axes: SegmentAxis[];
  concentration: Concentration | null;
  warning: string | null;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** 服务器给的机器可读原因，比如 annual_only（这家公司只有年度数据） */
    public code?: string,
  ) {
    super(message);
  }
}

/** 用户手填的地址：去掉首尾空格和结尾的斜杠；没写协议的补 https。 */
export function normalizeServerUrl(raw: string): string {
  const s = raw.trim().replace(/\/+$/, '');
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

const TIMEOUT_MS = 15_000;
/** 分部营收第一次要逐份下载申报，服务器说约 10–60 秒 */
export const SLOW_TIMEOUT_MS = 90_000;

/** 不用登录的接口（注册、各种登录、找回密码）走这个 */
export function publicPost<T>(serverUrl: string, path: string, body: unknown): Promise<T> {
  return request<T>({ serverUrl, token: '' }, path, { method: 'POST', body });
}

/** 服务器开了哪些登录方式。老服务器没有这个接口（404）就当都没开 */
export async function fetchAuthConfig(serverUrl: string): Promise<AuthConfig> {
  try {
    return await request<AuthConfig>({ serverUrl, token: '' }, '/auth/config', {
      timeoutMs: 8_000,
    });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { google_client_id: null, mail: false };
    throw e;
  }
}

export async function request<T>(
  session: Session,
  path: string,
  init?: { method?: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; timeoutMs?: number },
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${session.serverUrl}/api/m${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}),
        ...(init?.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, controller.signal.aborted ? '服务器没有响应（超时）' : '连不上服务器');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = `请求失败（${res.status}）`;
    let code: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') detail = body.detail;
      if (typeof body?.code === 'string') code = body.code;
    } catch {
      // 不是 JSON（比如反代的错误页），用上面的通用文案
    }
    throw new ApiError(res.status, detail, code);
  }
  return (await res.json()) as T;
}

/**
 * 先试新接口；服务器还没有它（404 / 405，老版本的服务器）就退回老的那个请求。
 * 别的错（密码不对、限流、没网）照常抛，不退回。
 */
export async function requestOrOld<T>(
  session: Session,
  next: { path: string; init: Parameters<typeof request>[2] },
  old: { path: string; init: Parameters<typeof request>[2] },
): Promise<T> {
  try {
    return await request<T>(session, next.path, next.init);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405))
      return request<T>(session, old.path, old.init);
    throw e;
  }
}

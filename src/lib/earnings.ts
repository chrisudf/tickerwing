/**
 * 财报速看用到的几段判断和文字，拎出来好测。数字本身服务器已经排好版，这里不做计算。
 */
import type { ThemeColor } from '@/constants/theme';
import type {
  AdminEarnings,
  AdminEarningsRow,
  Brief,
  BriefStatus,
  BriefVerdict,
  Earnings,
  EarningsUpcoming,
  LlmSpec,
} from '@/lib/api';
import { daysBetween } from '@/lib/format';

/**
 * 个股页的卡片显示什么：
 *   brief     最近一份抽出了数字，摆表格
 *   notice    最近一份没抽出数字（没配模型、新闻稿是图片……），只有一句话和原文链接
 *   upcoming  还没有速看，但存了下次财报前的预期
 *   hidden    什么都没有（ETF、老服务器、服务器没开）：不占地方
 */
export type CardMode = 'brief' | 'notice' | 'upcoming' | 'hidden';

export function cardMode(data: Earnings | null | undefined): CardMode {
  if (!data) return 'hidden';
  if (data.brief) return data.brief.status === 'complete' && data.brief.rows.length ? 'brief' : 'notice';
  return hasUpcoming(data.upcoming) ? 'upcoming' : 'hidden';
}

export function hasUpcoming(up: EarningsUpcoming | null | undefined): up is EarningsUpcoming {
  return !!up && (up.revenue != null || up.eps != null);
}

/**
 * 指标行分成默认摆出来的和收在「更多指标」里的。只有一两行可收时不值得多一个按钮，全摆出来。
 */
export function splitRows<R extends { primary?: boolean }>(rows: R[]): { shown: R[]; more: R[] } {
  const more = rows.filter((r) => r.primary === false);
  if (more.length < 2) return { shown: rows, more: [] };
  return { shown: rows.filter((r) => r.primary !== false), more };
}

/** 超预期绿、不及红、符合和没得比都是灰的 */
export function verdictColor(verdict: BriefVerdict | null): ThemeColor {
  return verdict === 'beat' ? 'up' : verdict === 'miss' ? 'down' : 'textSecondary';
}

/** 一行右边那句话：'超预期 +3.6%'；没有预期可比时是 null（那一行只列实际数） */
export function verdictLine(row: { verdict_text: string | null; diff: string | null }): string | null {
  if (!row.verdict_text) return null;
  return row.diff ? `${row.verdict_text} ${row.diff}` : row.verdict_text;
}

/** 板块占比：整数就够看，不到 1% 的别显示成 0% */
export function shareText(share: number): string {
  return share > 0 && share < 1 ? '占不到 1%' : `占 ${Math.round(share)}%`;
}

/** '+24.5%' -> '同比 +24.5%'；'转亏'、'亏损收窄' 本身就是和去年比，不再加字 */
export function yoyText(yoy: string): string {
  return yoy.includes('%') ? `同比 ${yoy}` : yoy;
}

/**
 * ISO 时间 -> 'MM-DD HH:MM 美东'。业绩公告的时间按美东说（盘前 / 盘后才有意义）。
 * 写得不对或这台设备没有时区数据就回 null。
 */
export function etStamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const [mo, day, h, mi] = [get('month'), get('day'), get('hour'), get('minute')];
    if (mo && day && h && mi) return `${mo}-${day} ${h}:${mi} 美东`;
  } catch {
    // 没有时区数据：不猜
  }
  return null;
}

/** 标题下面那行小字：'8-K · 11-17 16:20 美东' */
export function filedLine(brief: Pick<Brief, 'form' | 'accepted_at' | 'filed'>): string {
  return [brief.form, etStamp(brief.accepted_at) ?? brief.filed].filter(Boolean).join(' · ');
}

/** 下次财报那一行：'2027-02-24 · 79 天后'；日期不知道就只说「日期未定」 */
export function upcomingLine(up: EarningsUpcoming, today: string | null | undefined): string {
  if (!up.date) return '日期未定';
  const n = daysBetween(today, up.date);
  if (n == null || n < 0) return up.date;
  return `${up.date} · ${n === 0 ? '今天' : n === 1 ? '明天' : `${n} 天后`}`;
}

/**
 * 卡片最底下那行：数字怎么来的、和哪天的预期比的。没有事先存的预期时不在这里说 ——
 * 服务器已经在备注里写了一句，说两遍反而乱。
 */
export function provenance(brief: Pick<Brief, 'model' | 'consensus_at'>): string {
  const how = `${brief.model ?? '模型'} 读新闻稿整理，数字和原文核对过`;
  const at = etStamp(brief.consensus_at);
  return at ? `${how} · 预期存于 ${at}` : how;
}

/** 只开 SEC 的 https 链接（和个股页别的卡片一个规矩） */
export function secUrl(url: string | null | undefined): string | null {
  return url?.startsWith('https://www.sec.gov/') ? url : null;
}

// ---------------------------------------------------------------- 管理页

const STATUS_LABEL: Record<BriefStatus, string> = {
  complete: '完成',
  failed: '失败',
  no_llm: '没配模型',
  no_exhibit: '没找到新闻稿',
  no_text: '新闻稿是图片',
  too_long: '附件太长',
  processing: '处理中',
};

export function statusLabel(status: BriefStatus | string): string {
  return STATUS_LABEL[status as BriefStatus] ?? status;
}

const PROVIDER_LABEL: Record<string, string> = {
  anthropic: 'Claude',
  openai: 'OpenAI',
  compatible: 'OpenAI 兼容接口',
};

/** 'Claude · claude-opus-5-5'；自己起的服务带上地址的主机名 */
export function llmLine(spec: LlmSpec | null | undefined): string {
  if (!spec) return '没配';
  const name = PROVIDER_LABEL[spec.provider] ?? spec.provider;
  return [name, spec.model ?? '没设模型名', spec.base_url].filter(Boolean).join(' · ');
}

/** 管理页上关于模型的那句结论：能用 / 缺什么 */
export function llmVerdict(llm: AdminEarnings['llm']): { text: string; ok: boolean } {
  if (llm.enabled) return { text: '配好了', ok: true };
  return { text: llm.problem ?? llm.primary?.problem ?? '没配模型', ok: false };
}

/** 'Claude · claude-opus-5-5 · 进 9,000 / 出 1,200 token'；没调过模型的回 null */
export function usageLine(row: Pick<AdminEarningsRow, 'provider' | 'model' | 'input_tokens' | 'output_tokens'>) {
  if (!row.model && !row.provider) return null;
  const who = [PROVIDER_LABEL[row.provider ?? ''] ?? row.provider, row.model].filter(Boolean).join(' · ');
  if (row.input_tokens == null && row.output_tokens == null) return who;
  const n = (v: number | null) => (v == null ? '—' : v.toLocaleString('en-US'));
  return `${who} · 进 ${n(row.input_tokens)} / 出 ${n(row.output_tokens)} token`;
}

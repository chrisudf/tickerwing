/**
 * 13F 卡片和明细页共用的文字、颜色。纯函数，方便测。
 */
import type { ThemeColor } from '@/constants/theme';
import type { F13, F13Action, F13ActionKind, F13Early } from '@/lib/api';

/** 2026-09-30 -> Q3 2026 */
export function quarterLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(period);
  if (!m) return period;
  return `Q${Math.ceil(Number(m[2]) / 3)} ${m[1]}`;
}

/** 2026-09-30 -> 9/30 */
export function monthDay(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${Number(m[1])}/${Number(m[2])}` : iso;
}

/** 卡片标题下那行：Q3 2026 季末持仓（9/30，距今 67 天）。距今按本地日期算，不足 0 记 0。 */
export function asofText(period: string, now: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(period);
  if (!m) return `${period} 季末持仓`;
  const end = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((today.getTime() - end.getTime()) / 86_400_000));
  return `${quarterLabel(period)} 季末持仓（${monthDay(period)}，距今 ${days} 天）`;
}

function pctText(p: number): string {
  const a = Math.abs(p);
  // 大比例（+14314%）不留小数；小比例留一位，免得 0.4% 显示成 0%
  return `${a >= 100 ? Math.round(a).toLocaleString('en-US') : a >= 10 ? Math.round(a) : a.toFixed(1)}%`;
}

/** 建仓 / 加 23% / 减 40% / 清仓 / 持平 */
export function actionLabel(a: Pick<F13Action, 'action' | 'pct'>): string {
  switch (a.action) {
    case 'new':
      return '建仓';
    case 'sold':
      return '清仓';
    case 'hold':
      return '持平';
    case 'add':
      return a.pct != null ? `加 ${pctText(a.pct)}` : '加';
    case 'reduce':
      return a.pct != null ? `减 ${pctText(a.pct)}` : '减';
  }
}

export function actionColor(a: Pick<F13Action, 'action' | 'minor'>): ThemeColor {
  if (a.minor || a.action === 'hold') return 'textMuted';
  return a.action === 'new' || a.action === 'add' ? 'up' : 'down';
}

export const BAR_KINDS: F13ActionKind[] = ['new', 'add', 'reduce', 'sold'];

/** 横条四段：建 / 加 / 减 / 清 的家数和比例。都为 0 时回空数组（不画横条）。 */
export function barSegments(
  counts: F13['counts'],
): { kind: F13ActionKind; n: number; share: number }[] {
  const total = BAR_KINDS.reduce((s, k) => s + (counts[k] ?? 0), 0);
  if (!total) return [];
  return BAR_KINDS.filter((k) => counts[k] > 0).map((k) => ({
    kind: k,
    n: counts[k],
    share: counts[k] / total,
  }));
}

/** 占组合多少：< 0.1% 写成「<0.1%」 */
export function weightText(w: number | null): string | null {
  if (w == null) return null;
  return w < 0.1 ? '占组合 <0.1%' : `占组合 ${w >= 10 ? Math.round(w) : w.toFixed(1)}%`;
}

/** 卡片底部那一行：可比几家、下次截止日 */
export function coverageText(d: Pick<F13, 'tracked' | 'reported' | 'next_deadline'>): string {
  return `跟踪 ${d.tracked} 家，本季可比 ${d.reported} 家 · 下次 13F 截止 ${d.next_deadline}`;
}

/** 抢先看有没有东西可显示：在申报期里、而且已经有人交了 */
export function hasEarly(d: Pick<F13, 'early'>): d is { early: F13Early } {
  return !!d.early && d.early.filed > 0;
}

/** 抢先看 Q4 2026 · 已交 9 家（截止 2/16） */
export function earlyTitle(e: Pick<F13Early, 'period' | 'filed' | 'deadline'>): string {
  return `抢先看 ${quarterLabel(e.period)} · 已交 ${e.filed} 家（截止 ${monthDay(e.deadline)}）`;
}

/** 抢先看那一段的说明：和谁比、为什么不进家数 */
export function earlyNote(e: Pick<F13Early, 'period' | 'deadline'>, current: string): string {
  return `已交 ${quarterLabel(e.period)} 的几家，和他们自己的 ${quarterLabel(current)} 比。只有一部分人交了，不进上面的家数；截止 ${monthDay(e.deadline)} 前还会有人交，之后整体换季。`;
}

/** 明细页的筛选：'early' = 换成抢先看那批人的动作 */
export type F13Filter = 'all' | 'open' | 'add' | 'reduce' | 'early';

/** 明细页的筛选：建 / 清合在一起看（开新仓和完全退出最有信息量） */
export function matchesFilter(a: F13Action, f: F13Filter): boolean {
  if (f === 'all' || f === 'early') return true;
  if (f === 'open') return a.action === 'new' || a.action === 'sold';
  return a.action === f;
}

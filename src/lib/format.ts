import type { ScanMeta, StateCode } from '@/lib/api';
import type { ThemeColor } from '@/constants/theme';

const DASH = '—';

export function price(v: number | null | undefined): string {
  if (v == null) return DASH;
  return v >= 1000 ? v.toFixed(0) : v.toFixed(2);
}

export function signedPct(v: number | null | undefined, digits = 1): string {
  if (v == null) return DASH;
  return `${v > 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

export function pe(v: number | null | undefined): string {
  return v == null ? DASH : `${v.toFixed(1)}x`;
}

/** EPS 增速：+72% / −17%（减号用 U+2212，和网页一致）。 */
export function growthPct(v: number | null | undefined): string {
  if (v == null) return DASH;
  const n = Math.round(v * 100);
  return `${n >= 0 ? '+' : '−'}${Math.abs(n)}%`;
}

/** 近 3 年 PE 的 P10 / P50 / P90：「33/49/70x」。 */
export function bandText(p3: { '10'?: number | null; '50'?: number | null; '90'?: number | null } | null | undefined): string {
  if (!p3 || p3['10'] == null || p3['50'] == null || p3['90'] == null) return DASH;
  return `${Math.round(p3['10'])}/${Math.round(p3['50'])}/${Math.round(p3['90'])}x`;
}

/**
 * 下财年 30 天修正，和网页 revText 同口径：↑上调/↓下调家数 · 一致预期较 30 天前
 * （两头为正报百分比，亏损 / 穿零报绝对值 a→b）。
 */
export function revisionText(
  rv: { up30?: number | null; down30?: number | null; eps?: number | null; eps_30d?: number | null; err?: string } | null | undefined,
): string {
  if (!rv || rv.err || rv.up30 == null || rv.down30 == null) return DASH;
  const s = `↑${rv.up30}/↓${rv.down30}`;
  const cur = rv.eps;
  const ago = rv.eps_30d;
  if (cur == null || ago == null) return s;
  const chg =
    cur > 0 && ago > 0
      ? `${cur >= ago ? '+' : ''}${((cur / ago - 1) * 100).toFixed(1)}%`
      : `${ago.toFixed(2)}→${cur.toFixed(2)}`;
  return `${s} · ${chg.replace(/-/g, '−')}`;
}

/** 分位：和网页端 watchlist 页同一种写法（P35）。 */
export function pctRank(v: number | null | undefined): string {
  return v == null ? DASH : `P${Math.round(v)}`;
}

export function zoneRange(z: { lo: number; hi: number }): string {
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, ''));
  return `${f(z.lo)}–${f(z.hi)}`;
}

/** '2026-12-11' -> '12-11' */
export function shortDate(iso: string | null | undefined): string {
  return iso && iso.length >= 10 ? iso.slice(5, 10) : DASH;
}

/** 涨跌的颜色。rise / fall 跟着设置里的「涨跌颜色」走（绿涨红跌或红涨绿跌） */
export function changeColor(v: number | null | undefined): ThemeColor {
  if (v == null || v === 0) return 'textSecondary';
  return v > 0 ? 'rise' : 'fall';
}

export function stateColor(state: StateCode | null): ThemeColor {
  switch (state) {
    case 'LEFT_ZONE':
    case 'NEAR_ZONE':
      return 'warn';
    case 'CONFIRMED':
    case 'TREND':
      return 'up';
    case 'PULLBACK':
      return 'down';
    default:
      return 'textSecondary';
  }
}

/** '尾盘扫描 11-30 16:00 ET'；数据时间直接取字符串里的美东时间，不做时区换算。 */
export function scanLine(scan: ScanMeta | null | undefined): string {
  if (!scan?.generated_et) return '还没有扫描结果';
  const mode = scan.mode === 'close' ? '尾盘扫描' : scan.mode === 'open' ? '开盘扫描' : '扫描';
  const t = scan.generated_et;
  return `${mode} ${t.slice(5, 10)} ${t.slice(11, 16)} ET${scan.manual ? ' · 手动' : ''}`;
}

/**
 * 用户手打的数字。小数点是逗号的地区，数字键盘上只有逗号、没有点（12,5）：只有一个逗号、又没有点时
 * 当小数点。别的逗号只能是规整的千分位（1,234.5、1,234,567，粘贴进来的），否则不认。不是数返回 NaN。
 */
export function parseDecimal(raw: string): number {
  let s = raw.trim().replace(/\s/g, '');
  const commas = (s.match(/,/g) ?? []).length;
  if (commas === 1 && !s.includes('.')) s = s.replace(',', '.');
  else if (commas > 0) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return NaN;
    s = s.replace(/,/g, '');
  }
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
}

/** 输入框里的代码：大写、去空格。合法性由服务器判定。 */
export function cleanTicker(raw: string): string {
  return raw.trim().toUpperCase();
}

// SEC 的公司表里很多名字是全大写（NVIDIA CORP、MICROSOFT CORP），列表里一排大写很吵。
// 全大写的改成首字母大写；这些词保持原样。
const KEEP_UPPER = new Set([
  'ASML', 'IBM', 'AMD', 'SPDR', 'ETF', 'NV', 'SE', 'AG', 'SA', 'LP', 'LLC', 'USA', 'US', 'II', 'III',
  'IV', 'ADR', 'REIT', 'HP', 'GE', 'UPS', 'CVS', 'ADP', 'AIG', 'KLA', 'NXP', 'RTX', 'TJX', 'BP',
  'HSBC', 'UBS', 'SAP', 'TSMC', 'NVIDIA', 'QQQ', 'AT&T',
]);

export function prettyName(name: string | null | undefined): string | null {
  if (!name) return null;
  // 结尾的注册地 / 状态标记：「/NEW」「/DE/」
  const base = name.replace(/\s*\/[A-Za-z]{2,4}\/?\s*$/, '').trim();
  if (!base || base !== base.toUpperCase()) return base || null;
  return base
    .split(/\s+/)
    .map((w) => {
      // 带数字的词（3M）和单列出来的缩写不动
      if (/\d/.test(w) || KEEP_UPPER.has(w.replace(/[.,]/g, ''))) return w;
      if (w === 'PLC') return 'plc';
      return (
        w
          .toLowerCase()
          .replace(/(^|[-&.])([a-z])/g, (_m, pre: string, ch: string) => pre + ch.toUpperCase())
          // 撇号后面还有不止一个字母才大写：O'Reilly 要，McDonald's 的 s 不要
          .replace(/'([a-z])(?=[a-z])/g, (_m, ch: string) => `'${ch.toUpperCase()}`)
      );
    })
    .join(' ');
}

/**
 * PE 表里的财年标签：'FY2027(至2027-01)' -> { short: 'FY2027', ends: '2027-01' }。
 * 财年不按自然年走的公司才带括号；没有括号的原样当短名。
 */
export function fiscalLabel(label: string | null | undefined): { short: string; ends: string | null } | null {
  if (!label) return null;
  const m = /^(.*?)\s*[（(]至\s*([0-9]{4}-[0-9]{2})[）)]\s*$/.exec(label);
  return m ? { short: m[1], ends: m[2] } : { short: label, ends: null };
}

/** 'YYYY-MM-DD' 之间差几天（b − a）。有一个不是日期就回 null。 */
export function daysBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  const parse = (v: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const x = parse(a);
  const y = parse(b);
  return x == null || y == null ? null : Math.round((y - x) / 86_400_000);
}

/** 'HH:MM' -> 今天这个时刻的 Date（系统时间选择器要的是 Date）。写得不对回 null。 */
export function timeToDate(value: string | null | undefined): Date | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
  if (!m) return null;
  const d = new Date();
  d.setHours(+m[1], +m[2], 0, 0);
  return d;
}

/** Date -> 'HH:MM'（按这台设备的本地时间，补零）。 */
export function dateToTime(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

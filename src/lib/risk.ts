/**
 * 风险灯怎么显示。灯是 scanner 算的（watchlist-scanner README「风险灯」），服务器原样转过来：
 *
 *   回撤  收盘距 52 周最高收盘跌了 ≥ 15%
 *   趋势  收盘 < 200 日均线
 *   大盘  VIX > 25 或 VIX/VIX3M ≥ 1（倒挂），全市场同一盏
 *
 * 亮 0 盏正常、1 盏留意、≥2 盏降敞口。true 亮、false 灭、null 数据不够（不计数）。
 *
 * 2012–2026 回测（watchlist 22 只日线）：之后 20 个交易日盘中最低跌超 10% 的概率，
 * 亮 0 / 1 / 2 / 3 盏 = 14% / 23% / 29% / 37%；但平均收益并不更低。所以灯说的是
 * 「大跌的可能变大了」，对应减仓、降杠杆、卖 put 走远一点，不是清仓或做空。
 */
import type { ThemeColor } from '@/constants/theme';

export type RiskLevel = 'normal' | 'watch' | 'reduce';

export type Risk = {
  dd52: boolean | null;
  below200: boolean | null;
  market: boolean | null;
  count: number;
  level: RiskLevel;
};

export const RISK_LIGHTS: { key: 'dd52' | 'below200' | 'market'; name: string; rule: string }[] = [
  { key: 'dd52', name: '回撤', rule: '距 52 周高跌超 15%' },
  { key: 'below200', name: '趋势', rule: '收盘在 200 日线下' },
  { key: 'market', name: '大盘', rule: 'VIX 超过 25 或倒挂' },
];

const LEVEL: Record<RiskLevel, { label: string; color: ThemeColor }> = {
  normal: { label: '正常', color: 'textSecondary' },
  watch: { label: '留意', color: 'warn' },
  reduce: { label: '降敞口', color: 'down' },
};

export const RISK_HELP =
  '亮 1 盏留意，亮 2 盏以上考虑减仓 / 降杠杆 / 卖 put 走远一点。' +
  '历史上之后 20 个交易日跌超 10% 的概率：0 盏 14%、1 盏 23%、2 盏 29%、3 盏 37%，' +
  '但平均涨幅不更低——说的是风险变大，不是要跌；都是跌了之后才亮。';

export type RiskView = {
  /** 例如「●●○ 降敞口」：依次 回撤 / 趋势 / 大盘，● 亮 ○ 灭 · 数据不够 */
  dots: string;
  label: string;
  color: ThemeColor;
  /** 亮着的灯名，例如「回撤 · 大盘」；一盏没亮为空串 */
  lit: string;
  lights: { name: string; rule: string; on: boolean | null }[];
};

/** 旧服务器 / 旧扫描没有 risk 字段时返回 null，界面就不显示 */
export function riskView(risk: Risk | null | undefined): RiskView | null {
  // own key only: `in` would let an inherited name like 'toString' through
  if (!risk || !Object.prototype.hasOwnProperty.call(LEVEL, risk.level)) return null;
  const lights = RISK_LIGHTS.map((l) => ({ name: l.name, rule: l.rule, on: risk[l.key] }));
  return {
    dots: lights.map((l) => (l.on ? '●' : l.on === null ? '·' : '○')).join(''),
    ...LEVEL[risk.level],
    lit: lights
      .filter((l) => l.on)
      .map((l) => l.name)
      .join(' · '),
    lights,
  };
}

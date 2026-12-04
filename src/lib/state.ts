/**
 * 状态标签怎么显示。服务器给的 state_label 是按扫描那天的收盘价贴的，旁边的价值区位置
 * （区内 / 破下沿 / 上方）却按现价重算——两样并排会打架，比如「价值区内(左侧)」旁边写着
 * 「破下沿 −19%」。这里把和价值区有关的两个状态按同一个位置重新起名，让标签和位置说同一件事。
 *
 * 只动 LEFT_ZONE / NEAR_ZONE：它们已经满足「收盘在 20 日线下、不是右侧止损当天」，
 * 价值区只决定叫哪个名字（同 scanner.next_state、服务器 mobile_view.user_state）。
 * 别的状态看的是 20 日线，和价值区无关，不重算。
 */
import type { ThemeColor } from '@/constants/theme';
import type { Row, StateCode } from '@/lib/api';
import { stateColor } from '@/lib/format';

/** 离价值区上沿多近算「接近」：scanner SETTINGS_DEFAULTS["near_zone_pct"] */
export const NEAR_ZONE_PCT = 5;

export type StateView = { label: string | null; color: ThemeColor; help: string | null };

const HELP: Partial<Record<StateCode, string>> = {
  UPTREND: '收盘在 20 日线上方。这个状态只看均线，不看价值区。',
  PULLBACK: '收盘跌到 20 日线下，离价值区还远（或没有价值区）。',
  NEAR_ZONE: `收盘在 20 日线下，离价值区上沿不到 ${NEAR_ZONE_PCT}%。`,
  LEFT_ZONE: '收盘在 20 日线下，价格已经进了价值区。',
  CONFIRMED: '从价值区涨回来、重新站上 20 日线，按规则算右侧确认。',
  TREND: '右侧确认之后一直在 20 日线上方；收盘跌破 20 日线就退出。',
  NO_DATA: '历史数据不够，算不出状态。',
};

const BELOW_HELP = '收盘在 20 日线下，价格已经跌破价值区下沿。';

export function stateView(row: Pick<Row, 'state' | 'state_label' | 'zone_pos'>): StateView {
  const { state, zone_pos: pos } = row;
  const base: StateView = {
    label: state === 'UPTREND' ? '20日线上方' : row.state_label,
    color: stateColor(state),
    help: state ? (HELP[state] ?? null) : null,
  };
  if ((state !== 'LEFT_ZONE' && state !== 'NEAR_ZONE') || !pos) return base;
  if (pos.where === 'below') return { label: '跌破价值区(左侧)', color: 'down', help: BELOW_HELP };
  if (pos.where === 'in') return { label: '价值区内(左侧)', color: 'warn', help: HELP.LEFT_ZONE! };
  if (pos.pct <= NEAR_ZONE_PCT) return { label: '接近价值区', color: 'warn', help: HELP.NEAR_ZONE! };
  return { label: '回调中(20日线下)', color: stateColor('PULLBACK'), help: HELP.PULLBACK! };
}

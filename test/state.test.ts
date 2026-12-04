import { describe, expect, test } from '@jest/globals';

import type { Row, ZonePos } from '@/lib/api';
import { stateView } from '@/lib/state';

const at = (where: ZonePos['where'], pct = 0): ZonePos => ({ where, pct, label: '' });
const r = (state: Row['state'], state_label: string | null, zone_pos: ZonePos | null) => ({
  state,
  state_label,
  zone_pos,
});

describe('状态标签和价值区位置说同一件事', () => {
  test('LEFT_ZONE 跌破下沿：不再写「价值区内」', () => {
    const v = stateView(r('LEFT_ZONE', '价值区内(左侧)', at('below', -19)));
    expect(v.label).toBe('跌破价值区(左侧)');
    expect(v.color).toBe('down');
    expect(v.help).toContain('跌破价值区下沿');
  });

  test('LEFT_ZONE 区内：原样', () => {
    expect(stateView(r('LEFT_ZONE', '价值区内(左侧)', at('in'))).label).toBe('价值区内(左侧)');
  });

  test('现价涨出区间：按离上沿多远改叫接近 / 回调', () => {
    expect(stateView(r('LEFT_ZONE', '价值区内(左侧)', at('above', 3))).label).toBe('接近价值区');
    expect(stateView(r('LEFT_ZONE', '价值区内(左侧)', at('above', 5))).label).toBe('接近价值区');
    expect(stateView(r('NEAR_ZONE', '接近价值区', at('above', 8))).label).toBe('回调中(20日线下)');
  });

  test('NEAR_ZONE 现价跌进区间 / 跌破：跟着改', () => {
    expect(stateView(r('NEAR_ZONE', '接近价值区', at('in'))).label).toBe('价值区内(左侧)');
    expect(stateView(r('NEAR_ZONE', '接近价值区', at('below', -2))).label).toBe('跌破价值区(左侧)');
  });

  test('看均线的状态不随价值区改；趋势上方写明是 20 日线', () => {
    const up = stateView(r('UPTREND', '趋势上方', at('below', -9)));
    expect(up.label).toBe('20日线上方');
    expect(up.help).toContain('不看价值区');
    expect(stateView(r('TREND', '右侧持仓(跟踪20日线)', at('below', -3))).label).toBe('右侧持仓(跟踪20日线)');
    expect(stateView(r('PULLBACK', '回调中(20日线下)', at('in'))).label).toBe('回调中(20日线下)');
  });

  test('没有价值区位置、没有状态：用服务器的标签', () => {
    expect(stateView(r('LEFT_ZONE', '价值区内(左侧)', null)).label).toBe('价值区内(左侧)');
    const none = stateView(r(null, null, null));
    expect(none.label).toBeNull();
    expect(none.help).toBeNull();
  });
});

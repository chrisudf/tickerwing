import { describe, expect, test } from '@jest/globals';

import type { Quote, Row } from '@/lib/api';
import { tick, withQuote, zonePos } from '@/lib/live';

const ZONE = { lo: 185, hi: 205, asof: '2026-10-16', source: 'default' as const };

const row: Row = {
  ticker: 'NVDA',
  name: 'NVIDIA Corp',
  in_scan: true,
  error: false,
  close: 152.55,
  change_pct: 1.37,
  as_of: '2026-11-30',
  state: 'LEFT_ZONE',
  state_label: '价值区内(左侧)',
  state_since: null,
  zone: ZONE,
  zone_pos: { where: 'below', pct: -17.5, label: '破下沿-18%' },
  below_floor: true,
  earnings: '2027-02-25',
  exdiv: null,
  pe: null,
};

const quote: Quote = {
  price: 151.72,
  prev_close: 156.67,
  change: -4.95,
  change_pct: -3.16,
  time: 1796245200,
  ext: { session: 'pre', price: 147.39, change_pct: -2.85, time: 1796304197 },
  market: 'pre',
};

describe('价值区位置（和服务器 mobile_view.zone_pos 同一套写法）', () => {
  test('上方 / 区内 / 破下沿，贴边给一位小数', () => {
    expect(zonePos(210, ZONE)?.label).toBe('上方+2%');
    expect(zonePos(206, ZONE)?.label).toBe('上方+0.5%');
    expect(zonePos(195, ZONE)).toEqual({ where: 'in', pct: 0, label: '区内' });
    expect(zonePos(151.72, ZONE)?.label).toBe('破下沿-18%');
    expect(zonePos(184, ZONE)?.label).toBe('破下沿-0.5%');
    expect(zonePos(null, ZONE)).toBeNull();
    expect(zonePos(100, null)).toBeNull();
  });
});

describe('把实时报价叠到一行上', () => {
  test('价、涨跌、价值区位置换成实时的；状态和财报日不动', () => {
    const live = withQuote(row, quote);
    expect(live.close).toBe(151.72);
    expect(live.change_pct).toBe(-3.16);
    expect(live.zone_pos?.label).toBe('破下沿-18%');
    expect(live.below_floor).toBe(true);
    expect(live.ext?.price).toBe(147.39);
    expect(live.live).toBe(true);
    expect(live.state_label).toBe('价值区内(左侧)');
    expect(live.earnings).toBe('2027-02-25');
  });

  test('涨回区内时破下沿标记跟着去掉', () => {
    const live = withQuote(row, { ...quote, price: 190, ext: null });
    expect(live.zone_pos?.where).toBe('in');
    expect(live.below_floor).toBe(false);
  });

  test('取不到报价就原样用扫描里的', () => {
    for (const q of [null, undefined]) {
      const r = withQuote(row, q);
      expect(r.close).toBe(152.55);
      expect(r.live).toBe(false);
      expect(r.ext).toBeNull();
    }
  });

  test('没有价值区的票保留服务器给的位置', () => {
    const noZone = { ...row, zone: null, zone_pos: null, below_floor: false };
    expect(withQuote(noZone, quote).zone_pos).toBeNull();
  });
});

describe('跳价方向', () => {
  test('涨 1、跌 -1、第一次或没变 0', () => {
    expect(tick(1, 2)).toBe(1);
    expect(tick(2, 1)).toBe(-1);
    expect(tick(2, 2)).toBe(0);
    expect(tick(null, 2)).toBe(0);
    expect(tick(2, undefined)).toBe(0);
  });
});

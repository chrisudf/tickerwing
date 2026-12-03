import { describe, expect, test } from '@jest/globals';

import type { Quote, Quotes, Row } from '@/lib/api';
import { QUOTE_STALE_MS, tick, usableQuotes, withQuote, zonePos } from '@/lib/live';
import { fetchQuotesBatched, QUOTE_BATCH } from '@/lib/queries';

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

describe('刷新失败后还用不用上一份报价', () => {
  const data: Quotes = { quotes: { NVDA: quote, X: null }, source: 'yahoo' };
  const t0 = 1_000_000;

  test('没失败、或刚失败不久：接着用', () => {
    expect(usableQuotes(data, t0, false, t0 + 10 * QUOTE_STALE_MS)).toBe(data.quotes);
    expect(usableQuotes(data, t0, true, t0 + QUOTE_STALE_MS)).toBe(data.quotes);
  });

  test('失败太久、还在交易时段：退回扫描价', () => {
    expect(usableQuotes(data, t0, true, t0 + QUOTE_STALE_MS + 1)).toBeUndefined();
  });

  test('全都休市时价不会变：失败再久也接着用', () => {
    const closed: Quotes = { quotes: { NVDA: { ...quote, market: 'closed' } }, source: 'yahoo' };
    expect(usableQuotes(closed, t0, true, t0 + 3_600_000)).toBe(closed.quotes);
  });

  test('还没取到过', () => {
    expect(usableQuotes(undefined, 0, true)).toBeUndefined();
  });
});

describe('报价分批取', () => {
  const names = Array.from({ length: QUOTE_BATCH + 5 }, (_, i) => `T${i}`);
  const reply = (part: string[]): Quotes => ({
    quotes: Object.fromEntries(part.map((t) => [t, { ...quote, price: Number(t.slice(1)) }])),
    source: 'yahoo',
  });

  test('超过上限拆成几次，结果拼回一份', async () => {
    const asked: number[] = [];
    const out = await fetchQuotesBatched(names, async (part) => {
      asked.push(part.length);
      return reply(part);
    });
    expect(asked).toEqual([QUOTE_BATCH, 5]);
    expect(Object.keys(out.quotes)).toHaveLength(names.length);
    expect(out.quotes[`T${QUOTE_BATCH + 4}`]?.price).toBe(QUOTE_BATCH + 4);
  });

  test('某一批失败，那几只是 null；全失败才报错', async () => {
    const out = await fetchQuotesBatched(names, async (part) => {
      if (part[0] !== 'T0') throw new Error('boom');
      return reply(part);
    });
    expect(out.quotes.T0?.price).toBe(0);
    expect(out.quotes[`T${QUOTE_BATCH}`]).toBeNull();
    await expect(
      fetchQuotesBatched(names, async () => {
        throw new Error('down');
      }),
    ).rejects.toThrow('down');
  });
});

import { describe, expect, test } from '@jest/globals';

import type { Row, StateCode } from '@/lib/api';
import { sameLiveRow, withQuote, zonePos, type LiveRow } from '@/lib/live';
import { arrange, nearZone, parseView, stateRank, zoneDistance } from '@/lib/sorting';

const base: Row = {
  ticker: 'X',
  name: 'X Corp',
  in_scan: true,
  error: false,
  close: 100,
  change_pct: 0,
  as_of: '2026-12-04',
  state: 'UPTREND',
  state_label: '20 日线上方',
  state_since: null,
  zone: null,
  zone_pos: null,
  below_floor: false,
  earnings: null,
  exdiv: null,
  pe: null,
};

/** 一行：价、涨跌幅、价值区（没有就传 null）、状态 */
function row(
  ticker: string,
  close: number,
  change_pct: number | null,
  zone: [number, number] | null,
  state: StateCode = 'UPTREND',
): LiveRow {
  const z = zone ? { lo: zone[0], hi: zone[1], asof: '2026-11-28', source: 'default' as const } : null;
  return {
    ...base,
    ticker,
    close,
    change_pct,
    state,
    zone: z,
    zone_pos: zonePos(close, z),
    below_floor: z ? close < z.lo : false,
    ext: null,
    live: false,
  };
}

// 我的顺序：A 远在上方、B 跌破、C 没有价值区、D 区内、E 上方 3%、F 没有涨跌幅
const rows = [
  row('A', 150, 2.5, [80, 100]),
  row('B', 72, -4, [80, 100], 'LEFT_ZONE'),
  row('C', 50, 1, null, 'CONFIRMED'),
  row('D', 90, -1, [80, 100], 'LEFT_ZONE'),
  row('E', 103, 0.2, [80, 100], 'NEAR_ZONE'),
  row('F', 10, null, null, 'TREND'),
];
const tickers = (list: LiveRow[]) => list.map((r) => r.ticker).join('');

describe('自选页排序', () => {
  test('我的顺序：原样', () => {
    expect(tickers(arrange(rows, { sort: 'manual', filter: 'all' }))).toBe('ABCDEF');
  });

  test('离价值区：跌破的最前，然后区内、上方由近到远，没有价值区的在最后', () => {
    expect(zoneDistance(rows[1])).toBeCloseTo(-10);
    expect(zoneDistance(rows[3])).toBe(0);
    expect(zoneDistance(rows[2])).toBeNull();
    expect(tickers(arrange(rows, { sort: 'zone', filter: 'all' }))).toBe('BDEACF');
  });

  test('涨幅 / 跌幅：没有涨跌幅的都排最后', () => {
    expect(tickers(arrange(rows, { sort: 'up', filter: 'all' }))).toBe('ACEDBF');
    expect(tickers(arrange(rows, { sort: 'down', filter: 'all' }))).toBe('BDECAF');
  });

  test('状态：跌破 → 区内 → 接近 → 右侧确认 → 右侧持有 → 其他；同一档保持我的顺序', () => {
    expect(rows.map(stateRank)).toEqual([6, 0, 3, 1, 2, 4]);
    expect(tickers(arrange(rows, { sort: 'state', filter: 'all' }))).toBe('BDECFA');
  });

  test('状态跟着实时价走：扫描时还在区内，现在跌破了，算跌破', () => {
    const live = withQuote(rows[3], {
      price: 70,
      prev_close: 90,
      change: -20,
      change_pct: -22.2,
      time: 0,
      ext: null,
      market: 'regular',
    });
    expect(stateRank(live)).toBe(0);
  });

  test('不动原数组', () => {
    const before = tickers(rows);
    arrange(rows, { sort: 'up', filter: 'zone' });
    expect(tickers(rows)).toBe(before);
  });
});

describe('只看区内和接近', () => {
  test('留下跌破的、区内的、离上沿 5% 以内的', () => {
    expect(rows.map(nearZone)).toEqual([false, true, false, true, true, false]);
    expect(tickers(arrange(rows, { sort: 'manual', filter: 'zone' }))).toBe('BDE');
    expect(tickers(arrange(rows, { sort: 'up', filter: 'zone' }))).toBe('EDB');
  });
});

describe('本机存的排法', () => {
  test('认得的值照用，其余退回默认', () => {
    expect(parseView('{"sort":"zone","filter":"zone"}')).toEqual({ sort: 'zone', filter: 'zone' });
    expect(parseView('{"sort":"以后才有的排法"}')).toEqual({ sort: 'manual', filter: 'all' });
    expect(parseView('不是 JSON')).toEqual({ sort: 'manual', filter: 'all' });
    expect(parseView(null)).toEqual({ sort: 'manual', filter: 'all' });
  });
});

describe('一行要不要重画', () => {
  test('内容一样的两个对象算没变；价、盘前价、价值区、风险灯变了算变', () => {
    const a = rows[0];
    expect(sameLiveRow(a, { ...a, zone: { ...a.zone! }, zone_pos: { ...a.zone_pos! } })).toBe(true);
    expect(sameLiveRow(a, { ...a, close: 150.01 })).toBe(false);
    expect(sameLiveRow(a, { ...a, zone: { ...a.zone!, hi: 101 } })).toBe(false);
    expect(
      sameLiveRow(a, { ...a, ext: { session: 'pre', price: 151, change_pct: 0.6, time: 1 } }),
    ).toBe(false);
    // 风险灯亮了、等级变了也算（行上会多一行风险）
    const risk = { dd52: false, below200: false, market: false, count: 0, level: 'normal' as const };
    const r = { ...a, risk };
    expect(sameLiveRow(r, { ...a, risk: { ...risk } })).toBe(true);
    expect(sameLiveRow(r, { ...a, risk: { ...risk, below200: true, count: 1, level: 'watch' } })).toBe(false);
    expect(sameLiveRow(r, { ...a, risk: null })).toBe(false);
    // 页面上不画的字段（扫描日期、报价时间）变了不算
    expect(sameLiveRow(a, { ...a, as_of: '2026-12-05' })).toBe(true);
  });
});

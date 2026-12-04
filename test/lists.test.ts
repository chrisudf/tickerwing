import { describe, expect, jest, test } from '@jest/globals';

import { ApiError, type FeedItem, type Row, type Watchlist } from '@/lib/api';
import { groupByDate, sectionLabel, todayET } from '@/lib/feed';
import { PE_POLL_MS, reorderRows, watchlistPePoll, withAnnualFallback } from '@/lib/queries';

const row = (ticker: string): Row => ({
  ticker,
  name: null,
  in_scan: true,
  error: false,
  close: 1,
  change_pct: 0,
  as_of: null,
  state: null,
  state_label: null,
  state_since: null,
  zone: null,
  zone_pos: null,
  below_floor: false,
  earnings: null,
  exdiv: null,
  pe: null,
});

const list = (...tickers: string[]): Watchlist => ({ scan: null, custom: false, rows: tickers.map(row) });
const order = (w: Watchlist) => w.rows.map((r) => r.ticker);

describe('拖动排序后的本机顺序', () => {
  test('按新顺序重排，行本身不变', () => {
    const before = list('QQQ', 'NVDA', 'RKLB');
    const after = reorderRows(before, ['NVDA', 'RKLB', 'QQQ']);
    expect(order(after)).toEqual(['NVDA', 'RKLB', 'QQQ']);
    expect(after.rows[2]).toBe(before.rows[0]); // 同一个对象，没有重建
    expect(order(before)).toEqual(['QQQ', 'NVDA', 'RKLB']); // 原来那份没被改
    expect(after.scan).toBe(before.scan);
  });

  test('名单里没有的代码跳过，新顺序里没有的行丢掉', () => {
    expect(order(reorderRows(list('QQQ', 'NVDA'), ['ZZZ', 'NVDA']))).toEqual(['NVDA']);
    expect(order(reorderRows(list('QQQ'), []))).toEqual([]);
  });
});

describe('动态按日期分段', () => {
  const item = (id: string, date: string | null): FeedItem => ({
    id,
    kind: 'state',
    ticker: 'NVDA',
    date,
    title: id,
    detail: null,
    tier: 'headline',
    url: null,
  });

  test('相邻的同一天并成一段，顺序不动', () => {
    const sections = groupByDate([
      item('a', '2026-12-01'),
      item('b', '2026-12-01'),
      item('c', '2026-11-30'),
      item('d', '2026-12-01'), // 不相邻：服务器的顺序说了算，另起一段
    ]);
    expect(sections.map((s) => [s.title, s.data.map((i) => i.id)])).toEqual([
      ['2026-12-01', ['a', 'b']],
      ['2026-11-30', ['c']],
      ['2026-12-01', ['d']],
    ]);
  });

  test('没有日期的归到「日期不明」；空的回空', () => {
    expect(groupByDate([item('a', null), item('b', null)]).map((s) => s.title)).toEqual(['日期不明']);
    expect(groupByDate([])).toEqual([]);
  });
});

describe('动态里日期后面的说明', () => {
  const today = '2026-12-03';

  test('按今天（美东）数几天后、几天前', () => {
    expect(sectionLabel('2026-12-09', today)).toBe('2026-12-09 · 6 天后');
    expect(sectionLabel('2026-12-04', today)).toBe('2026-12-04 · 明天');
    expect(sectionLabel('2026-12-03', today)).toBe('2026-12-03 · 今天');
    expect(sectionLabel('2026-12-02', today)).toBe('2026-12-02 · 昨天');
    expect(sectionLabel('2026-12-01', today)).toBe('2026-12-01 · 2 天前');
  });

  test('没有日期、不知道今天：只写原样', () => {
    expect(sectionLabel('日期不明', today)).toBe('日期不明');
    expect(sectionLabel('2026-12-09', null)).toBe('2026-12-09');
  });

  test('今天按美东算，不按手机时区', () => {
    // 悉尼 12-05 上午 = 美东 12-04 下午
    expect(todayET(new Date('2026-12-04T22:00:00Z'))).toBe('2026-12-04');
    // 美东 12-04 晚上 23:30 = UTC 12-05 04:30
    expect(todayET(new Date('2026-12-05T04:30:00Z'))).toBe('2026-12-04');
    expect(todayET(new Date('2026-12-05T05:30:00Z'))).toBe('2026-12-05');
    // 夏令时：美东 7-04 晚上 23:30 = UTC 7-05 03:30
    expect(todayET(new Date('2026-07-05T03:30:00Z'))).toBe('2026-07-04');
  });
});

describe('只有年度数据的公司', () => {
  const annualOnly = new ApiError(404, '只有年度数据', 'annual_only');

  test('要季度被告知只有年度：自动改要年度', async () => {
    const get = jest.fn(async (freq: 'quarterly' | 'annual') => {
      if (freq === 'quarterly') throw annualOnly;
      return { freq };
    });
    await expect(withAnnualFallback('quarterly', get)).resolves.toEqual({ freq: 'annual' });
    expect(get.mock.calls.map((c) => c[0])).toEqual(['quarterly', 'annual']);
  });

  test('本来就要年度的不重试；别的错误原样抛出', async () => {
    const always = jest.fn(async () => {
      throw annualOnly;
    });
    await expect(withAnnualFallback('annual', always)).rejects.toBe(annualOnly);
    expect(always).toHaveBeenCalledTimes(1);

    const other = new ApiError(500, '服务器出错');
    const broken = jest.fn(async () => {
      throw other;
    });
    await expect(withAnnualFallback('quarterly', broken)).rejects.toBe(other);
    expect(broken).toHaveBeenCalledTimes(1);
  });

  test('季度拿得到就不碰年度', async () => {
    const get = jest.fn(async (freq: 'quarterly' | 'annual') => ({ freq }));
    await expect(withAnnualFallback('quarterly', get)).resolves.toEqual({ freq: 'quarterly' });
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('新加的票 PE 在服务器上现算时轮询', () => {
  test('有票在算就隔 PE_POLL_MS 重取，算完（或旧服务器没这个字段）就停', () => {
    const w = list('AAA', 'NEW');
    expect(watchlistPePoll(undefined)).toBe(false);
    expect(watchlistPePoll(w)).toBe(false);
    w.rows[1] = { ...w.rows[1], pe_pending: true };
    expect(watchlistPePoll(w)).toBe(PE_POLL_MS);
    w.rows[1] = { ...w.rows[1], pe_pending: false };
    expect(watchlistPePoll(w)).toBe(false);
  });
});

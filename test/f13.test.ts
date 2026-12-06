import { describe, expect, test } from '@jest/globals';

import type { F13Action } from '@/lib/api';
import {
  actionColor,
  actionLabel,
  asofText,
  barSegments,
  coverageText,
  matchesFilter,
  monthDay,
  quarterLabel,
  weightText,
} from '@/lib/f13';

const act = (over: Partial<F13Action>): F13Action => ({
  manager: 'Alice',
  firm: 'Alpha',
  action: 'add',
  pct: 10,
  minor: false,
  weight: 1,
  impact: 0.1,
  shares: 100,
  ...over,
});

describe('13F 文字', () => {
  test('季度和日期', () => {
    expect(quarterLabel('2026-09-30')).toBe('Q3 2026');
    expect(quarterLabel('2026-12-31')).toBe('Q4 2026');
    expect(quarterLabel('2027-03-31')).toBe('Q1 2027');
    expect(monthDay('2026-09-30')).toBe('9/30');
    expect(quarterLabel('坏的')).toBe('坏的');
  });

  test('距今多少天', () => {
    expect(asofText('2026-09-30', new Date(2026, 11, 6, 21, 0))).toBe(
      'Q3 2026 季末持仓（9/30，距今 67 天）',
    );
    expect(asofText('2026-09-30', new Date(2026, 8, 1))).toBe(
      'Q3 2026 季末持仓（9/30，距今 0 天）',
    );
  });

  test('动作：大比例不留小数、小比例留一位', () => {
    expect(actionLabel(act({ action: 'new', pct: null }))).toBe('建仓');
    expect(actionLabel(act({ action: 'sold', pct: -100 }))).toBe('清仓');
    expect(actionLabel(act({ action: 'add', pct: 14314.05 }))).toBe('加 14,314%');
    expect(actionLabel(act({ action: 'reduce', pct: -42.31 }))).toBe('减 42%');
    expect(actionLabel(act({ action: 'reduce', pct: -0.4 }))).toBe('减 0.4%');
    expect(actionLabel(act({ action: 'hold', pct: 0 }))).toBe('持平');
  });

  test('颜色：小变动和持平是灰的', () => {
    expect(actionColor(act({ action: 'new' }))).toBe('up');
    expect(actionColor(act({ action: 'sold' }))).toBe('down');
    expect(actionColor(act({ action: 'reduce', minor: true }))).toBe('textMuted');
    expect(actionColor(act({ action: 'hold' }))).toBe('textMuted');
  });

  test('占组合', () => {
    expect(weightText(null)).toBeNull();
    expect(weightText(0.05)).toBe('占组合 <0.1%');
    expect(weightText(4.12)).toBe('占组合 4.1%');
    expect(weightText(23.6)).toBe('占组合 24%');
  });

  test('覆盖说明', () => {
    expect(coverageText({ tracked: 82, reported: 78, next_deadline: '2027-02-16' })).toBe(
      '跟踪 82 家，本季可比 78 家 · 下次 13F 截止 2027-02-16',
    );
  });
});

describe('横条', () => {
  test('按家数分段，0 家的段不画', () => {
    const segs = barSegments({ new: 2, add: 13, reduce: 40, sold: 0, hold: 3, minor: 9 });
    expect(segs.map((s) => s.kind)).toEqual(['new', 'add', 'reduce']);
    expect(segs.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
    expect(segs[2].share).toBeCloseTo(40 / 55);
  });

  test('都没动就不画', () => {
    expect(barSegments({ new: 0, add: 0, reduce: 0, sold: 0, hold: 2, minor: 5 })).toEqual([]);
  });
});

describe('明细页筛选', () => {
  test('建 / 清合在一起', () => {
    expect(matchesFilter(act({ action: 'new' }), 'open')).toBe(true);
    expect(matchesFilter(act({ action: 'sold' }), 'open')).toBe(true);
    expect(matchesFilter(act({ action: 'add' }), 'open')).toBe(false);
    expect(matchesFilter(act({ action: 'reduce' }), 'reduce')).toBe(true);
    expect(matchesFilter(act({ action: 'hold' }), 'all')).toBe(true);
  });
});

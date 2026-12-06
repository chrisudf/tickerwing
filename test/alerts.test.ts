import { describe, expect, test } from '@jest/globals';

import { alertDistance, alertKind, alertLabel, alertStatus, sortAlerts } from '@/lib/alerts';

describe('价格提醒', () => {
  test('方向按目标价在现价上面还是下面定', () => {
    expect(alertKind(150, 135.2)).toBe('above');
    expect(alertKind(120, 135.2)).toBe('below');
    // 和现价一样、不是正数、不知道现价：判断不了
    expect(alertKind(135.2, 135.2)).toBeNull();
    expect(alertKind(0, 135.2)).toBeNull();
    expect(alertKind(NaN, 135.2)).toBeNull();
    expect(alertKind(150, null)).toBeNull();
  });

  test('一行的说法和离现价多远', () => {
    expect(alertLabel({ kind: 'above', price: 150 })).toBe('涨到 150.00');
    expect(alertLabel({ kind: 'below', price: 1234.5 })).toBe('跌到 1235');
    expect(alertDistance({ price: 150 }, 135)).toBe('离现价 +11.1%');
    expect(alertDistance({ price: 120 }, 135)).toBe('离现价 -11.1%');
    expect(alertDistance({ price: 120 }, null)).toBeNull();
  });

  test('状态：等着 / 哪天几点触发过', () => {
    expect(alertStatus({ triggered_at: null })).toBe('等着');
    expect(alertStatus({ triggered_at: 1_800_000_000 })).toMatch(/^\d\d-\d\d \d\d:\d\d 触发过$/);
  });

  test('等着的在前（价高的在上），触发过的在后；不动原数组', () => {
    const list = [
      { id: 1, price: 100, triggered_at: 5 },
      { id: 2, price: 120, triggered_at: null },
      { id: 3, price: 150, triggered_at: null },
      { id: 4, price: 90, triggered_at: null },
    ];
    expect(sortAlerts(list).map((a) => a.id)).toEqual([3, 2, 4, 1]);
    expect(list.map((a) => a.id)).toEqual([1, 2, 3, 4]);
  });
});

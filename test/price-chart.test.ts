import { describe, expect, test } from '@jest/globals';

import { buildPriceChart, niceStep, priceExtent, priceSummary, priceTick, type PriceChartData } from '@/lib/chart-theme';

const data: PriceChartData = {
  dates: ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'],
  close: [150, 156.67, 150.57, 138.81],
  sma20: [160, 159, 158, 157],
  sma200: [null, null, 201, 201.77],
};

describe('价格走势', () => {
  test('纵轴包住三条线；价值区离得不远时也包进来', () => {
    const { min, max, zoneShown } = priceExtent(data, { lo: 185, hi: 205 });
    expect(zoneShown).toBe(true);
    expect(min).toBeLessThan(138.81);
    expect(max).toBeGreaterThan(205);
  });

  test('价值区离得太远：不撑纵轴，标成在图外', () => {
    const { max, zoneShown } = priceExtent(data, { lo: 400, hi: 450 });
    expect(zoneShown).toBe(false);
    expect(max).toBeLessThanOrEqual(220);
  });

  test('纵轴刻度取整', () => {
    expect([niceStep(23), niceStep(0.7), niceStep(45), niceStep(1.9)]).toEqual([25, 1, 50, 2]);
    const { min, max, step } = priceExtent(data, { lo: 185, hi: 205 });
    expect(step).toBe(20);
    expect([min, max]).toEqual([120, 220]);
  });

  test('区间涨跌、最高最低按收盘', () => {
    const s = priceSummary(data.close)!;
    expect(s.changePct).toBeCloseTo(-7.46, 2);
    expect(s.high).toBe(156.67);
    expect(s.low).toBe(138.81);
    expect(priceSummary([1])).toBeNull();
  });

  test('有价值区时先画一条横带（两条叠起来的看不见的线），没有就不画', () => {
    const series = (o: any) => o.series as any[];
    const withZone = series(buildPriceChart('light', data, { lo: 185, hi: 205 }, false));
    expect(withZone.map((s) => s.id ?? s.name)).toEqual(['zone-lo', 'zone-band', '200 日线', '20 日线', '收盘']);
    expect(withZone[0].data).toEqual([185, 185, 185, 185]);
    expect(withZone[1].data).toEqual([20, 20, 20, 20]);
    expect(withZone[1].areaStyle.color).toBe('rgba(237,161,0,0.18)');
    const none = series(buildPriceChart('dark', data, null, true));
    expect(none.map((s) => s.name)).toEqual(['200 日线', '20 日线', '收盘']);
  });
});

describe('priceTick', () => {
  test('按步长定小数位', () => {
    expect(priceTick(200, 50)).toBe('200');
    expect(priceTick(12.5, 2.5)).toBe('12.5');
    expect(priceTick(1.25, 0.25)).toBe('1.25');
    expect(priceTick(0.075, 0.025)).toBe('0.075');
    expect(priceTick(3, 0.5)).toBe('3.0');
  });
});

import { describe, expect, it } from '@jest/globals';

import { riskView, type Risk } from '@/lib/risk';

const risk = (over: Partial<Risk>): Risk => ({
  dd52: false,
  below200: false,
  market: false,
  count: 0,
  level: 'normal',
  ...over,
});

describe('riskView', () => {
  it('旧服务器没有 risk 字段时不显示', () => {
    expect(riskView(undefined)).toBeNull();
    expect(riskView(null)).toBeNull();
  });

  it('未知等级不显示', () => {
    expect(riskView(risk({ level: 'panic' as Risk['level'] }))).toBeNull();
    expect(riskView(risk({ level: 'toString' as Risk['level'] }))).toBeNull();
    expect(riskView(risk({ level: 'constructor' as Risk['level'] }))).toBeNull();
  });

  it('全灭：正常，没有亮着的灯名', () => {
    const v = riskView(risk({}))!;
    expect(v.dots).toBe('○○○');
    expect(v.label).toBe('正常');
    expect(v.color).toBe('textSecondary');
    expect(v.lit).toBe('');
  });

  it('两盏亮：降敞口，按 回撤/趋势/大盘 顺序', () => {
    const v = riskView(risk({ dd52: true, market: true, count: 2, level: 'reduce' }))!;
    expect(v.dots).toBe('●○●');
    expect(v.label).toBe('降敞口');
    expect(v.color).toBe('down');
    expect(v.lit).toBe('回撤 · 大盘');
  });

  it('数据不够显示成 · 而不是灭', () => {
    const v = riskView(risk({ below200: null, market: true, count: 1, level: 'watch' }))!;
    expect(v.dots).toBe('○·●');
    expect(v.label).toBe('留意');
    expect(v.lights[1].on).toBeNull();
  });
});

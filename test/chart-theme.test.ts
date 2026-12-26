import { describe, expect, test } from '@jest/globals';

import {
  buildOption,
  buildWaterfall,
  formatUnit,
  MAX_SERIES,
  otherColor,
  pct,
  perShare,
  seriesColor,
  usd,
  usdShort,
} from '@/lib/chart-theme';

// ECharts 的配置类型很宽，测试里按普通对象读
type Loose = Record<string, any>;

describe('数字缩写', () => {
  test('金额', () => {
    expect(usd(96_200_000_000)).toBe('$96.2B');
    expect(usd(1_250_000_000_000)).toBe('$1.25T');
    expect(usd(850_000_000)).toBe('$850M'); // 一亿以上的百万不带小数
    expect(usd(98_400_000)).toBe('$98.4M');
    expect(usd(12_300)).toBe('$12.3K');
    expect(usd(999)).toBe('$999');
    expect(usd(0)).toBe('$0');
    expect(usd(-178_000_000)).toBe('−$178M'); // 负号是真正的减号，不是连字符
    expect(usd(null)).toBe('—');
  });

  test('金额进位到下一个单位，不出现 $1000K', () => {
    expect(usd(999.6)).toBe('$1.0K');
    expect(usd(999_949)).toBe('$999.9K');
    expect(usd(999_960)).toBe('$1.0M');
    expect(usd(999_499_999)).toBe('$999M');
    expect(usd(999_600_000)).toBe('$1.0B');
    expect(usd(999_960_000_000)).toBe('$1.00T');
    expect(usd(-999_960)).toBe('−$1.0M');
  });

  test('内部人买入合计：和后端 usd_short 一样', () => {
    expect(usdShort(999)).toBe('$999');
    expect(usdShort(25_100)).toBe('$25K'); // 以前是 $0.0M
    expect(usdShort(999_499)).toBe('$999K');
    expect(usdShort(999_500)).toBe('$1.0M');
    expect(usdShort(2_500_000)).toBe('$2.5M');
    expect(usdShort(999_499_999)).toBe('$999.5M');
    expect(usdShort(999_500_000)).toBe('$1.00B');
    expect(usdShort(1_250_000_000)).toBe('$1.25B');
    expect(usdShort(null)).toBe('—');
  });

  test('比率和每股', () => {
    expect(pct(0.7504)).toBe('75.0%');
    expect(pct(-0.031, 2)).toBe('-3.10%');
    expect(pct(null)).toBe('—');
    expect(perShare(7.914)).toBe('$7.91');
    expect(perShare(-0.5)).toBe('−$0.50');
    expect(perShare(undefined)).toBe('—');
  });

  test('按单位分派', () => {
    expect(formatUnit('usd', 1e9)).toBe('$1.0B');
    expect(formatUnit('pct', 0.5)).toBe('50.0%');
    expect(formatUnit('perShare', 1)).toBe('$1.00');
  });
});

describe('配色', () => {
  test('八个颜色按顺序取，超出的是灰色', () => {
    expect(MAX_SERIES).toBe(8);
    const light = Array.from({ length: MAX_SERIES }, (_, i) => seriesColor('light', i));
    expect(new Set(light).size).toBe(MAX_SERIES);
    expect(seriesColor('light', MAX_SERIES)).toBe(otherColor('light'));
    expect(seriesColor('dark', 99)).toBe(otherColor('dark'));
    expect(seriesColor('dark', 0)).not.toBe(seriesColor('light', 0)); // 深浅各一组
  });
});

describe('图表配置', () => {
  const labels = ["Mar '26", "Jun '26", "Sep '26"];

  test('并排柱：一条 y 轴，颜色按 slot，负数的圆角朝下', () => {
    const o = buildOption({
      mode: 'light',
      labels,
      unit: 'usd',
      kind: 'bar',
      series: [
        { name: '营收', data: [10e9, 12e9, 15e9], slot: 0 },
        { name: '净利润', data: [1e9, -2e9, null], slot: 1 },
      ],
    }) as Loose;
    expect(Array.isArray(o.yAxis)).toBe(false); // 永远只有一条 y 轴
    expect(o.yAxis.scale).toBe(false); // 金额从 0 起
    expect(o.xAxis.data).toEqual(labels);
    expect(o.series).toHaveLength(2);
    expect(o.series[0].itemStyle.color).toBe(seriesColor('light', 0));
    expect(o.series[1].itemStyle.color).toBe(seriesColor('light', 1));
    expect(o.series[0].stack).toBeUndefined();
    expect(o.series[1].data).toEqual([1e9, { value: -2e9, itemStyle: { borderRadius: [0, 0, 3, 3] } }, null]);
    expect(o.legend).toBeUndefined(); // 图例在卡片里，不在图里
  });

  test('堆叠柱：只有最上面一段带圆角，段之间是卡片底色的缝', () => {
    const o = buildOption({
      mode: 'dark',
      labels,
      unit: 'usd',
      kind: 'stack',
      series: [
        { name: '数据中心', data: [1, 2, 3], slot: 0 },
        { name: '游戏', data: [1, 1, 1], slot: 1 },
        { name: '其他', data: [1, 1, 1] }, // 没有 slot = 灰色
      ],
    }) as Loose;
    expect(o.series.map((s: Loose) => s.stack)).toEqual(['total', 'total', 'total']);
    expect(o.series.map((s: Loose) => s.itemStyle.borderRadius)).toEqual([0, 0, [3, 3, 0, 0]]);
    expect(o.series[2].itemStyle.color).toBe(otherColor('dark'));
    expect(o.series[0].itemStyle.borderWidth).toBe(1);
    expect(o.series[0].itemStyle.borderColor).toBe('#16181D');
  });

  test('折线：y 轴不从 0 起；点太多就不画圆点', () => {
    const few = buildOption({
      mode: 'light',
      labels,
      unit: 'pct',
      kind: 'line',
      series: [{ name: '毛利率', data: [0.7, 0.72, 0.75], slot: 0 }],
    }) as Loose;
    expect(few.yAxis.scale).toBe(true);
    expect(few.series[0].type).toBe('line');
    expect(few.series[0].showSymbol).toBe(true);
    expect(few.series[0].connectNulls).toBe(false);

    const many = buildOption({
      mode: 'light',
      labels: Array.from({ length: 13 }, (_, i) => `Q${i}`),
      unit: 'pct',
      kind: 'line',
      series: [{ name: '毛利率', data: Array(13).fill(0.7), slot: 0 }],
    }) as Loose;
    expect(many.series[0].showSymbol).toBe(false);
  });

  test('y 轴刻度：整条轴用同一个单位', () => {
    const tick = (unit: 'usd' | 'pct' | 'perShare', data: number[]) =>
      (buildOption({ mode: 'light', labels, unit, kind: 'bar', series: [{ name: 'x', data, slot: 0 }] }) as Loose).yAxis
        .axisLabel.formatter as (v: number) => string;
    const billions = tick('usd', [10e9, 120e9, 90e9]);
    expect(billions(0)).toBe('$0');
    expect(billions(30e9)).toBe('$30B');
    expect(billions(500e6)).toBe('$0.5B'); // 轴的最大值是 B，小数也用 B，不换成 M
    expect(billions(-30e9)).toBe('−$30B');
    expect(tick('usd', [3e6, 8e6])(4e6)).toBe('$4M');
    expect(tick('pct', [0.5])(0.25)).toBe('25%');
    expect(tick('perShare', [1.2])(2)).toBe('$2');
  });

  test('提示框：数值在前、系列名在后，空值不列', () => {
    const o = buildOption({
      mode: 'light',
      labels,
      unit: 'usd',
      kind: 'bar',
      series: [{ name: '营收', data: [1e9], slot: 0 }],
    }) as Loose;
    expect(o.tooltip.renderMode).toBe('richText'); // 手机上没有 DOM
    const text = o.tooltip.formatter([
      { marker: '●', value: 96.2e9, seriesName: '营收', axisValueLabel: "Sep '26" },
      { marker: '●', value: null, seriesName: '净利润', axisValueLabel: "Sep '26" },
    ]);
    expect(text).toBe("Sep '26\n●$96.2B  营收");
    expect(o.tooltip.formatter([{ marker: '●', value: null, seriesName: 'x' }])).toBe('');
  });
});

describe('利润瀑布', () => {
  /** 每根柱子实际占的区间 [左, 右]：垫底 + 柱长 */
  const spans = (o: Loose) =>
    (o.series[0].data as number[]).map((b, i) => [b, b + (o.series[1].data[i].value as number)]);

  test('赚钱的公司：减项从累计值往回走，小计从 0 画起', () => {
    const o = buildWaterfall('light', [
      { name: '营收', val: 100, total: true },
      { name: '营业成本', val: -40, total: false },
      { name: '研发', val: -20, total: false },
      { name: '营业利润', val: 40, total: true },
      { name: '营业外损益', val: 5, total: false },
      { name: '所得税', val: -9, total: false },
      { name: '净利润', val: 36, total: true },
    ]) as Loose;
    expect(spans(o)).toEqual([
      [0, 100],
      [60, 100],
      [40, 60],
      [0, 40],
      [40, 45],
      [36, 45],
      [0, 36],
    ]);
    const colors = o.series[1].data.map((d: Loose) => d.itemStyle.color);
    expect(colors[0]).toBe(seriesColor('light', 0)); // 小计
    expect(colors[1]).toBe(seriesColor('light', 1)); // 减项
    expect(colors[4]).toBe(seriesColor('light', 2)); // 增项
    expect(o.yAxis.data[0]).toBe('营收');
    expect(o.yAxis.inverse).toBe(true); // 横着画，营收在最上面
  });

  test('亏损的公司：减项可以穿过 0，负的小计朝左', () => {
    const o = buildWaterfall('light', [
      { name: '营收', val: 268, total: true },
      { name: '营业成本', val: -178, total: false },
      { name: '研发', val: -98, total: false },
      { name: '销售及管理', val: -70, total: false },
      { name: '营业利润', val: -78, total: true },
      { name: '净利润', val: -80, total: true },
    ]) as Loose;
    expect(spans(o)).toEqual([
      [0, 268],
      [90, 268],
      [-8, 90], // 从 90 减到 −8，穿过 0
      [-78, -8],
      [-78, 0],
      [-80, 0],
    ]);
    // 垫底是负数、柱子是正数：ECharts 默认不把异号的值叠在一起，柱子会从 0 画起（画错）。
    // 两个系列都要 stackStrategy 'all'
    expect(o.series.map((s: Loose) => s.stackStrategy)).toEqual(['all', 'all']);
    expect(o.series.map((s: Loose) => s.stack)).toEqual(['wf', 'wf']);
  });

  test('提示框写的是这一项自己的数，增减带符号', () => {
    const o = buildWaterfall('light', [
      { name: '营收', val: 268e6, total: true },
      { name: '营业成本', val: -178e6, total: false },
      { name: '营业外损益', val: 2e6, total: false },
    ]) as Loose;
    const tip = (i: number) =>
      o.tooltip.formatter([
        { seriesIndex: 0, dataIndex: i },
        { seriesIndex: 1, dataIndex: i },
      ]);
    expect(tip(0)).toBe('营收\n$268M');
    expect(tip(1)).toBe('营业成本\n−$178M');
    expect(tip(2)).toBe('营业外损益\n+$2.0M');
    expect(o.tooltip.formatter([{ seriesIndex: 0, dataIndex: 0 }])).toBe(''); // 只碰到垫底那一段
  });

  test('没有数据不报错', () => {
    const o = buildWaterfall('dark', []) as Loose;
    expect(o.series[0].data).toEqual([]);
    expect(o.xAxis.axisLabel.formatter(0)).toBe('$0');
  });
});

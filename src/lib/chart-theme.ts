/**
 * 图表的配色和通用配置。页面不直接写 ECharts 的样式，都从这里拿。
 *
 * 配色是一套按固定顺序排好的 8 个分类色，深浅两种模式各一组（同一批色相，分别为各自的
 * 底色调过明度）。顺序本身就是色盲安全的一部分 —— 相邻两色在色觉缺陷下仍能分开 ——
 * 所以系列只能按顺序取色，不能跳着用、不能循环；超过 8 个的并进「其他」（灰色）。
 * 已用脚本对着卡片底色（浅 #FFFFFF / 深 #16181D）验过。浅色模式下第 3、4、5 个颜色
 * 对底色的对比度不到 3:1，所以每张图都配了表格视图。
 */
import type { ChartOption } from '@/components/chart';

export type Mode = 'light' | 'dark';

const SERIES = {
  light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'],
} as const;

const INK = {
  light: { surface: '#FFFFFF', primary: '#0B0D12', secondary: '#60646C', muted: '#8B8F98', grid: '#E6E8EC', axis: '#C9CCD3', other: '#B4B8C0' },
  dark: { surface: '#16181D', primary: '#F3F4F6', secondary: '#A8ADB7', muted: '#7A808B', grid: '#262A32', axis: '#3A3F49', other: '#5B616C' },
} as const;

export function seriesColor(mode: Mode, slot: number): string {
  return SERIES[mode][slot] ?? INK[mode].other;
}

export function otherColor(mode: Mode): string {
  return INK[mode].other;
}

export const MAX_SERIES = SERIES.light.length;

// ---------------------------------------------------------------------------
// 数字
// ---------------------------------------------------------------------------

/**
 * 金额自动缩写：$96.2B / $850M / $12.3K。负数前面是减号。
 * 按四舍五入之后的数选单位：999,960 是 $1.0M，不是 $1000.0K。
 */
export function usd(v: number | null | undefined, digits = 1): string {
  if (v == null) return '—';
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  const n = a.toFixed(0);
  const k = (a / 1e3).toFixed(digits);
  const m = (a / 1e6).toFixed(a >= 1e8 ? 0 : digits);
  const b = (a / 1e9).toFixed(digits);
  if (Number(b) >= 1000) return `${sign}$${(a / 1e12).toFixed(2)}T`;
  if (Number(m) >= 1000) return `${sign}$${b}B`;
  if (Number(k) >= 1000) return `${sign}$${m}M`;
  if (Number(n) >= 1000) return `${sign}$${k}K`;
  return `${sign}$${n}`;
}

/**
 * 内部人买入合计：$25K / $2.5M / $1.25B。和后端 app/mobile/context.py 的 usd_short 同一套规则，
 * 推送、动态和卡片上的同一笔钱要写得一样；那边改了这里跟着改。
 */
export function usdShort(v: number | null | undefined): string {
  if (v == null) return '—';
  if (v >= 999_500_000) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 999_500) return `$${(v / 1e6).toFixed(1)}M`;
  return v >= 1000 ? `$${(v / 1e3).toFixed(0)}K` : `$${v.toFixed(0)}`;
}

/** 坐标轴刻度：整条轴用同一个单位，不带小数的尽量不带。 */
function usdTick(v: number, maxAbs: number): string {
  if (v === 0) return '$0';
  const sign = v < 0 ? '−' : '';
  const a = Math.abs(v);
  const [div, unit] = maxAbs >= 1e12 ? [1e12, 'T'] : maxAbs >= 1e9 ? [1e9, 'B'] : maxAbs >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
  const n = a / div;
  return `${sign}$${Number.isInteger(n) ? n : n.toFixed(1)}${unit}`;
}

export function pct(v: number | null | undefined, digits = 1): string {
  return v == null ? '—' : `${(v * 100).toFixed(digits)}%`;
}

export function perShare(v: number | null | undefined): string {
  if (v == null) return '—';
  return `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`;
}

export type Unit = 'usd' | 'pct' | 'perShare';

export function formatUnit(unit: Unit, v: number | null | undefined): string {
  return unit === 'usd' ? usd(v) : unit === 'pct' ? pct(v) : perShare(v);
}

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

/** 利润瀑布三种柱子的颜色：小计、减项、增项。按调色板的前三个顺序取。 */
export const WATERFALL_KINDS = [
  { key: 'total', label: '小计', slot: 0 },
  { key: 'minus', label: '减项', slot: 1 },
  { key: 'plus', label: '增项', slot: 2 },
] as const;

/**
 * 利润瀑布：从营收一路减到净利润。横着画 —— 「销售及管理」「其他(经营)」这些名字
 * 竖着画在手机上排不开。每根柱子由一段透明的垫底和一段有颜色的组成。
 */
export function buildWaterfall(mode: Mode, items: { name: string; val: number; total: boolean }[]): ChartOption {
  const ink = INK[mode];
  const base: number[] = [];
  const bars: { value: number; itemStyle: { color: string } }[] = [];
  let run = 0;
  for (const it of items) {
    if (it.total) {
      // 小计从 0 画起；亏损时小计是负的，柱子朝左
      base.push(Math.min(0, it.val));
      bars.push({ value: Math.abs(it.val), itemStyle: { color: seriesColor(mode, 0) } });
      run = it.val;
    } else {
      base.push(Math.min(run, run + it.val));
      bars.push({ value: Math.abs(it.val), itemStyle: { color: seriesColor(mode, it.val < 0 ? 1 : 2) } });
      run += it.val;
    }
  }
  const extent = Math.max(...items.map((it) => Math.abs(it.val)), 0);
  return {
    animation: false,
    textStyle: { color: ink.secondary },
    grid: { left: 4, right: 12, top: 4, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      axisPointer: { type: 'shadow', shadowStyle: { color: ink.grid, opacity: 0.5 } },
      backgroundColor: ink.surface,
      borderColor: ink.axis,
      borderWidth: 1,
      padding: [6, 10],
      textStyle: { color: ink.primary, fontSize: 12, lineHeight: 18 },
      formatter: (params: any) => {
        const p = (Array.isArray(params) ? params : [params]).find((x) => x.seriesIndex === 1);
        const it = p ? items[p.dataIndex] : null;
        if (!it) return '';
        const value = it.total ? usd(it.val) : `${it.val >= 0 ? '+' : '−'}${usd(Math.abs(it.val))}`;
        return `${it.name}\n${value}`;
      },
    },
    xAxis: {
      type: 'value',
      splitNumber: 3,
      axisLabel: { color: ink.muted, fontSize: 11, formatter: (v: number) => usdTick(v, extent) },
      splitLine: { lineStyle: { color: ink.grid, width: 1, type: 'solid' } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: items.map((it) => it.name),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: ink.axis } },
      axisLabel: { color: ink.secondary, fontSize: 12 },
    },
    // stackStrategy 'all'：ECharts 默认只把同号的值叠在一起，垫底是负数、柱子是正数时柱子会从 0 画起。
    // 亏损的公司（营业利润为负、或某个减项把累计值减到 0 以下）就靠这一项才画得对
    series: [
      { type: 'bar', stack: 'wf', stackStrategy: 'all', data: base, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, silent: true },
      { type: 'bar', stack: 'wf', stackStrategy: 'all', data: bars, barMaxWidth: 16, itemStyle: { borderRadius: 2 }, emphasis: { disabled: true } },
    ],
  };
}

export type Series = {
  name: string;
  data: (number | null)[];
  /** 调色板里的第几个；不给就是「其他」的灰色 */
  slot?: number;
};

type BuildArgs = {
  mode: Mode;
  labels: string[];
  series: Series[];
  unit: Unit;
  kind: 'bar' | 'stack' | 'line';
};

/**
 * 一张图的完整配置。三种形状：并排柱、堆叠柱、折线。永远只有一条 y 轴 ——
 * 量纲不同的两组数（金额和比率）分成两张图，不放在一起。
 */
export function buildOption({ mode, labels, series, unit, kind }: BuildArgs): ChartOption {
  const ink = INK[mode];
  const all = series.flatMap((s) => s.data).filter((v): v is number => v != null);
  const maxAbs = all.length ? Math.max(...all.map(Math.abs)) : 0;
  const color = (s: Series) => (s.slot == null ? ink.other : seriesColor(mode, s.slot));

  return {
    animation: false,
    textStyle: { color: ink.secondary },
    grid: { left: 4, right: 8, top: 12, bottom: 4, containLabel: true },
    // 不用 ECharts 自带的图例：卡片里「最新一期」那一行已经是图例（色块 + 名字 + 数），再画一份是重复
    tooltip: {
      trigger: 'axis',
      // 手机上没有 DOM，提示框必须画在图里
      renderMode: 'richText',
      confine: true,
      axisPointer: { type: kind === 'line' ? 'line' : 'shadow', lineStyle: { color: ink.axis }, shadowStyle: { color: ink.grid, opacity: 0.5 } },
      backgroundColor: ink.surface,
      borderColor: ink.axis,
      borderWidth: 1,
      padding: [6, 10],
      textStyle: { color: ink.primary, fontSize: 12, lineHeight: 18 },
      // 数值在前、系列名在后：看提示框的人已经知道是哪个系列，要的是数
      formatter: (params: any) => {
        const rows = (Array.isArray(params) ? params : [params]).filter((p) => p.value != null);
        if (!rows.length) return '';
        const lines = rows.map((p) => `${p.marker}${formatUnit(unit, p.value)}  ${p.seriesName}`);
        return [rows[0].axisValueLabel ?? rows[0].name, ...lines].join('\n');
      },
    },
    xAxis: {
      type: 'category',
      data: labels,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: ink.axis } },
      axisLabel: { color: ink.muted, fontSize: 11, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      splitNumber: 3,
      // 比率不从 0 起：毛利率 70–75% 的变化在 0–100% 的轴上是一条平线。金额必须从 0 起
      scale: kind === 'line',
      axisLabel: {
        color: ink.muted,
        fontSize: 11,
        formatter: (v: number) =>
          unit === 'usd' ? usdTick(v, maxAbs) : unit === 'pct' ? `${Math.round(v * 100)}%` : `$${v}`,
      },
      splitLine: { lineStyle: { color: ink.grid, width: 1, type: 'solid' } },
    },
    series: series.map((s, i) =>
      kind === 'line'
        ? {
            name: s.name,
            type: 'line',
            data: s.data,
            connectNulls: false,
            symbol: 'circle',
            symbolSize: 6,
            showSymbol: labels.length <= 12,
            lineStyle: { width: 2, color: color(s) },
            // 圆点外面一圈卡片底色：和别的线交叉时还看得清
            itemStyle: { color: color(s), borderColor: ink.surface, borderWidth: 1.5 },
            emphasis: { disabled: true },
          }
        : {
            name: s.name,
            type: 'bar',
            stack: kind === 'stack' ? 'total' : undefined,
            barMaxWidth: 24,
            barGap: '12%',
            // 柱子朝数据那头是圆角、贴基线那头是直角；堆叠时只有最上面一段带圆角。
            // 负数的柱子朝下长，圆角也跟着换到下面
            data: s.data.map((v) =>
              v != null && v < 0 && kind !== 'stack'
                ? { value: v, itemStyle: { borderRadius: [0, 0, 3, 3] } }
                : v,
            ),
            itemStyle: {
              color: color(s),
              borderRadius: kind === 'stack' ? (i === series.length - 1 ? [3, 3, 0, 0] : 0) : [3, 3, 0, 0],
              // 堆叠的段之间留一道卡片底色的缝，靠缝分开，不靠描边
              ...(kind === 'stack' ? { borderColor: ink.surface, borderWidth: 1 } : {}),
            },
            emphasis: { disabled: true },
          },
    ),
  };
}

// ---------------------------------------------------------------------------
// 价格走势
// ---------------------------------------------------------------------------

export type PriceChartData = {
  dates: string[];
  close: number[];
  sma20: (number | null)[];
  sma200: (number | null)[];
};

/** 价值区离走势多远以内，才把纵轴撑开把它画进来；再远就只在下面写一句「在图外」 */
const ZONE_REACH = 0.35;

/** 走势图的三条线：顺序就是调色板顺序，卡片下面的图例也按这个取色 */
export const PRICE_LINES = [
  { key: 'close', label: '收盘', slot: 0 },
  { key: 'sma20', label: '20 日线', slot: 1 },
  { key: 'sma200', label: '200 日线', slot: 2 },
] as const;

/**
 * 纵轴范围：三条线的最高最低，价值区离得不远时也包进来。
 * zoneShown = false 表示价值区离得太远，没画。
 */
export function priceExtent(
  data: PriceChartData,
  zone: { lo: number; hi: number } | null,
): { min: number; max: number; step: number; zoneShown: boolean } {
  const all = [...data.close, ...data.sma20, ...data.sma200].filter((v): v is number => v != null);
  let min = Math.min(...all);
  let max = Math.max(...all);
  let zoneShown = false;
  if (zone && all.length) {
    const near = zone.hi >= min * (1 - ZONE_REACH) && zone.lo <= max * (1 + ZONE_REACH);
    if (near) {
      min = Math.min(min, zone.lo);
      max = Math.max(max, zone.hi);
      zoneShown = true;
    }
  }
  // 刻度取整：步长是 1 / 2 / 2.5 / 5 × 10^k，上下沿对齐到步长，大约 4 格
  const step = niceStep((max - min || max * 0.1 || 1) / 4);
  return {
    min: Math.max(0, Math.floor(min / step) * step),
    max: Math.ceil(max / step) * step,
    step,
    zoneShown,
  };
}

export function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** 区间涨跌、最高、最低（按收盘）。 */
export function priceSummary(close: number[]): { changePct: number; high: number; low: number } | null {
  if (close.length < 2) return null;
  return {
    changePct: (close[close.length - 1] / close[0] - 1) * 100,
    high: Math.max(...close),
    low: Math.min(...close),
  };
}

const ZONE_ID = 'zone-';

/**
 * 价值区横带：两条看不见的线叠起来（下沿 + 区间高度），只给上面那条填色。
 * 用普通折线的面积画，不用 markArea：不用再注册一个组件，测试里也能直接看到数据。
 */
function zoneBand(zone: { lo: number; hi: number }, n: number, color: string) {
  const flat = (v: number) => Array.from({ length: n }, () => v);
  // symbol 'none'：点按时这两条线上也不冒圆点
  const hidden = { symbol: 'none', silent: true, lineStyle: { width: 0 }, emphasis: { disabled: true } };
  return [
    { ...hidden, id: `${ZONE_ID}lo`, name: '价值区', type: 'line', stack: ZONE_ID, data: flat(zone.lo) },
    {
      ...hidden,
      id: `${ZONE_ID}band`,
      name: '价值区',
      type: 'line',
      stack: ZONE_ID,
      data: flat(zone.hi - zone.lo),
      areaStyle: { color: withAlpha(color, 0.18), origin: 'start' },
    },
  ];
}

/** '#eda100' + 0.18 -> 'rgba(237,161,0,0.18)' */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** 刻度按步长定小数位：整数步长不带小数 */
/** 纵轴刻度：小数位跟着步长走（2.5 → 1 位，0.25 → 2 位），标签和网格线对得上。 */
export function priceTick(v: number, step: number): string {
  const frac = String(Number(step.toPrecision(6))).split('.')[1] ?? '';
  return v.toFixed(Math.min(frac.length, 6));
}

/** 横轴标签：一年以内写月-日，五年写年-月。 */
function dateTick(d: string, long: boolean): string {
  return long ? d.slice(0, 7) : d.slice(5, 10);
}

export function buildPriceChart(
  mode: Mode,
  data: PriceChartData,
  zone: { lo: number; hi: number } | null,
  long: boolean,
): ChartOption {
  const ink = INK[mode];
  const { min, max, step, zoneShown } = priceExtent(data, zone);
  const zoneColor = seriesColor(mode, 3);
  const line = (key: 'close' | 'sma20' | 'sma200', slot: number, name: string, width: number) => ({
    name,
    type: 'line',
    data: data[key],
    connectNulls: false,
    showSymbol: false,
    lineStyle: { width, color: seriesColor(mode, slot), type: key === 'close' ? 'solid' : 'dashed' },
    itemStyle: { color: seriesColor(mode, slot) },
    emphasis: { disabled: true },
  });
  return {
    animation: false,
    textStyle: { color: ink.secondary },
    grid: { left: 4, right: 8, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      confine: true,
      axisPointer: { type: 'line', lineStyle: { color: ink.axis } },
      backgroundColor: ink.surface,
      borderColor: ink.axis,
      borderWidth: 1,
      padding: [6, 10],
      textStyle: { color: ink.primary, fontSize: 12, lineHeight: 18 },
      formatter: (params: any) => {
        const rows = (Array.isArray(params) ? params : [params]).filter(
          (p) => p.value != null && !String(p.seriesId).startsWith(ZONE_ID),
        );
        if (!rows.length) return '';
        const lines = rows.map((p) => `${p.marker}${Number(p.value).toFixed(2)}  ${p.seriesName}`);
        return [rows[0].axisValueLabel ?? rows[0].name, ...lines].join('\n');
      },
    },
    xAxis: {
      type: 'category',
      data: data.dates,
      boundaryGap: false,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: ink.axis } },
      axisLabel: { color: ink.muted, fontSize: 11, hideOverlap: true, formatter: (d: string) => dateTick(d, long) },
    },
    yAxis: {
      type: 'value',
      min,
      max,
      interval: step,
      position: 'right',
      axisLabel: { color: ink.muted, fontSize: 11, formatter: (v: number) => priceTick(v, step) },
      splitLine: { lineStyle: { color: ink.grid, width: 1, type: 'solid' } },
    },
    series: [
      ...(zoneShown && zone ? zoneBand(zone, data.dates.length, zoneColor) : []),
      line('sma200', 2, '200 日线', 1.5),
      line('sma20', 1, '20 日线', 1.5),
      line('close', 0, '收盘', 2),
    ],
  };
}

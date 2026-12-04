/**
 * 个股页的价格走势卡片：区间切换（3 月 / 6 月 / 1 年 / 5 年）、收盘价 + 20 / 200 日线、
 * 价值区横带。图下面一行文字写区间涨跌、最高最低，不靠点图也读得到。
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Chart } from '@/components/chart';
import { Card, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import type { ChartRange, Zone } from '@/lib/api';
import { buildPriceChart, PRICE_LINES, priceExtent, priceSummary, seriesColor, type Mode } from '@/lib/chart-theme';
import { changeColor, price, signedPct, zoneRange } from '@/lib/format';
import { usePriceChart } from '@/lib/queries';

const RANGES: { key: ChartRange; label: string }[] = [
  { key: '3M', label: '3 月' },
  { key: '6M', label: '6 月' },
  { key: '1Y', label: '1 年' },
  { key: '5Y', label: '5 年' },
];

const HEIGHT = 220;

export function PriceChartCard({ ticker, zone }: { ticker: string; zone: Zone | null }) {
  const theme = useTheme();
  const mode: Mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [range, setRange] = useState<ChartRange>('1Y');
  const { data, error, isPending, isPlaceholderData } = usePriceChart(ticker, range);
  // 摘要按手上这份数据的区间写：切区间时占位的还是上一份
  const shownRange = data?.range ?? range;
  const label = RANGES.find((r) => r.key === shownRange)?.label ?? shownRange;

  const summary = data ? priceSummary(data.close) : null;
  const zoneShown = data ? priceExtent(data, zone).zoneShown : false;

  return (
    <Card>
      <View style={styles.header}>
        <T variant="small" color="textSecondary">
          走势
        </T>
        <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
          {RANGES.map((r) => {
            const on = r.key === range;
            return (
              <Pressable
                key={r.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`走势 ${r.label}`}
                onPress={() => setRange(r.key)}
                hitSlop={4}
                style={[styles.segmentItem, on && { backgroundColor: theme.background }]}>
                <T variant="caption" color={on ? 'text' : 'textMuted'}>
                  {r.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>

      {isPending ? (
        <View style={[styles.placeholder, { height: HEIGHT }]}>
          <T color="textMuted">正在取价格历史…</T>
        </View>
      ) : !data ? (
        <View style={[styles.placeholder, { height: HEIGHT }]}>
          <T color="textSecondary">{error?.message ?? '取不到价格历史'}</T>
        </View>
      ) : (
        <View style={isPlaceholderData ? styles.stale : undefined}>
          <Chart option={buildPriceChart(mode, data, zone, range === '5Y')} height={HEIGHT} />
        </View>
      )}

      {summary ? (
        <T variant="small" color="textSecondary">
          {label}{' '}
          <T variant="small" color={changeColor(summary.changePct)}>
            {signedPct(summary.changePct)}
          </T>
          {` · 最高 ${price(summary.high)} · 最低 ${price(summary.low)}`}
        </T>
      ) : null}

      <View style={styles.legend}>
        {PRICE_LINES.map((l) => (
          <View key={l.key} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: seriesColor(mode, l.slot) }]} />
            <T variant="caption" color="textMuted">
              {l.label}
            </T>
          </View>
        ))}
        {zone && data ? (
          <View style={styles.legendItem}>
            <View style={[styles.band, { backgroundColor: seriesColor(mode, 3) }]} />
            <T variant="caption" color="textMuted">
              {zoneShown ? `价值区 ${zoneRange(zone)}` : `价值区 ${zoneRange(zone)} 在图外`}
            </T>
          </View>
        ) : null}
      </View>
      <T variant="caption" color="textMuted">
        日线收盘价（按拆股调整），当天那根盘中会变，最多晚半小时。
      </T>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  segment: { flexDirection: 'row', borderRadius: 999, padding: 2 },
  segmentItem: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  stale: { opacity: 0.5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, rowGap: Spacing.one },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 3, borderRadius: 2 },
  band: { width: 12, height: 10, borderRadius: 2, opacity: 0.35 },
});

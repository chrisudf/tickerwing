import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { ChartCard } from '@/components/chart-card';
import { Card, Placeholder, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { prettyName } from '@/lib/format';
import { useTheme } from '@/hooks/use-theme';
import { Chart } from '@/components/chart';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { Concentration, Financials, Freq, SegmentAxis } from '@/lib/api';
import {
  buildWaterfall,
  MAX_SERIES,
  perShare,
  seriesColor,
  usd,
  WATERFALL_KINDS,
  type Mode,
  type Series,
} from '@/lib/chart-theme';
import { useFinancials, useSegments } from '@/lib/queries';

export default function FinancialsScreen() {
  const { symbol } = useLocalSearchParams<{ symbol: string }>();
  const ticker = (symbol ?? '').toUpperCase();
  const theme = useTheme();
  const [freq, setFreq] = useState<Freq>('quarterly');
  const { data, error, isPending, isFetching, isPlaceholderData, refetch } = useFinancials(ticker, freq);
  // 要的是季度、拿到的是年度：服务器说这家只有年度
  const annualOnly = freq === 'quarterly' && !isPlaceholderData && data?.freq === 'annual';

  return (
    <>
      <Stack.Screen options={{ title: `${ticker} 财务` }} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={isFetching && !isPending} onRefresh={() => void refetch()} tintColor={theme.textSecondary} />
        }>
        {/* 一排筛选，管下面所有的图。只有年度数据的公司，实际拿到的是年度，按钮跟着实际的走 */}
        <FreqToggle value={annualOnly ? 'annual' : freq} onChange={setFreq} disabled={annualOnly} />
        {annualOnly ? (
          <T variant="small" color="textMuted">
            这家公司在 SEC 只有年度数据（外国发行人，季报不带结构化数据）。
          </T>
        ) : null}

        {isPending ? (
          <Placeholder loading message="正在从 SEC 取数…" />
        ) : !data ? (
          <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />
        ) : (
          // 换季度 / 年度时先留着上一份，压暗一点表示在换，不跳版
          <View style={[styles.stack, isPlaceholderData ? styles.dim : null]}>
            {error ? <T color="down">没取到新数据：{error.message}</T> : null}
            <Tiles data={data} annualOnly={annualOnly} />
            <Charts data={data} />
            <WaterfallCard data={data} />
            <SegmentsCard ticker={ticker} freq={data.freq} />
            {data.notes.map((n) => (
              <T key={n} variant="small" color="textMuted">
                {n}
              </T>
            ))}
            <T variant="small" color="textMuted">
              数据来自 SEC 的 XBRL 申报，GAAP 口径，没有调整。
            </T>
          </View>
        )}
      </ScrollView>
    </>
  );
}

function FreqToggle({ value, onChange, disabled }: { value: Freq; onChange: (f: Freq) => void; disabled?: boolean }) {
  const theme = useTheme();
  const options: { key: Freq; label: string }[] = [
    { key: 'quarterly', label: '季度' },
    { key: 'annual', label: '年度' },
  ];
  return (
    <View style={[styles.toggle, { backgroundColor: theme.backgroundElement }]}>
      {options.map((o) => {
        const selected = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: !!disabled }}
            accessibilityLabel={`按${o.label}看`}
            disabled={disabled}
            onPress={() => onChange(o.key)}
            style={[
              styles.toggleItem,
              selected ? { backgroundColor: theme.card } : null,
              disabled && !selected ? styles.dim : null,
            ]}>
            <T variant="small" color={selected ? 'text' : 'textSecondary'}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 近四个季度合计的四个数（只有年度数据的公司是最近一个财年）。不是图：一个数就是一个数。 */
function Tiles({ data, annualOnly }: { data: Financials; annualOnly: boolean }) {
  const tiles = [
    { label: '营收', value: usd(data.ttm.revenue) },
    { label: '净利润', value: usd(data.ttm.net_income) },
    { label: '自由现金流', value: data.bank_format ? '不适用' : usd(data.ttm.fcf) },
    { label: '稀释 EPS', value: perShare(data.ttm.eps_diluted) },
  ];
  return (
    <Card>
      <T variant="small" color="textSecondary">
        {prettyName(data.name) || data.ticker} · {annualOnly ? '最近一个财年' : '近四个季度'}
      </T>
      <View style={styles.tiles}>
        {tiles.map((t) => (
          <View key={t.label} style={styles.tile}>
            <T variant="caption" color="textMuted">
              {t.label}
            </T>
            <T variant="heading">{t.value}</T>
          </View>
        ))}
      </View>
    </Card>
  );
}

function sum(a: (number | null)[], b: (number | null)[]): (number | null)[] {
  return a.map((v, i) => (v == null && b[i] == null ? null : (v ?? 0) + (b[i] ?? 0)));
}

function Charts({ data }: { data: Financials }) {
  const labels = data.periods.map((p) => p.label);
  const { income, cashflow, balance } = data;
  return (
    <>
      <ChartCard
        title="营收和净利润"
        kind="bar"
        unit="usd"
        labels={labels}
        series={[
          { name: '营收', data: income.revenue, slot: 0 },
          { name: '净利润', data: income.net_income, slot: 1 },
        ]}
      />
      <ChartCard
        title="利润率"
        kind="line"
        unit="pct"
        labels={labels}
        series={[
          { name: '毛利率', data: income.margins.gross, slot: 0 },
          { name: '营业利润率', data: income.margins.operating, slot: 1 },
          { name: '净利率', data: income.margins.net, slot: 2 },
        ]}
        note="都以总营收为分母。纵轴贴着数据的范围画，不一定从 0 起。"
      />
      <ChartCard
        title="稀释每股收益"
        kind="bar"
        unit="perShare"
        labels={labels}
        series={[{ name: '稀释 EPS', data: income.eps_diluted, slot: 0 }]}
        note={data.adr_ratio ? `按普通股算；1 份 ADR = ${data.adr_ratio} 股普通股。` : undefined}
      />
      <ChartCard
        title="现金流"
        kind="bar"
        unit="usd"
        labels={labels}
        series={[
          { name: '经营现金流', data: cashflow.ocf, slot: 0 },
          ...(cashflow.fcf ? [{ name: '自由现金流', data: cashflow.fcf, slot: 1 }] : []),
        ]}
        note={cashflow.fcf ? '自由现金流 = 经营现金流 − 资本开支。' : undefined}
      />
      <ChartCard
        title="回购和分红"
        kind="stack"
        unit="usd"
        labels={labels}
        series={[
          { name: '回购', data: cashflow.buyback, slot: 0 },
          { name: '分红', data: cashflow.dividends, slot: 1 },
        ]}
      />
      <ChartCard
        title="现金和债务"
        kind="bar"
        unit="usd"
        labels={labels}
        series={[
          { name: '现金和有价证券', data: sum(balance.cash, balance.securities), slot: 0 },
          { name: '总债务', data: balance.total_debt, slot: 1 },
        ]}
        note="各期期末的余额。"
      />
    </>
  );
}

/** 利润瀑布：某一期从营收一路减到净利润。默认最新一期，左右箭头换期。 */
function WaterfallCard({ data }: { data: Financials }) {
  const theme = useTheme();
  const mode: Mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const last = data.periods.length - 1;
  // 记的是「离最新一期往前几期」：切季度 / 年度后期数变了也不会越界
  const [back, setBack] = useState(0);
  const i = Math.max(0, last - back);
  const items = data.waterfall[i];
  if (last < 0) return null;

  const step = (label: string, text: string, to: number) => {
    const disabled = to < 0 || to > last;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setBack(to)}
        hitSlop={8}
        style={[styles.stepButton, { backgroundColor: theme.backgroundElement, opacity: disabled ? 0.35 : 1 }]}>
        <T color="textSecondary">{text}</T>
      </Pressable>
    );
  };

  return (
    <Card>
      <View style={styles.cardHeader}>
        <T variant="small" color="textSecondary">
          利润瀑布
        </T>
        <View style={styles.stepper}>
          {step('上一期', '‹', back + 1)}
          <T variant="small">{data.periods[i].label}</T>
          {step('下一期', '›', back - 1)}
        </View>
      </View>
      {items ? (
        <>
          <View style={styles.legend}>
            {WATERFALL_KINDS.map((k) => (
              <View key={k.key} style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: seriesColor(mode, k.slot) }]} />
                <T variant="small" color="textSecondary">
                  {k.label}
                </T>
              </View>
            ))}
          </View>
          <Chart option={buildWaterfall(mode, items)} height={items.length * 30 + 28} />
          {/* 每一项的数都写出来：图上的提示框只是补充 */}
          <View>
            {items.map((it) => (
              <View key={it.name} style={[styles.wfRow, { borderColor: theme.border }]}>
                <T variant={it.total ? 'bodyBold' : 'small'} color={it.total ? 'text' : 'textSecondary'}>
                  {it.name}
                </T>
                <T variant={it.total ? 'number' : 'small'} style={styles.tabular}>
                  {it.total ? usd(it.val) : `${it.val >= 0 ? '+' : '−'}${usd(Math.abs(it.val))}`}
                </T>
              </View>
            ))}
          </View>
        </>
      ) : (
        <T color="textSecondary">这一期的损益科目不全，画不了。</T>
      )}
      <T variant="small" color="textMuted">
        「其他」各项是把账对平的差额，不是申报里的科目。
      </T>
    </Card>
  );
}

function ConcentrationCard({ conc }: { conc: Concentration }) {
  const theme = useTheme();
  if (!conc.latest.length) return null;
  return (
    <Card>
      <T variant="small" color="textSecondary">
        客户和供应商集中度
      </T>
      <View>
        {conc.latest.map((r, idx) => (
          <View key={`${r.party}-${r.benchmark}-${r.end}-${idx}`} style={[styles.wfRow, { borderColor: theme.border }]}>
            <View style={styles.flex}>
              <T numberOfLines={1}>{r.party}</T>
              <T variant="small" color="textMuted">
                {r.type} · 占{r.benchmark} · 截至 {r.end}
                {r.annual ? '（全年）' : ''}
              </T>
            </View>
            <T variant="number">
              {r.pct_lo != null ? `${r.pct_lo.toFixed(0)}–` : ''}
              {r.pct.toFixed(0)}%
            </T>
          </View>
        ))}
      </View>
      <T variant="small" color="textMuted">
        占比的含义看「占什么」：占应收账款不等于占营收。这里是申报里披露过的全部，不随上面的季度 / 年度变。
      </T>
    </Card>
  );
}

const AXIS_ORDER: SegmentAxis['key'][] = ['segment', 'product', 'geo'];

function SegmentsCard({ ticker, freq }: { ticker: string; freq: Freq }) {
  const { data, error, isPending, refetch } = useSegments(ticker, freq);
  const [picked, setPicked] = useState<SegmentAxis['key'] | null>(null);
  const theme = useTheme();

  if (isPending) {
    return (
      <Card>
        <T variant="small" color="textSecondary">
          分部营收
        </T>
        <T color="textSecondary">正在逐份解析申报，第一次要 10–60 秒…</T>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card>
        <T variant="small" color="textSecondary">
          分部营收
        </T>
        <T color="textSecondary">{error?.message ?? '读取失败'}</T>
        <Pressable accessibilityRole="button" onPress={() => void refetch()}>
          <T color="accent">重试</T>
        </Pressable>
      </Card>
    );
  }
  const axes = [...data.axes].sort((a, b) => AXIS_ORDER.indexOf(a.key) - AXIS_ORDER.indexOf(b.key));
  // 有的公司只披露集中度、没有分部营收
  if (!axes.length) return data.concentration ? <ConcentrationCard conc={data.concentration} /> : null;
  const axis = axes.find((a) => a.key === picked) ?? axes[0];

  // 颜色跟着成员走（服务器按总额排好序、顺序固定），超出调色板的并进「其他」
  const named = axis.members.slice(0, MAX_SERIES);
  const overflow = axis.series.slice(MAX_SERIES);
  const other = overflow.reduce<(number | null)[] | null>(
    (acc, col) => (acc ? sum(acc, col) : col),
    axis.other,
  );
  const series: Series[] = [
    ...named.map((m, i) => ({ name: m.label, data: axis.series[i], slot: i })),
    ...(other ? [{ name: '其他', data: other }] : []),
  ];

  return (
    <View style={styles.stack}>
      {axes.length > 1 ? (
        <View style={[styles.toggle, { backgroundColor: theme.backgroundElement }]}>
          {axes.map((a) => {
            const selected = a.key === axis.key;
            return (
              <Pressable
                key={a.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`分部营收：${a.label}`}
                onPress={() => setPicked(a.key)}
                style={[styles.toggleItem, selected ? { backgroundColor: theme.card } : null]}>
                <T variant="small" color={selected ? 'text' : 'textSecondary'}>
                  {a.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <ChartCard
        title={`分部营收 · ${axis.label}`}
        kind="stack"
        unit="usd"
        height={240}
        labels={axis.periods.map((p) => p.label)}
        series={series}
        note={data.warning ?? undefined}
      />
      {data.concentration ? <ConcentrationCard conc={data.concentration} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  stack: { gap: Spacing.three },
  dim: { opacity: 0.5 },
  toggle: { flexDirection: 'row', alignSelf: 'flex-start', borderRadius: Radius.pill, padding: 3 },
  toggleItem: { paddingVertical: 6, paddingHorizontal: Spacing.three, borderRadius: Radius.pill },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  legend: { flexDirection: 'row', gap: Spacing.three },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  wfRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabular: { fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.two },
  tile: { width: '50%', gap: 2 },
});

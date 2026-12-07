import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Card, Placeholder, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import type { Insider, InsiderKind, InsiderRow } from '@/lib/api';
import { usd } from '@/lib/chart-theme';
import { useInsider } from '@/lib/queries';

type Filter = 'all' | 'buy' | 'sell' | 'other';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'buy', label: '买入' },
  { key: 'sell', label: '卖出' },
  { key: 'other', label: '其他' },
];

const BUY: InsiderKind[] = ['buy', 'private'];
const SELL: InsiderKind[] = ['sell', 'sell_plan'];

function matches(kind: InsiderKind, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'buy') return BUY.includes(kind);
  if (filter === 'sell') return SELL.includes(kind);
  return !BUY.includes(kind) && !SELL.includes(kind);
}

/** 只有公开市场买入和自主卖出带颜色；按计划卖出、扣税、授予这些是例行的，不强调 */
function kindColor(kind: InsiderKind): ThemeColor {
  if (kind === 'buy') return 'up';
  if (kind === 'sell') return 'down';
  return 'textMuted';
}

export default function InsiderScreen() {
  const { symbol } = useLocalSearchParams<{ symbol: string }>();
  const ticker = (symbol ?? '').toUpperCase();
  const theme = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const { data, error, isPending, refetch } = useInsider(ticker);
  const pull = usePullRefresh(refetch);

  return (
    <>
      <Stack.Screen options={{ title: `${ticker} 内部人交易` }} />
      {isPending ? (
        <Placeholder loading message="正在逐份读 Form 4，第一次要 10–60 秒…" />
      ) : !data ? (
        <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />
      ) : (
        <FlatList
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.content}
          data={data.rows.filter((r) => matches(r.kind, filter))}
          keyExtractor={(r, i) => `${r.url}-${i}`}
          renderItem={({ item }) => <Row row={item} />}
          ListHeaderComponent={<Header data={data} filter={filter} onFilter={setFilter} />}
          ListEmptyComponent={<T color="textSecondary">这一类没有交易。</T>}
          refreshControl={
            <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={theme.textSecondary} />
          }
        />
      )}
    </>
  );
}

function Header({ data, filter, onFilter }: { data: Insider; filter: Filter; onFilter: (f: Filter) => void }) {
  const theme = useTheme();
  const s = data.summary;
  const tile = (label: string, b: { n: number; people: number; value: number }, note?: string) => (
    <View style={styles.tile}>
      <T variant="caption" color="textMuted">
        {label}
      </T>
      <T variant="heading">{b.n ? usd(b.value) : '无'}</T>
      {b.n ? (
        <T variant="small" color="textSecondary">
          {b.people} 人 {b.n} 笔{note ?? ''}
        </T>
      ) : null}
    </View>
  );
  return (
    <View style={styles.header}>
      <Card>
        <T variant="small" color="textSecondary">
          {data.name || data.ticker} · {data.since} 以来（SEC Form 4）
        </T>
        <View style={styles.tiles}>
          {tile('公开市场买入', s.buy, s.buy.cluster ? '，多人相近时间' : '')}
          {tile('自主卖出', s.sell)}
          {tile('10b5-1 计划卖出', s.sell_plan)}
          {tile('私募 / 认购', s.private)}
        </View>
        <T variant="small" color="textMuted">
          另有 {s.other_n} 笔扣税、行权、授予、赠与、员工购股，不算主动买卖。
        </T>
        {data.warning ? <T color="warn">{data.warning}</T> : null}
      </Card>
      <View style={[styles.toggle, { backgroundColor: theme.backgroundElement }]}>
        {FILTERS.map((f) => {
          const selected = f.key === filter;
          return (
            <Pressable
              key={f.key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`只看${f.label}`}
              onPress={() => onFilter(f.key)}
              style={[styles.toggleItem, selected ? { backgroundColor: theme.card } : null]}>
              <T variant="small" color={selected ? 'text' : 'textSecondary'}>
                {f.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Row({ row }: { row: InsiderRow }) {
  const theme = useTheme();
  // 只开 SEC 的 https 链接
  const open = () => {
    if (row.url?.startsWith('https://www.sec.gov/')) Linking.openURL(row.url);
  };
  const detail =
    row.shares != null && row.price != null
      ? `${Math.round(row.shares).toLocaleString('en-US')} 股 @ $${row.price.toFixed(2)}`
      : row.shares != null
        ? `${Math.round(row.shares).toLocaleString('en-US')} 股`
        : '';
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${row.date} ${row.owner} ${row.kind_label}，打开申报`} onPress={open}>
      {({ pressed }) => (
        <Card style={[styles.row, pressed ? { backgroundColor: theme.backgroundElement } : null]}>
          <View style={[styles.dot, { backgroundColor: theme[kindColor(row.kind)] }]} />
          <View style={styles.flex}>
            <View style={styles.rowTop}>
              <T variant="bodyBold" numberOfLines={1} style={styles.flex}>
                {row.kind_label}
              </T>
              <T variant="number">{row.value != null ? usd(row.value) : '—'}</T>
            </View>
            <T variant="small" color="textSecondary" numberOfLines={1}>
              {row.owner}
              {row.role ? ` · ${row.role}` : ''}
            </T>
            <T variant="small" color="textMuted">
              {row.date}
              {detail ? ` · ${detail}` : ''}
              {row.indirect ? ' · 间接持有' : ''}
            </T>
          </View>
        </Card>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { gap: Spacing.three, marginBottom: Spacing.two },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  tile: { width: '50%', gap: 2 },
  toggle: { flexDirection: 'row', alignSelf: 'flex-start', borderRadius: Radius.pill, padding: 3 },
  toggleItem: { paddingVertical: 6, paddingHorizontal: Spacing.three, borderRadius: Radius.pill },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  flex: { flex: 1 },
});

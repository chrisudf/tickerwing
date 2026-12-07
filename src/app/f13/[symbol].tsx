import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { F13Asof, F13Bar } from '@/components/f13-card';
import { Card, Placeholder, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { F13, F13Action } from '@/lib/api';
import {
  actionColor,
  actionLabel,
  coverageText,
  earlyNote,
  earlyTitle,
  hasEarly,
  matchesFilter,
  weightText,
  type F13Filter,
} from '@/lib/f13';
import { useF13 } from '@/lib/queries';

const FILTERS: { key: F13Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'open', label: '建 / 清' },
  { key: 'add', label: '加' },
  { key: 'reduce', label: '减' },
];

export default function F13Screen() {
  const { symbol } = useLocalSearchParams<{ symbol: string }>();
  const ticker = (symbol ?? '').toUpperCase();
  const theme = useTheme();
  const [filter, setFilter] = useState<F13Filter>('all');
  const [showMinor, setShowMinor] = useState(false);
  const { data, error, isPending, isRefetching, refetch } = useF13(ticker);

  const early = data && hasEarly(data) ? data.early : null;
  // 抢先看那一页换成已交下一季那几家的动作；申报期过了（early 没了）自动回到全部
  const mode: F13Filter = filter === 'early' && !early ? 'all' : filter;
  const source = mode === 'early' && early ? early.actions : (data?.actions ?? []);
  const shown = source.filter((a) => matchesFilter(a, mode));
  // 小变动（加减不到 5%，或仓位不到组合 0.1%）和没动的折叠在最后：照样能看，但不和真正的动作混在一起
  const main = shown.filter((a) => !a.minor && a.action !== 'hold');
  const quiet = shown.filter((a) => a.minor || a.action === 'hold');

  return (
    <>
      <Stack.Screen options={{ title: `${ticker} 13F 动向` }} />
      {isPending ? (
        <Placeholder loading />
      ) : !data ? (
        <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />
      ) : (
        <FlatList
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.content}
          data={showMinor ? [...main, ...quiet] : main}
          keyExtractor={(a) => `${a.manager}-${a.firm}`}
          renderItem={({ item }) => <Row a={item} />}
          ListHeaderComponent={<Header data={data} filter={mode} onFilter={setFilter} />}
          ListEmptyComponent={
            quiet.length ? undefined : <T color="textSecondary">这一类没有动作。</T>
          }
          ListFooterComponent={
            quiet.length ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowMinor((v) => !v)}
                hitSlop={8}
                style={styles.more}>
                <T variant="small" color="accent">
                  {showMinor ? '收起小变动' : `另有 ${quiet.length} 家小变动或没动 ›`}
                </T>
              </Pressable>
            ) : undefined
          }
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor={theme.textSecondary}
            />
          }
        />
      )}
    </>
  );
}

function Header({
  data,
  filter,
  onFilter,
}: {
  data: F13;
  filter: F13Filter;
  onFilter: (f: F13Filter) => void;
}) {
  const theme = useTheme();
  const early = hasEarly(data) ? data.early : null;
  const filters = early ? [...FILTERS, { key: 'early' as const, label: '抢先看' }] : FILTERS;
  return (
    <View style={styles.header}>
      {filter === 'early' && early ? (
        <Card>
          <T variant="bodyBold">{earlyTitle(early)}</T>
          <F13Bar data={early} />
          <T variant="bodyBold">{early.summary}</T>
          <T variant="small" color="textSecondary">
            {earlyNote(early, data.period)}
          </T>
          {!early.split.checked ? (
            <T variant="small" color="warn">
              这季有没有拆股没查到，加减比例按没拆算。
            </T>
          ) : null}
        </Card>
      ) : (
        <Card>
          <F13Asof data={data} />
          <F13Bar data={data} />
          <T variant="bodyBold">{data.summary}</T>
          <T variant="small" color="textSecondary">
            本季末 {data.holders} 家持有。13F
            是季末快照：季内买了又卖的看不到，也不含空头和期权。加减不到 5%、或仓位不到组合 0.1%
            的算小变动，不进家数。
          </T>
          {!data.split.checked ? (
            <T variant="small" color="warn">
              这季有没有拆股没查到，加减比例按没拆算。
            </T>
          ) : data.split.factor && data.split.factor !== 1 ? (
            <T variant="small" color="textMuted">
              季内拆股{' '}
              {data.split.factor >= 1
                ? `${data.split.factor}:1`
                : `1:${Math.round(1 / data.split.factor)}`}
              ，上一季股数已按拆股折算。
            </T>
          ) : null}
          <T variant="meta" color="textMuted">
            {coverageText(data)}
          </T>
        </Card>
      )}
      {/* 五个选项在 320pt 宽的小屏上放不下，横向可滑 */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.toggleScroll}>
        <View style={[styles.toggle, { backgroundColor: theme.backgroundElement }]}>
          {filters.map((f) => {
            const selected = f.key === filter;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={f.key === 'early' ? '抢先看已交下一季的几家' : `只看${f.label}`}
                onPress={() => onFilter(f.key)}
                style={[styles.toggleItem, selected ? { backgroundColor: theme.card } : null]}>
                <T variant="small" color={selected ? 'text' : 'textSecondary'}>
                  {f.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

function Row({ a }: { a: F13Action }) {
  const w = weightText(a.weight);
  return (
    <Card style={styles.row}>
      <View style={styles.flex}>
        <T variant="bodyBold" numberOfLines={1}>
          {a.manager}
        </T>
        {a.firm !== a.manager ? (
          <T variant="small" color="textSecondary" numberOfLines={1}>
            {a.firm}
          </T>
        ) : null}
      </View>
      <View style={styles.right}>
        <T variant="number" color={actionColor(a)}>
          {actionLabel(a)}
        </T>
        {w ? (
          <T variant="small" color="textMuted">
            {w}
          </T>
        ) : null}
      </View>
    </Card>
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
  toggleScroll: { flexGrow: 0 },
  toggle: { flexDirection: 'row', alignSelf: 'flex-start', borderRadius: Radius.pill, padding: 3 },
  toggleItem: { paddingVertical: 6, paddingHorizontal: Spacing.three, borderRadius: Radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  right: { alignItems: 'flex-end', gap: 2 },
  more: { paddingVertical: Spacing.two, alignSelf: 'flex-start' },
  flex: { flex: 1 },
});

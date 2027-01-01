import { Link, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native';

import { TabScreen, useTabScreenPadding } from '@/components/screen';
import { TickerIcon } from '@/components/ticker-icon';
import { Placeholder, T } from '@/components/ui';
import { Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { cacheScope, type FeedItem, type Tier } from '@/lib/api';
import {
  FEED_FILTERS,
  filterFeed,
  groupByDate,
  sectionLabel,
  todayET,
  type FeedFilter,
} from '@/lib/feed';
import { scanLine } from '@/lib/format';
import { useFeed } from '@/lib/queries';
import { focusCard } from '@/lib/scroll-focus';
import { useSession } from '@/lib/session';
import { leaveFeed, noteFeed, useFeedSeen } from '@/lib/unread';

const TIER_COLOR: Record<Tier, ThemeColor> = {
  urgent: 'urgent',
  important: 'warn',
  headline: 'textMuted',
};

const KIND_LABEL: Record<FeedItem['kind'], string> = {
  stop: '状态',
  state: '状态',
  floor: '价值区',
  filing: '申报',
  insider: '内部人',
  earnings: '日历',
  exdiv: '日历',
  brief: '财报',
};

export default function FeedScreen() {
  const theme = useTheme();
  const padding = useTabScreenPadding();
  const { data, error, isPending, refetch } = useFeed();
  const pull = usePullRefresh(refetch);
  const today = useTodayET();
  const [filter, setFilter] = useState<FeedFilter>('all');
  const fresh = useFreshItems(data?.items);

  if (isPending) return <Placeholder loading />;
  if (!data)
    return <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />;

  const items = filterFeed(data.items, filter);
  // 带历史的服务器回 history_days；老服务器只有最近一份扫描
  const scope = data.history_days ? `最近 ${data.history_days} 天` : '只有最近一份扫描';

  return (
    <TabScreen>
      <SectionList
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[padding, styles.list]}
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
        sections={groupByDate(items)}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => <FeedRow item={item} fresh={fresh.has(item.id)} />}
        renderSectionHeader={({ section }) => (
          <T variant="meta" color="textMuted" style={styles.sectionHeader}>
            {sectionLabel(section.title, today)}
          </T>
        )}
        ListHeaderComponent={
          <View style={styles.header}>
            <T variant="display">动态</T>
            <T variant="meta" color={error ? 'warn' : 'textMuted'}>
              {scanLine(data.scan)}
              {error ? ' · 刷新失败，显示的是上一次的数据' : ` · ${scope} · 只列和你名单有关的事`}
            </T>
            {data.items.length ? <FilterBar filter={filter} onChange={setFilter} /> : null}
          </View>
        }
        ListEmptyComponent={
          <T color="textSecondary" style={styles.empty}>
            {filter !== 'all' && data.items.length
              ? '这一类现在没有。'
              : data.history_days
                ? `最近 ${data.history_days} 天没有要看的事。`
                : '这份扫描里没有要看的事。'}
          </T>
        }
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={theme.textSecondary}
          />
        }
      />
    </TabScreen>
  );
}

/**
 * 这次进来时是新的那些条目。停在这一页时：把看到的都记成看过（tab 上的数字清掉），
 * 但「新」的标记留到离开这一页。
 */
function useFreshItems(items: FeedItem[] | undefined): ReadonlySet<string> {
  const { session } = useSession();
  const scope = session ? cacheScope(session) : '';
  const focused = useIsFocused();
  const state = useFeedSeen(scope);
  useEffect(() => {
    if (focused && items) noteFeed(scope, items.map((i) => i.id), true);
    // state.loaded / state.first：本机那份记录刚读出来时也要跑一次
  }, [focused, items, scope, state.loaded, state.first]);
  useEffect(() => {
    if (!focused) leaveFeed(scope);
  }, [focused, scope]);
  return state.fresh;
}

/** 类别筛选：一排能横着滑的小按钮，单选 */
function FilterBar({ filter, onChange }: { filter: FeedFilter; onChange: (f: FeedFilter) => void }) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.filterBar}
      contentContainerStyle={styles.filterBarContent}>
      {FEED_FILTERS.map((f) => {
        const on = f.key === filter;
        return (
          <Pressable
            key={f.key}
            accessibilityRole="button"
            accessibilityLabel={`只看${f.label}`}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(f.key)}
            hitSlop={4}
            style={[styles.chip, { backgroundColor: on ? theme.text : theme.backgroundElement }]}>
            <T variant="small" style={{ color: on ? theme.background : theme.textSecondary }}>
              {f.label}
            </T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * 美东的今天。切回这一页时重算；停在这一页时每分钟看一次，过了美东零点
 * 「明天」才会跟着变成「今天」。
 */
function useTodayET(): string | null {
  // 切回这一页时 useIsFocused 变了会重新渲染；停在这一页时靠这个计时器每分钟渲染一次
  const focused = useIsFocused();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!focused) return;
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, [focused]);
  return todayET();
}

function FeedRow({ item, fresh }: { item: FeedItem; fresh: boolean }) {
  const theme = useTheme();
  // 点进去直接滚到说这件事的那张卡片，和点通知一样
  const focus = focusCard(item.focus);
  return (
    <Link
      href={{ pathname: '/ticker/[symbol]', params: { symbol: item.ticker, ...(focus ? { focus } : {}) } }}
      asChild>
      <Pressable accessibilityRole="button">
        {({ pressed }) => (
          <View style={pressed ? { backgroundColor: theme.backgroundElement } : undefined}>
            <View style={styles.row}>
              <TickerIcon ticker={item.ticker} size={36} />
              <View style={styles.body}>
                <View style={styles.rowTop}>
                  <View style={styles.kind}>
                    <T variant="bodyBold">{item.ticker}</T>
                    {fresh ? (
                      <T variant="caption" color="accent" accessibilityLabel="新的">
                        新
                      </T>
                    ) : null}
                  </View>
                  <View style={styles.kind}>
                    <View
                      style={[
                        styles.dot,
                        {
                          backgroundColor: theme[TIER_COLOR[item.tier] ?? 'textMuted'],
                        },
                      ]}
                    />
                    <T variant="caption" color="textMuted">
                      {KIND_LABEL[item.kind] ?? ''}
                    </T>
                  </View>
                </View>
                <T>{item.title}</T>
                {item.detail ? (
                  <T variant="small" color="textSecondary" numberOfLines={3}>
                    {item.detail}
                  </T>
                ) : null}
              </View>
            </View>
            <View style={[styles.rule, { backgroundColor: theme.border }]} />
          </View>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  header: { gap: Spacing.two },
  sectionHeader: { marginTop: Spacing.three },
  empty: { marginTop: Spacing.three },
  // 横着滑的一排顶到屏幕两边，不被页面的左右留白截断
  filterBar: { marginHorizontal: -Spacing.three, flexGrow: 0 },
  filterBarContent: { paddingHorizontal: Spacing.three, gap: Spacing.two },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
  },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 36 + 12 },
  body: { flex: 1, gap: 2 },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});

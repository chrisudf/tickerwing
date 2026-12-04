import { Link, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, View } from 'react-native';

import { TabScreen, useTabScreenPadding } from '@/components/screen';
import { TickerIcon } from '@/components/ticker-icon';
import { Placeholder, T } from '@/components/ui';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FeedItem, Tier } from '@/lib/api';
import { groupByDate, sectionLabel, todayET } from '@/lib/feed';
import { scanLine } from '@/lib/format';
import { useFeed } from '@/lib/queries';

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
};

export default function FeedScreen() {
  const theme = useTheme();
  const padding = useTabScreenPadding();
  const { data, error, isPending, isRefetching, refetch } = useFeed();
  const today = useTodayET();

  if (isPending) return <Placeholder loading />;
  if (!data)
    return <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />;

  return (
    <TabScreen>
      <SectionList
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[padding, styles.list]}
        contentInsetAdjustmentBehavior="automatic"
        stickySectionHeadersEnabled={false}
        sections={groupByDate(data.items)}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => <FeedRow item={item} />}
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
              {error ? ' · 刷新失败，显示的是上一次的数据' : ' · 只列和你名单有关的事'}
            </T>
          </View>
        }
        ListEmptyComponent={<T color="textSecondary">这份扫描里没有要看的事。</T>}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={theme.textSecondary}
          />
        }
      />
    </TabScreen>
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

function FeedRow({ item }: { item: FeedItem }) {
  const theme = useTheme();
  return (
    <Link href={{ pathname: '/ticker/[symbol]', params: { symbol: item.ticker } }} asChild>
      <Pressable accessibilityRole="button">
        {({ pressed }) => (
          <View style={pressed ? { backgroundColor: theme.backgroundElement } : undefined}>
            <View style={styles.row}>
              <TickerIcon ticker={item.ticker} size={36} />
              <View style={styles.body}>
                <View style={styles.rowTop}>
                  <T variant="bodyBold">{item.ticker}</T>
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

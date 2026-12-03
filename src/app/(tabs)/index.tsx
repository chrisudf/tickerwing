import * as Haptics from 'expo-haptics';
import { Link, useRouter } from 'expo-router';
import { Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Sortable, { useItemContext } from 'react-native-sortables';

import { TabScreen, useTabScreenPadding } from '@/components/screen';
import { TickerIcon } from '@/components/ticker-icon';
import { Card, Placeholder, StateBadge, T } from '@/components/ui';
import { ZoneBar } from '@/components/zone-bar';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Regime, Row, ScanMeta } from '@/lib/api';
import {
  changeColor,
  pctRank,
  prettyName,
  price,
  scanLine,
  shortDate,
  signedPct,
} from '@/lib/format';
import { useReorderWatchlist, useWatchlist } from '@/lib/queries';

const ICON = 44;

export default function WatchlistScreen() {
  const theme = useTheme();
  const padding = useTabScreenPadding();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const { data, error, isPending, isRefetching, refetch } = useWatchlist();
  const reorder = useReorderWatchlist();

  if (isPending) return <Placeholder loading />;
  if (!data)
    return <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />;

  return (
    <TabScreen>
      <Animated.ScrollView
        ref={scrollRef}
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={padding}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={theme.textSecondary}
          />
        }>
        <Header scan={data.scan} stale={!!error} />
        {reorder.error ? (
          <T variant="small" color="down">
            新顺序没存上：{reorder.error.message}
          </T>
        ) : null}
        {data.rows.length === 0 ? (
          <T color="textSecondary">名单是空的。</T>
        ) : (
          <>
            <Sortable.Grid
              columns={1}
              data={data.rows}
              keyExtractor={(r) => r.ticker}
              renderItem={({ item }) => <WatchRow row={item} />}
              scrollableRef={scrollRef}
              overDrag="vertical"
              dragActivationDelay={250}
              activeItemScale={1.02}
              activeItemShadowOpacity={0.16}
              inactiveItemOpacity={1}
              onDragStart={() => {
                if (Platform.OS !== 'web')
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              }}
              onDragEnd={({ data: next, fromIndex, toIndex }) => {
                if (fromIndex !== toIndex) reorder.mutate(next.map((r) => r.ticker));
              }}
            />
            <T variant="meta" color="textMuted" style={styles.hint}>
              长按一行，拖动排序
            </T>
          </>
        )}
      </Animated.ScrollView>
    </TabScreen>
  );
}

function Header({ scan, stale }: { scan: ScanMeta | null; stale: boolean }) {
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <T variant="display">自选</T>
        <Link href="/edit-watchlist" asChild>
          <Pressable accessibilityRole="button" hitSlop={8}>
            <T variant="bodyBold" color="accent">
              编辑
            </T>
          </Pressable>
        </Link>
      </View>
      <T variant="meta" color={stale ? 'warn' : 'textMuted'}>
        {scanLine(scan)}
        {stale ? ' · 刷新失败，显示的是上一次的数据' : ''}
      </T>
      {scan?.regime ? <RegimeStrip regime={scan.regime} /> : null}
    </View>
  );
}

function RegimeStrip({ regime }: { regime: Regime }) {
  const cell = (label: string, value: string) => (
    <View style={styles.regimeCell}>
      <T variant="meta" color="textMuted">
        {label}
      </T>
      <T variant="number">{value}</T>
    </View>
  );
  return (
    <Card style={styles.regime}>
      {cell('VIX', regime.vix?.toFixed(1) ?? '—')}
      {cell('VIX3M', regime.vix3m?.toFixed(1) ?? '—')}
      {cell('VIX/VIX3M', regime.ratio?.toFixed(2) ?? '—')}
      <View style={[styles.regimeCell, styles.regimeStage]}>
        <T variant="meta" color="textMuted">
          期限结构 · {shortDate(regime.as_of)}
        </T>
        <T variant="small" numberOfLines={1}>
          {regime.stage_label ?? '—'}
        </T>
      </View>
    </Card>
  );
}

/**
 * 列表的一行。点一下进个股页，长按后可以拖着换位置（手势由 Sortable 接管，
 * 所以这里不用 Pressable / Link：它们和拖动手势抢，拖完松手会被当成一次点击）。
 */
function WatchRow({ row }: { row: Row }) {
  const theme = useTheme();
  const router = useRouter();
  const { activationAnimationProgress } = useItemContext();
  const pressed = useSharedValue(0);
  const name = prettyName(row.name);

  const open = () =>
    router.push({
      pathname: '/ticker/[symbol]',
      params: { symbol: row.ticker },
    });

  // 平时和页面同色；按下变灰一点，被拎起来时变成一张浮起的卡片
  const surface = useAnimatedStyle(() => {
    const lifted = activationAnimationProgress.value;
    return {
      backgroundColor: interpolateColor(
        Math.max(lifted, pressed.value * 0.6),
        [0, 1],
        [theme.background, theme.backgroundElement],
      ),
      borderRadius: lifted * Radius.card,
      paddingHorizontal: lifted * Spacing.two,
      marginHorizontal: -lifted * Spacing.two,
    };
  });
  const rule = useAnimatedStyle(() => ({
    opacity: 1 - activationAnimationProgress.value,
  }));

  const sub: string[] = [];
  if (row.pe?.ttm_pe != null)
    sub.push(`PE ${row.pe.ttm_pe.toFixed(1)}x · 10 年 ${pctRank(row.pe.r10)}`);
  if (row.earnings) sub.push(`财报 ${shortDate(row.earnings)}`);
  if (!row.in_scan) sub.push('刚加的，下一次扫描后才有数据');
  else if (row.error) sub.push('这次扫描取数失败');

  const zoneLabel = row.zone_pos?.where === 'in' ? '区内' : (row.zone_pos?.label ?? '');

  return (
    <Sortable.Touchable
      onTap={open}
      onTouchesDown={() => pressed.set(withTiming(1, { duration: 80 }))}
      onTouchesUp={() => pressed.set(withTiming(0, { duration: 160 }))}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${row.ticker} 详情`}
      accessibilityHint="长按可以拖动排序"
      onAccessibilityTap={open}>
      <Animated.View style={[styles.row, surface]}>
        <TickerIcon ticker={row.ticker} size={ICON} />
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <View style={styles.rowLeft}>
              <T variant="bodyBold" style={styles.ticker}>
                {row.ticker}
              </T>
              {name ? (
                <T variant="small" color="textMuted" numberOfLines={1}>
                  {name}
                </T>
              ) : null}
            </View>
            <View style={styles.rowRight}>
              <T variant="number" style={styles.price}>
                {price(row.close)}
              </T>
              <T variant="small" color={changeColor(row.change_pct)} style={styles.tabular}>
                {signedPct(row.change_pct, 2)}
              </T>
            </View>
          </View>

          {row.state_label || row.zone ? (
            <View style={styles.rowMeta}>
              <StateBadge state={row.state} label={row.state_label} />
              {row.zone ? (
                <>
                  <View style={styles.zoneBar}>
                    <ZoneBar zone={row.zone} close={row.close} height={4} />
                  </View>
                  <T
                    variant="caption"
                    color={row.below_floor ? 'down' : 'textSecondary'}
                    numberOfLines={1}
                    style={styles.zoneLabel}>
                    {zoneLabel}
                    {row.zone.source === 'user' ? ' · 自填' : ''}
                  </T>
                </>
              ) : null}
            </View>
          ) : null}

          {sub.length ? (
            <T variant="caption" color="textMuted" numberOfLines={1}>
              {sub.join(' · ')}
            </T>
          ) : null}
        </View>
      </Animated.View>
      <Animated.View style={[styles.rule, { backgroundColor: theme.border }, rule]} />
    </Sortable.Touchable>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.two, marginBottom: Spacing.one },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  regime: {
    flexDirection: 'row',
    gap: Spacing.three,
    alignItems: 'flex-start',
    marginTop: Spacing.one,
  },
  regimeCell: { gap: 2 },
  regimeStage: { flex: 1, alignItems: 'flex-end' },
  hint: { textAlign: 'center', marginTop: Spacing.three },

  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
  },
  rowBody: { flex: 1, gap: 6 },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  rowLeft: { flexShrink: 1, gap: 1 },
  rowRight: { alignItems: 'flex-end', gap: 1 },
  ticker: { fontSize: 17, letterSpacing: -0.2 },
  price: { fontSize: 17 },
  tabular: { fontVariant: ['tabular-nums'] },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  zoneBar: { flex: 1, minWidth: 28, marginHorizontal: Spacing.one },
  // 右边的文字占固定一列、靠右，和上面的涨跌幅对齐
  zoneLabel: {
    minWidth: 64,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  // 分隔线从文字那一列开始，不压在图标下面
  rule: { height: StyleSheet.hairlineWidth, marginLeft: ICON + 12 },
});

import * as Haptics from 'expo-haptics';
import { Link, useIsFocused, useRouter } from 'expo-router';
import { memo, useEffect, useRef } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Sortable, { useItemContext } from 'react-native-sortables';

import { EmailNudge } from '@/components/email-nudge';
import { PushNudge } from '@/components/push-nudge';
import { TabScreen, useTabScreenPadding } from '@/components/screen';
import { TickerIcon } from '@/components/ticker-icon';
import { Card, Placeholder, StateBadge, T } from '@/components/ui';
import { ZoneBar } from '@/components/zone-bar';
import { Radius, Spacing } from '@/constants/theme';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import type { Quote, Regime, ScanMeta } from '@/lib/api';
import {
  changeColor,
  pctRank,
  prettyName,
  price,
  scanLine,
  shortDate,
  signedPct,
} from '@/lib/format';
import { sameLiveRow, tick, usableQuotes, withQuote, type LiveRow } from '@/lib/live';
import { riskView } from '@/lib/risk';
import { arrange, SORTS, useWatchlistView, type WatchlistView } from '@/lib/sorting';
import { stateView } from '@/lib/state';
import { useQuotes, useReorderWatchlist, useWatchlist } from '@/lib/queries';
import { useQuoteStream, type StreamState } from '@/lib/stream';

const ICON = 44;

export default function WatchlistScreen() {
  const theme = useTheme();
  const padding = useTabScreenPadding();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const { data, error, isPending, refetch } = useWatchlist();
  const pull = usePullRefresh(refetch);
  const reorder = useReorderWatchlist();
  const focused = useIsFocused();
  const tickers = data?.rows.map((r) => r.ticker) ?? [];
  const stream = useQuoteStream(tickers, focused);
  const quotes = useQuotes(tickers, focused && !stream.connected);
  const failed = !!quotes.error && !stream.connected;
  const shown = usableQuotes(quotes.data, quotes.dataUpdatedAt, failed);
  const [view, setView] = useWatchlistView();
  // 每开始滚一次加一。各行靠它收掉「按下」的灰底，原因见 WatchRow
  const scrolls = useSharedValue(0);

  if (isPending) return <Placeholder loading />;
  if (!data)
    return <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />;

  const live = data.rows.map((r) => withQuote(r, shown?.[r.ticker]));
  const rows = arrange(live, view);
  // 只有「我的顺序、不筛选」时列表就是服务器上那份名单，拖动才有意义
  const canDrag = view.sort === 'manual' && view.filter === 'all';

  return (
    <TabScreen>
      <Animated.ScrollView
        ref={scrollRef}
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={padding}
        contentInsetAdjustmentBehavior="automatic"
        onScrollBeginDrag={() => scrolls.set(scrolls.get() + 1)}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={theme.textSecondary}
          />
        }>
        <Header
          scan={data.scan}
          stale={!!error}
          live={liveLine(shown, !!quotes.data, quotes.dataUpdatedAt, failed, stream)}
        />
        <PushNudge />
        <EmailNudge />
        {data.rows.length > 1 ? <ViewBar view={view} onChange={setView} /> : null}
        {reorder.error ? (
          <T variant="small" color="down">
            新顺序没存上：{reorder.error.message}
          </T>
        ) : null}
        {data.rows.length === 0 ? (
          <T color="textSecondary">名单是空的。</T>
        ) : rows.length === 0 ? (
          <T color="textSecondary" style={styles.hint}>
            现在没有票在价值区里或接近价值区。
          </T>
        ) : (
          <>
            <Sortable.Grid
              columns={1}
              data={rows}
              keyExtractor={(r) => r.ticker}
              renderItem={({ item }) => <WatchRow row={item} canDrag={canDrag} scrolls={scrolls} />}
              scrollableRef={scrollRef}
              sortEnabled={canDrag}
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
                if (canDrag && fromIndex !== toIndex) reorder.mutate(next.map((r) => r.ticker));
              }}
            />
            <T variant="meta" color="textMuted" style={styles.hint}>
              {canDrag ? '长按一行，拖动排序' : '切回「我的顺序」、不筛选时，才能长按拖动排序'}
            </T>
          </>
        )}
      </Animated.ScrollView>
    </TabScreen>
  );
}

/** 排序和筛选的一排小按钮，横着能滑。排序是单选；「区内和接近」是开关。 */
function ViewBar({
  view,
  onChange,
}: {
  view: WatchlistView;
  onChange: (next: Partial<WatchlistView>) => void;
}) {
  const theme = useTheme();
  const chip = (label: string, selected: boolean, onPress: () => void, a11y: string) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={4}
      style={[
        styles.chip,
        { backgroundColor: selected ? theme.text : theme.backgroundElement },
      ]}>
      <T variant="small" style={{ color: selected ? theme.background : theme.textSecondary }}>
        {label}
      </T>
    </Pressable>
  );
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.viewBar}
      contentContainerStyle={styles.viewBarContent}>
      {chip(
        '区内和接近',
        view.filter === 'zone',
        () => onChange({ filter: view.filter === 'zone' ? 'all' : 'zone' }),
        '只看在价值区里或接近价值区的',
      )}
      <View style={[styles.viewBarRule, { backgroundColor: theme.border }]} />
      {SORTS.map((s) =>
        chip(s.label, view.sort === s.key, () => onChange({ sort: s.key }), `按${s.label}排序`),
      )}
    </ScrollView>
  );
}

const SESSION_LABEL = { pre: '盘前', regular: '盘中', post: '盘后', closed: '休市' } as const;

/**
 * 标题下面那行实时报价的说明：哪一段、几点更新的。
 * shown = 正在用的那份（usableQuotes）；fetched = 已经有回来过的一份（哪怕全是 null）。
 * 还没取过就不显示；取过但一只也没有、或者太久没更新，说明在用扫描价。
 */
function liveLine(
  shown: Record<string, Quote | null> | undefined,
  fetched: boolean,
  updatedAt: number,
  failed: boolean,
  stream: StreamState,
): string | null {
  const any = Object.values(shown ?? {}).find((q): q is Quote => !!q);
  if (!any || !updatedAt) return failed || fetched ? '实时报价取不到，显示扫描里的价' : null;
  const t = new Date(updatedAt).toLocaleTimeString('zh-CN', { hour12: false });
  // 推送连着而且服务器的上游也通：逐笔；否则是 15 秒一次（轮询，或服务器在按 15 秒校价）
  const how = stream.connected && stream.live ? '实时推送' : '实时 · 15 秒';
  return `${how} · ${SESSION_LABEL[any.market]} · ${t} 更新${failed ? ' · 刚才那次没取到' : ''}`;
}

function Header({ scan, stale, live }: { scan: ScanMeta | null; stale: boolean; live: string | null }) {
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <T variant="display">自选</T>
        <View style={styles.titleActions}>
          <Link href="/search" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel="找股票" hitSlop={8}>
              <T variant="bodyBold" color="accent">
                搜索
              </T>
            </Pressable>
          </Link>
          <Link href="/edit-watchlist" asChild>
            <Pressable accessibilityRole="button" hitSlop={8}>
              <T variant="bodyBold" color="accent">
                编辑
              </T>
            </Pressable>
          </Link>
        </View>
      </View>
      <T variant="meta" color={stale ? 'warn' : 'textMuted'}>
        {scanLine(scan)}
        {stale ? ' · 刷新失败，显示的是上一次的数据' : ''}
      </T>
      {live ? (
        <T variant="meta" color="textMuted">
          {live}
        </T>
      ) : null}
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
      {/* 字号调大时这一格最先挤：标题只占一行，阶段名最多两行，都靠右 */}
      <View style={[styles.regimeCell, styles.regimeStage]}>
        <T variant="meta" color="textMuted" numberOfLines={1} style={styles.right}>
          期限结构 {shortDate(regime.as_of)}
        </T>
        <T variant="small" numberOfLines={2} style={styles.right}>
          {regime.stage_label ?? '—'}
        </T>
      </View>
    </Card>
  );
}

/**
 * 列表的一行。点一下进个股页，长按后可以拖着换位置（手势由 Sortable 接管，
 * 所以这里不用 Pressable / Link：它们和拖动手势抢，拖完松手会被当成一次点击）。
 * 包了 memo：这一行画出来的东西没变就不重画（比较见 lib/live.ts 的 sameLiveRow）。
 */
type RowProps = { row: LiveRow; canDrag: boolean; scrolls: SharedValue<number> };

const WatchRow = memo(function WatchRow({ row, canDrag, scrolls }: RowProps) {
  const theme = useTheme();
  const router = useRouter();
  const { activationAnimationProgress } = useItemContext();
  const pressed = useSharedValue(0);
  // 手指按在一行上开始滚动时，系统把这次触摸取消掉，onTouchesUp 不会来，
  // 灰底就一直留着。所以列表一开始滚，就把灰底收掉
  useAnimatedReaction(
    () => scrolls.value,
    (now, before) => {
      if (before !== null && now !== before) pressed.set(withTiming(0, { duration: 160 }));
    },
  );
  const name = prettyName(row.name);

  const open = () =>
    router.push({
      pathname: '/ticker/[symbol]',
      params: { symbol: row.ticker },
    });

  // 平时透明；按下变灰一点，被拎起来时变成一张浮起的卡片。
  // 平时不能是不透明的页面色：拖动库按小数坐标摆放各行，下一行会压住上一行底下那条 1 像素的分隔线
  const surface = useAnimatedStyle(() => {
    const lifted = activationAnimationProgress.value;
    return {
      backgroundColor: interpolateColor(
        Math.max(lifted, pressed.value * 0.6),
        [0, 1],
        [`${theme.backgroundElement}00`, theme.backgroundElement],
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
  // 未来 12 个月 PE 能横比（各家财年截止月份不同）；旧服务器没有就退回 TTM
  if (row.pe?.ntm_pe != null)
    sub.push(
      `前瞻 PE ${row.pe.ntm_pe.toFixed(1)}x${row.pe.fy2_down ? '↓' : ''} · 10 年 ${pctRank(row.pe.r10)}`,
    );
  else if (row.pe?.ttm_pe != null)
    sub.push(`PE ${row.pe.ttm_pe.toFixed(1)}x · 10 年 ${pctRank(row.pe.r10)}`);
  else if (row.pe_pending) sub.push('PE 计算中…');
  if (row.earnings) sub.push(`财报 ${shortDate(row.earnings)}`);
  if (!row.in_scan) sub.push('刚加的，下一次扫描后才有数据');
  else if (row.error) sub.push('这次扫描取数失败');

  const zoneLabel = row.zone_pos?.where === 'in' ? '区内' : (row.zone_pos?.label ?? '');
  const sv = stateView(row);
  // 风险灯只在亮了的时候占一行：0 盏是常态，天天显示就成了噪音
  const rv = riskView(row.risk);
  const riskLine = rv && rv.lit ? `风险${rv.label} · ${rv.lit}` : null;

  return (
    <Sortable.Touchable
      onTap={open}
      onTouchesDown={() => pressed.set(withTiming(1, { duration: 80 }))}
      onTouchesUp={() => pressed.set(withTiming(0, { duration: 160 }))}
      accessible
      accessibilityRole="button"
      accessibilityLabel={`${row.ticker} 详情${riskLine && rv ? `，风险${rv.label}：${rv.lit}` : ''}`}
      accessibilityHint={canDrag ? '长按可以拖动排序' : undefined}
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
              <FlashPrice value={row.close} />
              <T variant="small" color={changeColor(row.change_pct)} style={styles.tabular}>
                {signedPct(row.change_pct, 2)}
              </T>
              {row.ext ? (
                <T variant="caption" color="textMuted" style={styles.tabular}>
                  {row.ext.session === 'pre' ? '盘前' : '盘后'} {price(row.ext.price)}{' '}
                  <T variant="caption" color={changeColor(row.ext.change_pct)}>
                    {signedPct(row.ext.change_pct, 2)}
                  </T>
                </T>
              ) : null}
            </View>
          </View>

          {sv.label || row.zone ? (
            <View style={styles.rowMeta}>
              <StateBadge state={row.state} label={sv.label} color={sv.color} />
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

          {riskLine && rv ? (
            <T variant="caption" color={rv.color} numberOfLines={1} style={styles.tabular}>
              {riskLine}
            </T>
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
}, sameRowProps);

/** 行没变就不重画：每秒来一次报价，通常只有几只票的价在动 */
function sameRowProps(a: RowProps, b: RowProps) {
  return a.canDrag === b.canDrag && a.scrolls === b.scrolls && sameLiveRow(a.row, b.row);
}

/** 现价：比上一次高闪一下涨的颜色、低闪一下跌的颜色。 */
function FlashPrice({ value }: { value: number | null }) {
  const theme = useTheme();
  const prev = useRef(value);
  const flash = useSharedValue(0);
  const dir = useSharedValue(0);

  useEffect(() => {
    const d = tick(prev.current, value);
    prev.current = value;
    if (!d) return;
    dir.set(d);
    flash.set(1);
    flash.set(withTiming(0, { duration: 900 }));
  }, [value, flash, dir]);

  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      flash.value,
      [0, 1],
      [`${theme.background}00`, dir.value > 0 ? `${theme.rise}38` : `${theme.fall}38`],
    ),
  }));

  return (
    <Animated.View style={[styles.flash, style]}>
      <T variant="number" style={styles.price}>
        {price(value)}
      </T>
    </Animated.View>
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
  regimeStage: { flex: 1, minWidth: 0, alignItems: 'flex-end' },
  right: { textAlign: 'right' },
  hint: { textAlign: 'center', marginTop: Spacing.three },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four },
  // 横着滑的一排要顶到屏幕两边，不被页面的左右留白截断
  viewBar: { marginHorizontal: -Spacing.three, flexGrow: 0 },
  viewBarContent: { paddingHorizontal: Spacing.three, gap: Spacing.two, alignItems: 'center' },
  viewBarRule: { width: StyleSheet.hairlineWidth, height: 18, marginHorizontal: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.pill },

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
  flash: { borderRadius: 4, paddingHorizontal: 4, marginRight: -4 },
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

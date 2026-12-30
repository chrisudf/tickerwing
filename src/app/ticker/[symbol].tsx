import { Link, Stack, useCanGoBack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';

import { EarningsCard } from '@/components/earnings-brief';
import { F13Card } from '@/components/f13-card';
import { KeyboardAvoid, KeyboardTextInput } from '@/components/keyboard';
import { PriceChartCard } from '@/components/price-chart';
import { TickerIcon } from '@/components/ticker-icon';
import { Button, Card, Divider, Placeholder, SectionTitle, StateBadge, T } from '@/components/ui';
import { ZoneBar } from '@/components/zone-bar';
import { MaxContentWidth, Spacing, type ThemeColor } from '@/constants/theme';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { alertDistance, alertKind, alertLabel, alertStatus, sortAlerts } from '@/lib/alerts';
import type { Card as CardData, FilingEvent, Tier } from '@/lib/api';
import { usdShort } from '@/lib/chart-theme';
import { confirm } from '@/lib/confirm';
import {
  bandText,
  changeColor,
  fiscalLabel,
  growthPct,
  parseDecimal,
  pctRank,
  pe,
  prettyName,
  price,
  revisionText,
  shortDate,
  signedPct,
  zoneRange,
} from '@/lib/format';
import { usableQuotes, withQuote, type LiveRow } from '@/lib/live';
import {
  useAlertActions,
  useAlerts,
  useCard,
  useNotify,
  useOffering,
  useQuotes,
  useSaveZone,
  useToggleWatchlist,
} from '@/lib/queries';
import { RISK_HELP, riskView } from '@/lib/risk';
import { focusCard, useScrollToCard } from '@/lib/scroll-focus';
import { stateView } from '@/lib/state';
import { useQuoteStream } from '@/lib/stream';

type OnLayout = (e: LayoutChangeEvent) => void;

const TIER_COLOR: Record<Tier, ThemeColor> = { urgent: 'urgent', important: 'warn', headline: 'textMuted' };

/** 往下翻过头部（代码 + 现价那一块）以后，导航栏标题显示代码 */
const TITLE_AFTER_Y = 64;

const SESSION_LABEL = { pre: '盘前', regular: '盘中', post: '盘后', closed: '休市' } as const;

/**
 * 和自选页同一套实时报价：推送连着用推送，不然 15 秒轮询；都没有就用扫描里的收盘价。
 * 这样从列表点进来，两边的现价、涨跌幅、价值区位置是同一个数。
 */
function useLiveRow(card: CardData | undefined, ticker: string): LiveRow | null {
  const focused = useIsFocused();
  // 和自选页一样，没被扫描过的票也取实时价
  const tickers = card ? [ticker] : [];
  const stream = useQuoteStream(tickers, focused);
  const quotes = useQuotes(tickers, focused && !stream.connected);
  const failed = !!quotes.error && !stream.connected;
  const shown = usableQuotes(quotes.data, quotes.dataUpdatedAt, failed);
  return card ? withQuote(card.row, shown?.[ticker]) : null;
}

export default function TickerScreen() {
  const { symbol, focus } = useLocalSearchParams<{ symbol: string; focus?: string }>();
  const ticker = (symbol ?? '').toUpperCase();
  const theme = useTheme();
  const router = useRouter();
  const { data, error, isPending, refetch } = useCard(ticker);
  const pull = usePullRefresh(refetch);

  const row = useLiveRow(data, ticker);
  const [showTitle, setShowTitle] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // 点通知、点动态里的一条进来：直接滚到说这件事的那张卡片
  const jump = useScrollToCard(scrollRef, focusCard(focus));

  const close = () => router.replace('/');
  const canGoBack = useCanGoBack();

  return (
    <>
      <Stack.Screen
        options={{
          // 页面头部大字写着代码，导航栏先不重复；往下翻、头部看不见了再显示
          title: showTitle ? ticker : '',
          // 正常是从列表点进来的，系统自带返回；只有直接打开这个地址（通知、网页刷新）
          // 没有上一页可回时，才给一个「关闭」
          headerRight: canGoBack
            ? undefined
            : () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="关闭"
                  onPress={close}
                  hitSlop={8}
                  style={styles.headerButton}>
                  <T color="accent">关闭</T>
                </Pressable>
              ),
        }}
      />
      {isPending ? (
        <Placeholder loading />
      ) : !data ? (
        <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />
      ) : (
        <KeyboardAvoid scrollRef={scrollRef}>
          <ScrollView
            ref={scrollRef}
            automaticallyAdjustKeyboardInsets
            style={{ backgroundColor: theme.background }}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={32}
            onTouchStart={jump.stop}
            onContentSizeChange={jump.onContentSizeChange}
            onScroll={(e) => {
              const past = e.nativeEvent.contentOffset.y > TITLE_AFTER_Y;
              if (past !== showTitle) setShowTitle(past);
            }}
            refreshControl={
              <RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} tintColor={theme.textSecondary} />
            }>
            <Quote card={data} row={row ?? data.row} />
            <WatchlistToggle card={data} />
            <PriceChartCard ticker={ticker} zone={data.row.zone} />
            <ZoneCard card={data} row={row ?? data.row} onLayout={jump.cardLayout('zone')} />
            <AlertsCard
              ticker={ticker}
              close={(row ?? data.row).close}
              onLayout={jump.cardLayout('alerts')}
            />
            <TechCard card={data} onLayout={jump.cardLayout('tech')} />
            <RiskCard card={data} />
            <ValuationCard card={data} />
            {/* 没有内容（ETF、指数、服务器没开）时这张卡片自己不显示 */}
            <EarningsCard ticker={ticker} onLayout={jump.cardLayout('brief')} />
            <Link href={{ pathname: '/financials/[symbol]', params: { symbol: ticker } }} asChild>
              <Pressable accessibilityRole="button" accessibilityLabel={`${ticker} 财务图表`}>
                <Card style={styles.linkCard}>
                  <View style={styles.flex}>
                    <T variant="bodyBold">财务图表</T>
                    <T variant="small" color="textSecondary">
                      营收、利润率、每股收益、现金流、分部营收
                    </T>
                  </View>
                  <T color="textMuted">›</T>
                </Card>
              </Pressable>
            </Link>
            <EventsCard card={data} onLayout={jump.cardLayout('events')} />
            <InsiderCard card={data} onLayout={jump.cardLayout('insider')} />
            <OfferingCard card={data} />
            <F13Card ticker={ticker} />
            <VolumeCard card={data} />
          </ScrollView>
        </KeyboardAvoid>
      )}
    </>
  );
}

/**
 * 这只票在不在我的名单里；不在的给一个「加入名单」，在的可以移出。
 * 从通知、动态、搜索进来的票不一定在名单里，以前只能退出去到编辑名单页再输一遍代码。
 */
function WatchlistToggle({ card }: { card: CardData }) {
  const toggle = useToggleWatchlist();
  const { ticker, in_watchlist: inList } = card;
  const remove = async () => {
    const ok = await confirm({
      title: `把 ${ticker} 移出名单？`,
      message: '自选页不再显示它，也不再收到它的提醒。你给它填的价值区会留着，加回来还在。',
      confirm: '移出',
      destructive: true,
    });
    if (ok) toggle.mutate({ ticker, add: false });
  };
  return (
    <View style={styles.watchToggle}>
      {inList ? (
        <View style={styles.watchRow}>
          <T variant="small" color="textMuted" style={styles.flex}>
            在你的名单里
          </T>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`把 ${ticker} 移出名单`}
            disabled={toggle.isPending}
            onPress={() => void remove()}
            hitSlop={8}>
            <T variant="small" color={toggle.isPending ? 'textMuted' : 'textSecondary'}>
              移出名单
            </T>
          </Pressable>
        </View>
      ) : (
        <>
          <Button
            title="加入名单"
            kind="secondary"
            busy={toggle.isPending}
            onPress={() => toggle.mutate({ ticker, add: true })}
          />
          {!card.row.in_scan ? (
            <T variant="small" color="textMuted">
              这只票还没被扫描过：加入后下一次扫描才有状态和提醒，价值区要自己填。
            </T>
          ) : null}
        </>
      )}
      {toggle.error ? <T color="down">{toggle.error.message}</T> : null}
    </View>
  );
}

function Quote({ card, row }: { card: CardData; row: LiveRow | CardData['row'] }) {
  const name = prettyName(row.name);
  const live = 'live' in row && row.live;
  const ext = 'ext' in row ? row.ext : null;
  const sv = stateView(row);
  const arrow = row.change_pct == null || row.change_pct === 0 ? '' : row.change_pct > 0 ? '▲ ' : '▼ ';
  const priceNote = !row.in_scan
    ? live
      ? '实时价 · 还没被扫描过，下一次扫描后才有状态'
      : '还没被扫描过，下一次扫描后才有价格和状态'
    : live
      ? `实时价 · 状态按 ${row.as_of ?? '最近一次'} 收盘`
      : `收盘价 ${row.as_of ?? '日期不明'}`;
  return (
    <View style={styles.quote}>
      <View style={styles.quoteTop}>
        <TickerIcon ticker={card.ticker} size={56} />
        <View style={styles.quoteName}>
          <T variant="heading" style={styles.quoteTicker}>
            {card.ticker}
          </T>
          {name ? (
            <T variant="small" color="textSecondary" numberOfLines={2}>
              {name}
            </T>
          ) : null}
        </View>
        <View style={styles.quoteRight}>
          <T variant="title">{price(row.close)}</T>
          <T variant="small" color={changeColor(row.change_pct)} style={styles.quoteChange}>
            {arrow}
            {signedPct(row.change_pct, 2)}
          </T>
          {ext ? (
            <T variant="caption" color="textMuted" style={styles.quoteChange}>
              {SESSION_LABEL[ext.session]} {price(ext.price)}{' '}
              <T variant="caption" color={changeColor(ext.change_pct)}>
                {signedPct(ext.change_pct, 2)}
              </T>
            </T>
          ) : null}
        </View>
      </View>
      <View style={styles.quoteMeta}>
        <StateBadge state={row.state} label={sv.label} color={sv.color} />
        <T variant="meta" color="textMuted" style={styles.flex}>
          {priceNote}
          {row.in_scan && row.state_since ? ` · 这个状态从 ${row.state_since} 起` : ''}
        </T>
      </View>
      {sv.help ? (
        <T variant="small" color="textSecondary">
          {sv.help}
        </T>
      ) : null}
      {row.error ? (
        <T variant="small" color="warn">
          这次扫描这只票取数失败，下面的数可能不全或是旧的。
        </T>
      ) : null}
      {row.earnings || row.exdiv ? (
        <T variant="small" color="textSecondary">
          {[row.earnings ? `财报 ${row.earnings}` : null, row.exdiv ? `除息 ${row.exdiv}` : null]
            .filter(Boolean)
            .join(' · ')}
        </T>
      ) : null}
    </View>
  );
}

/**
 * 价格提醒：这只票涨到 / 跌到某个价时推一条通知。只填一个价，方向按它在现价上面还是下面定。
 * 触发一次就停，想再用点「重新开启」。服务器没有这个功能（老版本）时整块不显示。
 */
function AlertsCard({
  ticker,
  close,
  onLayout,
}: {
  ticker: string;
  close: number | null;
  onLayout?: OnLayout;
}) {
  const theme = useTheme();
  const alerts = useAlerts();
  const notify = useNotify();
  const { add, remove, rearm } = useAlertActions();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  if (!alerts.data) return null;

  const mine = sortAlerts(alerts.data.alerts.filter((a) => a.ticker === ticker));
  const full = alerts.data.alerts.length >= alerts.data.max;
  const target = parseDecimal(text);
  const kind = alertKind(target, close);

  const submit = () => {
    if (!(target > 0)) return setFormError('填一个正数');
    if (!kind)
      return setFormError(close == null ? '现在没有这只票的价，没法判断是涨到还是跌到' : '和现价一样，换一个价');
    setFormError(null);
    add.mutate(
      { ticker, kind, price: target },
      {
        onSuccess: () => {
          setText('');
          setAdding(false);
        },
      },
    );
  };
  const error = formError ?? add.error?.message ?? remove.error?.message ?? rearm.error?.message;

  return (
    <Card onLayout={onLayout}>
      <SectionTitle
        right={
          adding || full ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="加一个价格提醒"
              onPress={() => {
                setFormError(null);
                add.reset();
                setAdding(true);
              }}
              hitSlop={8}>
              <T variant="small" color="accent">
                加一个
              </T>
            </Pressable>
          )
        }>
        价格提醒
      </SectionTitle>

      {mine.length === 0 && !adding ? (
        <T color="textSecondary">还没设。到了你关心的价（比如价值区上沿）推一条通知，不用等每天两次的扫描。</T>
      ) : null}
      {mine.map((a, i) => (
        <View key={String(a.id)}>
          {i > 0 ? <Divider /> : null}
          <View style={styles.alertRow}>
            <View style={styles.flex}>
              <T color={a.triggered_at == null ? 'text' : 'textMuted'}>{alertLabel(a)}</T>
              <T variant="small" color="textMuted">
                {[alertStatus(a), a.triggered_at == null ? alertDistance(a, close) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </T>
            </View>
            {a.triggered_at != null ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`重新开启 ${alertLabel(a)}`}
                disabled={rearm.isPending}
                onPress={() => rearm.mutate(a.id)}
                hitSlop={8}>
                <T variant="small" color="accent">
                  重新开启
                </T>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`删除 ${alertLabel(a)}`}
              disabled={remove.isPending}
              onPress={() => remove.mutate(a.id)}
              hitSlop={8}>
              <T variant="small" color="textSecondary">
                删除
              </T>
            </Pressable>
          </View>
        </View>
      ))}

      {adding ? (
        <View style={styles.form}>
          <View style={styles.formRow}>
            <KeyboardTextInput
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
              ]}
              value={text}
              onChangeText={setText}
              placeholder={close != null ? `现价 ${price(close)}` : '目标价'}
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              autoFocus
              onSubmitEditing={submit}
              accessibilityLabel="提醒的价"
            />
          </View>
          {kind ? (
            <T variant="small" color="textMuted">
              {`${alertLabel({ kind, price: target })} 时提醒一次（${alertDistance({ price: target }, close)}）。`}
            </T>
          ) : null}
          <View style={styles.formRow}>
            <View style={styles.flex}>
              <Button title="添加" onPress={submit} busy={add.isPending} />
            </View>
            <View style={styles.flex}>
              <Button title="取消" kind="secondary" onPress={() => setAdding(false)} />
            </View>
          </View>
        </View>
      ) : null}
      {error ? <T color="down">{error}</T> : null}
      {full && !adding ? (
        <T variant="small" color="textMuted">
          {`最多设 ${alerts.data.max} 个，已经满了：删掉几个再加。`}
        </T>
      ) : null}
      {!alerts.data.server_enabled ? (
        <T variant="small" color="warn">
          服务器还没开价格提醒，现在设了也不会触发。
        </T>
      ) : notify.data && notify.data.devices === 0 && mine.length > 0 ? (
        <T variant="small" color="warn">
          这个账号还没有设备开通知，触发了也收不到：到「设置 → 通知」里开启。
        </T>
      ) : null}
    </Card>
  );
}

function ZoneCard({ card, row, onLayout }: { card: CardData; row: CardData['row']; onLayout?: OnLayout }) {
  const theme = useTheme();
  const { default_zone: fallback } = card;
  const zone = row.zone;
  const save = useSaveZone(card.ticker);
  const [editing, setEditing] = useState(false);
  const [lo, setLo] = useState('');
  const [hi, setHi] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const startEdit = () => {
    setLo(zone ? String(zone.lo) : '');
    setHi(zone ? String(zone.hi) : '');
    setFormError(null);
    setEditing(true);
  };

  const submit = () => {
    const a = parseDecimal(lo);
    const b = parseDecimal(hi);
    if (!(a > 0) || !(b > a)) {
      setFormError('要两个正数，下沿小于上沿');
      return;
    }
    setFormError(null);
    save.mutate({ lo: a, hi: b }, { onSuccess: () => setEditing(false) });
  };

  const input = [
    styles.input,
    { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
  ];

  return (
    <Card onLayout={onLayout}>
      <SectionTitle
        right={
          editing ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={zone?.source === 'user' ? '修改价值区' : '填我自己的价值区'}
              onPress={startEdit}
              hitSlop={8}>
              <T variant="small" color="accent">
                {zone?.source === 'user' ? '修改' : '填我自己的'}
              </T>
            </Pressable>
          )
        }>
        价值区
      </SectionTitle>

      {zone ? (
        <>
          <View style={styles.zoneLine}>
            <T variant="number">{zoneRange(zone)}</T>
            <T color={row.below_floor ? 'down' : 'textSecondary'}>{row.zone_pos?.label ?? '—'}</T>
          </View>
          <ZoneBar zone={zone} close={row.close} height={8} />
          <T variant="small" color="textMuted">
            {zone.source === 'user' ? '自己填的' : '默认区间'}
            {zone.asof ? ` · ${zone.asof}` : ''}
          </T>
        </>
      ) : (
        <T color="textSecondary">
          {card.zone_invalid
            ? `默认区间已作废（${card.zone_invalid}），可以填自己的。`
            : '这只票没有价值区，可以填自己的。'}
        </T>
      )}

      {editing ? (
        <View style={styles.form}>
          <View style={styles.formRow}>
            <KeyboardTextInput
              style={input}
              value={lo}
              onChangeText={setLo}
              placeholder="下沿"
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              accessibilityLabel="价值区下沿"
            />
            <T color="textMuted">–</T>
            <KeyboardTextInput
              style={input}
              value={hi}
              onChangeText={setHi}
              placeholder="上沿"
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              accessibilityLabel="价值区上沿"
            />
          </View>
          {formError || save.error ? <T color="down">{formError ?? save.error?.message}</T> : null}
          <View style={styles.formRow}>
            <View style={styles.flex}>
              <Button title="保存" onPress={submit} busy={save.isPending} />
            </View>
            <View style={styles.flex}>
              <Button title="取消" kind="secondary" onPress={() => setEditing(false)} />
            </View>
          </View>
          {zone?.source === 'user' ? (
            <Button
              title={fallback ? `恢复默认（${zoneRange(fallback)}）` : '清掉我填的'}
              kind="danger"
              onPress={async () => {
                const ok = await confirm({
                  title: fallback ? '恢复默认价值区？' : '清掉你填的价值区？',
                  message: fallback
                    ? `你填的 ${zoneRange(zone)} 会被删掉，换回默认的 ${zoneRange(fallback)}。`
                    : `你填的 ${zoneRange(zone)} 会被删掉，这只票就没有价值区了。`,
                  confirm: fallback ? '恢复默认' : '清掉',
                  destructive: true,
                });
                if (ok) save.mutate(null, { onSuccess: () => setEditing(false) });
              }}
              disabled={save.isPending}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

/**
 * PE 表的备注。真实的备注是一整段话（一次性项目怎么扣的、外国发行人的口径……），
 * 默认只露第一条的头两行，点「展开」才全部显示。
 */
function Notes({ notes }: { notes: string[] }) {
  const [open, setOpen] = useState(false);
  if (!notes.length) return null;
  return (
    <View style={styles.gapOne}>
      {(open ? notes : notes.slice(0, 1)).map((n) => (
        <T key={n} variant="small" color="textSecondary" numberOfLines={open ? undefined : 2}>
          {n}
        </T>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? '收起备注' : '展开备注'}
        onPress={() => setOpen(!open)}
        hitSlop={8}
        style={styles.notesToggle}>
        <T variant="small" color="accent">
          {open ? '收起' : notes.length > 1 ? `展开备注（${notes.length} 条）` : '展开备注'}
        </T>
      </Pressable>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: ThemeColor }) {
  return (
    <View style={styles.stat}>
      <T variant="caption" color="textMuted">
        {label}
      </T>
      <T variant="number" color={color}>
        {value}
      </T>
    </View>
  );
}

function TechCard({ card, onLayout }: { card: CardData; onLayout?: OnLayout }) {
  const t = card.tech;
  if (!t) return null;
  return (
    <Card onLayout={onLayout}>
      <SectionTitle>位置</SectionTitle>
      <View style={styles.stats}>
        <Stat label="距 20 日线" value={signedPct(t.vs_sma20_pct)} color={changeColor(t.vs_sma20_pct)} />
        <Stat label="距 200 日线" value={signedPct(t.vs_sma200_pct)} color={changeColor(t.vs_sma200_pct)} />
        <Stat label="距 52 周高" value={signedPct(t.from_52w_high_pct)} color={changeColor(t.from_52w_high_pct)} />
      </View>
    </Card>
  );
}

function RiskCard({ card }: { card: CardData }) {
  const rv = riskView(card.row.risk);
  if (!rv) return null;
  return (
    <Card>
      <SectionTitle
        right={
          <T variant="small" color={rv.color}>
            {rv.label}
          </T>
        }>
        风险灯
      </SectionTitle>
      <View style={styles.stats}>
        {rv.lights.map((l) => (
          <Stat
            key={l.name}
            label={l.name}
            value={l.on ? '亮' : l.on === null ? '数据不够' : '灭'}
            color={l.on ? 'down' : 'textSecondary'}
          />
        ))}
      </View>
      <T variant="caption" color="textMuted">
        {rv.lights.map((l) => `${l.name}：${l.rule}`).join('；')}
      </T>
      <T variant="small" color="textSecondary">
        {RISK_HELP}
      </T>
    </Card>
  );
}

function ValuationCard({ card }: { card: CardData }) {
  const v = card.valuation;
  const [more, setMore] = useState(false);
  // 三列的格子很窄：标签只放短的财年名，截止月份和「剔一次性」挪到下面的小字里
  const fy1 = fiscalLabel(v?.fy_labels?.[0]);
  const fy2 = fiscalLabel(v?.fy_labels?.[1]);
  const fyEnds = [fy1, fy2].flatMap((f) => (f?.ends ? `${f.short} 至 ${f.ends}` : []));
  return (
    <Card>
      <SectionTitle>估值</SectionTitle>
      {!v ? (
        <T color="textSecondary">还没有 PE 分位表。</T>
      ) : v.missing ? (
        <T color="textSecondary">{v.missing}</T>
      ) : v.ttm_pe == null && !v.ttm_loss && v.fy1_pe == null && v.fy2_pe == null && v.ps == null ? (
        // 表里有这只票，但一个数都算不出来（比如一直亏损、又没有一致预期）：说一句话，不摆六个横线
        <T color="textSecondary">
          这只票现在算不出 PE：过去四个季度没有正的盈利或历史数据不够，也没有分析师的盈利预期。
        </T>
      ) : (
        <>
          {/* 亏损股（TTM 没有 PE，含剔掉一次性项目后转亏的）第一格换成 P/S，不然一行都是横线 */}
          <View style={styles.stats}>
            {v.ttm_pe == null && v.ps != null ? (
              <Stat label="P/S" value={pe(v.ps)} />
            ) : (
              <Stat label="TTM PE" value={v.ttm_loss ? '亏损' : pe(v.ttm_pe)} />
            )}
            <Stat label="10 年分位" value={pctRank(v.r10)} />
            <Stat label="近 3 年 P10/50/90" value={bandText(v.p3)} />
          </View>
          <View style={styles.stats}>
            {v.ntm_pe != null || v.fy1_pe == null ? (
              <Stat label="未来 12 个月 PE" value={pe(v.ntm_pe)} />
            ) : (
              // 旧服务器没有 NTM（或这只票算不出 NTM）：还显示本财年
              <Stat label={`${fy1?.short ?? '本财年'} PE`} value={pe(v.fy1_pe)} />
            )}
            <Stat
              label={`${fy2?.short ?? '下财年'} PE`}
              value={pe(v.fy2_pe) + (v.fy2_down ? ' ↓' : '')}
              color={v.fy2_down ? 'warn' : undefined}
            />
            <Stat
              label="EPS 增速"
              value={growthPct(v.growth)}
              color={v.growth != null && v.growth < 0 ? 'down' : undefined}
            />
          </View>
          {v.rev ? (
            <View style={styles.stats}>
              <Stat
                label="下财年预期 30 天修正"
                value={revisionText(v.rev)}
                color={v.fy2_down ? 'warn' : undefined}
              />
            </View>
          ) : null}
          {v.fy2_down ? (
            <T variant="small" color="warn">
              下财年预期在被下修（下调家数多、一致预期下降）：下财年 PE 偏低，便宜得不实。
            </T>
          ) : null}
          {v.hg_low ? (
            <T variant="small" color="textSecondary">
              盈利预期增长 {growthPct(v.growth)}，比股价涨得快：TTM 分位低主要是分母变大，不等于历史级别的便宜。
            </T>
          ) : null}
          {more ? (
            <View style={styles.stats}>
              <Stat
                label={`${fy2?.short ?? '下财年'} 区间`}
                value={
                  v.fy2_lo != null && v.fy2_hi != null ? `${v.fy2_lo.toFixed(1)}–${v.fy2_hi.toFixed(1)}x` : '—'
                }
              />
              <Stat label="5 年分位" value={pctRank(v.r5)} />
              <Stat
                label="P/S"
                value={v.ps == null ? '—' : `${pe(v.ps)}${v.ps_r10 != null ? ` ${pctRank(v.ps_r10)}` : ''}`}
              />
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: more }}
            accessibilityLabel={more ? '收起更多估值' : '展开更多估值'}
            onPress={() => setMore(!more)}
            hitSlop={8}
            style={styles.notesToggle}>
            <T variant="small" color="accent">
              {more ? '收起' : '更多：下财年区间、5 年分位、P/S'}
            </T>
          </Pressable>
          <T variant="small" color="textMuted">
            PE 表 {v.asof ?? '日期不明'}
            {v.px_date ? ` · 股价 ${v.px_date}` : ''}
            {fyEnds.length ? ` · ${fyEnds.join('、')}` : ''}
          </T>
          {v.ttm_clean ? (
            <T variant="small" color="textSecondary">
              TTM PE 和分位是剔掉一次性项目以后的{v.ttm_loss ? '；剔掉以后是亏损，所以没有分位' : ''}。
            </T>
          ) : null}
          <Notes key={card.ticker} notes={v.notes ?? []} />
        </>
      )}
    </Card>
  );
}

function openFiling(e: FilingEvent) {
  // 只开 SEC 的 https 链接
  if (e.url?.startsWith('https://www.sec.gov/')) Linking.openURL(e.url);
}

function EventsCard({ card, onLayout }: { card: CardData; onLayout?: OnLayout }) {
  const theme = useTheme();
  if (!card.row.in_scan) return null;
  return (
    <Card onLayout={onLayout}>
      <SectionTitle>近 7 天申报</SectionTitle>
      {card.events_error ? <T color="textSecondary">这次没取到：{card.events_error}</T> : null}
      {!card.events.length && !card.events_error ? <T color="textSecondary">没有。</T> : null}
      {card.events.map((e, i) => (
        <View key={`${e.url}-${i}`} style={styles.gapOne}>
          {i > 0 ? <Divider /> : null}
          <Pressable accessibilityRole="link" onPress={() => openFiling(e)} style={styles.event}>
            <View style={[styles.dot, { backgroundColor: theme[TIER_COLOR[e.tier ?? 'headline']] }]} />
            <View style={styles.flex}>
              <T variant="bodyBold">
                {e.form} · {shortDate(e.filed)}
              </T>
              <T>{e.labels}</T>
              {e.snippet ? (
                <T variant="small" color="textSecondary" numberOfLines={4}>
                  {e.snippet}
                </T>
              ) : null}
            </View>
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

export function InsiderCard({ card, onLayout }: { card: CardData; onLayout?: OnLayout }) {
  const ins = card.insider;
  // 公司才有 Form 4；ETF、指数（SEC 的公司表里查不到名字）不给入口
  if (!card.row.name && !ins && !card.insider_error) return null;
  return (
    <Card onLayout={onLayout}>
      <SectionTitle
        right={
          <Link href={{ pathname: '/insider/[symbol]', params: { symbol: card.ticker } }} asChild>
            <Pressable accessibilityRole="button" accessibilityLabel={`${card.ticker} 全部内部人交易`} hitSlop={8}>
              <T variant="small" color="accent">
                全部交易 ›
              </T>
            </Pressable>
          </Link>
        }>
        内部人交易{ins?.window_days ? ` · 近 ${ins.window_days} 天买入` : ''}
      </SectionTitle>
      {card.insider_error ? <T color="textSecondary">这次没取到：{card.insider_error}</T> : null}
      {ins ? (
        <>
          <View style={styles.stats}>
            <Stat label="人数" value={String(ins.n_buyers ?? '—')} />
            <Stat label="合计" value={usdShort(ins.value)} />
            <Stat label="均价" value={price(ins.avg_price)} />
          </View>
          {ins.cluster ? (
            <T variant="small" color="textSecondary">
              多人在相近时间买入。
            </T>
          ) : null}
          {ins.value == null ? (
            <T variant="small" color="textMuted">
              申报里没有可比的成交价，算不出金额和均价。
            </T>
          ) : null}
        </>
      ) : card.insider_error ? null : (
        <T color="textSecondary">最近一份扫描里没有公开市场买入。卖出、授予、行权在「全部交易」里。</T>
      )}
    </Card>
  );
}

/** 最近一次定价增发和 ATM。要去 SEC 翻招股书，单独取，不拖住上面的卡片。 */
function OfferingCard({ card }: { card: CardData }) {
  const isCompany = !!card.row.name;
  const { data, error, isPending } = useOffering(card.ticker, isCompany);
  if (!isCompany) return null;
  return (
    <Card>
      <SectionTitle>增发</SectionTitle>
      {isPending ? (
        <T color="textSecondary">正在查近三年的招股书…</T>
      ) : !data ? (
        <T color="textSecondary">{error?.message ?? '读取失败'}</T>
      ) : (
        <>
          <T variant="bodyBold">{data.headline}</T>
          {data.lines.map((line, i) => (
            <Pressable
              key={`${line.text}-${i}`}
              accessibilityRole={line.url ? 'link' : 'text'}
              onPress={() => {
                // 只开 SEC 的 https 链接
                if (line.url?.startsWith('https://www.sec.gov/')) Linking.openURL(line.url);
              }}>
              <T variant="small" color="textSecondary">
                {line.text}
                {line.url ? ' ›' : ''}
              </T>
            </Pressable>
          ))}
          {data.caveats.map((c) => (
            <T key={c} variant="small" color="textMuted">
              {c}
            </T>
          ))}
          {data.warning ? (
            <T variant="small" color="warn">
              {data.warning}
            </T>
          ) : null}
        </>
      )}
    </Card>
  );
}

function VolumeCard({ card }: { card: CardData }) {
  const vp = card.vp;
  if (!vp) return null;
  const windows = (['3M', '6M', '12M'] as const).filter((w) => vp[w]);
  if (!windows.length) return null;
  return (
    <Card>
      <SectionTitle>成交量分布</SectionTitle>
      {windows.map((w) => {
        const p = vp[w]!;
        return (
          <View key={w} style={styles.stats}>
            <Stat label={`${w} 成交最密价`} value={price(p.poc)} />
            <Stat
              label="七成成交区间"
              value={p.val != null && p.vah != null ? `${price(p.val)}–${price(p.vah)}` : '—'}
            />
          </View>
        );
      })}
      <T variant="small" color="textMuted">
        只是描述成交集中在哪，不代表支撑或阻力。
      </T>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerButton: { paddingHorizontal: Spacing.two },
  linkCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  quote: { gap: Spacing.three, paddingTop: Spacing.one, paddingBottom: Spacing.two },
  quoteTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  quoteName: { flex: 1, gap: 2 },
  quoteTicker: { fontSize: 22, lineHeight: 28 },
  quoteRight: { alignItems: 'flex-end' },
  quoteChange: { fontSize: 14, fontVariant: ['tabular-nums'] },
  quoteMeta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  gapOne: { gap: Spacing.one },
  notesToggle: { alignSelf: 'flex-start' },
  zoneLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  form: { gap: Spacing.two, marginTop: Spacing.two },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  watchToggle: { gap: Spacing.two },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  watchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  stats: { flexDirection: 'row', gap: Spacing.three },
  stat: { flex: 1, gap: 2 },
  event: { flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
});

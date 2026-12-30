/**
 * 个股页的「财报速看」卡片：最近一份业绩新闻稿里各项指标的实际数、和预期差多少、要点；
 * 还没出财报时显示下次财报前的预期。数字和判定都是服务器给的，这里只管摆。
 */
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { Card, Divider, SectionTitle, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Brief, BriefRow, BriefSegment, BriefSegments, Earnings, EarningsUpcoming } from '@/lib/api';
import {
  cardMode,
  filedLine,
  hasUpcoming,
  provenance,
  secUrl,
  shareText,
  splitRows,
  upcomingLine,
  verdictColor,
  verdictLine,
  yoyText,
} from '@/lib/earnings';
import { todayET } from '@/lib/feed';
import { useTheme } from '@/hooks/use-theme';
import { useEarnings } from '@/lib/queries';

type OnLayout = (e: LayoutChangeEvent) => void;

/**
 * 每只票都问一次（服务器只读存好的文件，很快）。不按「是不是公司」先筛：公司名表偶尔取不到，
 * 那时有内容也会被挡掉。ETF、指数、没开这个功能的服务器回来的是空的，这里什么都不画。
 */
export function EarningsCard({ ticker, onLayout }: { ticker: string; onLayout?: OnLayout }) {
  const { data, error } = useEarnings(ticker);
  // 404（老服务器）已经在 useEarnings 里变成 null；别的失败（超时、500）要说出来，
  // 不然和「这只票没有财报内容」看起来一样
  if (error && data === undefined) return <EarningsError message={error.message} onLayout={onLayout} />;
  return <EarningsView data={data} onLayout={onLayout} />;
}

export function EarningsError({ message, onLayout }: { message?: string; onLayout?: OnLayout }) {
  return (
    <Card onLayout={onLayout}>
      <SectionTitle>财报速看</SectionTitle>
      <T color="textSecondary">{message || '读取失败'}</T>
    </Card>
  );
}

/** 不带取数的那一半，好测。 */
export function EarningsView({
  data,
  today = todayET(),
  onLayout,
}: {
  data: Earnings | null | undefined;
  today?: string | null;
  onLayout?: OnLayout;
}) {
  const mode = cardMode(data);
  if (mode === 'hidden' || !data) return null;
  const brief = data.brief;
  const source = secUrl(brief?.urls.exhibit) ?? secUrl(brief?.urls.index);
  return (
    <Card onLayout={onLayout}>
      <SectionTitle
        right={
          source ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="打开新闻稿原文"
              onPress={() => void Linking.openURL(source)}
              hitSlop={8}>
              <T variant="small" color="accent">
                原文 ›
              </T>
            </Pressable>
          ) : null
        }>
        财报速看
      </SectionTitle>
      {mode === 'upcoming' ? (
        <Upcoming up={data.upcoming!} today={today} watching={data.watching} />
      ) : mode === 'notice' ? (
        <Notice brief={brief!} />
      ) : (
        <BriefBody brief={brief!} />
      )}
      {mode !== 'upcoming' && hasUpcoming(data.upcoming) && data.upcoming.date ? (
        <T variant="small" color="textMuted">
          下次财报 {upcomingLine(data.upcoming, today)}
          {data.upcoming.revenue ? ` · 预期营收 ${data.upcoming.revenue}` : ''}
          {data.upcoming.eps ? ` · 预期 EPS ${data.upcoming.eps}` : ''}
        </T>
      ) : null}
    </Card>
  );
}

function Upcoming({ up, today, watching }: { up: EarningsUpcoming; today: string | null; watching: boolean }) {
  return (
    <>
      <T variant="bodyBold">下次财报 {upcomingLine(up, today)}</T>
      <View style={styles.stats}>
        <Stat label="预期营收" value={up.revenue ?? '—'} />
        <Stat label="预期 EPS" value={up.eps ?? '—'} />
        <Stat label="分析师" value={up.analysts != null ? `${up.analysts} 位` : '—'} />
      </View>
      <T variant="small" color="textMuted">
        {watching
          ? '业绩新闻稿一到 SEC，这里会换成实际数和它们同预期的差距。'
          : '服务器现在没在盯业绩公告，出了财报这里不会自动更新。'}
      </T>
    </>
  );
}

/** 这一份没抽出数字：一句话（事先存的预期 + 为什么），原文链接在标题右边 */
function Notice({ brief }: { brief: Brief }) {
  return (
    <>
      <T variant="bodyBold">{brief.title}</T>
      <T variant="small" color="textMuted">
        {filedLine(brief)}
      </T>
      {brief.body ? <T color="textSecondary">{brief.body}</T> : null}
    </>
  );
}

function BriefBody({ brief }: { brief: Brief }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const { shown, more } = splitRows(brief.rows);
  const rows = all ? [...shown, ...more] : shown;
  return (
    <>
      <View style={styles.gapHalf}>
        <T variant="bodyBold">{brief.fiscal_period ? `${brief.fiscal_period} 业绩` : brief.title}</T>
        <T variant="small" color="textMuted">
          {filedLine(brief)}
        </T>
      </View>
      {brief.summary ? <T color="textSecondary">{brief.summary}</T> : null}

      <View>
        {rows.map((row, i) => (
          <View key={row.key}>
            {i > 0 ? <Divider /> : null}
            <MetricRow row={row} />
          </View>
        ))}
      </View>
      {more.length ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: all }}
          accessibilityLabel={all ? '收起更多指标' : '展开更多指标'}
          onPress={() => setAll(!all)}
          hitSlop={8}
          style={styles.toggle}>
          <T variant="small" color="accent">
            {all ? '收起' : `更多指标（${more.length} 项）`}
          </T>
        </Pressable>
      ) : null}
      {rows.some((r) => !r.expected) ? (
        <T variant="small" color="textMuted">
          右边没写预期的项目没有可比的预期数据，只列实际数。
        </T>
      ) : null}

      {brief.segments?.rows.length ? <Segments data={brief.segments} /> : null}

      {brief.points.length ? (
        <View style={styles.gapOne}>
          <T variant="small" color="textSecondary">
            要点
          </T>
          {brief.points.map((p) => (
            <View key={p.text} style={styles.point}>
              <T color="textMuted">·</T>
              <T style={styles.flex}>{p.text}</T>
            </View>
          ))}
        </View>
      ) : null}

      {brief.highlights.length ? (
        <View style={styles.highlights}>
          {brief.highlights.map((h) => (
            <View key={h.label} style={styles.highlight}>
              <T variant="caption" color="textMuted" numberOfLines={2}>
                {h.label}
              </T>
              <T variant="number">
                {h.raw}
                {h.unit}
              </T>
            </View>
          ))}
        </View>
      ) : null}

      {brief.notes.map((n) => (
        <T key={n} variant="small" color="textSecondary">
          {n}
        </T>
      ))}

      {brief.sources.length || brief.points.length ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={open ? '收起数字出处' : '展开数字出处'}
            onPress={() => setOpen(!open)}
            hitSlop={8}
            style={styles.toggle}>
            <T variant="small" color="accent">
              {open ? '收起' : '数字出处（新闻稿原句）'}
            </T>
          </Pressable>
          {open ? (
            <View style={styles.gapTwo}>
              {brief.sources.map((s, i) => (
                <Source key={`${s.label}-${i}`} label={`${s.label} ${s.raw}`} quote={s.quote} />
              ))}
              {brief.points.map((p) => (
                <Source key={p.text} label={p.text} quote={p.quote} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <T variant="small" color="textMuted">
        {provenance(brief)}
      </T>
    </>
  );
}

/** 营收和利润由哪几个板块组成：各占多少、同比多少、利润率。没有预期可比，说明写在最下面 */
function Segments({ data }: { data: BriefSegments }) {
  return (
    <View style={styles.gapTwo}>
      <View style={styles.between}>
        <T variant="small" color="textSecondary">
          {data.rows.some((r) => r.profit) ? '营收和利润来自哪些板块' : '营收来自哪些板块'}
        </T>
        <T variant="small" color="textMuted">
          {data.source}
        </T>
      </View>
      {data.rows.map((s) => (
        <View key={s.key} style={styles.gapOne} accessible accessibilityLabel={segmentLabel(s)}>
          <View style={styles.between}>
            <T variant="bodyBold" style={styles.flex}>
              {s.label}
            </T>
            {s.margin ? (
              <T variant="small" color="textMuted">
                利润率 {s.margin}
                {s.margin_change ? `（${s.margin_change}）` : ''}
              </T>
            ) : null}
          </View>
          <Share name="营收" value={s.revenue} share={s.revenue_share} yoy={s.revenue_yoy} color="textMuted" />
          {s.profit ? (
            <Share name="利润" value={s.profit} share={s.profit_share} yoy={s.profit_yoy} color="accent" />
          ) : null}
        </View>
      ))}
      <T variant="small" color="textMuted">
        {data.note}
      </T>
    </View>
  );
}

function Share({
  name,
  value,
  share,
  yoy,
  color,
}: {
  name: string;
  value: string;
  share: number | null;
  yoy: string | null;
  color: 'textMuted' | 'accent';
}) {
  const theme = useTheme();
  return (
    <View style={styles.gapHalf}>
      <View style={styles.between}>
        <T variant="small" color="textSecondary">
          {name} {value}
          {share == null ? '' : ` · ${shareText(share)}`}
        </T>
        {yoy ? (
          <T variant="small" color="textSecondary">
            {yoyText(yoy)}
          </T>
        ) : null}
      </View>
      {share == null ? null : (
        <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.fill, { width: `${Math.min(100, share)}%`, backgroundColor: theme[color] }]} />
        </View>
      )}
    </View>
  );
}

function segmentLabel(s: BriefSegment): string {
  return [
    s.label,
    `营收 ${s.revenue}`,
    s.revenue_share == null ? null : shareText(s.revenue_share),
    s.revenue_yoy ? yoyText(s.revenue_yoy) : null,
    s.profit ? `营业利润 ${s.profit}` : null,
    s.profit_share == null ? null : shareText(s.profit_share),
    s.profit_yoy ? yoyText(s.profit_yoy) : null,
    s.margin ? `利润率 ${s.margin}` : null,
  ]
    .filter(Boolean)
    .join('，');
}

function MetricRow({ row }: { row: BriefRow }) {
  const line = verdictLine(row);
  return (
    <View style={styles.metric} accessible accessibilityLabel={metricLabel(row)}>
      <View style={styles.metricLeft}>
        <T variant="caption" color="textMuted">
          {row.label}
        </T>
        <T variant="number">{row.actual ?? '—'}</T>
        {row.yoy ? (
          <T variant="small" color="textMuted">
            同比 {row.yoy}
          </T>
        ) : null}
      </View>
      <View style={styles.metricRight}>
        {line ? (
          <T variant="number" color={verdictColor(row.verdict)}>
            {line}
          </T>
        ) : null}
        {row.expected ? (
          <T variant="small" color="textMuted">
            预期 {row.expected}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/** 读屏时一行读成一句话 */
function metricLabel(row: BriefRow): string {
  return [
    `${row.label} ${row.actual ?? '没有'}`,
    row.expected ? `预期 ${row.expected}` : '没有预期可比',
    verdictLine(row),
    row.yoy ? `同比 ${row.yoy}` : null,
  ]
    .filter(Boolean)
    .join('，');
}

function Source({ label, quote }: { label: string; quote: string }) {
  return (
    <View style={styles.gapHalf}>
      <T variant="small" color="textSecondary">
        {label}
      </T>
      <T variant="small" color="textMuted" selectable>
        “{quote}”
      </T>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <T variant="caption" color="textMuted">
        {label}
      </T>
      <T variant="number">{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapHalf: { gap: Spacing.half },
  gapOne: { gap: Spacing.one },
  gapTwo: { gap: Spacing.two },
  stats: { flexDirection: 'row', gap: Spacing.three },
  stat: { flex: 1, gap: 2 },
  metric: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  metricLeft: { flex: 1, gap: 2 },
  metricRight: { alignItems: 'flex-end', gap: 2, flexShrink: 1 },
  point: { flexDirection: 'row', gap: Spacing.two },
  highlights: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  // 一行两格：经营数字的名字长短不一，三格会挤
  highlight: { width: '45%', flexGrow: 1, gap: 2 },
  toggle: { alignSelf: 'flex-start' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.two },
  track: { height: 6, borderRadius: 999, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 999 },
});

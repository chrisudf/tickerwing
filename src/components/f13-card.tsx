/**
 * 个股页的「大佬动向 · 13F」卡片：建 / 加 / 减 / 清的家数横条、一句话结论、动得最大的三家。
 * 下一季的申报期里（季末已过、截止日未到），已经交了的几家单列在「抢先看」一段，不进上面的家数。
 * 服务器还没有 13F 数据（503）时整张卡不显示。
 */
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, SectionTitle, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, type F13, type F13Action, type F13ActionKind, type F13Early } from '@/lib/api';
import {
  actionColor,
  actionLabel,
  asofText,
  barSegments,
  coverageText,
  earlyTitle,
  hasEarly,
} from '@/lib/f13';
import { useF13 } from '@/lib/queries';

/** 横条配色：建 / 清用实色，加 / 减用同色的浅一档 */
export function useBarColor() {
  const theme = useTheme();
  return (kind: F13ActionKind) =>
    kind === 'new'
      ? theme.up
      : kind === 'add'
        ? `${theme.up}66`
        : kind === 'reduce'
          ? `${theme.down}66`
          : theme.down;
}

export function F13Bar({ data }: { data: Pick<F13, 'counts'> }) {
  const color = useBarColor();
  const segs = barSegments(data.counts);
  if (!segs.length) return null;
  const c = data.counts;
  return (
    <View style={styles.barWrap}>
      <View
        style={styles.bar}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`建仓 ${c.new} 家，加仓 ${c.add} 家，减仓 ${c.reduce} 家，清仓 ${c.sold} 家`}>
        {segs.map((s) => (
          <View key={s.kind} style={{ flex: s.share, backgroundColor: color(s.kind) }} />
        ))}
      </View>
      <View style={styles.legend}>
        <T variant="small" color="textSecondary">
          建 {c.new} · 加 {c.add}
        </T>
        <T variant="small" color="textSecondary">
          减 {c.reduce} · 清 {c.sold}
        </T>
      </View>
    </View>
  );
}

/** 卡片标题下那一行小字：哪一季、过去多久了。一直显示，免得被当成实时买卖。 */
export function F13Asof({ data }: { data: Pick<F13, 'period'> }) {
  return (
    <T variant="small" color="textMuted">
      {asofText(data.period)} · 季末快照，不是实时买卖
    </T>
  );
}

function ActionRow({ a }: { a: F13Action }) {
  return (
    <View style={styles.row}>
      <T numberOfLines={1} style={styles.flex}>
        {a.manager}
      </T>
      <T variant="number" color={actionColor(a)}>
        {actionLabel(a)}
      </T>
    </View>
  );
}

/** 抢先看：已交下一季的几家，和他们自己的本季比。和主卡片分开，免得被当成整体结论。 */
export function F13EarlySection({ early }: { early: F13Early }) {
  const theme = useTheme();
  return (
    <View style={[styles.early, { borderTopColor: theme.border }]}>
      <T variant="small" color="accent">
        {earlyTitle(early)}
      </T>
      <T variant="small" color="textMuted">
        只是一部分人，不计入上面的家数
      </T>
      <T>{early.summary}</T>
      {early.top.slice(0, 3).map((a) => (
        <ActionRow key={`e-${a.manager}-${a.firm}`} a={a} />
      ))}
      {!early.split.checked ? (
        <T variant="small" color="warn">
          这季有没有拆股没查到，加减比例按没拆算。
        </T>
      ) : null}
    </View>
  );
}

export function F13Card({ ticker }: { ticker: string }) {
  const { data, error, isPending } = useF13(ticker);
  if (error instanceof ApiError && (error.status === 503 || error.status === 404)) return null;
  const n = data?.actions.length ?? 0;
  return (
    <Card>
      <SectionTitle
        right={
          n ? (
            <Link href={{ pathname: '/f13/[symbol]', params: { symbol: ticker } }} asChild>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${ticker} 全部 13F 动作`}
                hitSlop={8}>
                <T variant="small" color="accent">
                  全部 {n} 家 ›
                </T>
              </Pressable>
            </Link>
          ) : null
        }>
        大佬动向 · 13F
      </SectionTitle>
      {isPending ? (
        <T color="textSecondary">读取中…</T>
      ) : !data ? (
        <T color="textSecondary">{error?.message ?? '读取失败'}</T>
      ) : (
        <>
          <F13Asof data={data} />
          <F13Bar data={data} />
          <T variant="bodyBold">{data.summary}</T>
          {data.top.map((a) => (
            <ActionRow key={`${a.manager}-${a.firm}`} a={a} />
          ))}
          {!data.split.checked ? (
            <T variant="small" color="warn">
              这季有没有拆股没查到，加减比例按没拆算。
            </T>
          ) : null}
          <T variant="meta" color="textMuted">
            {coverageText(data)}
          </T>
          {hasEarly(data) ? <F13EarlySection early={data.early} /> : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  barWrap: { gap: Spacing.one, marginTop: Spacing.one },
  bar: { flexDirection: 'row', height: 10, borderRadius: 4, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  flex: { flex: 1 },
  early: {
    gap: Spacing.one,
    marginTop: Spacing.one,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});

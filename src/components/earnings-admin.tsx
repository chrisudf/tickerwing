/**
 * 管理页的「财报速看」：轮询在不在跑、模型配了哪家、最近处理的几份；还能点一只票现在就跑一遍，
 * 配好 key 以后用它确认整条链是通的。老服务器没有这组接口时整块不显示。
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { KeyboardTextInput } from '@/components/keyboard';
import { Button, Card, Divider, SectionTitle, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { AdminEarnings, AdminEarningsRow } from '@/lib/api';
import { etStamp, llmLine, llmVerdict, statusLabel, usageLine } from '@/lib/earnings';
import { cleanTicker } from '@/lib/format';
import { useAdminEarnings, useRunEarnings } from '@/lib/queries';

export function EarningsAdminCard() {
  const theme = useTheme();
  const status = useAdminEarnings();
  const run = useRunEarnings();
  const [ticker, setTicker] = useState('');
  // 读取失败（不是老服务器的 404，那个已经是 null）：说出来，不要整块消失
  if (status.error && status.data === undefined)
    return (
      <Card>
        <SectionTitle>财报速看</SectionTitle>
        <T color="textSecondary">{status.error.message || '读取失败'}</T>
      </Card>
    );
  if (!status.data) return null; // 还没读到，或者老服务器没有这个功能
  const data = status.data;
  const symbol = cleanTicker(ticker);
  return (
    <Card>
      <SectionTitle>财报速看</SectionTitle>
      <StatusLines data={data} />

      <Divider />
      <T variant="small" color="textMuted">
        现在就把一只票最近一份业绩公告跑一遍：去 SEC 取新闻稿、调一次模型（按用量计费）、和预期比。不发推送。
        可能要一两分钟。
      </T>
      <View style={styles.form}>
        <KeyboardTextInput
          style={[
            styles.input,
            { color: theme.text, backgroundColor: theme.background, borderColor: theme.border },
          ]}
          value={ticker}
          onChangeText={setTicker}
          placeholder="代码，比如 NVDA"
          placeholderTextColor={theme.textMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={10}
          accessibilityLabel="要跑的股票代码"
        />
        <View style={styles.runButton}>
          <Button title="跑一遍" onPress={() => run.mutate(symbol)} disabled={!symbol} busy={run.isPending} />
        </View>
      </View>
      {run.error ? <T color="down">{run.error.message}</T> : null}
      {run.data && !run.isPending ? <RunResult row={run.data.record} /> : null}

      {data.recent.length ? (
        <>
          <Divider />
          <T variant="small" color="textSecondary">
            最近处理的
          </T>
          {data.recent.map((row) => (
            <RecentRow key={row.accession} row={row} />
          ))}
        </>
      ) : null}
    </Card>
  );
}

function StatusLines({ data }: { data: AdminEarnings }) {
  const llm = llmVerdict(data.llm);
  const last = etStamp(data.status.last_tick);
  return (
    <View style={styles.gapOne}>
      <Line
        label="盯业绩公告"
        value={
          !data.enabled
            ? '没开（服务器要设 MOBILE_EARNINGS=1）'
            : data.watching
              ? `在跑 · ${data.status.tickers ?? 0} 只票${last ? ` · 上一轮 ${last}` : ''}`
              : '开了，还没跑完第一轮'
        }
        warn={!data.enabled}
      />
      {data.status.error ? <Line label="轮询出错" value={data.status.error} warn /> : null}
      {data.status.poll_failures ? (
        <Line label="读申报列表" value={`连续 ${data.status.poll_failures} 轮没读成`} warn />
      ) : null}
      {data.status.hot?.length ? <Line label="今天前后出财报" value={data.status.hot.join('、')} /> : null}
      <Line label="模型" value={`${llmLine(data.llm.primary)} · ${llm.text}`} warn={!llm.ok} />
      {data.llm.fallback ? (
        <Line
          label="后备模型"
          value={`${llmLine(data.llm.fallback)}${data.llm.fallback.problem ? ` · ${data.llm.fallback.problem}` : ''}`}
          warn={!!data.llm.fallback.problem}
        />
      ) : null}
      <Line
        label="心跳"
        value={
          !data.heartbeat.configured
            ? '没配（服务器挂了不会有人告诉你）'
            : data.heartbeat.error
              ? `没报上去：${data.heartbeat.error}`
              : etStamp(data.heartbeat.last_ok)
                ? `上次报平安 ${etStamp(data.heartbeat.last_ok)}`
                : '配了，还没报过'
        }
        warn={!!data.heartbeat.error}
      />
    </View>
  );
}

function Line({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.line}>
      <T variant="small" color="textMuted" style={styles.lineLabel}>
        {label}
      </T>
      <T variant="small" color={warn ? 'warn' : 'text'} style={styles.flex} selectable>
        {value}
      </T>
    </View>
  );
}

/** 刚跑完的那一份：成了显示推送里会出现的那两行，没成显示原因 */
function RunResult({ row }: { row: AdminEarningsRow }) {
  const theme = useTheme();
  const ok = row.status === 'complete';
  const usage = usageLine(row);
  return (
    <View style={[styles.result, { backgroundColor: theme.backgroundElement }]}>
      <T variant="bodyBold" color={ok ? 'text' : 'warn'}>
        {row.ticker} · {statusLabel(row.status)}
      </T>
      {row.title ? <T>{row.title}</T> : null}
      {row.body ? <T color="textSecondary">{row.body}</T> : null}
      {row.error ? (
        <T variant="small" color="down" selectable>
          {row.error}
        </T>
      ) : null}
      {row.attempts.map((a, i) => (
        <T key={i} variant="small" color="textMuted" selectable>
          先试的 {a.provider} {a.model ?? ''} 没成：{a.error}
        </T>
      ))}
      {row.dropped.length ? (
        <T variant="small" color="textMuted">
          {row.dropped.length} 项和原文对不上，没用：{row.dropped.map((d) => d.field).join('、')}
        </T>
      ) : null}
      {usage ? (
        <T variant="small" color="textMuted">
          {usage}
        </T>
      ) : null}
      {ok ? (
        <T variant="small" color="textMuted">
          去这只票的页面看「财报速看」卡片。
        </T>
      ) : null}
    </View>
  );
}

function RecentRow({ row }: { row: AdminEarningsRow }) {
  const usage = usageLine(row);
  return (
    <View style={styles.gapHalf}>
      <T variant="small">
        {row.ticker} · {etStamp(row.accepted_at) ?? '时间不明'} ·{' '}
        <T variant="small" color={row.status === 'complete' ? 'textSecondary' : 'warn'}>
          {statusLabel(row.status)}
        </T>
      </T>
      {row.error ? (
        <T variant="small" color="down" numberOfLines={3}>
          {row.error}
        </T>
      ) : null}
      {usage ? (
        <T variant="small" color="textMuted">
          {usage}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapHalf: { gap: Spacing.half },
  gapOne: { gap: Spacing.one },
  line: { flexDirection: 'row', gap: Spacing.two },
  lineLabel: { width: 96 },
  form: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    flex: 1,
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  runButton: { minWidth: 96 },
  result: { gap: Spacing.one, padding: Spacing.three, borderRadius: 12 },
});

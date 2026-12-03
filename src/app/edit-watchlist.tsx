import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { TickerIcon } from '@/components/ticker-icon';
import { Button, Card, Divider, Placeholder, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { cleanTicker } from '@/lib/format';
import { useCompanyLookup, useSaveWatchlist, useWatchlist } from '@/lib/queries';

export default function EditWatchlistScreen() {
  const { data, error, isPending, refetch } = useWatchlist();
  if (isPending) return <Placeholder loading />;
  if (!data) return <Placeholder message={error?.message ?? '读取失败'} onRetry={() => void refetch()} />;
  // 用服务器当前的名单做初值；key 保证名单被别处改了以后重新起一份草稿
  const tickers = data.rows.map((r) => r.ticker);
  return <Editor key={tickers.join(',')} initial={tickers} custom={data.custom} />;
}

function Editor({ initial, custom }: { initial: string[]; custom: boolean }) {
  const theme = useTheme();
  const router = useRouter();
  const save = useSaveWatchlist();
  const [list, setList] = useState(initial);
  const [draft, setDraft] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const lookup = useCompanyLookup();
  // 查不到公司名的代码：说清原因，等用户点「仍然添加」
  const [unverified, setUnverified] = useState<{ ticker: string; why: string } | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const dirty = list.join(',') !== initial.join(',');

  const push = (t: string, note: string) => {
    setList((prev) => (prev.includes(t) ? prev : [...prev, t]));
    setDraft('');
    setUnverified(null);
    setAdded(note);
  };

  const add = () => {
    const t = cleanTicker(draft);
    if (!t) return;
    setUnverified(null);
    setAdded(null);
    if (!/^[A-Z.\-]{1,10}$/.test(t)) {
      setAddError('代码只能是字母、点和横线，最多 10 位');
      return;
    }
    if (list.includes(t)) {
      setAddError(`${t} 已经在名单里`);
      return;
    }
    setAddError(null);
    // 先去 SEC 的公司表里核对一下：查到了直接加；查不到不拦，但要用户自己确认
    // （ETF 和指数本来就不在那张表里，QQQ、GLD 都查不到）
    lookup.mutate(t, {
      onSuccess: (c) => {
        if (c.found) {
          push(t, `已加 ${t} · ${c.name}${c.in_scan ? '' : '。下一次扫描后才有数据'}`);
        } else {
          setUnverified({
            ticker: t,
            why: c.table_loaded
              ? `SEC 的公司表里没有 ${t}：可能是 ETF、指数，也可能是写错了。`
              : `这次没取到 SEC 的公司表，没法核对 ${t}。`,
          });
        }
      },
      onError: () => setUnverified({ ticker: t, why: `查公司名失败，没法核对 ${t}。` }),
    });
  };

  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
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
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <T variant="small" color="textMuted">
          {custom ? '你改过名单。' : '现在跟随默认名单；保存后就变成你自己的名单。'}
          默认名单以外的票也可以加，下一次扫描后才有数据；它们没有默认价值区，要自己填。
        </T>

        <View style={styles.addRow}>
          <TextInput
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.card, borderColor: theme.border },
            ]}
            value={draft}
            onChangeText={(text) => setDraft(text.toUpperCase())}
            placeholder="加一只，比如 AAPL"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            onSubmitEditing={add}
            accessibilityLabel="要加的股票代码"
          />
          <Button title="添加" kind="secondary" onPress={add} busy={lookup.isPending} />
        </View>
        {addError ? <T color="down">{addError}</T> : null}
        {unverified ? (
          <View style={styles.unverified}>
            <T color="warn">{unverified.why}</T>
            <Button
              title={`仍然添加 ${unverified.ticker}`}
              kind="secondary"
              onPress={() => push(unverified.ticker, `已加 ${unverified.ticker}（没核对过）`)}
            />
          </View>
        ) : null}
        {added ? (
          <T variant="small" color="textSecondary">
            {added}。记得点下面的「保存」。
          </T>
        ) : null}

        <Card style={styles.list}>
          {list.map((t, i) => (
            <View key={t}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.item}>
                <TickerIcon ticker={t} size={32} />
                <T variant="bodyBold" style={styles.flex}>
                  {t}
                </T>
                <IconButton label={`${t} 上移`} text="↑" onPress={() => move(i, -1)} disabled={i === 0} />
                <IconButton
                  label={`${t} 下移`}
                  text="↓"
                  onPress={() => move(i, 1)}
                  disabled={i === list.length - 1}
                />
                <IconButton label={`移除 ${t}`} text="移除" danger onPress={() => setList(list.filter((x) => x !== t))} />
              </View>
            </View>
          ))}
          {!list.length ? <T color="textSecondary">名单不能为空，至少留一只。</T> : null}
        </Card>

        {save.error ? <T color="down">{save.error.message}</T> : null}
        <Button
          title="保存"
          onPress={() => save.mutate(list, { onSuccess: close })}
          disabled={!dirty || !list.length}
          busy={save.isPending}
        />
        {custom ? (
          <Button
            title="恢复默认名单"
            kind="danger"
            onPress={() => save.mutate(null, { onSuccess: close })}
            disabled={save.isPending}
          />
        ) : null}
      </ScrollView>
    </>
  );
}

function IconButton({
  label,
  text,
  onPress,
  disabled,
  danger,
}: {
  label: string;
  text: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={[styles.iconButton, { opacity: disabled ? 0.3 : 1 }]}>
      <T color={danger ? 'down' : 'accent'}>{text}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerButton: { paddingHorizontal: Spacing.two },
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  unverified: { gap: Spacing.two },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  list: { gap: 0, paddingVertical: Spacing.one },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  flex: { flex: 1 },
  iconButton: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
});

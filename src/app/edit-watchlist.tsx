import * as Haptics from 'expo-haptics';
import { Stack, usePreventRemove, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedRef, useAnimatedStyle } from 'react-native-reanimated';
import Sortable, { useItemContext } from 'react-native-sortables';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { TickerIcon } from '@/components/ticker-icon';
import { Button, Card, Placeholder, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useTheme } from '@/hooks/use-theme';
import { confirm } from '@/lib/confirm';
import { cleanTicker, prettyName } from '@/lib/format';
import { removeSelected, toggleAll, toggleOne } from '@/lib/selection';
import { useCompanyLookup, useCompanySearch, useSaveWatchlist, useWatchlist } from '@/lib/queries';
import { TICKER_RE } from '@/lib/search';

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
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const save = useSaveWatchlist();
  const [list, setList] = useState(initial);
  // 勾选了要批量移除的票
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const lookup = useCompanyLookup();
  // 查不到公司名的代码：说清原因，等用户点「仍然添加」
  const [unverified, setUnverified] = useState<{ ticker: string; why: string } | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  // 边打字边按公司名找：不知道代码怎么写时，从下面列出来的里面点一只
  const term = useDebounced(draft.trim());
  const search = useCompanySearch(term.length >= 2 ? term : '');
  const suggestions =
    // isPlaceholderData：新词的结果还没回来，手上的是上一个词的（keepPreviousData），不能拿来点
    draft.trim().length >= 2 && term === draft.trim() && !search.isPlaceholderData
      ? (search.data?.results ?? []).filter((r) => !list.includes(r.ticker)).slice(0, 5)
      : [];

  const dirty = list.join(',') !== initial.join(',');
  // 用户已经说了「放弃改动」，或者是保存成功 / 恢复默认之后自己要走：不再拦
  const [allowLeave, setAllowLeave] = useState(false);

  // 改了没保存就要离开（点返回、安卓返回键、iOS 下滑关掉这一页）：先问一句，不然改动悄悄丢了
  const disablePrevention = usePreventRemove(dirty && !allowLeave, ({ repeat }) => {
    void confirm({
      title: '放弃没保存的改动？',
      message: '名单改过了但还没点「保存」。',
      confirm: '放弃改动',
      cancel: '继续编辑',
      destructive: true,
    }).then((ok) => {
      if (!ok) return;
      setAllowLeave(true);
      repeat();
    });
  });

  const close = () => {
    setAllowLeave(true);
    disablePrevention();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const canSave = dirty && list.length > 0 && !save.isPending;
  const allSelected = list.length > 0 && selected.size === list.length;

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
    if (!TICKER_RE.test(t)) {
      setAddError(
        suggestions.length
          ? '这不是代码的写法。按名字找的话，点下面列出的公司。'
          : '代码只能是字母、点和横线，最多 10 位',
      );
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

  const removeChosen = () => {
    setList(removeSelected(list, selected));
    setSelected(new Set());
    setAdded(null);
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="保存"
              accessibilityState={{ disabled: !canSave, busy: save.isPending }}
              onPress={() => save.mutate(list, { onSuccess: close })}
              disabled={!canSave}
              hitSlop={8}
              style={styles.headerButton}>
              {save.isPending ? (
                <ActivityIndicator color={theme.accent} />
              ) : (
                <T variant="bodyBold" color={canSave ? 'accent' : 'textMuted'}>
                  保存
                </T>
              )}
            </Pressable>
          ),
        }}
      />
      <Animated.ScrollView
        ref={scrollRef}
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
            placeholder="代码或公司名，比如 AAPL"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            onSubmitEditing={add}
            accessibilityLabel="要加的股票代码或公司名"
          />
          <Button title="添加" kind="secondary" onPress={add} busy={lookup.isPending} />
        </View>
        {suggestions.length ? (
          <Card style={styles.suggestions}>
            {suggestions.map((r) => (
              <Pressable
                key={r.ticker}
                accessibilityRole="button"
                accessibilityLabel={`添加 ${r.ticker} ${r.name ?? ''}`}
                onPress={() => {
                  setAddError(null);
                  push(r.ticker, `已加 ${r.ticker}${r.name ? ` · ${prettyName(r.name)}` : ''}`);
                }}
                style={styles.suggestion}>
                <T variant="bodyBold">{r.ticker}</T>
                <T variant="small" color="textSecondary" numberOfLines={1} style={styles.suggestionName}>
                  {prettyName(r.name) ?? ''}
                </T>
                <T variant="small" color="accent">
                  添加
                </T>
              </Pressable>
            ))}
          </Card>
        ) : null}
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
            {added}。改完点右上角「保存」。
          </T>
        ) : null}

        {/* 名单上方的操作条：全选 / 已选几只 / 批量移除 */}
        <View style={styles.toolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allSelected ? '取消全选' : '全选'}
            onPress={() => setSelected(toggleAll(list, selected))}
            disabled={!list.length}
            hitSlop={8}
            style={styles.toolbarLeft}>
            <Check on={allSelected} partial={selected.size > 0 && !allSelected} />
            <T variant="small" color="textSecondary">
              {selected.size ? `已选 ${selected.size} / ${list.length}` : `${list.length} 只`}
            </T>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`移除选中的 ${selected.size} 只`}
            onPress={removeChosen}
            disabled={!selected.size}
            hitSlop={8}
            style={({ pressed }) => [
              styles.removeButton,
              {
                backgroundColor: selected.size ? `${theme.down}1F` : theme.backgroundElement,
                opacity: pressed ? 0.7 : 1,
              },
            ]}>
            <T variant="small" color={selected.size ? 'down' : 'textMuted'}>
              {selected.size ? `移除 ${selected.size} 只` : '移除'}
            </T>
          </Pressable>
        </View>

        <Card style={styles.list}>
          {list.length ? (
            <Sortable.Grid
              columns={1}
              data={list}
              keyExtractor={(t) => t}
              renderItem={({ item, index }) => (
                <EditRow
                  ticker={item}
                  last={index === list.length - 1}
                  selected={selected.has(item)}
                  onToggle={() => setSelected(toggleOne(selected, item))}
                />
              )}
              customHandle
              scrollableRef={scrollRef}
              overDrag="vertical"
              dragActivationDelay={0}
              activeItemScale={1.02}
              activeItemShadowOpacity={0.16}
              inactiveItemOpacity={1}
              onDragStart={() => {
                if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              }}
              onDragEnd={({ data: next, fromIndex, toIndex }) => {
                if (fromIndex !== toIndex) setList(next);
              }}
            />
          ) : (
            <T color="textSecondary" style={styles.empty}>
              名单不能为空，至少留一只。
            </T>
          )}
        </Card>
        {list.length > 1 ? (
          <T variant="meta" color="textMuted" style={styles.hint}>
            点一行勾选 · 按住右边 ≡ 拖动排序
          </T>
        ) : null}

        {save.error ? <T color="down">{save.error.message}</T> : null}
        {custom ? (
          <Button
            title="恢复默认名单"
            kind="danger"
            onPress={async () => {
              const ok = await confirm({
                title: '恢复默认名单？',
                message: '你自己加的票和排的顺序都会丢掉，换回默认名单。自己填的价值区不受影响。',
                confirm: '恢复默认',
                destructive: true,
              });
              if (ok) save.mutate(null, { onSuccess: close });
            }}
            disabled={save.isPending}
          />
        ) : null}
      </Animated.ScrollView>
    </>
  );
}

/** 名单的一行：左边勾选框（点整行切换），右边拖动手柄。 */
function EditRow({
  ticker,
  last,
  selected,
  onToggle,
}: {
  ticker: string;
  last: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const { activationAnimationProgress } = useItemContext();
  // 被拎起来时变成一张浮起的卡片，分隔线隐去
  const lifted = useAnimatedStyle(() => ({
    backgroundColor: activationAnimationProgress.value > 0.01 ? theme.card : 'transparent',
    borderRadius: activationAnimationProgress.value * Radius.control,
  }));
  const rule = useAnimatedStyle(() => ({ opacity: 1 - activationAnimationProgress.value }));

  return (
    <Animated.View style={lifted}>
      <View style={styles.item}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`选中 ${ticker}`}
          accessibilityState={{ checked: selected }}
          onPress={onToggle}
          style={({ pressed }) => [styles.itemMain, { opacity: pressed ? 0.6 : 1 }]}>
          <Check on={selected} />
          <TickerIcon ticker={ticker} size={32} />
          <T variant="bodyBold" style={styles.flex}>
            {ticker}
          </T>
        </Pressable>
        <Sortable.Handle>
          <View
            accessible
            accessibilityLabel={`拖动 ${ticker} 排序`}
            hitSlop={8}
            style={styles.handle}>
            <Grip color={theme.textMuted} />
          </View>
        </Sortable.Handle>
      </View>
      {last ? null : <Animated.View style={[styles.rule, { backgroundColor: theme.border }, rule]} />}
    </Animated.View>
  );
}

/** 圆形勾选框：空心 / 实心带勾 / 部分选中（一道横线）。 */
function Check({ on, partial }: { on: boolean; partial?: boolean }) {
  const theme = useTheme();
  const filled = on || partial;
  return (
    <Svg width={22} height={22} viewBox="0 0 22 22">
      <Circle
        cx={11}
        cy={11}
        r={10}
        fill={filled ? theme.accent : 'none'}
        stroke={filled ? theme.accent : theme.textMuted}
        strokeWidth={1.5}
      />
      {on ? (
        <Path
          d="M6.5 11.5l3 3 6-6.5"
          fill="none"
          stroke={theme.background}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : partial ? (
        <Rect x={6.5} y={10.1} width={9} height={1.8} rx={0.9} fill={theme.background} />
      ) : null}
    </Svg>
  );
}

/** 拖动手柄：三道横线。 */
function Grip({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20">
      {[5, 10, 15].map((y) => (
        <Rect key={y} x={3} y={y - 0.9} width={14} height={1.8} rx={0.9} fill={color} />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  headerButton: { paddingHorizontal: Spacing.two, minWidth: 44, alignItems: 'flex-end' },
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
  suggestions: { gap: 0, paddingVertical: Spacing.one },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  suggestionName: { flex: 1 },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    marginBottom: -Spacing.two,
  },
  toolbarLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 },
  removeButton: {
    minHeight: 32,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: 0, paddingVertical: Spacing.one },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  itemMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  handle: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  rule: { height: StyleSheet.hairlineWidth, marginLeft: 34 },
  flex: { flex: 1 },
  empty: { paddingVertical: Spacing.two },
  hint: { textAlign: 'center', marginTop: -Spacing.two },
});

/**
 * 找股票：按代码或公司名搜，点一只进它的个股页（在那里可以加入名单）。
 * 名单以外的票也能看：个股页对任何代码都开得出来，只是以前没有入口。
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { KeyboardAvoid } from '@/components/keyboard';
import { TickerIcon } from '@/components/ticker-icon';
import { Card, Divider, T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useTheme } from '@/hooks/use-theme';
import { prettyName } from '@/lib/format';
import { useCompanySearch, useWatchlist } from '@/lib/queries';
import { directTicker, searchTerm } from '@/lib/search';

export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [text, setText] = useState('');
  const term = useDebounced(searchTerm(text));
  const search = useCompanySearch(term);
  const watchlist = useWatchlist();
  const mine = new Set(watchlist.data?.rows.map((r) => r.ticker));

  const typed = searchTerm(text);
  // 结果是上一个词的（还在等新的）：照样显示，但颜色淡一点
  const waiting = typed !== term || search.isFetching;
  const results = typed ? (search.data?.results ?? []) : [];
  const direct = waiting ? directTicker(typed, []) : directTicker(typed, results);

  const open = (ticker: string) =>
    router.push({ pathname: '/ticker/[symbol]', params: { symbol: ticker } });

  let note: string | null = null;
  if (!typed) note = '输代码或公司名，比如 NVDA、apple。名单以外的票也能看。';
  else if (search.error) note = `没搜成：${search.error.message}`;
  else if (search.data && !waiting) {
    if (!search.data.supported) note = '服务器还不支持按名字搜，直接输代码。';
    else if (!search.data.table_loaded) note = '服务器的公司表还没准备好，先直接输代码。';
    else if (!results.length) note = '没找到。换个写法，或者直接输代码。';
  }

  // 键盘开着时结果的后几行在键盘底下：让滚动区给键盘让位，拖一下结果就收起键盘
  return (
    <KeyboardAvoid>
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic">
        <View style={styles.inputRow}>
          <TextInput
            style={[
              styles.input,
              { color: theme.text, backgroundColor: theme.card, borderColor: theme.border },
            ]}
            value={text}
            onChangeText={setText}
            placeholder="代码或公司名"
            placeholderTextColor={theme.textMuted}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            onSubmitEditing={() => {
              // 回车：像代码就直接打开，不然打开第一条
              const t = directTicker(typed, []) ?? results[0]?.ticker;
              if (t) open(t);
            }}
            accessibilityLabel="找股票"
          />
          {typed && waiting ? <ActivityIndicator color={theme.textMuted} /> : null}
        </View>

        {note ? (
          <T variant="small" color={search.error ? 'down' : 'textMuted'}>
            {note}
          </T>
        ) : null}

        {direct || results.length ? (
          <Card style={[styles.list, waiting && results.length ? styles.waiting : null]}>
            {/* 搜到的在前；「按代码直接打开」垫在最后，搜不到时它是唯一的一行 */}
            {results.map((r, i) => (
              <View key={r.ticker}>
                {i > 0 ? <Divider /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${r.ticker} ${r.name ?? ''}`}
                  onPress={() => open(r.ticker)}
                  style={styles.row}>
                  <TickerIcon ticker={r.ticker} size={36} />
                  <View style={styles.rowText}>
                    <T variant="bodyBold">{r.ticker}</T>
                    {r.name ? (
                      <T variant="small" color="textSecondary" numberOfLines={1}>
                        {prettyName(r.name)}
                      </T>
                    ) : null}
                  </View>
                  {mine.has(r.ticker) ? (
                    <T variant="caption" color="textMuted">
                      在名单里
                    </T>
                  ) : null}
                  <T color="textMuted">›</T>
                </Pressable>
              </View>
            ))}
            {direct ? (
              <>
                {results.length ? <Divider /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`直接打开 ${direct}`}
                  onPress={() => open(direct)}
                  style={styles.row}>
                  <TickerIcon ticker={direct} size={36} />
                  <View style={styles.rowText}>
                    <T variant="bodyBold">{direct}</T>
                    <T variant="small" color="textMuted">
                      按代码直接打开
                    </T>
                  </View>
                  <T color="textMuted">›</T>
                </Pressable>
              </>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>
    </KeyboardAvoid>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  list: { gap: 0, paddingVertical: Spacing.one },
  waiting: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  rowText: { flex: 1, gap: 2 },
});

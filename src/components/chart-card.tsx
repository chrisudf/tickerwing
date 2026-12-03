/**
 * 一张图表卡片：标题、最新一期的数（文字）、图、可切换的表格视图。
 *
 * 表格视图是必须有的：提示框只是锦上添花，每个数都要能不靠点按读到；
 * 浅色模式下有几个系列色对比度偏低，也要靠它兜底。
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chart } from '@/components/chart';
import { Card, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { buildOption, formatUnit, otherColor, seriesColor, type Mode, type Series, type Unit } from '@/lib/chart-theme';

type Props = {
  title: string;
  /** 一句话说明口径，比如「毛利率以总营收为分母」 */
  note?: string;
  labels: string[];
  series: Series[];
  unit: Unit;
  kind: 'bar' | 'stack' | 'line';
  height?: number;
};

export function ChartCard({ title, note, labels, series, unit, kind, height = 200 }: Props) {
  const mode: Mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [table, setTable] = useState(false);

  // 整列都没数的系列不画（比如银行没有毛利率），也不占图例
  const shown = series.filter((s) => s.data.some((v) => v != null));
  if (!shown.length || !labels.length) {
    return (
      <Card>
        <T variant="small" color="textSecondary">
          {title}
        </T>
        <T color="textSecondary">申报里没有这项数据。</T>
      </Card>
    );
  }

  const last = labels.length - 1;
  const option = buildOption({ mode, labels, series: shown, unit, kind });

  return (
    <Card>
      <View style={styles.header}>
        <T variant="small" color="textSecondary">
          {title}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}：${table ? '看图' : '看表格'}`}
          onPress={() => setTable(!table)}
          hitSlop={8}>
          <T variant="small" color="accent">
            {table ? '图' : '表格'}
          </T>
        </Pressable>
      </View>

      {/* 最新一期的数用文字写出来：颜色只出现在小圆点上，文字用正文色 */}
      <View style={styles.latest}>
        <T variant="caption" color="textMuted">
          {labels[last]}
        </T>
        {shown.map((s) => (
          <View key={s.name} style={styles.latestItem}>
            <View style={[styles.swatch, { backgroundColor: s.slot == null ? otherColor(mode) : seriesColor(mode, s.slot) }]} />
            <T variant="small" numberOfLines={1}>
              {shown.length > 1 ? `${s.name} ` : ''}
              {formatUnit(unit, s.data[last])}
            </T>
          </View>
        ))}
      </View>

      {table ? (
        <DataTable labels={labels} series={shown} unit={unit} />
      ) : (
        <Chart option={option} height={height} />
      )}

      {note ? (
        <T variant="small" color="textMuted">
          {note}
        </T>
      ) : null}
      {/* 给读屏的：图是一张画，读不出来 */}
      <View accessible accessibilityLabel={`${title}，最新一期 ${labels[last]}：${shown.map((s) => `${s.name} ${formatUnit(unit, s.data[last])}`).join('，')}`} />
    </Card>
  );
}

function DataTable({ labels, series, unit }: { labels: string[]; series: Series[]; unit: Unit }) {
  const theme = useTheme();
  // 新的在上面：打开表格多半是想看最近几期
  const rows = labels.map((label, i) => ({ label, i })).reverse();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View>
        <View style={[styles.row, { borderColor: theme.border }]}>
          <T variant="caption" color="textMuted" style={styles.cellLabel}>
            期间
          </T>
          {series.map((s) => (
            <T key={s.name} variant="caption" color="textMuted" style={styles.cell} numberOfLines={2}>
              {s.name}
            </T>
          ))}
        </View>
        {rows.map(({ label, i }) => (
          <View key={label} style={[styles.row, { borderColor: theme.border }]}>
            <T variant="small" color="textSecondary" style={styles.cellLabel}>
              {label}
            </T>
            {series.map((s) => (
              <T key={s.name} variant="small" style={[styles.cell, styles.number]}>
                {formatUnit(unit, s.data[i])}
              </T>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  latest: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three, rowGap: 2 },
  latestItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  row: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  cellLabel: { width: 72 },
  cell: { width: 96, textAlign: 'right' },
  number: { fontVariant: ['tabular-nums'] },
});

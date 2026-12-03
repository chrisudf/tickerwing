/**
 * 价值区的小横条：中间一段是区间，圆点是现价。只表示相对位置，
 * 两头各留一个区间宽度，现价再远就贴边。
 */
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import type { Zone } from '@/lib/api';

/**
 * 圆点在横条上的位置（0 最左、1 最右；没有现价是 null）和它的颜色档。
 * 横条 = 三个区间宽度：左边一段、区间本身（中间三分之一）、右边一段。现价再远就贴边。
 */
export function zoneBarPosition(
  zone: { lo: number; hi: number },
  close: number | null,
): { at: number | null; tone: 'below' | 'inside' | 'above' | 'none' } {
  if (close == null) return { at: null, tone: 'none' };
  const width = zone.hi - zone.lo;
  const at = Math.min(1, Math.max(0, (close - (zone.lo - width)) / (width * 3)));
  return { at, tone: close < zone.lo ? 'below' : close <= zone.hi ? 'inside' : 'above' };
}

export function ZoneBar({ zone, close, height = 6 }: { zone: Zone; close: number | null; height?: number }) {
  const theme = useTheme();
  const { at, tone } = zoneBarPosition(zone, close);
  const dot = tone === 'below' ? theme.down : tone === 'inside' ? theme.warn : theme.textSecondary;

  return (
    <View style={[styles.track, { height, backgroundColor: theme.backgroundElement }]}>
      <View style={[styles.band, { backgroundColor: theme.backgroundSelected }]} />
      {at == null ? null : (
        <View
          style={[
            styles.dot,
            {
              left: `${at * 100}%`,
              width: height + 4,
              height: height + 4,
              marginLeft: -(height + 4) / 2,
              top: -2,
              backgroundColor: dot,
              borderColor: theme.card,
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { borderRadius: 999, position: 'relative', alignSelf: 'stretch' },
  band: { position: 'absolute', left: '33.33%', width: '33.34%', top: 0, bottom: 0 },
  dot: { position: 'absolute', borderRadius: 999, borderWidth: 1 },
});

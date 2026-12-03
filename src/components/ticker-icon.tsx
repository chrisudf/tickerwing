/**
 * 标的图标：圆角方块。图从自己的服务器取（`/api/m/logo/{ticker}`，服务器已经整理成统一的
 * 不透明方图），没有图或取不到时显示字母方块 —— 颜色由代码本身定，同一只票永远同一个颜色。
 */
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/lib/session';

// 字母方块的底色：都够深，白字压得住
const TILES = ['#3B5BDB', '#0C8599', '#2B8A3E', '#B7791F', '#C2410C', '#C2255C', '#7048E8', '#495057'];

// 这次运行里已经确认没有图的地址，换页面再回来不用重新问一遍
const missing = new Set<string>();

export function tileColor(ticker: string): string {
  let h = 0;
  for (let i = 0; i < ticker.length; i++) h = (h * 31 + ticker.charCodeAt(i)) >>> 0;
  return TILES[h % TILES.length];
}

/** 字母方块上写什么：代码里的字母，最多四个（BRK-B → BRKB）。 */
export function tileLetters(ticker: string): string {
  return ticker.replace(/[^A-Z]/g, '').slice(0, 4) || '?';
}

export function TickerIcon({ ticker, size = 44 }: { ticker: string; size?: number }) {
  const theme = useTheme();
  const { session } = useSession();
  const uri = session ? `${session.serverUrl}/api/m/logo/${encodeURIComponent(ticker)}` : null;
  const [failed, setFailed] = useState<string | null>(null);
  const radius = Math.round(size * 0.28);
  const box = { width: size, height: size, borderRadius: radius };

  if (!uri || failed === uri || missing.has(uri)) {
    const letters = tileLetters(ticker);
    return (
      <View style={[styles.center, box, { backgroundColor: tileColor(ticker) }]} accessible={false}>
        <Text
          style={[styles.letters, { fontSize: size * (letters.length > 3 ? 0.27 : letters.length > 2 ? 0.32 : 0.4) }]}
          numberOfLines={1}>
          {letters}
        </Text>
      </View>
    );
  }
  return (
    <Image
      accessible={false}
      testID="ticker-logo"
      source={{ uri }}
      style={[box, styles.image, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
      contentFit="cover"
      cachePolicy="disk"
      recyclingKey={ticker}
      transition={120}
      onError={() => {
        missing.add(uri);
        setFailed(uri);
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  image: { borderWidth: StyleSheet.hairlineWidth },
  letters: { color: '#FFFFFF', fontWeight: '700', letterSpacing: -0.2 },
});

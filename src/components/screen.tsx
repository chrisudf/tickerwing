import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing, WebTabBarHeight } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * tab 页里滚动列表的留白。
 *  - iOS：原生 tab 会给页面里第一个滚动视图自动让出刘海和 tab 栏，这里不再加
 *  - 安卓：底部系统已让；顶部状态栏由外面的 TabScreen 让（见下）
 *  - 网页：让出浮在上面的顶栏
 */
export function useTabScreenPadding() {
  const top = Platform.OS === 'web' ? WebTabBarHeight : 0;
  return {
    paddingTop: top + Spacing.three,
    paddingBottom: Spacing.five,
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  } as const;
}

/**
 * tab 页的最外层。只在安卓上起作用：安卓的状态栏是透明的、内容铺到屏幕顶，把留白放在
 * 滚动内容里的话，往上一滚文字就钻到时间和电量底下去了。所以让整个滚动区从状态栏下面开始。
 * iOS 不包这一层：系统靠「页面里第一个滚动视图」自动让位，多包一层可能让它找不到。
 */
export function TabScreen({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  if (Platform.OS !== 'android') return children;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.background,
        paddingTop: insets.top,
      }}>
      {children}
    </View>
  );
}

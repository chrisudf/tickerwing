import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, useWindowDimensions, View, type PressableProps } from 'react-native';

import { T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, WebTabBarHeight } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useFeedUnread } from '@/lib/queries';

/** 网页版的顶栏。网页版只用来在电脑上调试界面。 */
export default function AppTabs() {
  const theme = useTheme();
  const unread = useFeedUnread();
  // 内容区最宽 MaxContentWidth、居中：顶栏的按钮跟着内容区的左边对齐
  const { width } = useWindowDimensions();
  const side = Math.max(0, (width - MaxContentWidth) / 2) + Spacing.three;
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      {/*
        TabTrigger 必须直接放在 TabList（asChild 时是它的那一个子元素）下面：expo-router 只往下找这一层，
        中间再包一层 View 它就一个 tab 都找不到，顶栏点了没反应。
      */}
      <TabList asChild>
        {/* asChild 的子元素不接受样式数组，要先拍平 */}
        <View
          style={StyleSheet.flatten([
            styles.bar,
            { backgroundColor: theme.background, borderColor: theme.border, paddingHorizontal: side },
          ])}>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>自选</TabButton>
          </TabTrigger>
          <TabTrigger name="feed" href="/feed" asChild>
            <TabButton>{unread > 0 ? `动态 ${unread > 99 ? '99+' : unread}` : '动态'}</TabButton>
          </TabTrigger>
          <TabTrigger name="settings" href="/settings" asChild>
            <TabButton>设置</TabButton>
          </TabTrigger>
        </View>
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  const theme = useTheme();
  return (
    // TabTrigger asChild 传下来的 ref 类型比 Pressable 的宽，运行时是同一个东西
    <Pressable {...(props as PressableProps)}>
      <View
        style={[styles.button, { backgroundColor: isFocused ? theme.backgroundSelected : 'transparent' }]}>
        <T variant="small" color={isFocused ? 'text' : 'textSecondary'}>
          {children}
        </T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: WebTabBarHeight,
    flexDirection: 'row',
    alignItems: 'center',
    // TabList 自带 space-between，这里要盖掉
    justifyContent: 'flex-start',
    gap: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  button: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
  },
});

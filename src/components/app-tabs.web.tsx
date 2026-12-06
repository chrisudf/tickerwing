import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { T } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, WebTabBarHeight } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useFeedUnread } from '@/lib/queries';

/** 网页版的顶栏。网页版只用来在电脑上调试界面。 */
export default function AppTabs() {
  const theme = useTheme();
  const unread = useFeedUnread();
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        {/* asChild 的子元素不接受样式数组，要先拍平 */}
        <View
          style={StyleSheet.flatten([
            styles.bar,
            { backgroundColor: theme.background, borderColor: theme.border },
          ])}>
          <View style={styles.inner}>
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
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inner: {
    flexDirection: 'row',
    gap: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.three,
  },
  button: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
  },
});

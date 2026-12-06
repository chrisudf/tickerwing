import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { syncPush } from '@/lib/device';
import { QUOTES_KEY } from '@/lib/queries';
import { configureNotifications, useNotificationRouting } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';

SplashScreen.preventAutoHideAsync();
configureNotifications();

const DAY = 24 * 60 * 60 * 1000;

// 手机上「app 在不在前台」交给 react-query：切到后台时实时报价的轮询停下，回来时立刻刷一次
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
    return () => sub.remove();
  });
}

// 上一次看到的数据留在本机：没网时打开还能看到上一份扫描（一天只有几次扫描，旧一点没关系，
// 每块都带自己的数据时间）。登录 token 不在这里，在钥匙串里。
const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'query-cache' });

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 7 * DAY,
      // 网络抖动重试一次；服务器明确拒绝的（401 / 400 / 404）重试也没用
      retry: (failures, error) =>
        failures < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

function QueryLayer({ children }: { children: ReactNode }) {
  const { session, isLoading, signOut } = useSession();

  // token 被作废或过期：任何一个请求回 401 就退回登录页
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== 'updated' || event.action.type !== 'error') return;
        const { error } = event.action;
        if (error instanceof ApiError && error.status === 401) signOut();
      }),
    [signOut],
  );

  // 退出登录时清掉缓存，下一个登录的人不会看到上一个人的名单
  useEffect(() => {
    if (!isLoading && !session) queryClient.clear();
  }, [isLoading, session]);

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={{
        persister,
        maxAge: 7 * DAY,
        // 实时报价不落盘：离线打开时显示扫描里的价，不把几天前的报价当成实时的
        dehydrateOptions: { shouldDehydrateQuery: (q) => q.state.status === 'success' && q.queryKey[1] !== QUOTES_KEY },
      }}>
      {children}
    </PersistQueryClientProvider>
  );
}

function RootNavigator() {
  const { session, isLoading } = useSession();
  const theme = useTheme();

  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync();
  }, [isLoading]);

  // 登录着的时候：点通知跳到对应页面；启动时把这台设备的推送登记对一次账
  useNotificationRouting(!!session);
  useEffect(() => {
    if (session) syncPush(session);
  }, [session]);

  if (isLoading) return null;

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.background },
        headerTintColor: theme.text,
        headerShadowVisible: false,
        // 返回键只留箭头：上一页是 tab 时 iOS 会把路由组名「(tabs)」当标题显示
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: theme.background },
      }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="ticker/[symbol]" options={{ title: '' }} />
        <Stack.Screen name="financials/[symbol]" options={{ title: '' }} />
        <Stack.Screen name="insider/[symbol]" options={{ title: '' }} />
        <Stack.Screen name="f13/[symbol]" options={{ title: '' }} />
        <Stack.Screen name="edit-watchlist" options={{ presentation: 'modal', title: '编辑名单' }} />
        <Stack.Screen name="admin" options={{ title: '邀请和用户' }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    // 自选页的拖动排序靠手势库，它要求整棵树包在这个根里（手机上不包会直接报错）
    <GestureHandlerRootView style={styles.root}>
      <SessionProvider>
        <QueryLayer>
          <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
            <StatusBar style="auto" />
            <RootNavigator />
          </ThemeProvider>
        </QueryLayer>
      </SessionProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });

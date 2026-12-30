// 退出登录会摘掉这台手机的通知；同一个账号再登录要自动恢复，换了账号只提示、不自动开。
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { PushNudge } from '@/components/push-nudge';
import { request, type Session } from '@/lib/api';
import {
  disablePush,
  dismissPushNudge,
  enablePush,
  leavePush,
  pushNudge,
  registeredToken,
  syncPush,
} from '@/lib/device';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone', expoConfig: { extra: { eas: { projectId: 'p1' } } } },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));

jest.mock('@/lib/api', () => ({
  ...(jest.requireActual('@/lib/api') as object),
  request: jest.fn(),
}));

const mockDad: Session = { serverUrl: 'https://a.test', token: 't2', user: 'dad' };
jest.mock('@/lib/session', () => ({ useSession: () => ({ session: mockDad }) }));

const api = request as unknown as jest.Mock<(s: Session, path: string, o?: { method?: string }) => Promise<unknown>>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const N = Notifications as unknown as Record<string, jest.Mock<(...a: any[]) => any>>;
const mom = (token = 't1'): Session => ({ serverUrl: 'https://a.test', token, user: 'mom' });
const puts = () => api.mock.calls.filter((c) => c[2]?.method === 'PUT').map((c) => c[0].token);
const permission = (status: string) => N.getPermissionsAsync.mockResolvedValue({ status });

beforeEach(async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  await AsyncStorage.clear();
  api.mockReset();
  api.mockResolvedValue({});
  permission('granted');
});

describe('同一个账号', () => {
  test('退出时摘掉，再登录自动恢复', async () => {
    await enablePush(mom());
    await leavePush(mom());
    expect(api.mock.calls.at(-1)?.[2]?.method).toBe('DELETE');
    expect(await registeredToken()).toBeNull();
    await syncPush(mom('new'));
    expect(puts()).toEqual(['t1', 'new']);
    expect(await registeredToken()).not.toBeNull();
    expect(await pushNudge(mom('new'))).toBeNull();
  });

  test('登录过期被退出（服务器回 401）：再登录一样恢复', async () => {
    await enablePush(mom());
    api.mockRejectedValueOnce(new Error('401'));
    await leavePush(mom());
    await syncPush(mom('new'));
    expect(puts()).toEqual(['t1', 'new']);
  });

  test('自己关掉通知再退出：不恢复，也不提醒', async () => {
    await enablePush(mom());
    await disablePush(mom());
    await leavePush(mom());
    await syncPush(mom('new'));
    expect(puts()).toEqual(['t1']);
    expect(await pushNudge(mom('new'))).toBeNull();
  });

  test('恢复时没连上：下次启动再试', async () => {
    await enablePush(mom());
    await leavePush(mom());
    api.mockRejectedValueOnce(new Error('没网'));
    await syncPush(mom('new'));
    expect(await registeredToken()).toBeNull();
    await syncPush(mom('new'));
    expect(await registeredToken()).not.toBeNull();
  });

  test('系统里关了通知权限：不恢复，提醒去开', async () => {
    await enablePush(mom());
    await leavePush(mom());
    permission('denied');
    await syncPush(mom('new'));
    expect(puts()).toEqual(['t1']);
    expect(await pushNudge(mom('new'))).toBe('permission');
  });
});

describe('换了账号', () => {
  test('不自动开，提醒；不再提醒只管这个账号；换另一台服务器的同名账号也算换', async () => {
    await enablePush(mom());
    await leavePush(mom());
    await syncPush(mockDad);
    expect(puts()).toEqual(['t1']);
    expect(await pushNudge(mockDad)).toBe('other');
    await dismissPushNudge(mockDad);
    expect(await pushNudge(mockDad)).toBeNull();
    const elsewhere = { ...mom(), serverUrl: 'https://b.test' };
    await syncPush(elsewhere);
    expect(await pushNudge(elsewhere)).toBe('other');
    // 原来的账号回来，照样恢复
    await syncPush(mom('new'));
    expect(puts()).toEqual(['t1', 'new']);
  });

  test('从没开过通知的手机：不提醒', async () => {
    expect(await pushNudge(mockDad)).toBeNull();
  });

  test('卡片：点「开启通知」登记到现在这个账号，卡片收起', async () => {
    await enablePush(mom());
    await leavePush(mom());
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    await render(
      <QueryClientProvider client={qc}>
        <PushNudge />
      </QueryClientProvider>,
    );
    await screen.findByText('这台手机还没给这个账号开通知');
    await act(async () => {
      fireEvent.press(screen.getByLabelText('开启通知'));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(puts()).toEqual(['t1', 't2']);
    expect(screen.queryByText('这台手机还没给这个账号开通知')).toBeNull();
    qc.clear();
  });
});

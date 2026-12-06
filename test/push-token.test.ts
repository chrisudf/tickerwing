// 安卓登记推送：两个渠道、Firebase 设备号只读一次并原样交给 Expo、读不到时照旧只报 Expo token。
import { beforeAll, beforeEach, expect, jest, test } from '@jest/globals';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { ALERT_CHANNEL, getPushToken } from '@/lib/push';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'standalone', expoConfig: { extra: { eas: { projectId: 'p1' } } } },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const N = Notifications as unknown as Record<string, jest.Mock<(...a: any[]) => any>>;
const DEVICE = { type: 'android', data: 'fcm-device-token' };

beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { get: () => 'android' });
});

beforeEach(() => {
  jest.clearAllMocks();
  N.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
  N.getDevicePushTokenAsync = jest.fn(async () => DEVICE);
});

test('建 default 和高重要性的 alerts 两个渠道', async () => {
  await getPushToken(false);
  const calls = N.setNotificationChannelAsync.mock.calls;
  expect(calls.map((c) => c[0])).toEqual(['default', ALERT_CHANNEL]);
  expect(calls[1][1].importance).toBe(Notifications.AndroidImportance.HIGH);
});

test('设备号只读一次，同一个交给 Expo 换 token', async () => {
  const r = await getPushToken(false);
  expect(r).toEqual({ token: 'ExponentPushToken[test]', platform: 'android', fcm: 'fcm-device-token' });
  expect(N.getDevicePushTokenAsync).toHaveBeenCalledTimes(1);
  expect(N.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'p1', devicePushToken: DEVICE });
});

test('读不到设备号：不算失败，只报 Expo token', async () => {
  N.getDevicePushTokenAsync = jest.fn(async () => {
    throw new Error('no firebase');
  });
  const r = await getPushToken(false);
  expect(r).toEqual({ token: 'ExponentPushToken[test]', platform: 'android' });
  expect(N.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'p1' });
});

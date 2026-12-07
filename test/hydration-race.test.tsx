import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';

import { setColorConvention, useColorConvention } from '@/lib/color-convention';
import { useWatchlistView } from '@/lib/sorting';
import { forgetFeedSeen, useFeedSeen } from '@/lib/unread';

// 颜色和未读是模块级的仓库：每个测试文件各自一份，下面两条都是第一次用到它

/**
 * 本机存的偏好是异步读的：读回来之前用户已经动过手（或者已经退出登录），
 * 晚到的那份不能把用户刚做的覆盖掉、也不能把上一个人的记录放回去。
 */

/** 让下一次 AsyncStorage.getItem 挂着，直到手动放行 */
function holdGetItem(value: string | null) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  jest.spyOn(AsyncStorage, 'getItem').mockImplementationOnce(async () => {
    await gate;
    return value;
  });
  return async () => {
    release();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  };
}

beforeEach(() => {
  jest.restoreAllMocks();
});

describe('读盘晚到', () => {
  test('自选页排法：读回来之前点过的为准', async () => {
    const release = holdGetItem(JSON.stringify({ sort: 'up', filter: 'all' }));
    const { result } = await renderHook(() => useWatchlistView());
    await act(async () => result.current[1]({ sort: 'down', filter: 'zone' }));
    await release();
    expect(result.current[0]).toEqual({ sort: 'down', filter: 'zone' });
  });

  test('涨跌颜色：读回来之前选了默认的绿涨红跌，存着的红涨绿跌不能盖掉', async () => {
    const release = holdGetItem('red-up');
    const { result } = await renderHook(() => useColorConvention());
    await act(async () => setColorConvention('green-up'));
    await release();
    expect(result.current).toBe('green-up');
  });

  test('动态未读：退出登录后才读回来的，不放回内存', async () => {
    const release = holdGetItem(JSON.stringify(['a', 'b']));
    const { result } = await renderHook(() => useFeedSeen('https://a.test#dana'));
    await act(async () => forgetFeedSeen());
    await release();
    expect(result.current.loaded).toBe(false);
    expect(result.current.seen).toEqual([]);
  });
});

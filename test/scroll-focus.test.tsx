// 点财报速看的通知进来，滚到那张卡片：晚到的卡片、被上面的内容推下去、用户一碰就停。
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';

import { Spacing } from '@/constants/theme';
import { SETTLE_MS, useScrollToCard } from '@/lib/scroll-focus';

const scrollTo = jest.fn();
const ref = { current: { scrollTo } as unknown as ScrollViewInstance };
const at = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 300, height: 200 } } }) as LayoutChangeEvent;
const to = (y: number) => ({ y: y - Spacing.three, animated: true });

beforeEach(() => {
  jest.useFakeTimers();
  scrollTo.mockClear();
});
afterEach(() => {
  jest.useRealTimers();
});

async function mount(enabled = true) {
  const { result } = await renderHook(() => useScrollToCard(ref, enabled));
  return result;
}

test('卡片还没出来时不滚；出来了滚过去，被推下去了再对一次', async () => {
  const r = await mount();
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).not.toHaveBeenCalled();
  await act(async () => r.current.onCardLayout(at(900)));
  expect(scrollTo).toHaveBeenLastCalledWith(to(900));
  await act(async () => r.current.onCardLayout(at(1250)));
  expect(scrollTo).toHaveBeenLastCalledWith(to(1250));
});

test('下面的内容后到、页面变长：再对一次（之前滚不到位）', async () => {
  const r = await mount();
  await act(async () => r.current.onCardLayout(at(900)));
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).toHaveBeenCalledTimes(2);
});

test('用户碰了屏幕以后不再自动滚', async () => {
  const r = await mount();
  await act(async () => r.current.onCardLayout(at(900)));
  await act(async () => r.current.stop());
  await act(async () => r.current.onCardLayout(at(1250)));
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

test('卡片很晚才出来也会滚；滚到之后过一阵就不管了', async () => {
  const r = await mount();
  jest.advanceTimersByTime(SETTLE_MS * 3);
  await act(async () => r.current.onCardLayout(at(900)));
  expect(scrollTo).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(SETTLE_MS + 1);
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

test('不是从财报速看通知进来的：从不自动滚', async () => {
  const r = await mount(false);
  await act(async () => r.current.onCardLayout(at(900)));
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).not.toHaveBeenCalled();
});

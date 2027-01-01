// 点通知、点动态里的一条进来，滚到说这件事的卡片：晚到的卡片、被上面的内容推下去、用户一碰就停。
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';

import { Spacing } from '@/constants/theme';
import { focusCard, SETTLE_MS, useScrollToCard, type FocusCard } from '@/lib/scroll-focus';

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

async function mount(target: FocusCard | undefined = 'zone') {
  const { result } = await renderHook(() => useScrollToCard(ref, target));
  return result;
}

test('卡片还没出来时不滚；出来了滚过去，被推下去了再对一次', async () => {
  const r = await mount();
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).not.toHaveBeenCalled();
  await act(async () => r.current.cardLayout('zone')?.(at(900)));
  expect(scrollTo).toHaveBeenLastCalledWith(to(900));
  await act(async () => r.current.cardLayout('zone')?.(at(1250)));
  expect(scrollTo).toHaveBeenLastCalledWith(to(1250));
});

test('下面的内容后到、页面变长：再对一次（之前滚不到位）', async () => {
  const r = await mount();
  await act(async () => r.current.cardLayout('zone')?.(at(900)));
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).toHaveBeenCalledTimes(2);
});

test('用户碰了屏幕以后不再自动滚', async () => {
  const r = await mount();
  await act(async () => r.current.cardLayout('zone')?.(at(900)));
  await act(async () => r.current.stop());
  await act(async () => r.current.cardLayout('zone')?.(at(1250)));
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

test('卡片很晚才出来也会滚；滚到之后过一阵就不管了', async () => {
  const r = await mount();
  jest.advanceTimersByTime(SETTLE_MS * 3);
  await act(async () => r.current.cardLayout('zone')?.(at(900)));
  expect(scrollTo).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(SETTLE_MS + 1);
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

test('没有指定卡片：从不自动滚', async () => {
  const { result: r } = await renderHook(() => useScrollToCard(ref, undefined));
  await act(async () => r.current.cardLayout('zone')?.(at(900)));
  await act(async () => r.current.onContentSizeChange());
  expect(scrollTo).not.toHaveBeenCalled();
});

test('只有指定的那张卡片会量位置，别的卡片不会把页面拉走', async () => {
  const r = await mount('insider');
  for (const other of ['zone', 'alerts', 'tech', 'brief', 'events'] as const) {
    expect(r.current.cardLayout(other)).toBeUndefined();
  }
  await act(async () => r.current.cardLayout('insider')?.(at(2100)));
  expect(scrollTo).toHaveBeenLastCalledWith(to(2100));
});

test('focusCard 只认这几张；不认识的当没有', () => {
  for (const c of ['zone', 'alerts', 'tech', 'brief', 'events', 'insider']) expect(focusCard(c)).toBe(c);
  for (const c of ['valuation', '', 'toString', null, undefined, 1, ['zone'], { a: 1 }]) {
    expect(focusCard(c)).toBeUndefined();
  }
});

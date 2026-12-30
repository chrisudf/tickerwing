import { useCallback, useRef, type RefObject } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';

import { Spacing } from '@/constants/theme';

/** 个股页上能直接滚到的卡片。名字和服务器推送、动态里的 focus 一样（docs/mobile-api.md「推送」） */
const FOCUS_CARDS = ['zone', 'alerts', 'tech', 'brief', 'events', 'insider'] as const;
export type FocusCard = (typeof FOCUS_CARDS)[number];

/** 不认识的（比这个 app 新的服务器发的、网址里乱写的）当没有：页面照常打开，停在顶部 */
export function focusCard(value: unknown): FocusCard | undefined {
  return FOCUS_CARDS.find((c) => c === value);
}

/** 第一次滚到之后，还跟着位置变化修正多久 */
export const SETTLE_MS = 8000;

/**
 * 打开页面时直接滚到某张卡片（点通知、点动态里的一条进来用）。target 是 undefined 就不滚。
 *
 * 卡片和它上面的几张都是各自取数的，进页面那一刻目标多半还没出来，出来以后上面的卡片又会把它往下推；
 * 它下面的内容没到齐时还滚不到位。所以不是滚一次就完：目标的位置变了、整页变长了都重新对一次，
 * 直到用户自己碰了屏幕，或者过了 SETTLE_MS。
 *
 * 每张能滚到的卡片都接上 `onLayout={cardLayout('名字')}`，只有目标那张真的会量位置。
 * 卡片要是 ScrollView 内容的直接子元素（onLayout 的 y 是相对父元素的）。
 */
export function useScrollToCard(scrollRef: RefObject<ScrollViewInstance | null>, target: FocusCard | undefined) {
  const cardY = useRef<number | null>(null);
  const firstAt = useRef<number | null>(null);
  const stopped = useRef(false);

  const align = useCallback(() => {
    if (!target || stopped.current || cardY.current === null) return;
    const now = Date.now();
    firstAt.current ??= now;
    if (now - firstAt.current > SETTLE_MS) {
      stopped.current = true;
      return;
    }
    scrollRef.current?.scrollTo({ y: Math.max(0, cardY.current - Spacing.three), animated: true });
  }, [target, scrollRef]);

  const onTargetLayout = useCallback(
    (e: LayoutChangeEvent) => {
      cardY.current = e.nativeEvent.layout.y;
      align();
    },
    [align]
  );

  /** 用户碰了屏幕：从这一刻起页面归用户，不再自动滚 */
  const stop = useCallback(() => {
    stopped.current = true;
  }, []);

  const cardLayout = (card: FocusCard) => (card === target ? onTargetLayout : undefined);

  return { cardLayout, onContentSizeChange: align, stop };
}

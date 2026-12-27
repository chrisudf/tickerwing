import { useCallback, useRef, type RefObject } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';

import { Spacing } from '@/constants/theme';

/** 第一次滚到之后，还跟着位置变化修正多久 */
export const SETTLE_MS = 8000;

/**
 * 打开页面时直接滚到某张卡片（点通知进来用）。
 *
 * 卡片和它上面的几张都是各自取数的，进页面那一刻目标多半还没出来，出来以后上面的卡片又会把它往下推；
 * 它下面的内容没到齐时还滚不到位。所以不是滚一次就完：目标的位置变了、整页变长了都重新对一次，
 * 直到用户自己碰了屏幕，或者过了 SETTLE_MS。
 *
 * 目标卡片要是 ScrollView 内容的直接子元素（onLayout 的 y 是相对父元素的）。
 */
export function useScrollToCard(scrollRef: RefObject<ScrollViewInstance | null>, enabled: boolean) {
  const cardY = useRef<number | null>(null);
  const firstAt = useRef<number | null>(null);
  const stopped = useRef(false);

  const align = useCallback(() => {
    if (!enabled || stopped.current || cardY.current === null) return;
    const now = Date.now();
    firstAt.current ??= now;
    if (now - firstAt.current > SETTLE_MS) {
      stopped.current = true;
      return;
    }
    scrollRef.current?.scrollTo({ y: Math.max(0, cardY.current - Spacing.three), animated: true });
  }, [enabled, scrollRef]);

  const onCardLayout = useCallback(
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

  return { onCardLayout, onContentSizeChange: align, stop };
}

import { describe, expect, test } from '@jest/globals';

import type { FeedItem } from '@/lib/api';
import { filterFeed } from '@/lib/feed';
import { afterFeed, mergeSeen, unreadIds, type SeenState } from '@/lib/unread';

const state = (over: Partial<SeenState> = {}): SeenState => {
  const seen = over.seen ?? [];
  return { loaded: true, first: false, seen, seenSet: new Set(seen), fresh: new Set(), ...over };
};

describe('动态的未读', () => {
  test('没看过的 = id 不在记录里的，保持原来的顺序', () => {
    expect(unreadIds(['a', 'b', 'c'], new Set(['b']))).toEqual(['a', 'c']);
    expect(unreadIds([], new Set(['b']))).toEqual([]);
  });

  test('记录只增不重复；超过上限从最早的丢', () => {
    expect(mergeSeen(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(mergeSeen(['a', 'b', 'c'], ['d', 'e'], 4)).toEqual(['b', 'c', 'd', 'e']);
  });

  test('本机那份还没读出来：什么都不动', () => {
    const s = state({ loaded: false });
    expect(afterFeed(s, ['a'], true)).toBe(s);
  });

  test('第一次用：现有的全算看过，不标「新」', () => {
    const next = afterFeed(state({ first: true }), ['a', 'b'], false);
    expect(next.first).toBe(false);
    expect(next.seen).toEqual(['a', 'b']);
    expect(next.fresh.size).toBe(0);
    // 正看着动态页时也一样
    expect(afterFeed(state({ first: true }), ['a'], true).fresh.size).toBe(0);
  });

  test('没在看动态页：来了新的也不记成看过（tab 上的数字要留着）', () => {
    const s = state({ seen: ['a'] });
    expect(afterFeed(s, ['a', 'b'], false)).toBe(s);
  });

  test('打开动态页：新的记成看过，同时标「新」；再来一份一样的不变', () => {
    const s = state({ seen: ['a'] });
    const next = afterFeed(s, ['c', 'a', 'b'], true);
    expect(next.seen).toEqual(['a', 'c', 'b']);
    expect([...next.fresh]).toEqual(['c', 'b']);
    expect(afterFeed(next, ['c', 'a', 'b'], true)).toBe(next);
    // 停在这一页时又来一条：之前标的还在
    expect([...afterFeed(next, ['d', 'c'], true).fresh]).toEqual(['c', 'b', 'd']);
  });
});

describe('动态的类别筛选', () => {
  const item = (id: string, kind: string) => ({ id, kind }) as unknown as FeedItem;
  const items = [
    item('1', 'stop'),
    item('2', 'floor'),
    item('3', 'filing'),
    item('4', 'insider'),
    item('5', 'earnings'),
    item('6', 'exdiv'),
    item('7', 'state'),
    item('8', '以后才有的类别'),
    item('9', 'brief'),
  ];
  const ids = (f: Parameters<typeof filterFeed>[1]) => filterFeed(items, f).map((i) => i.id).join('');

  test('和设置页「通知」的四类同一套分法；不认识的类别只在「全部」里', () => {
    expect(ids('all')).toBe('123456789');
    expect(ids('state')).toBe('127');
    // 财报速看是业绩 8-K，归在申报里
    expect(ids('filing')).toBe('39');
    expect(ids('insider')).toBe('4');
    expect(ids('calendar')).toBe('56');
  });
});

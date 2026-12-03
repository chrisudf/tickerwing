import { describe, expect, it } from '@jest/globals';

import { removeSelected, toggleAll, toggleOne } from '@/lib/selection';

describe('编辑名单的多选', () => {
  it('勾一只、再点一次取消，不改原集合', () => {
    const empty = new Set<string>();
    const one = toggleOne(empty, 'NVDA');
    expect([...one]).toEqual(['NVDA']);
    expect(empty.size).toBe(0);
    expect(toggleOne(one, 'NVDA').size).toBe(0);
  });

  it('没全选时全选，全选了再点就全部取消', () => {
    const list = ['QQQ', 'NVDA', 'TSLA'];
    expect([...toggleAll(list, new Set(['NVDA']))]).toEqual(list);
    expect(toggleAll(list, new Set(list)).size).toBe(0);
    expect(toggleAll([], new Set()).size).toBe(0);
  });

  it('批量移除保留其余的顺序', () => {
    expect(removeSelected(['QQQ', 'NVDA', 'RKLB', 'GOOG'], new Set(['NVDA', 'GOOG']))).toEqual([
      'QQQ',
      'RKLB',
    ]);
  });
});

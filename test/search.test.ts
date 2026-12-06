import { describe, expect, test } from '@jest/globals';

import { directTicker, parseSearch, searchTerm, withTicker } from '@/lib/search';

describe('找股票', () => {
  test('搜索词：去首尾空白，最长 40 个字符', () => {
    expect(searchTerm('  apple  ')).toBe('apple');
    expect(searchTerm('x'.repeat(60))).toHaveLength(40);
    expect(searchTerm('   ')).toBe('');
  });

  test('新服务器的回应原样用；表没加载照实说', () => {
    expect(
      parseSearch({ results: [{ ticker: 'AAPL', name: 'Apple Inc.' }], table_loaded: true }),
    ).toEqual({ results: [{ ticker: 'AAPL', name: 'Apple Inc.' }], table_loaded: true, supported: true });
    expect(parseSearch({ results: [], table_loaded: false })).toEqual({
      results: [],
      table_loaded: false,
      supported: true,
    });
  });

  test('老服务器把这个地址当成「查代码 SEARCH」，回来的没有 results：算不支持', () => {
    const old = { ticker: 'SEARCH', name: null, found: false, in_scan: false, table_loaded: true };
    expect(parseSearch(old)).toEqual({ results: [], table_loaded: false, supported: false });
    expect(parseSearch(null).supported).toBe(false);
  });

  test('结果里混进不成样子的条目就丢掉', () => {
    const r = parseSearch({ results: [{ ticker: 'NVDA', name: null }, { name: '没有代码' }, null, 7] });
    expect(r.results).toEqual([{ ticker: 'NVDA', name: null }]);
  });

  test('输入像代码、结果里没有这一只：给一行直接打开', () => {
    expect(directTicker('pltr', [])).toBe('PLTR');
    expect(directTicker(' brk.b ', [{ ticker: 'AAPL', name: null }])).toBe('BRK.B');
    // 结果里已经有（点和横线当成一样）就不重复给
    expect(directTicker('brk.b', [{ ticker: 'BRK-B', name: 'Berkshire' }])).toBeNull();
    expect(directTicker('nvda', [{ ticker: 'NVDA', name: 'NVIDIA' }])).toBeNull();
    // 不像代码的不给
    expect(directTicker('apple inc', [])).toBeNull();
    expect(directTicker('苹果', [])).toBeNull();
    expect(directTicker('', [])).toBeNull();
    expect(directTicker('TOOLONGTICKER', [])).toBeNull();
    // 公司名整个是字母，但不是代码的长度：不当成代码
    expect(directTicker('palantir', [])).toBeNull();
    expect(directTicker('bf-b', [])).toBe('BF-B');
  });

  test('加入 / 移出名单：加的放最后，重复加和移不存在的都不变', () => {
    expect(withTicker(['NVDA', 'TSM'], 'PLTR', true)).toEqual(['NVDA', 'TSM', 'PLTR']);
    expect(withTicker(['NVDA', 'TSM'], 'TSM', true)).toEqual(['NVDA', 'TSM']);
    expect(withTicker(['NVDA', 'TSM'], 'NVDA', false)).toEqual(['TSM']);
    expect(withTicker(['NVDA'], 'AAPL', false)).toEqual(['NVDA']);
  });
});

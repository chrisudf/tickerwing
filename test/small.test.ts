import { describe, expect, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { tileColor, tileLetters } from '@/components/ticker-icon';
import { zoneBarPosition } from '@/components/zone-bar';
import { Colors, themeFor } from '@/constants/theme';
import { cacheScope } from '@/lib/api';
import { forgetPushToken, registeredToken } from '@/lib/device';
import { notificationLink, safeTarget } from '@/lib/push';
import { QUOTES_KEY, shouldPersistQuery } from '@/lib/queries';
import { parseSession } from '@/lib/session';

describe('价值区横条上的圆点', () => {
  const zone = { lo: 100, hi: 120 }; // 横条从 80 画到 140，中间三分之一是区间

  test('区间在中间三分之一', () => {
    expect(zoneBarPosition(zone, 100)).toEqual({ at: 1 / 3, tone: 'inside' });
    expect(zoneBarPosition(zone, 120).at).toBeCloseTo(2 / 3);
    expect(zoneBarPosition(zone, 110)).toEqual({ at: 0.5, tone: 'inside' });
  });

  test('下沿以下是红的，上沿以上是灰的；两头的边界算区内', () => {
    expect(zoneBarPosition(zone, 99.99).tone).toBe('below');
    expect(zoneBarPosition(zone, 100).tone).toBe('inside');
    expect(zoneBarPosition(zone, 120).tone).toBe('inside');
    expect(zoneBarPosition(zone, 120.01).tone).toBe('above');
  });

  test('离得再远也贴在边上，不跑出横条', () => {
    expect(zoneBarPosition(zone, 10)).toEqual({ at: 0, tone: 'below' });
    expect(zoneBarPosition(zone, 500)).toEqual({ at: 1, tone: 'above' });
    expect(zoneBarPosition(zone, 80).at).toBe(0);
    expect(zoneBarPosition(zone, 140).at).toBe(1);
  });

  test('没有现价就没有圆点', () => {
    expect(zoneBarPosition(zone, null)).toEqual({ at: null, tone: 'none' });
  });
});

describe('没有图标时的字母方块', () => {
  test('只留字母，最多四个', () => {
    expect(tileLetters('QQQ')).toBe('QQQ');
    expect(tileLetters('BRK-B')).toBe('BRKB');
    expect(tileLetters('GOOGL')).toBe('GOOG');
    expect(tileLetters('BF.B')).toBe('BFB');
    expect(tileLetters('-')).toBe('?');
  });

  test('同一只票永远同一个颜色，不同的票会分到不同颜色', () => {
    expect(tileColor('NVDA')).toBe(tileColor('NVDA'));
    expect(tileColor('NVDA')).toMatch(/^#[0-9A-F]{6}$/);
    const tickers = ['QQQ', 'NVDA', 'RKLB', 'GOOG', 'GLD', 'MSFT', 'SOFI', 'HOOD', 'COHR', 'TSM', 'ASML', 'TSLA'];
    expect(new Set(tickers.map(tileColor)).size).toBeGreaterThanOrEqual(4);
  });
});

describe('点通知跳到哪', () => {
  test('只认服务器会发的两种地址', () => {
    expect(safeTarget('/feed')).toBe('/feed');
    expect(safeTarget('/ticker/NVDA')).toEqual({ pathname: '/ticker/[symbol]', params: { symbol: 'NVDA' } });
    expect(safeTarget('/ticker/BRK-B')).toEqual({ pathname: '/ticker/[symbol]', params: { symbol: 'BRK-B' } });
  });

  test('别的一律不跳：外部链接、别的页面、带参数的、格式不对的代码', () => {
    for (const url of [
      'https://evil.example/',
      '//evil.example',
      '/settings',
      '/edit-watchlist',
      '/ticker/NVDA?x=1',
      '/ticker/NVDA/../../settings',
      '/ticker/nvda',
      '/ticker/' + 'A'.repeat(11),
      '/ticker/',
      '/feed/',
      '',
      null,
      undefined,
      42,
      { url: '/feed' },
    ]) {
      expect(safeTarget(url)).toBeNull();
    }
  });

  test('focus 只认那几张卡片；不认识的照常打开页面，不能因此不跳', () => {
    for (const focus of ['zone', 'alerts', 'tech', 'brief', 'events', 'insider']) {
      expect(safeTarget('/ticker/COST', focus)).toEqual({
        pathname: '/ticker/[symbol]',
        params: { symbol: 'COST', focus },
      });
    }
    for (const focus of ['valuation', '', null, undefined, 1, { a: 1 }]) {
      expect(safeTarget('/ticker/COST', focus)).toEqual({ pathname: '/ticker/[symbol]', params: { symbol: 'COST' } });
    }
    expect(safeTarget('/feed', 'brief')).toBe('/feed');
    expect(safeTarget('https://evil.example/', 'brief')).toBeNull();
  });

  test('跳转地址：Expo 的在 data，Firebase 直发的可能只在 dataString', () => {
    expect(notificationLink({ data: { url: '/feed' } }).url).toBe('/feed');
    expect(notificationLink({ data: { url: '/ticker/COST', focus: 'brief' } })).toEqual({
      url: '/ticker/COST',
      focus: 'brief',
    });
    expect(notificationLink({ data: {}, dataString: '{"url":"/ticker/COST","focus":"brief"}' })).toEqual({
      url: '/ticker/COST',
      focus: 'brief',
    });
    expect(notificationLink({ data: { url: '/feed' }, dataString: '{"url":"/x"}' }).url).toBe('/feed');
    for (const c of [undefined, {}, { data: null }, { dataString: 'not json' }, { dataString: 'null' }]) {
      expect(notificationLink(c).url).toBeUndefined();
    }
  });
});

describe('本机存的登录信息', () => {
  test('完整的才算', () => {
    expect(parseSession('{"serverUrl":"https://a.test","token":"t"}')).toEqual({
      serverUrl: 'https://a.test',
      token: 't',
    });
  });

  test('坏了、缺字段、类型不对都当没登录', () => {
    for (const raw of [null, '', 'not json', '{}', '{"serverUrl":"https://a.test"}', '{"serverUrl":1,"token":"t"}', 'null', '[]']) {
      expect(parseSession(raw)).toBeNull();
    }
  });
});

describe('本机缓存按人分开', () => {
  test('登录信息里的用户名留着，别的字段不留', () => {
    expect(parseSession('{"serverUrl":"https://a.test","token":"t","user":"dana","x":1}')).toEqual({
      serverUrl: 'https://a.test',
      token: 't',
      user: 'dana',
    });
    // 用户名不是字符串、是空的：当作没有
    expect(parseSession('{"serverUrl":"https://a.test","token":"t","user":7}')).toEqual({
      serverUrl: 'https://a.test',
      token: 't',
    });
  });

  test('缓存范围带用户名；还不知道用户名时只按服务器分', () => {
    expect(cacheScope({ serverUrl: 'https://a.test', user: 'dana' })).toBe('https://a.test#dana');
    expect(cacheScope({ serverUrl: 'https://a.test', user: 'amy' })).not.toBe(
      cacheScope({ serverUrl: 'https://a.test', user: 'dana' }),
    );
    expect(cacheScope({ serverUrl: 'https://a.test' })).toBe('https://a.test');
  });

  test('实时报价、管理页、/me 不存到本机，别的成功结果才存', () => {
    const scope = 'https://a.test#dana';
    expect(shouldPersistQuery([scope, 'watchlist'], 'success')).toBe(true);
    expect(shouldPersistQuery([scope, 'card', 'NVDA'], 'success')).toBe(true);
    expect(shouldPersistQuery([scope, 'watchlist'], 'error')).toBe(false);
    expect(shouldPersistQuery([scope, QUOTES_KEY, 'NVDA'], 'success')).toBe(false);
    expect(shouldPersistQuery([scope, 'admin', 'users'], 'success')).toBe(false);
    expect(shouldPersistQuery([scope, 'me'], 'success')).toBe(false);
  });

  test('删号后本机的推送登记也清掉', async () => {
    await AsyncStorage.setItem('push-token', 'ExponentPushToken[x]');
    expect(await registeredToken()).toBe('ExponentPushToken[x]');
    await forgetPushToken();
    expect(await registeredToken()).toBeNull();
  });
});

describe('涨跌颜色', () => {
  test('默认绿涨红跌；换成红涨绿跌只对调涨跌两色，别的颜色不动', () => {
    const green = themeFor('light', 'green-up');
    const red = themeFor('light', 'red-up');
    expect([green.rise, green.fall]).toEqual([Colors.light.up, Colors.light.down]);
    expect([red.rise, red.fall]).toEqual([Colors.light.down, Colors.light.up]);
    // 「好 / 坏」的颜色（确认、报错、危险按钮）不跟着换
    expect([red.up, red.down, red.urgent]).toEqual([green.up, green.down, green.urgent]);
    expect(themeFor('dark', 'red-up').rise).toBe(Colors.dark.down);
    // 同一种模式拿到的是同一个对象
    expect(themeFor('dark', 'red-up')).toBe(themeFor('dark', 'red-up'));
  });
});

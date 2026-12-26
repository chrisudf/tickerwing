import { describe, expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { InsiderCard } from '@/app/ticker/[symbol]';
import type { Card } from '@/lib/api';

// 这里只画一张卡片，没有路由容器；「全部交易」的链接原样画出里面的按钮
jest.mock('expo-router', () => ({
  Link: ({ children }: { children: unknown }) => children,
  Stack: { Screen: () => null },
}));

// ECharts 的包是 ESM，jest 里 import 不了；这张卡片用不到图
jest.mock('@/components/price-chart', () => ({ PriceChartCard: () => null }));

const NONE = /没有公开市场买入/;
const BUY = { n: 2, n_buyers: 1, value: 25_100, avg_price: 12.55, cluster: false, window_days: 30 };

function card(extra: Partial<Card>, name: string | null = 'Example Corp'): Card {
  return { ticker: 'DEMO', row: { ticker: 'DEMO', name, in_scan: true }, insider: null, ...extra } as Card;
}

describe('个股页的内部人卡片', () => {
  test('几万美元的买入按 K 写，不是 $0.0M', async () => {
    await render(<InsiderCard card={card({ insider: BUY, insider_error: null })} />);
    expect(screen.getByText('$25K')).toBeTruthy();
    expect(screen.queryByText(/没取到/)).toBeNull();
  });

  test('没查成：说明原因，不说「没有」', async () => {
    await render(<InsiderCard card={card({ insider_error: 'SEC 超时' })} />);
    expect(screen.getByText('这次没取到：SEC 超时')).toBeTruthy();
    expect(screen.queryByText(NONE)).toBeNull();
  });

  test('没查成又没有公司名：照样说明', async () => {
    await render(<InsiderCard card={card({ insider_error: 'SEC 超时' }, null)} />);
    expect(screen.getByText('这次没取到：SEC 超时')).toBeTruthy();
  });

  test('真没有，或者旧服务器没有这个字段：照旧说没有', async () => {
    await render(<InsiderCard card={card({ insider_error: null })} />);
    expect(screen.getByText(NONE)).toBeTruthy();
    await render(<InsiderCard card={card({})} />);
    expect(screen.getByText(NONE)).toBeTruthy();
    expect(screen.queryByText(/没取到/)).toBeNull();
  });

  test('ETF、指数（没有公司名）：不画', async () => {
    await render(<InsiderCard card={card({}, null)} />);
    expect(screen.toJSON()).toBeNull();
  });
});

import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TickerIcon } from '@/components/ticker-icon';
import { Button, Placeholder, StateBadge } from '@/components/ui';
import { ZoneBar } from '@/components/zone-bar';
import type { Session } from '@/lib/api';

// 图标要知道服务器地址，从登录状态里拿。测试里直接给一个假的
// （jest 只许替身引用名字以 mock 开头的外部变量）
let mockSession: Session | null = null;
jest.mock('@/lib/session', () => ({
  useSession: () => ({ session: mockSession }),
}));

beforeEach(() => {
  mockSession = null;
});

describe('标的图标', () => {
  test('没登录：直接显示字母方块，不去取图', async () => {
    await render(<TickerIcon ticker="BRK-B" />);
    expect(screen.getByText('BRKB')).toBeTruthy();
    expect(screen.queryByTestId('ticker-logo')).toBeNull();
  });

  test('登录了：从自己的服务器取图，代码做了转义', async () => {
    mockSession = { serverUrl: 'https://example.test', token: 't' };
    await render(<TickerIcon ticker="BF.B" size={32} />);
    const image = screen.getByTestId('ticker-logo');
    // expo-image 把 source 整理成一个数组再交给原生视图
    expect(image.props.source).toEqual([expect.objectContaining({ uri: 'https://example.test/api/m/logo/BF.B' })]);
    expect(image.props.style).toMatchObject({ width: 32, height: 32 });
    expect(screen.queryByText('BFB')).toBeNull();
  });

  test('取不到图：换成字母方块，之后同一个地址不再去取', async () => {
    mockSession = { serverUrl: 'https://example.test', token: 't' };
    await render(<TickerIcon ticker="ZZZZ" />);
    await act(async () => {
      fireEvent(screen.getByTestId('ticker-logo'), 'error', { nativeEvent: { error: '404' } });
    });
    expect(screen.getByText('ZZZZ')).toBeTruthy();
    expect(screen.queryByTestId('ticker-logo')).toBeNull();

    // 另一处再用到同一只票（换了页面再回来）
    await render(<TickerIcon ticker="ZZZZ" />);
    expect(screen.queryByTestId('ticker-logo')).toBeNull();
  });
});

describe('状态标签', () => {
  test('有文字才显示', async () => {
    await render(<StateBadge state="LEFT_ZONE" label="价值区内(左侧)" />);
    expect(screen.getByText('价值区内(左侧)')).toBeTruthy();
  });

  test('没有文字什么都不画', async () => {
    await render(<StateBadge state={null} label={null} />);
    expect(screen.toJSON()).toBeNull();
  });
});

describe('按钮', () => {
  test('点了会触发', async () => {
    const onPress = jest.fn();
    await render(<Button title="保存" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: '保存' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('禁用和忙碌时点了没反应；忙碌时不显示文字', async () => {
    const onPress = jest.fn();
    await render(<Button title="保存" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole('button', { name: '保存' }));
    expect(onPress).not.toHaveBeenCalled();

    await render(<Button title="登录" onPress={onPress} busy />);
    const button = screen.getByRole('button', { name: '登录' });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.queryByText('登录')).toBeNull();
  });
});

describe('整屏占位', () => {
  test('出错时带重试', async () => {
    const onRetry = jest.fn();
    await render(<Placeholder message="连不上服务器" onRetry={onRetry} />);
    expect(screen.getByText('连不上服务器')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '重试' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('价值区横条', () => {
  test('没有现价也能画（只是没有圆点）', async () => {
    await render(<ZoneBar zone={{ lo: 100, hi: 120, source: 'default', asof: null }} close={null} />);
    expect(screen.toJSON()).not.toBeNull();
  });
});

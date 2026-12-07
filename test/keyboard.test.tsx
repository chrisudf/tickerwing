import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { KeyboardAvoid, keyboardOverlap, keyboardTopInWindow, scrollNeeded } from '@/components/keyboard';

describe('给键盘让位', () => {
  test('键盘上沿换成窗口坐标：窗口比屏幕矮（Expo Go）减状态栏，铺满全屏的包不减', () => {
    // 模拟器 Expo Go 实测：屏幕 914.3、窗口 840、状态栏 50.3、键盘 screenY 622.1
    expect(keyboardTopInWindow(622.1, { height: 914.3 }, { height: 840 }, 50.3)).toBeCloseTo(571.8);
    expect(keyboardTopInWindow(622.1, { height: 914.3 }, { height: 914.3 }, 50.3)).toBeCloseTo(622.1);
    expect(keyboardTopInWindow(622.1, { height: 914.3 }, { height: 840 }, undefined)).toBeCloseTo(622.1);
  });

  test('被盖住的高度 = 这一层的下沿 - 键盘上沿，没盖住是 0', () => {
    // 铺满全屏（安卓 15 edge-to-edge）：整屏 915 高，键盘上沿在 600
    expect(keyboardOverlap({ y: 0, height: 915 }, 600)).toBe(315);
    // tab 页：这一层在 tab 栏上面结束（下沿 835），键盘一样高，只需让 235
    expect(keyboardOverlap({ y: 40, height: 795 }, 600)).toBe(235);
    // 窗口已经被系统缩短（Expo Go）：这一层在键盘上面结束，不再垫
    expect(keyboardOverlap({ y: 0, height: 560 }, 600)).toBe(0);
  });

  test('输入框露出来要滚多少：下沿和键盘之间留 16', () => {
    // 可见区下沿 600；输入框 520–564，再加 16 = 580，看得见，不滚
    expect(scrollNeeded({ y: 520, height: 44 }, 600)).toBe(0);
    // 输入框 620–664 在键盘底下：要滚到 664 + 16 = 680，滚 80
    expect(scrollNeeded({ y: 620, height: 44 }, 600)).toBe(80);
  });

  test('iOS（测试默认平台）不多包一层：tab 页的第一个滚动视图还是它', async () => {
    const { toJSON } = await render(
      <KeyboardAvoid>
        <Text>内容</Text>
      </KeyboardAvoid>,
    );
    expect(screen.getByText('内容')).toBeTruthy();
    // 根节点直接就是文字，外面没有 View
    expect(toJSON()).toMatchObject({ type: 'Text' });
  });
});

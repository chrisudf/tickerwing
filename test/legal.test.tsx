import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { PrivacyLink } from '@/components/privacy-link';
import { privacyUrl } from '@/lib/legal';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('隐私政策链接', () => {
  test('地址跟着服务器走：补 https、去掉结尾的斜杠', () => {
    expect(privacyUrl('https://example.test')).toBe('https://example.test/api/m/legal/privacy');
    expect(privacyUrl('example.test/')).toBe('https://example.test/api/m/legal/privacy');
    // 开发时连本机后端
    expect(privacyUrl('http://localhost:8756')).toBe('http://localhost:8756/api/m/legal/privacy');
  });

  test('服务器地址没填、或是非本机的明文 http：没有链接', () => {
    expect(privacyUrl('')).toBeNull();
    expect(privacyUrl(null)).toBeNull();
    expect(privacyUrl(undefined)).toBeNull();
    expect(privacyUrl('http://example.test')).toBeNull();
  });

  test('点一下在系统浏览器里打开', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<PrivacyLink serverUrl="https://example.test" />);
    await fireEvent.press(screen.getByLabelText('隐私政策'));
    expect(open).toHaveBeenCalledWith('https://example.test/api/m/legal/privacy');
  });

  test('没有地址时什么都不画', async () => {
    await render(<PrivacyLink serverUrl="" />);
    expect(screen.queryByLabelText('隐私政策')).toBeNull();
  });
});

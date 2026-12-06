import { describe, expect, test } from '@jest/globals';

import type { User } from '@/lib/api';
import { dismissNudge, isNudgeDismissed, nudgeKey, shouldNudge } from '@/lib/email-nudge';

const user = (over: Partial<User> = {}): User => ({
  name: 'mom',
  is_owner: false,
  has_password: true,
  email: null,
  google: null,
  ...over,
});

describe('shouldNudge', () => {
  test('没绑邮箱、服务器能发邮件、没关过：提醒', () => {
    expect(shouldNudge(user(), true, false)).toBe(true);
  });

  test('绑了邮箱、老服务器（不知道绑没绑）、服务器没开邮件：都不提', () => {
    expect(shouldNudge(user({ email: 'm@example.com' }), true, false)).toBe(false);
    expect(shouldNudge(user({ email: undefined }), true, false)).toBe(false);
    expect(shouldNudge(user(), false, false)).toBe(false);
    expect(shouldNudge(user(), undefined, false)).toBe(false);
    expect(shouldNudge(undefined, true, false)).toBe(false);
  });

  test('关过、或者本机还没读出来：不提（免得闪一下）', () => {
    expect(shouldNudge(user(), true, true)).toBe(false);
    expect(shouldNudge(user(), true, null)).toBe(false);
  });
});

describe('不再提醒', () => {
  test('按服务器 + 用户名分开记', async () => {
    const a = nudgeKey('https://a.example.com', 'mom');
    const b = nudgeKey('https://a.example.com', 'dad');
    const c = nudgeKey('https://b.example.com', 'mom');
    expect(new Set([a, b, c]).size).toBe(3);
    expect(await isNudgeDismissed(a)).toBe(false);
    await dismissNudge(a);
    expect(await isNudgeDismissed(a)).toBe(true);
    expect(await isNudgeDismissed(b)).toBe(false);
    expect(await isNudgeDismissed(c)).toBe(false);
  });
});

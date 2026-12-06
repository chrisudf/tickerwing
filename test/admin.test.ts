import { describe, expect, test } from '@jest/globals';

import {
  ago,
  canSwitchPermanence,
  groupCode,
  inviteMessage,
  inviteState,
  resetMessage,
  serverSupportsPermanent,
} from '@/lib/admin';
import type { AdminInvite } from '@/lib/api';

const NOW = 1_800_000_000;
const inv = (over: Partial<AdminInvite> = {}): AdminInvite => ({
  id: 'abcdefabcdef',
  note: '给妈妈',
  created: NOW - 86400,
  expires: NOW + 29 * 86400,
  used_by: null,
  used_at: null,
  ...over,
});

describe('管理页', () => {
  test('邀请码状态：未用可作废，用过和过期的不行', () => {
    expect(inviteState(inv(), NOW)).toMatchObject({ open: true });
    expect(inviteState(inv(), NOW).label).toMatch(/^未用 · \d\d-\d\d 到期$/);
    expect(inviteState(inv({ used_by: 'mom', used_at: NOW }), NOW)).toEqual({ label: '已用 · mom', open: false });
    expect(inviteState(inv({ expires: NOW - 1 }), NOW)).toEqual({ label: '已过期', open: false });
  });

  test('永久码：不显示到期日，也不会被当成过期；用过的照样是已用', () => {
    expect(inviteState(inv({ permanent: true, expires: 4102444800 }), NOW)).toEqual({ label: '未用 · 永久有效', open: true });
    expect(inviteState(inv({ permanent: true, expires: NOW - 1 }), NOW)).toMatchObject({ open: true });
    expect(inviteState(inv({ permanent: true, used_by: 'mom', used_at: NOW }), NOW)).toEqual({
      label: '已用 · mom',
      open: false,
    });
  });

  test('永久 / 按天切换：没用过的都能切（过期的也能救回来），用过的和老服务器不行', () => {
    expect(canSwitchPermanence(inv({ permanent: false }))).toBe(true);
    expect(canSwitchPermanence(inv({ permanent: false, expires: NOW - 1 }))).toBe(true);
    expect(canSwitchPermanence(inv({ permanent: true }))).toBe(true);
    expect(canSwitchPermanence(inv({ permanent: true, used_by: 'mom', used_at: NOW }))).toBe(false);
    expect(canSwitchPermanence(inv())).toBe(false); // 老服务器没有 permanent 字段
  });

  test('服务器认不认永久码', () => {
    expect(serverSupportsPermanent(undefined)).toBe(true);
    expect(serverSupportsPermanent([])).toBe(true);
    expect(serverSupportsPermanent([inv(), inv({ permanent: false })])).toBe(true);
    expect(serverSupportsPermanent([inv(), inv()])).toBe(false);
  });

  test('最近活跃的说法', () => {
    expect(ago(null, NOW)).toBe('从没登录');
    expect(ago(NOW - 60, NOW)).toBe('一小时内');
    expect(ago(NOW + 60, NOW)).toBe('一小时内'); // 手机时钟慢一点也不出负数
    expect(ago(NOW - 3 * 3600, NOW)).toBe('3 小时前');
    expect(ago(NOW - 5 * 86400, NOW)).toBe('5 天前');
    expect(ago(NOW - 90 * 86400, NOW)).toMatch(/^\d\d-\d\d$/);
  });

  test('重置码 4 位一组，别的长度原样', () => {
    expect(groupCode('ABCD2345')).toBe('ABCD-2345');
    expect(groupCode('ABC')).toBe('ABC');
  });

  test('分享出去的话带上该填的东西', () => {
    const m = inviteMessage('Xy_9-abc', 'https://example.com', 30);
    expect(m).toContain('Xy_9-abc');
    expect(m).toContain('https://example.com');
    expect(m).toContain('30 天');
    const p = inviteMessage('Xy_9-abc', 'https://example.com', 30, true);
    expect(p).toContain('长期有效');
    expect(p).not.toContain('30 天');
    // 服务器地址写死的包：对方不用填地址，话里也不提
    const pinned = inviteMessage('Xy_9-abc', null, 30);
    expect(pinned).toContain('Xy_9-abc');
    expect(pinned).not.toContain('服务器地址');
    const r = resetMessage('ABCD2345', 'mom', 15);
    expect(r).toContain('ABCD-2345');
    expect(r).toContain('用户名填 mom');
    expect(r).toContain('15 分钟');
  });
});

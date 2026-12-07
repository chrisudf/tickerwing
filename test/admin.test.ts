import { describe, expect, test } from '@jest/globals';

import {
  adminError,
  adminErrorLine,
  ago,
  canSwitchPermanence,
  groupCode,
  inviteMessage,
  inviteState,
  needsReauth,
  resetMessage,
  serverSupportsPermanent,
  sessionLine,
} from '@/lib/admin';
import { ApiError, type AdminInvite } from '@/lib/api';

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

describe('登录设备和确认身份', () => {
  test('一台设备的说明：哪天登录、最近什么时候用过', () => {
    const s = { id: 'abcdefabcdef', created: NOW - 5 * 86400, last_used: NOW - 3 * 3600, current: false };
    expect(sessionLine(s, NOW)).toMatch(/^\d\d-\d\d 登录 · 最近使用 3 小时前$/);
    expect(sessionLine({ ...s, last_used: null }, NOW)).toMatch(/登录 · 还没用过$/);
  });

  test('只有管理操作的 403 reauth_required 才弹确认身份；别的错不弹', () => {
    expect(needsReauth(new ApiError(403, '先确认是你本人', 'reauth_required'))).toBe(true);
    // 换绑没带密码是 400：各自的表单自己处理
    expect(needsReauth(new ApiError(400, '要带密码', 'reauth_required'))).toBe(false);
    expect(needsReauth(new ApiError(403, '只有管理员能用'))).toBe(false);
    expect(needsReauth(new Error('没网'))).toBe(false);
  });

  test('要确认身份的操作：那一行下面只指到页面顶上的卡片，别的错照服务器说的写', () => {
    expect(adminError(new ApiError(403, '把 app 更新到最新版', 'reauth_required'))).toBe(
      '先在这一页最上面确认是你本人，再点一次。',
    );
    expect(adminError(new ApiError(400, '不能停用管理员'))).toBe('不能停用管理员');
    expect(adminError(null)).toBe('没成功，再试一次');
  });

  test('那句「先确认」只在卡片开着时留着：确认完改成再点一次，之后撤掉', () => {
    const blocked = new ApiError(403, '先确认是你本人', 'reauth_required');
    expect(adminErrorLine(blocked, 'needed')).toEqual({
      text: '先在这一页最上面确认是你本人，再点一次。',
      tone: 'error',
    });
    expect(adminErrorLine(blocked, 'done')).toEqual({ text: '确认好了，再点一次。', tone: 'hint' });
    expect(adminErrorLine(blocked, null)).toBeNull();
    // 别的错不管确认到哪一步都照常写
    const other = new ApiError(400, '不能停用管理员');
    for (const step of ['needed', 'done', null] as const)
      expect(adminErrorLine(other, step)).toEqual({ text: '不能停用管理员', tone: 'error' });
    expect(adminErrorLine(null, 'needed')).toBeNull();
  });
});

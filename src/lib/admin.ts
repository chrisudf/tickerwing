/**
 * 管理页用到的几段文字处理，拎出来好测。时间都是服务器给的 Unix 秒。
 */
import { ApiError, type AdminInvite, type LoginSession } from '@/lib/api';

/** 邀请码现在的状态：未用（永久 / 几号到期）/ 已用（谁）/ 已过期 */
export function inviteState(inv: AdminInvite, nowSec: number): { label: string; open: boolean } {
  if (inv.used_by) return { label: `已用 · ${inv.used_by}`, open: false };
  if (inv.permanent) return { label: '未用 · 永久有效', open: true };
  if (nowSec > inv.expires) return { label: '已过期', open: false };
  return { label: `未用 · ${shortDate(inv.expires)} 到期`, open: true };
}

/** 服务器认不认永久码：列表里有 permanent 字段就认；列表是空的看不出来，先当认（生成后再核对） */
export function serverSupportsPermanent(invites: AdminInvite[] | undefined): boolean {
  return !invites?.length || invites.some((i) => i.permanent !== undefined);
}

/** 能不能在永久和按天之间切换：只看用没用过（过期了的也能改成永久救回来），老服务器不给字段就不显示 */
export function canSwitchPermanence(inv: AdminInvite): boolean {
  return !inv.used_by && inv.permanent !== undefined;
}

/** 「刚刚 / 3 小时前 / 5 天前」；null = 从没用过 */
export function ago(ts: number | null, nowSec: number): string {
  if (ts == null) return '从没登录';
  const s = Math.max(0, nowSec - ts);
  if (s < 3600) return '一小时内';
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  if (s < 86400 * 60) return `${Math.floor(s / 86400)} 天前`;
  return shortDate(ts);
}

/** MM-DD（本机时区） */
export function shortDate(ts: number): string {
  const d = new Date(ts * 1000);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 重置码按 4 位一组显示，好照着念；服务器不在乎横线 */
export function groupCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/**
 * 发给对方的话：邀请码。serverUrl = null 表示这个包的服务器地址是写死的，对方不用填，也就不提。
 */
export function inviteMessage(
  code: string,
  serverUrl: string | null,
  days: number,
  permanent = false,
): string {
  return (
    `TickerWing 邀请码：${code}\n` +
    `${permanent ? '长期有效' : `${days} 天内有效`}，只能用一次。打开 app，在登录页点「有邀请码？注册」，` +
    (serverUrl ? `服务器地址填 ${serverUrl}，` : '') +
    `填上这个邀请码，用户名和密码自己设。`
  );
}

/** 发给对方的话：重置码 */
export function resetMessage(code: string, name: string, minutes: number): string {
  return (
    `TickerWing 重置码：${groupCode(code)}\n` +
    `${minutes} 分钟内有效，只能用一次。在登录页点「忘记密码」，用户名填 ${name}，` +
    `再填这个重置码和新密码。`
  );
}

/** 「登录设备」里一台设备的说明：哪天登录的、最近什么时候用过 */
export function sessionLine(s: LoginSession, nowSec: number): string {
  const used = s.last_used == null ? '还没用过' : `最近使用 ${ago(s.last_used, nowSec)}`;
  return `${shortDate(s.created)} 登录 · ${used}`;
}

/**
 * 服务器说「这个操作要先确认一次是你本人」（管理员的写操作，403 + code=reauth_required）。
 * 换绑 / 解绑没带密码也是这个 code，但那是 400，由各自的表单处理，不算在这里。
 */
export function needsReauth(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403 && e.code === 'reauth_required';
}

/**
 * 管理页里一个操作没成功时，写在那一行下面的话。要先确认身份的那种，输入框在页面最上面，
 * 这里只指过去；服务器那句是写给还没有这张卡片的老版本看的。
 */
export function adminError(e: unknown): string {
  if (needsReauth(e)) return '先在这一页最上面确认是你本人，再点一次。';
  return e instanceof Error && e.message ? e.message : '没成功，再试一次';
}

/** 确认身份走到哪一步：needed 卡片开着、等确认；done 确认好了、等再点一次；null 没这回事 */
export type ReauthStep = 'needed' | 'done' | null;

/**
 * 一个操作下面那行字。被「要先确认身份」挡回来的那种，这句话只在卡片还开着的时候是对的：
 * 确认完改成提醒再点一次，再点的那次成功以后，别的行上剩下的同一句话一起撤掉。
 */
export function adminErrorLine(
  e: unknown,
  step: ReauthStep,
): { text: string; tone: 'error' | 'hint' } | null {
  if (!e) return null;
  if (!needsReauth(e) || step === 'needed') return { text: adminError(e), tone: 'error' };
  return step === 'done' ? { text: '确认好了，再点一次。', tone: 'hint' } : null;
}

/**
 * 价格提醒（「涨到 / 跌到某个价告诉我」）用到的几段判断和文字。时间都是服务器给的 Unix 秒。
 */
import type { PriceAlert } from '@/lib/api';
import { price } from '@/lib/format';

/**
 * 目标价在现价上面就是「涨到」，下面就是「跌到」：用户只填一个价，方向不用选。
 * 和现价一样、不是正数、或者不知道现价：null（没法判断方向）。
 */
export function alertKind(target: number, current: number | null | undefined): PriceAlert['kind'] | null {
  if (!(target > 0) || current == null || !(current > 0) || target === current) return null;
  return target > current ? 'above' : 'below';
}

/** 「涨到 150.00」/「跌到 120.00」 */
export function alertLabel(a: Pick<PriceAlert, 'kind' | 'price'>): string {
  return `${a.kind === 'above' ? '涨到' : '跌到'} ${price(a.price)}`;
}

/** 目标价离现价多远：「还差 +11.2%」；不知道现价时是 null */
export function alertDistance(a: Pick<PriceAlert, 'price'>, current: number | null | undefined): string | null {
  if (current == null || !(current > 0)) return null;
  const pct = (a.price / current - 1) * 100;
  return `离现价 ${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

/** 「等着」/「12-06 14:32 触发过」（本机时区） */
export function alertStatus(a: Pick<PriceAlert, 'triggered_at'>): string {
  if (a.triggered_at == null) return '等着';
  const d = new Date(a.triggered_at * 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())} 触发过`;
}

/** 等着的排前面（同一组里按价从高到低），触发过的排后面 */
export function sortAlerts<T extends Pick<PriceAlert, 'price' | 'triggered_at'>>(alerts: readonly T[]): T[] {
  return [...alerts].sort(
    (a, b) => Number(a.triggered_at != null) - Number(b.triggered_at != null) || b.price - a.price,
  );
}

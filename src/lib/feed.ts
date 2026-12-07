import type { FeedItem } from '@/lib/api';
import { daysBetween } from '@/lib/format';

/** 动态按日期分段。服务器已经排好序，这里只把相邻的同一天并成一段；没有日期的归到「日期不明」。 */
export function groupByDate(items: FeedItem[]): { title: string; data: FeedItem[] }[] {
  const sections: { title: string; data: FeedItem[] }[] = [];
  for (const item of items) {
    const title = item.date ?? '日期不明';
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(item);
    else sections.push({ title, data: [item] });
  }
  return sections;
}

/**
 * 美东时间的今天（'YYYY-MM-DD'）。动态里的日期（财报、除息、申报）都是美东的日子，
 * 「明天 / 几天后」要按美东的今天数，不按扫描那天、也不按这台手机所在时区。
 */
export function todayET(now: Date = new Date()): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const [y, m, d] = [get('year'), get('month'), get('day')];
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // 没有时区数据：猜一个偏移会在夏令时出错，宁可不写相对日期
  }
  return null;
}

/**
 * 分段标题：日期后面带一句它离今天（美东）几天。财报和除息是还没到的事，排在最上面，
 * 不写清楚会被当成已经发生的。
 */
export function sectionLabel(date: string, today: string | null | undefined): string {
  const n = daysBetween(today, date);
  if (n == null) return date;
  if (n === 0) return `${date} · 今天`;
  if (n === 1) return `${date} · 明天`;
  if (n > 1) return `${date} · ${n} 天后`;
  if (n === -1) return `${date} · 昨天`;
  return `${date} · ${-n} 天前`;
}

/** 动态页顶上的类别筛选。和设置页「通知」的四类是同一套分法 */
export type FeedFilter = 'all' | 'state' | 'filing' | 'insider' | 'calendar';

export const FEED_FILTERS: { key: FeedFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'state', label: '状态和价值区' },
  { key: 'filing', label: '申报' },
  { key: 'insider', label: '内部人' },
  { key: 'calendar', label: '日历' },
];

const FILTER_OF: Record<FeedItem['kind'], FeedFilter> = {
  stop: 'state',
  state: 'state',
  floor: 'state',
  filing: 'filing',
  // 财报速看就是一份业绩 8-K：放在「申报」里，不另开一类
  brief: 'filing',
  insider: 'insider',
  earnings: 'calendar',
  exdiv: 'calendar',
};

/** 只留某一类；以后服务器加了这里不认识的 kind，只在「全部」里出现 */
export function filterFeed(items: FeedItem[], filter: FeedFilter): FeedItem[] {
  return filter === 'all' ? items : items.filter((i) => FILTER_OF[i.kind] === filter);
}

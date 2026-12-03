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
 * 分段标题：日期后面带一句它相对这份扫描是哪天。财报和除息是还没到的事，排在最上面，
 * 不写清楚会被当成已经发生的。
 */
export function sectionLabel(date: string, scanDate: string | null | undefined): string {
  const n = daysBetween(scanDate, date);
  if (n == null) return date;
  if (n === 0) return `${date} · 这份扫描当天`;
  if (n === 1) return `${date} · 明天`;
  if (n > 1) return `${date} · ${n} 天后`;
  return date;
}

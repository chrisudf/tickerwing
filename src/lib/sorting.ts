/**
 * 自选页的排序和筛选。只改这台手机上怎么显示，不改服务器上存的名单顺序（那个顺序叫「我的顺序」，
 * 靠拖动改）。选的排法记在本机，下次打开还是它。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';

import type { LiveRow } from '@/lib/live';
import { NEAR_ZONE_PCT } from '@/lib/state';

export type SortKey = 'manual' | 'zone' | 'up' | 'down' | 'state';
export type FilterKey = 'all' | 'zone';
export type WatchlistView = { sort: SortKey; filter: FilterKey };

export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'manual', label: '我的顺序' },
  { key: 'zone', label: '离价值区' },
  { key: 'up', label: '涨幅' },
  { key: 'down', label: '跌幅' },
  { key: 'state', label: '状态' },
];

export const DEFAULT_VIEW: WatchlistView = { sort: 'manual', filter: 'all' };

/**
 * 现价离价值区多远，越小越该先看：跌破下沿的是负数（跌得越深越小），区内是 0，
 * 上方的是离上沿的百分比。没有价值区、没有价的是 null（排最后）。
 */
export function zoneDistance(row: Pick<LiveRow, 'zone' | 'zone_pos'>): number | null {
  if (!row.zone || !row.zone_pos) return null;
  return row.zone_pos.where === 'in' ? 0 : row.zone_pos.pct;
}

/** 在价值区里、跌破了、或者离上沿不到 NEAR_ZONE_PCT：筛选「区内和接近」留下的 */
export function nearZone(row: Pick<LiveRow, 'zone' | 'zone_pos'>): boolean {
  const d = zoneDistance(row);
  return d != null && d <= NEAR_ZONE_PCT;
}

/**
 * 按状态排的先后：和价值区有关的在前（跌破 → 区内 → 接近），然后右侧确认、右侧持有、
 * 回调中、20 日线上方，没数据的最后。和 state.ts 的 stateView 是同一套判断。
 */
export function stateRank(row: Pick<LiveRow, 'state' | 'zone' | 'zone_pos'>): number {
  const { state } = row;
  if (state === 'LEFT_ZONE' || state === 'NEAR_ZONE') {
    const d = zoneDistance(row);
    if (d == null) return state === 'LEFT_ZONE' ? 1 : 2;
    if (d < 0) return 0;
    if (d === 0) return 1;
    return d <= NEAR_ZONE_PCT ? 2 : 5;
  }
  if (state === 'CONFIRMED') return 3;
  if (state === 'TREND') return 4;
  if (state === 'PULLBACK') return 5;
  if (state === 'UPTREND') return 6;
  return 7;
}

/** 按一个数排；null 的排最后；数一样的保持原来（我的顺序）的先后 */
function by(rows: LiveRow[], value: (r: LiveRow) => number | null, descending = false): LiveRow[] {
  return rows
    .map((row, i) => ({ row, i, v: value(row) }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) return a.v == null && b.v == null ? a.i - b.i : a.v == null ? 1 : -1;
      return (descending ? b.v - a.v : a.v - b.v) || a.i - b.i;
    })
    .map((x) => x.row);
}

/** 筛选再排序。rows 是「我的顺序」；返回新数组，不动原来的。 */
export function arrange(rows: LiveRow[], view: WatchlistView): LiveRow[] {
  const kept = view.filter === 'zone' ? rows.filter(nearZone) : rows;
  switch (view.sort) {
    case 'zone':
      return by(kept, zoneDistance);
    case 'up':
      return by(kept, (r) => r.change_pct, true);
    case 'down':
      return by(kept, (r) => r.change_pct);
    case 'state':
      return by(kept, stateRank);
    default:
      return kept;
  }
}

const KEY = 'watchlist-view';

/** 本机存的排法。坏了、是老版本没有的值，都退回默认。 */
export function parseView(raw: string | null): WatchlistView {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return {
      sort: SORTS.some((s) => s.key === v?.sort) ? v.sort : DEFAULT_VIEW.sort,
      filter: v?.filter === 'zone' ? 'zone' : 'all',
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

/** 当前的排法和改它的函数。读本机那份是异步的，读到之前先用默认（我的顺序、全部）。 */
export function useWatchlistView(): [WatchlistView, (next: Partial<WatchlistView>) => void] {
  const [view, setView] = useState(DEFAULT_VIEW);
  // 读到之前用户已经点过排法 / 筛选：以点的为准，晚到的本机那份不再覆盖
  const touched = useRef(false);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => alive && raw && !touched.current && setView(parseView(raw)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const change = (next: Partial<WatchlistView>) => {
    touched.current = true;
    const merged = { ...view, ...next };
    setView(merged);
    AsyncStorage.setItem(KEY, JSON.stringify(merged)).catch(() => {});
  };
  return [view, change];
}

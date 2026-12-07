/**
 * 动态里哪些是没看过的。只记在这台手机上：看过的条目的 id 存一份（AsyncStorage），
 * 动态里 id 不在这份里的就是新的。tab 上的数字和列表里的「新」都从这里来。
 *
 * - 第一次用（本机还没有这份记录）：当时动态里有的全算看过，不然一装上就是几十条未读。
 * - 打开动态页就算看过了（tab 上的数字马上清掉），但这一次进来时是新的那些，
 *   在离开这一页之前一直标着「新」，不然还没来得及看标记就没了。
 * - 按账号分开存；退出登录时清掉（id 里带着股票代码，等于上一个人的名单）。
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

const PREFIX = 'feed-seen:';
/** 最多记这么多条看过的 id。动态最多 14 天，名单 100 只也到不了这个数的一半 */
export const SEEN_CAP = 800;

/** ids 里没看过的那些，保持原来的顺序 */
export function unreadIds(ids: readonly string[], seen: ReadonlySet<string>): string[] {
  return ids.filter((id) => !seen.has(id));
}

/** 把 ids 并进看过的记录：新的接在后面，超过上限从最早的开始丢 */
export function mergeSeen(seen: readonly string[], ids: readonly string[], cap = SEEN_CAP): string[] {
  const have = new Set(seen);
  const merged = [...seen];
  for (const id of ids) {
    if (!have.has(id)) {
      have.add(id);
      merged.push(id);
    }
  }
  return merged.length > cap ? merged.slice(merged.length - cap) : merged;
}

export type SeenState = {
  /** 本机那份读出来没有；false 时什么都不算未读 */
  loaded: boolean;
  /** 本机从来没存过：下一次拿到动态时全算看过 */
  first: boolean;
  seen: readonly string[];
  seenSet: ReadonlySet<string>;
  /** 这次进动态页时是新的那些，离开之前一直标着 */
  fresh: ReadonlySet<string>;
};

const EMPTY: SeenState = { loaded: false, first: false, seen: [], seenSet: new Set(), fresh: new Set() };

/**
 * 拿到一份动态以后，状态该怎么变。visiting = 用户正看着动态页。
 * 返回新状态；没变就返回原来那个对象（调用方靠这个判断要不要存盘、要不要重画）。
 */
export function afterFeed(state: SeenState, ids: readonly string[], visiting: boolean): SeenState {
  if (!state.loaded) return state;
  if (state.first) {
    const seen = mergeSeen([], ids);
    return { ...state, first: false, seen, seenSet: new Set(seen) };
  }
  if (!visiting) return state;
  const unread = unreadIds(ids, state.seenSet);
  if (!unread.length) return state;
  const seen = mergeSeen(state.seen, unread);
  return { ...state, seen, seenSet: new Set(seen), fresh: new Set([...state.fresh, ...unread]) };
}

// --------------------------------------------------------------------------
// 仓库：一个账号一份，模块级（tab 栏和动态页要看到同一份）
// --------------------------------------------------------------------------

const states = new Map<string, SeenState>();
const loading = new Set<string>();
/** 退出登录时加一：那之前发出去、还没回来的读盘作废，不能把上一个人的记录放回内存 */
let generation = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function set(scope: string, next: SeenState) {
  states.set(scope, next);
  emit();
}

function load(scope: string) {
  if (states.has(scope) || loading.has(scope)) return;
  loading.add(scope);
  const gen = generation;
  AsyncStorage.getItem(PREFIX + scope)
    .then((raw) => {
      if (gen !== generation) return;
      let seen: string[] | null = null;
      try {
        const v = raw ? JSON.parse(raw) : null;
        if (Array.isArray(v)) seen = v.filter((x): x is string => typeof x === 'string');
      } catch {
        // 坏了当没存过
      }
      set(scope, {
        loaded: true,
        first: seen === null,
        seen: seen ?? [],
        seenSet: new Set(seen ?? []),
        fresh: new Set(),
      });
    })
    .catch(() => {
      if (gen === generation) set(scope, { ...EMPTY, loaded: true, first: true });
    })
    .finally(() => {
      if (gen === generation) loading.delete(scope);
    });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 这个账号的未读状态。第一次用到时去读本机那份，读到之前什么都不算未读 */
export function useFeedSeen(scope: string): SeenState {
  return useSyncExternalStore(
    (l) => {
      load(scope);
      return subscribe(l);
    },
    () => states.get(scope) ?? EMPTY,
    () => EMPTY,
  );
}

/** 拿到一份动态（或者用户切进 / 切出动态页）时调：该算看过的记下来并存盘 */
export function noteFeed(scope: string, ids: readonly string[], visiting: boolean) {
  const state = states.get(scope);
  if (!state) return;
  const next = afterFeed(state, ids, visiting);
  if (next === state) return;
  set(scope, next);
  AsyncStorage.setItem(PREFIX + scope, JSON.stringify(next.seen)).catch(() => {});
}

/** 离开动态页：这一次的「新」标记撤掉 */
export function leaveFeed(scope: string) {
  const state = states.get(scope);
  if (state?.fresh.size) set(scope, { ...state, fresh: new Set() });
}

/** 退出登录：所有账号的记录都清掉（内存里的和本机存的） */
export async function forgetFeedSeen(): Promise<void> {
  generation += 1;
  loading.clear();
  states.clear();
  emit();
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // 清不掉也不拦退出
  }
}

/**
 * 编辑名单页的多选：勾一只、全选 / 取消全选、批量移除。纯函数，方便测。
 */

/** 勾上或去掉一只。 */
export function toggleOne(selected: ReadonlySet<string>, ticker: string): Set<string> {
  const next = new Set(selected);
  if (next.has(ticker)) next.delete(ticker);
  else next.add(ticker);
  return next;
}

/** 全都勾上了就全部取消，否则全选。 */
export function toggleAll(list: readonly string[], selected: ReadonlySet<string>): Set<string> {
  const all = list.length > 0 && list.every((t) => selected.has(t));
  return all ? new Set() : new Set(list);
}

/** 去掉勾选的票，其余保持原来的顺序。 */
export function removeSelected(list: readonly string[], selected: ReadonlySet<string>): string[] {
  return list.filter((t) => !selected.has(t));
}

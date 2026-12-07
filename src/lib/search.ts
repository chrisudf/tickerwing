/**
 * 找股票：按代码或公司名搜（服务器的 /company/search）。这里是不碰网络的那几段判断，好测。
 */
import type { CompanyHit, CompanySearch } from '@/lib/api';

/** 股票代码的写法：字母、点、横线，最多 10 位（和编辑名单页、服务器同一条） */
export const TICKER_RE = /^[A-Z.\-]{1,10}$/;

/** 搜索框里的字整理成发给服务器的词：去首尾空白，太长截到 40（服务器的上限） */
export function searchTerm(raw: string): string {
  return raw.trim().slice(0, 40);
}

/**
 * 服务器的回应整理成统一的样子。老服务器没有这个接口，同一个地址会被当成「查代码 SEARCH」，
 * 回来的东西里没有 results：算作不支持（supported = false），页面退回直接填代码。
 */
export function parseSearch(body: unknown): CompanySearch {
  const b = body as { results?: unknown; table_loaded?: unknown } | null;
  if (!b || !Array.isArray(b.results)) return { results: [], table_loaded: false, supported: false };
  const results = b.results.filter(
    (r): r is CompanyHit => typeof r?.ticker === 'string' && (r.name == null || typeof r.name === 'string'),
  );
  return { results, table_loaded: b.table_loaded !== false, supported: true };
}

/** 美股代码的常见写法：1–5 个字母，可以带一个类别后缀（BRK.B、BF-B）。比 TICKER_RE 严 */
const DIRECT_RE = /^[A-Z]{1,5}([.\-][A-Z]{1,2})?$/;

/**
 * 输入本身像一个代码、而结果里没有这一只：给一行「直接打开 XXX」。
 * 服务器的表不全（没加载、不支持搜索、刚上市的票）时，这是唯一的路。
 * 只认美股代码的常见写法：不然打公司名（palantir）时也会冒出一行「打开 PALANTIR」。
 */
export function directTicker(raw: string, results: CompanyHit[]): string | null {
  const t = raw.trim().toUpperCase();
  if (!DIRECT_RE.test(t)) return null;
  const same = (x: string) => x.replace(/[.\-]/g, '') === t.replace(/[.\-]/g, '');
  return results.some((r) => same(r.ticker.toUpperCase())) ? null : t;
}

/**
 * 找股票页按回车开哪只（结果已经是这个词的）：代码一模一样的那条，再是第一条，
 * 都没有才用「直接打开」那一行（direct，见 directTicker）。
 */
export function pickOnSubmit(raw: string, results: CompanyHit[], direct: string | null): string | null {
  const t = raw.trim().toUpperCase();
  return results.find((r) => r.ticker.toUpperCase() === t)?.ticker ?? results[0]?.ticker ?? direct;
}

/** 名单里加一只（放最后）或去掉一只；已经在 / 本来就不在，原样返回 */
export function withTicker(list: readonly string[], ticker: string, add: boolean): string[] {
  if (add) return list.includes(ticker) ? [...list] : [...list, ticker];
  return list.filter((t) => t !== ticker);
}

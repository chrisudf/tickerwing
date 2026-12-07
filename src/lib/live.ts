/**
 * 把实时报价叠到自选页的一行上：现价、涨跌幅换成实时的，价值区的位置按实时价重算。
 * 状态标签、PE、财报日还是扫描里的，不跟着变。
 */
import type { ExtQuote, Quote, Quotes, Row, Zone, ZonePos } from '@/lib/api';

export type LiveRow = Row & {
  /** 盘前 / 盘后最新成交，没有就是 null */
  ext: ExtQuote | null;
  /** 这一行的价来自实时报价（否则是扫描里的） */
  live: boolean;
};

/** 现价相对价值区的位置。和服务器 mobile_view.zone_pos 同一个算法。 */
export function zonePos(close: number | null, zone: Zone | null): ZonePos | null {
  if (close == null || zone == null) return null;
  const fmt = (v: number) => {
    const s = Math.abs(v) < 1 ? v.toFixed(1) : v.toFixed(0);
    return `${v >= 0 ? '+' : ''}${s}%`;
  };
  if (close > zone.hi) {
    const pct = (close / zone.hi - 1) * 100;
    return { where: 'above', pct, label: `上方${fmt(pct)}` };
  }
  if (close < zone.lo) {
    const pct = (close / zone.lo - 1) * 100;
    return { where: 'below', pct, label: `破下沿${fmt(pct)}` };
  }
  return { where: 'in', pct: 0, label: '区内' };
}

export function withQuote(row: Row, quote: Quote | null | undefined): LiveRow {
  if (!quote) return { ...row, ext: null, live: false };
  const pos = row.zone ? zonePos(quote.price, row.zone) : row.zone_pos;
  return {
    ...row,
    close: quote.price,
    change_pct: quote.change_pct,
    zone_pos: pos,
    below_floor: row.zone ? pos?.where === 'below' : row.below_floor,
    ext: quote.ext,
    live: true,
  };
}

/** 价比上一次高还是低：用来闪一下颜色。第一次或没变是 0。 */
export function tick(prev: number | null | undefined, next: number | null | undefined): -1 | 0 | 1 {
  if (prev == null || next == null || prev === next) return 0;
  return next > prev ? 1 : -1;
}

/** 刷新失败后，上一份报价最多再用这么久（大约两轮轮询）；再久就退回扫描里的价。 */
export const QUOTE_STALE_MS = 35_000;

/**
 * 这一刻该拿哪份报价叠到行上；undefined = 用扫描里的价。
 * 刷新失败时 react-query 还留着上一份：刚失败不久、或者全都休市（价不会变）就接着用，
 * 否则不再把它当实时价。
 */
export function usableQuotes(
  data: Quotes | undefined,
  updatedAt: number,
  failed: boolean,
  now: number = Date.now(),
): Record<string, Quote | null> | undefined {
  if (!data) return undefined;
  if (!failed || now - updatedAt <= QUOTE_STALE_MS) return data.quotes;
  const moving = Object.values(data.quotes).some((q) => q && q.market !== 'closed');
  return moving ? undefined : data.quotes;
}

/**
 * 两份行在自选页上画出来一不一样。每来一次报价整张表都会重新算一遍 withQuote（全是新对象），
 * 但通常只有几只票的价变了：列表的行用这个比，没变的不重画。只比页面上用到的字段。
 */
export function sameLiveRow(a: LiveRow, b: LiveRow): boolean {
  return (
    a.ticker === b.ticker &&
    a.name === b.name &&
    a.close === b.close &&
    a.change_pct === b.change_pct &&
    a.state === b.state &&
    a.state_label === b.state_label &&
    a.below_floor === b.below_floor &&
    a.earnings === b.earnings &&
    a.in_scan === b.in_scan &&
    a.error === b.error &&
    a.pe_pending === b.pe_pending &&
    a.zone?.lo === b.zone?.lo &&
    a.zone?.hi === b.zone?.hi &&
    a.zone?.source === b.zone?.source &&
    a.zone_pos?.where === b.zone_pos?.where &&
    a.zone_pos?.label === b.zone_pos?.label &&
    a.zone_pos?.pct === b.zone_pos?.pct &&
    a.pe?.ntm_pe === b.pe?.ntm_pe &&
    a.pe?.ttm_pe === b.pe?.ttm_pe &&
    a.pe?.r10 === b.pe?.r10 &&
    a.pe?.fy2_down === b.pe?.fy2_down &&
    a.ext?.session === b.ext?.session &&
    a.ext?.price === b.ext?.price &&
    a.ext?.change_pct === b.ext?.change_pct &&
    a.risk?.level === b.risk?.level &&
    a.risk?.dd52 === b.risk?.dd52 &&
    a.risk?.below200 === b.risk?.below200 &&
    a.risk?.market === b.risk?.market
  );
}

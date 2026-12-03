/**
 * 把实时报价叠到自选页的一行上：现价、涨跌幅换成实时的，价值区的位置按实时价重算。
 * 状态标签、PE、财报日还是扫描里的，不跟着变。
 */
import type { ExtQuote, Quote, Row, Zone, ZonePos } from '@/lib/api';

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

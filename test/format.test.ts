import { describe, expect, test } from '@jest/globals';

import {
  bandText,
  changeColor,
  growthPct,
  revisionText,
  cleanTicker,
  dateToTime,
  daysBetween,
  fiscalLabel,
  pctRank,
  pe,
  prettyName,
  price,
  scanLine,
  shortDate,
  signedPct,
  stateColor,
  timeToDate,
  zoneRange,
  parseDecimal,
} from '@/lib/format';

describe('数字', () => {
  test('价格：千元以上不带小数，以下两位', () => {
    expect(price(156.666)).toBe('156.67');
    expect(price(999.994)).toBe('999.99');
    expect(price(1000)).toBe('1000');
    expect(price(1333.4)).toBe('1333');
    expect(price(0)).toBe('0.00');
    expect(price(null)).toBe('—');
    expect(price(undefined)).toBe('—');
  });

  test('涨跌幅：正数带加号，负数自带减号，零不带符号', () => {
    expect(signedPct(1.8)).toBe('+1.8%');
    expect(signedPct(-0.456, 2)).toBe('-0.46%');
    expect(signedPct(0)).toBe('0.0%');
    expect(signedPct(null)).toBe('—');
  });

  test('PE 和分位', () => {
    expect(pe(22.56)).toBe('22.6x');
    expect(pe(null)).toBe('—');
    expect(pctRank(34.6)).toBe('P35');
    expect(pctRank(0)).toBe('P0');
    expect(pctRank(undefined)).toBe('—');
  });

  test('价值区区间：整数不带小数，小数去掉结尾的零', () => {
    expect(zoneRange({ lo: 185, hi: 205 })).toBe('185–205');
    expect(zoneRange({ lo: 11.5, hi: 14 })).toBe('11.5–14');
    expect(zoneRange({ lo: 82.96, hi: 90.1 })).toBe('82.96–90.1');
    expect(zoneRange({ lo: 100.004, hi: 110 })).toBe('100–110');
  });
});

describe('颜色', () => {
  test('涨绿跌红，没有数或持平用次要色', () => {
    expect(changeColor(0.01)).toBe('rise');
    expect(changeColor(-0.01)).toBe('fall');
    expect(changeColor(0)).toBe('textSecondary');
    expect(changeColor(null)).toBe('textSecondary');
  });

  test('状态标签的颜色', () => {
    expect(stateColor('LEFT_ZONE')).toBe('warn');
    expect(stateColor('NEAR_ZONE')).toBe('warn');
    expect(stateColor('CONFIRMED')).toBe('up');
    expect(stateColor('PULLBACK')).toBe('down');
    expect(stateColor('UPTREND')).toBe('textSecondary');
    expect(stateColor(null)).toBe('textSecondary');
  });
});

describe('日期和扫描时间', () => {
  test('短日期', () => {
    expect(shortDate('2026-12-11')).toBe('12-11');
    expect(shortDate('2026-12-11T08:00:00')).toBe('12-11');
    expect(shortDate('')).toBe('—');
    expect(shortDate(null)).toBe('—');
  });

  test('扫描那一行', () => {
    expect(scanLine(null)).toBe('还没有扫描结果');
    expect(scanLine({ generated_et: '2026-12-02T08:49:49-05:00', mode: 'close', manual: true, regime: null })).toBe(
      '尾盘扫描 12-02 08:49 ET · 手动',
    );
    expect(scanLine({ generated_et: '2026-12-02T09:35:00-05:00', mode: 'open', manual: false, regime: null })).toBe(
      '开盘扫描 12-02 09:35 ET',
    );
  });
});

describe('代码和公司名', () => {
  test('输入的代码转大写、去空格', () => {
    expect(cleanTicker('  brk-b ')).toBe('BRK-B');
  });

  test('全大写的公司名改成首字母大写', () => {
    expect(prettyName('MICROSOFT CORP')).toBe('Microsoft Corp');
    expect(prettyName('BERKSHIRE HATHAWAY INC')).toBe('Berkshire Hathaway Inc');
    expect(prettyName('TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD')).toBe('Taiwan Semiconductor Manufacturing Co Ltd');
    expect(prettyName('COCA COLA CO')).toBe('Coca Cola Co');
  });

  test('本来就是大写的缩写不动', () => {
    expect(prettyName('NVIDIA CORP')).toBe('NVIDIA Corp');
    expect(prettyName('ASML HOLDING NV')).toBe('ASML Holding NV');
    expect(prettyName('SPDR GOLD TRUST')).toBe('SPDR Gold Trust');
    expect(prettyName('AT&T INC')).toBe('AT&T Inc');
    expect(prettyName('T-MOBILE US, INC.')).toBe('T-Mobile US, Inc.');
    expect(prettyName('3M CO')).toBe('3M Co');
  });

  test('撇号和连字符', () => {
    expect(prettyName("MCDONALD'S CORP")).toBe("Mcdonald's Corp");
    expect(prettyName("O'REILLY AUTOMOTIVE INC")).toBe("O'Reilly Automotive Inc");
  });

  test('结尾的注册地标记去掉', () => {
    expect(prettyName('COSTCO WHOLESALE CORP /NEW')).toBe('Costco Wholesale Corp');
    expect(prettyName('Strategy Inc /DE/')).toBe('Strategy Inc');
  });

  test('本来就有大小写的不动；空的回 null', () => {
    expect(prettyName('Alphabet Inc.')).toBe('Alphabet Inc.');
    expect(prettyName('SoFi Technologies, Inc.')).toBe('SoFi Technologies, Inc.');
    expect(prettyName('')).toBeNull();
    expect(prettyName(null)).toBeNull();
    expect(prettyName(undefined)).toBeNull();
  });
});

describe('财年标签', () => {
  test('带截止月份的拆成短名和月份', () => {
    expect(fiscalLabel('FY2027(至2027-01)')).toEqual({ short: 'FY2027', ends: '2027-01' });
    expect(fiscalLabel('FY2028（至 2028-06）')).toEqual({ short: 'FY2028', ends: '2028-06' });
  });

  test('没有括号的原样当短名；空的回 null', () => {
    expect(fiscalLabel('FY2026')).toEqual({ short: 'FY2026', ends: null });
    expect(fiscalLabel('2026E')).toEqual({ short: '2026E', ends: null });
    expect(fiscalLabel(null)).toBeNull();
    expect(fiscalLabel('')).toBeNull();
  });
});

describe('两个日期差几天', () => {
  test('往后是正、往前是负，带时间的只看日期', () => {
    expect(daysBetween('2026-12-03', '2026-12-09')).toBe(6);
    expect(daysBetween('2026-12-03', '2026-12-03')).toBe(0);
    expect(daysBetween('2026-12-03', '2026-11-28')).toBe(-5);
    expect(daysBetween('2026-12-03T16:05:00-05:00', '2026-12-04')).toBe(1);
  });

  test('跨月、跨年、跨夏令时切换都按日历日算', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2); // 美国 3-08 进夏令时
  });

  test('有一个不是日期就回 null', () => {
    expect(daysBetween(null, '2026-12-03')).toBeNull();
    expect(daysBetween('2026-12-03', '日期不明')).toBeNull();
  });
});

describe('静音时段的时刻', () => {
  test('HH:MM 和 Date 来回转不走样', () => {
    for (const t of ['00:00', '07:30', '22:00', '23:59', '09:05']) {
      expect(dateToTime(timeToDate(t)!)).toBe(t);
    }
    const d = timeToDate('22:05')!;
    expect([d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([22, 5, 0]);
  });

  test('个位数补零', () => {
    const d = new Date(2026, 11, 3, 7, 5);
    expect(dateToTime(d)).toBe('07:05');
  });

  test('写得不对的回 null', () => {
    for (const bad of ['24:00', '7:30', '12:60', 'abcd', '', null, undefined]) {
      expect(timeToDate(bad)).toBeNull();
    }
  });
});

describe('PE 新字段的格式', () => {
  test('EPS 增速带符号，负数用 U+2212', () => {
    expect(growthPct(0.7196)).toBe('+72%');
    expect(growthPct(-0.17)).toBe('−17%');
    expect(growthPct(null)).toBe('—');
  });
  test('近 3 年带取整', () => {
    expect(bandText({ '10': 33.04, '50': 48.7, '90': 69.7 })).toBe('33/49/70x');
    expect(bandText(null)).toBe('—');
    expect(bandText({ '10': 1, '50': null, '90': 3 })).toBe('—');
  });
  test('30 天修正和网页同口径', () => {
    expect(revisionText({ up30: 38, down30: 3, eps: 16.6, eps_30d: 15.91 })).toBe('↑38/↓3 · +4.3%');
    expect(revisionText({ up30: 6, down30: 5, eps: -0.07, eps_30d: -0.09 })).toBe('↑6/↓5 · −0.09→−0.07');
    expect(revisionText({ up30: 8, down30: 11, eps: 15.2, eps_30d: 15.22 })).toBe('↑8/↓11 · −0.1%');
    expect(revisionText({ err: 'x' })).toBe('—');
  });
});

describe('手打的数字', () => {
  test('点和逗号都能当小数点；千分位的逗号去掉', () => {
    expect(parseDecimal('12.5')).toBe(12.5);
    expect(parseDecimal(' 12,5 ')).toBe(12.5);
    expect(parseDecimal('1,234.5')).toBe(1234.5);
    expect(parseDecimal('1,234,567')).toBe(1234567);
    expect(parseDecimal('340')).toBe(340);
    expect(parseDecimal('.5')).toBe(0.5);
    expect(parseDecimal('12.')).toBe(12);
  });

  test('不是数的都是 NaN（不会被当成 0）', () => {
    for (const bad of ['', '  ', 'abc', '12.5.1', '-5', '1e3', '12,5,', '1,23,4', '12,5.1', '$12', '.']) {
      expect(parseDecimal(bad)).toBeNaN();
    }
  });
});

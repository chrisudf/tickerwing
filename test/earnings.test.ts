import { describe, expect, test } from '@jest/globals';

import { ApiError, type AdminEarnings, type Brief, type Earnings } from '@/lib/api';
import {
  cardMode,
  etStamp,
  filedLine,
  llmLine,
  llmVerdict,
  provenance,
  secUrl,
  splitRows,
  statusLabel,
  upcomingLine,
  usageLine,
  verdictColor,
  verdictLine,
} from '@/lib/earnings';
import { orNullOn404 } from '@/lib/queries';

const BRIEF: Brief = {
  accession: '0001045810-26-000088',
  ticker: 'NVDA',
  company: 'NVIDIA CORP',
  form: '8-K',
  filed: '2026-11-17',
  accepted_at: '2026-11-17T21:20:51+00:00',
  status: 'complete',
  title: 'NVDA Q3 FY2027 财报',
  body: '营收 $57.01B 超预期 +3.6%',
  report_type: 'quarterly_results',
  fiscal_period: 'Q3 FY2027',
  summary: '摘要。',
  rows: [
    {
      key: 'revenue',
      label: '营收',
      actual: '$57.01B',
      expected: '$55.00B',
      diff: '+3.6%',
      verdict: 'beat',
      verdict_text: '超预期',
      yoy: '+20.0%',
    },
  ],
  points: [],
  highlights: [],
  notes: [],
  sources: [],
  urls: { index: null, exhibit: null },
  consensus_at: '2026-11-17T17:00:00+00:00',
  model: 'claude-opus-5-5',
};
const UP = { date: '2027-02-24', taken_at: null, revenue: '$65.20B', eps: '2.88', analysts: 41 };
const base: Earnings = { ticker: 'NVDA', brief: null, upcoming: null, watching: true, llm: true };

describe('个股页的财报速看卡片显示什么', () => {
  test('老服务器（没有这个接口）和什么都没有的票：不显示', () => {
    expect(cardMode(null)).toBe('hidden');
    expect(cardMode(undefined)).toBe('hidden');
    expect(cardMode(base)).toBe('hidden');
    // 快照里一个数都没有也算没有
    expect(cardMode({ ...base, upcoming: { ...UP, revenue: null, eps: null } })).toBe('hidden');
  });

  test('还没出财报：显示下次财报前的预期', () => {
    expect(cardMode({ ...base, upcoming: UP })).toBe('upcoming');
    expect(cardMode({ ...base, upcoming: { ...UP, date: null, eps: null } })).toBe('upcoming');
  });

  test('有速看：抽出数字的摆表格，没抽出来的只给一句话', () => {
    expect(cardMode({ ...base, brief: BRIEF, upcoming: UP })).toBe('brief');
    expect(cardMode({ ...base, brief: { ...BRIEF, status: 'no_llm', rows: [] } })).toBe('notice');
    expect(cardMode({ ...base, brief: { ...BRIEF, status: 'failed', rows: [] } })).toBe('notice');
    // 标成完成但一行都没有（模型什么都没填对）：也只给一句话，不摆空表格
    expect(cardMode({ ...base, brief: { ...BRIEF, rows: [] } })).toBe('notice');
  });
});

describe('一行指标右边那句话', () => {
  test('超预期绿、不及红，符合和没得比是灰的', () => {
    expect(verdictColor('beat')).toBe('up');
    expect(verdictColor('miss')).toBe('down');
    expect(verdictColor('inline')).toBe('textSecondary');
    expect(verdictColor(null)).toBe('textSecondary');
  });

  test('判定和差多少拼成一句；没有预期可比就没有这句', () => {
    expect(verdictLine({ verdict_text: '超预期', diff: '+3.6%' })).toBe('超预期 +3.6%');
    expect(verdictLine({ verdict_text: '符合预期', diff: null })).toBe('符合预期');
    expect(verdictLine({ verdict_text: null, diff: null })).toBeNull();
  });
});

describe('哪些行默认摆出来', () => {
  const r = (key: string, primary?: boolean) => ({ key, primary });

  test('次要的行有两行以上才收起来', () => {
    const rows = [r('revenue', true), r('eps', true), r('eps_gaap', false), r('op', false), r('guide', true)];
    const { shown, more } = splitRows(rows);
    expect(shown.map((x) => x.key)).toEqual(['revenue', 'eps', 'guide']);
    expect(more.map((x) => x.key)).toEqual(['eps_gaap', 'op']);
  });

  test('只有一行可收：不值得多一个按钮，全摆', () => {
    const rows = [r('revenue', true), r('eps_gaap', false)];
    expect(splitRows(rows)).toEqual({ shown: rows, more: [] });
  });

  test('老服务器不分主次：全摆', () => {
    const rows = [r('revenue'), r('eps'), r('op')];
    expect(splitRows(rows)).toEqual({ shown: rows, more: [] });
  });
});

describe('时间和日期', () => {
  test('公告时间按美东说，夏令时跟着走', () => {
    expect(etStamp('2026-11-17T21:20:51+00:00')).toBe('11-17 16:20 美东');
    expect(etStamp('2026-07-21T20:05:00+00:00')).toBe('07-21 16:05 美东');
    expect(etStamp('2026-11-18T12:02:00+00:00')).toBe('11-18 07:02 美东');
    // 美东零点后的那一小时写成 00，不是 24
    expect(etStamp('2026-11-18T05:30:00+00:00')).toBe('11-18 00:30 美东');
  });

  test('没有时间或写得不对：不显示', () => {
    expect(etStamp(null)).toBeNull();
    expect(etStamp('昨天')).toBeNull();
  });

  test('标题下面那行：表格类型 + 到 SEC 的时间；时间读不出来退回申报日', () => {
    expect(filedLine(BRIEF)).toBe('8-K · 11-17 16:20 美东');
    expect(filedLine({ form: '8-K/A', accepted_at: 'x', filed: '2026-11-17' })).toBe('8-K/A · 2026-11-17');
  });

  test('下次财报离今天几天', () => {
    expect(upcomingLine(UP, '2026-12-07')).toBe('2027-02-24 · 79 天后');
    expect(upcomingLine(UP, '2027-02-23')).toBe('2027-02-24 · 明天');
    expect(upcomingLine(UP, '2027-02-24')).toBe('2027-02-24 · 今天');
    expect(upcomingLine(UP, null)).toBe('2027-02-24');
    expect(upcomingLine({ ...UP, date: null }, '2026-12-07')).toBe('日期未定');
  });

  test('最底下那行说清楚数字怎么来的、和哪天的预期比的', () => {
    expect(provenance(BRIEF)).toBe(
      'claude-opus-5-5 读新闻稿整理，数字和原文核对过 · 预期存于 11-17 12:00 美东',
    );
    // 没有事先存的预期：服务器在备注里说，这里不重复
    expect(provenance({ model: null, consensus_at: null })).toBe('模型 读新闻稿整理，数字和原文核对过');
  });
});

describe('链接', () => {
  test('只开 SEC 的 https 地址', () => {
    const ok = 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/q3fy27pr.htm';
    expect(secUrl(ok)).toBe(ok);
    expect(secUrl('http://www.sec.gov/x')).toBeNull();
    expect(secUrl('https://www.sec.gov.evil.example/x')).toBeNull();
    expect(secUrl('javascript:alert(1)')).toBeNull();
    expect(secUrl(null)).toBeNull();
  });
});

describe('老服务器没有这个接口', () => {
  test('404 当成没有，别的错照常抛', async () => {
    await expect(orNullOn404(async () => 1)).resolves.toBe(1);
    await expect(
      orNullOn404(async () => {
        throw new ApiError(404, 'Not Found');
      }),
    ).resolves.toBeNull();
    await expect(
      orNullOn404(async () => {
        throw new ApiError(500, 'boom');
      }),
    ).rejects.toThrow('boom');
  });
});

describe('管理页', () => {
  const spec = { provider: 'anthropic', model: 'claude-opus-5-5', base_url: null, has_key: true, problem: null };

  test('模型那一行：哪家、哪个模型、自己起的带上地址', () => {
    expect(llmLine(spec)).toBe('Claude · claude-opus-5-5');
    expect(llmLine({ ...spec, provider: 'openai', model: null })).toBe('OpenAI · 没设模型名');
    expect(llmLine({ ...spec, provider: 'compatible', model: 'qwen3', base_url: 'localhost:11434' })).toBe(
      'OpenAI 兼容接口 · qwen3 · localhost:11434',
    );
    expect(llmLine(null)).toBe('没配');
  });

  test('配好了没有；没配好说缺什么', () => {
    const llm: AdminEarnings['llm'] = { enabled: true, primary: spec, fallback: null, problem: null };
    expect(llmVerdict(llm)).toEqual({ text: '配好了', ok: true });
    expect(llmVerdict({ ...llm, enabled: false, problem: 'openai 要设模型名（LLM_MODEL）' })).toEqual({
      text: 'openai 要设模型名（LLM_MODEL）',
      ok: false,
    });
    expect(llmVerdict({ enabled: false, primary: null, fallback: null, problem: null }).text).toBe('没配模型');
  });

  test('状态和用量', () => {
    expect(statusLabel('complete')).toBe('完成');
    expect(statusLabel('no_text')).toBe('新闻稿是图片');
    expect(statusLabel('something_new')).toBe('something_new'); // 服务器加了新状态：原样显示
    expect(usageLine({ provider: 'anthropic', model: 'claude-opus-5-5', input_tokens: 21500, output_tokens: 3200 })).toBe(
      'Claude · claude-opus-5-5 · 进 21,500 / 出 3,200 token',
    );
    expect(usageLine({ provider: 'compatible', model: 'qwen3', input_tokens: null, output_tokens: null })).toBe(
      'OpenAI 兼容接口 · qwen3',
    );
    expect(usageLine({ provider: null, model: null, input_tokens: null, output_tokens: null })).toBeNull();
  });
});

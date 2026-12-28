import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { EarningsAdminCard } from '@/components/earnings-admin';
import { EarningsCard, EarningsView } from '@/components/earnings-brief';
import type { AdminEarnings, AdminEarningsRow, Brief, Earnings } from '@/lib/api';

const EXHIBIT = 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/q3fy27pr.htm';
const BRIEF: Brief = {
  accession: '0001045810-26-000088',
  ticker: 'NVDA',
  company: 'NVIDIA CORP',
  form: '8-K',
  filed: '2026-11-17',
  accepted_at: '2026-11-17T21:20:51+00:00',
  status: 'complete',
  title: 'NVDA Q3 FY2027 财报',
  body: '营收 $57.01B 超预期 +3.6% · EPS 2.68（non-GAAP） 超预期 +6.1%',
  report_type: 'quarterly_results',
  fiscal_period: 'Q3 FY2027',
  summary: '营收和利润都高于预期，下季指引也高于预期。',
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
    {
      key: 'eps_non_gaap',
      label: 'EPS（non-GAAP）',
      actual: '2.68',
      expected: '2.75',
      diff: '-2.5%',
      verdict: 'miss',
      verdict_text: '不及预期',
      yoy: null,
    },
    {
      key: 'gross_margin_non_gaap',
      label: '毛利率（non-GAAP）',
      actual: '73.4%',
      expected: null,
      diff: null,
      verdict: null,
      verdict_text: null,
      yoy: null,
    },
  ],
  points: [{ text: '数据中心营收同比增长 66%', quote: 'Data center revenue grew 66% from a year ago.' }],
  highlights: [{ label: '数据中心营收', raw: '51.2', unit: 'B', quote: 'Data center revenue was $51.2 billion' }],
  notes: ['EPS 用的是调整后口径'],
  sources: [{ label: '本期营收', raw: '57,006', quote: 'Revenue | $57,006 | $47,505' }],
  urls: { index: 'https://www.sec.gov/Archives/edgar/data/1045810/x-index.htm', exhibit: EXHIBIT },
  consensus_at: '2026-11-17T17:00:00+00:00',
  model: 'claude-opus-5-5',
};
const UP = { date: '2027-02-24', taken_at: '2026-12-07T17:00:00+00:00', revenue: '$65.20B', eps: '2.88', analysts: 41 };
const base: Earnings = { ticker: 'NVDA', brief: null, upcoming: null, watching: true, llm: true };

const SEGMENT = {
  key: 'Agents and Infra',
  label: '智能体与基础设施',
  revenue: '$76.80B',
  revenue_share: 83.2,
  revenue_yoy: '+24.5%',
  profit: '$40.56B',
  profit_share: 88.3,
  profit_yoy: '+24.0%',
  margin: '52.8%',
  margin_change: '-0.2 个百分点',
};
const NOTE = '板块没有公开的市场预期，只和去年同期比。';

describe('板块拆分', () => {
  const show = (rows: (typeof SEGMENT | object)[]) =>
    render(
      <EarningsView
        data={{ ...base, brief: { ...BRIEF, segments: { source: '新闻稿', rows, note: NOTE } as Brief['segments'] } }}
      />,
    );

  test('营收、利润各占多少，同比和利润率', async () => {
    await show([SEGMENT]);
    expect(screen.getByText('营收和利润来自哪些板块')).toBeTruthy();
    expect(screen.getByText('营收 $76.80B · 占 83%')).toBeTruthy();
    expect(screen.getByText('利润 $40.56B · 占 88%')).toBeTruthy();
    expect(screen.getByText('利润率 52.8%（-0.2 个百分点）')).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(
      screen.getByLabelText(
        '智能体与基础设施，营收 $76.80B，占 83%，同比 +24.5%，营业利润 $40.56B，占 88%，同比 +24.0%，利润率 52.8%',
      ),
    ).toBeTruthy();
  });

  test('没给利润：只列营收；亏损的板块不写占比', async () => {
    const none = { profit: null, profit_share: null, profit_yoy: null, margin: null, margin_change: null };
    await show([{ ...SEGMENT, ...none, revenue_share: 0.4 }]);
    expect(screen.getByText('营收来自哪些板块')).toBeTruthy();
    expect(screen.getByText('营收 $76.80B · 占不到 1%')).toBeTruthy();
    expect(screen.queryByText(/利润率/)).toBeNull();
    await show([{ ...SEGMENT, profit: '-$5.00M', profit_share: null, profit_yoy: '转亏' }]);
    expect(screen.getByText('利润 -$5.00M')).toBeTruthy();
    expect(screen.getByText('转亏')).toBeTruthy();
  });

  test('老服务器没有这一项、或者是 null：不画', async () => {
    await render(<EarningsView data={{ ...base, brief: BRIEF }} />);
    expect(screen.queryByText(/来自哪些板块/)).toBeNull();
    await render(<EarningsView data={{ ...base, brief: { ...BRIEF, segments: null } }} />);
    expect(screen.queryByText(/来自哪些板块/)).toBeNull();
  });
});

describe('财报速看卡片', () => {
  test('什么都没有：不画', async () => {
    await render(<EarningsView data={base} />);
    expect(screen.toJSON()).toBeNull();
    await render(<EarningsView data={null} />);
    expect(screen.toJSON()).toBeNull();
  });

  test('有速看：每项指标一行，实际、预期、差多少', async () => {
    await render(<EarningsView data={{ ...base, brief: BRIEF, upcoming: UP }} today="2026-12-07" />);
    expect(screen.getByText('Q3 FY2027 业绩')).toBeTruthy();
    expect(screen.getByText('8-K · 11-17 16:20 美东')).toBeTruthy();
    expect(screen.getByText('营收和利润都高于预期，下季指引也高于预期。')).toBeTruthy();
    expect(screen.getByText('$57.01B')).toBeTruthy();
    expect(screen.getByText('预期 $55.00B')).toBeTruthy();
    expect(screen.getByText('超预期 +3.6%')).toBeTruthy();
    expect(screen.getByText('同比 +20.0%')).toBeTruthy();
    expect(screen.getByText('不及预期 -2.5%')).toBeTruthy();
    // 毛利率没有预期：只列实际数，下面统一说一句为什么
    expect(screen.getByText('73.4%')).toBeTruthy();
    expect(screen.getByText('右边没写预期的项目没有可比的预期数据，只列实际数。')).toBeTruthy();
    // 读屏把一行读成一句
    expect(screen.getByLabelText('营收 $57.01B，预期 $55.00B，超预期 +3.6%，同比 +20.0%')).toBeTruthy();
    expect(screen.getByText('数据中心营收同比增长 66%')).toBeTruthy();
    expect(screen.getByText('51.2B')).toBeTruthy();
    expect(screen.getByText('EPS 用的是调整后口径')).toBeTruthy();
    // 下面带一行下次财报
    expect(screen.getByText('下次财报 2027-02-24 · 79 天后 · 预期营收 $65.20B · 预期 EPS 2.88')).toBeTruthy();
  });

  test('次要的指标收在「更多指标」里，点开才列', async () => {
    const extra = (key: string, label: string, actual: string) => ({
      key,
      label,
      actual,
      expected: null,
      diff: null,
      verdict: null,
      verdict_text: null,
      yoy: null,
      primary: false,
    });
    const rows = [
      ...BRIEF.rows,
      extra('eps_gaap', 'EPS（GAAP）', '2.70'),
      extra('operating_income_gaap', '营业利润（GAAP）', '$77.52B'),
    ];
    await render(<EarningsView data={{ ...base, brief: { ...BRIEF, rows } }} />);
    expect(screen.getByText('$57.01B')).toBeTruthy();
    expect(screen.queryByText('$77.52B')).toBeNull();
    await fireEvent.press(screen.getByLabelText('展开更多指标'));
    expect(screen.getByText('$77.52B')).toBeTruthy();
    expect(screen.getByText('EPS（GAAP）')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('收起更多指标'));
    expect(screen.queryByText('$77.52B')).toBeNull();
  });

  test('数字出处默认收着，点开是新闻稿原句', async () => {
    await render(<EarningsView data={{ ...base, brief: BRIEF }} />);
    expect(screen.queryByText('“Revenue | $57,006 | $47,505”')).toBeNull();
    await fireEvent.press(screen.getByLabelText('展开数字出处'));
    expect(screen.getByText('本期营收 57,006')).toBeTruthy();
    expect(screen.getByText('“Revenue | $57,006 | $47,505”')).toBeTruthy();
    expect(screen.getByText('“Data center revenue grew 66% from a year ago.”')).toBeTruthy();
  });

  test('「原文」只开 SEC 的链接', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockImplementation(async () => {});
    await render(<EarningsView data={{ ...base, brief: BRIEF }} />);
    await fireEvent.press(screen.getByLabelText('打开新闻稿原文'));
    expect(open).toHaveBeenCalledWith(EXHIBIT);
    const evil = { ...BRIEF, urls: { index: 'https://evil.example/x', exhibit: 'https://evil.example/y' } };
    await render(<EarningsView data={{ ...base, brief: evil }} />);
    expect(screen.queryByLabelText('打开新闻稿原文')).toBeNull();
    open.mockRestore();
  });

  test('没抽出数字的那份：标题和一句话，不摆空表格', async () => {
    const brief: Brief = {
      ...BRIEF,
      status: 'no_llm',
      title: 'NVDA 业绩已公布',
      body: '预期营收 $55.00B · 预期 EPS 2.52 · 实际数还没抽出来',
      rows: [],
      points: [],
      highlights: [],
      notes: [],
      sources: [],
      summary: null,
      model: null,
    };
    await render(<EarningsView data={{ ...base, brief }} />);
    expect(screen.getByText('NVDA 业绩已公布')).toBeTruthy();
    expect(screen.getByText('预期营收 $55.00B · 预期 EPS 2.52 · 实际数还没抽出来')).toBeTruthy();
    expect(screen.queryByText(/没有可比的预期数据/)).toBeNull();
    expect(screen.getByLabelText('打开新闻稿原文')).toBeTruthy();
  });

  test('还没出财报：显示存好的预期', async () => {
    await render(<EarningsView data={{ ...base, upcoming: UP }} today="2027-02-23" />);
    expect(screen.getByText('下次财报 2027-02-24 · 明天')).toBeTruthy();
    expect(screen.getByText('$65.20B')).toBeTruthy();
    expect(screen.getByText('2.88')).toBeTruthy();
    expect(screen.getByText('41 位')).toBeTruthy();
    expect(screen.getByText(/一到 SEC/)).toBeTruthy();
    await render(<EarningsView data={{ ...base, watching: false, upcoming: UP }} today="2027-02-23" />);
    expect(screen.getByText(/没在盯业绩公告/)).toBeTruthy();
  });
});

// 管理页那一块：查询换成替身（jest 只许替身引用名字以 mock 开头的外部变量）
let mockStatus: { data: AdminEarnings | null | undefined; error?: Error | null } = { data: undefined };
let mockEarnings: { data: Earnings | null | undefined; error?: Error | null } = { data: undefined };
const mockRun = { mutate: jest.fn(), isPending: false, error: null as Error | null, data: undefined as unknown };
jest.mock('@/lib/queries', () => ({
  useAdminEarnings: () => mockStatus,
  useRunEarnings: () => mockRun,
  useEarnings: () => mockEarnings,
}));

const ROW: AdminEarningsRow = {
  accession: '0001045810-26-000088',
  ticker: 'NVDA',
  accepted_at: '2026-11-17T21:20:51+00:00',
  completed_at: '2026-11-17T21:21:40+00:00',
  status: 'failed',
  error: '模型服务拒绝了这把 key（401）',
  title: 'NVDA 业绩已公布',
  body: '实际数没抽出来',
  provider: null,
  model: null,
  input_tokens: null,
  output_tokens: null,
  attempts: [],
  dropped: [],
};
const STATUS: AdminEarnings = {
  enabled: true,
  watching: true,
  status: { last_tick: '2026-12-07T21:05:00+00:00', tickers: 42, hot: ['AVGO'], poll_failures: 0 },
  llm: {
    enabled: true,
    primary: { provider: 'anthropic', model: 'claude-opus-5-5', base_url: null, has_key: true, problem: null },
    fallback: null,
    problem: null,
  },
  heartbeat: { configured: false, last_ok: null, error: null },
  recent: [ROW],
};

describe('管理页的财报速看', () => {
  beforeEach(() => {
    mockStatus = { data: STATUS };
    mockRun.mutate.mockClear();
    mockRun.data = undefined;
    mockRun.error = null;
  });

  test('老服务器没有这个功能：整块不显示', async () => {
    mockStatus = { data: null };
    await render(<EarningsAdminCard />);
    expect(screen.toJSON()).toBeNull();
  });

  test('读取失败（不是 404）：说出来，不整块消失', async () => {
    mockStatus = { data: undefined, error: new Error('服务器出错（500）') };
    await render(<EarningsAdminCard />);
    expect(screen.getByText('服务器出错（500）')).toBeTruthy();
  });

  test('状态：在不在跑、配的哪家模型、最近处理的', async () => {
    await render(<EarningsAdminCard />);
    expect(screen.getByText('在跑 · 42 只票 · 上一轮 12-07 16:05 美东')).toBeTruthy();
    expect(screen.getByText('Claude · claude-opus-5-5 · 配好了')).toBeTruthy();
    expect(screen.getByText('AVGO')).toBeTruthy();
    expect(screen.getByText('没配（服务器挂了不会有人告诉你）')).toBeTruthy();
    expect(screen.getByText('模型服务拒绝了这把 key（401）')).toBeTruthy();
  });

  test('没开、没配模型都写明白', async () => {
    mockStatus = {
      data: {
        ...STATUS,
        enabled: false,
        watching: false,
        status: {},
        llm: { enabled: false, primary: null, fallback: null, problem: '没配模型：设 LLM_PROVIDER' },
        recent: [],
      },
    };
    await render(<EarningsAdminCard />);
    expect(screen.getByText('没开（服务器要设 MOBILE_EARNINGS=1）')).toBeTruthy();
    expect(screen.getByText('没配 · 没配模型：设 LLM_PROVIDER')).toBeTruthy();
  });

  test('填代码点「跑一遍」：代码转成大写交出去；没填不能点', async () => {
    await render(<EarningsAdminCard />);
    await fireEvent.press(screen.getByLabelText('跑一遍'));
    expect(mockRun.mutate).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('要跑的股票代码'), ' nvda ');
    await fireEvent.press(screen.getByLabelText('跑一遍'));
    expect(mockRun.mutate).toHaveBeenCalledWith('NVDA');
  });

  test('跑完显示结果：成了是推送里那两行和用量', async () => {
    mockRun.data = {
      record: {
        ...ROW,
        status: 'complete',
        error: null,
        title: 'NVDA Q3 FY2027 财报',
        body: '营收 $57.01B 超预期 +3.6%',
        provider: 'openai',
        model: 'gpt-x',
        input_tokens: 21500,
        output_tokens: 3200,
        attempts: [{ provider: 'anthropic', model: 'claude-opus-5-5', error: '超时' }],
        dropped: [{ field: '本期 GAAP 摊薄 EPS', reason: '原文片段里没有 9.99' }],
      },
      brief: BRIEF,
    };
    await render(<EarningsAdminCard />);
    expect(screen.getByText('NVDA · 完成')).toBeTruthy();
    expect(screen.getByText('营收 $57.01B 超预期 +3.6%')).toBeTruthy();
    expect(screen.getByText('OpenAI · gpt-x · 进 21,500 / 出 3,200 token')).toBeTruthy();
    expect(screen.getByText('先试的 anthropic claude-opus-5-5 没成：超时')).toBeTruthy();
    expect(screen.getByText('1 项和原文对不上，没用：本期 GAAP 摊薄 EPS')).toBeTruthy();
  });
});

describe('个股页卡片取数失败', () => {
  test('超时、500 这类失败显示出来；老服务器（null）和还没读到（undefined）不显示', async () => {
    mockEarnings = { data: undefined, error: new Error('请求超时') };
    await render(<EarningsCard ticker="NVDA" />);
    expect(screen.getByText('请求超时')).toBeTruthy();
    mockEarnings = { data: null, error: null };
    await render(<EarningsCard ticker="NVDA" />);
    expect(screen.toJSON()).toBeNull();
    mockEarnings = { data: undefined, error: null };
    await render(<EarningsCard ticker="NVDA" />);
    expect(screen.toJSON()).toBeNull();
  });
});

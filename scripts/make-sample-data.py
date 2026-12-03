"""做一份「什么情况都有」的样本数据，用来看界面上平时见不到的状态。

    ~/Desktop/watchlist-mobile-backend/venv/bin/python scripts/make-sample-data.py
    scripts/dev-api.sh sample          # 用样本数据起后端（会先跑上面这一步）

本机那份真实的扫描结果是手动跑的：没有申报、没有内部人、没有 PE 表，状态也没有「上一次」可比，
所以卡片上那几块永远是「没有」。这里拿真实结果当底（价格、均线、成交量分布都是真的），
再叠一层假的：

  NVDA   三条申报（要紧 / 重要 / 一般各一，带很长的摘要）、内部人集中买入、3 天后财报、5 天后除息
  GOOG   状态变成「右侧确认」；一条修正申报 (8-K/A)；一条 13D
  MSFT   收盘跌破 20 日线、右侧状态结束（最要紧的那种）；PE 是剔掉一次性项目后的
  TSLA   申报这次没取到（上游超时）；剔掉一次性项目后是亏损
  AAPL   一名内部人买入，没有可比的成交价
  META   一条定价增发
  SOFI   默认价值区因为拆股作废
  COHR   这次扫描取数失败
  QQQ    PE 表里是「ETF 没有 EPS」
  别的   PE 表里有的给普通的数，没有的显示「不在表里」

**这些都不是真事。** 每条假申报的摘要开头都写着「【样本】」，链接指向 SEC 上这家公司的申报列表，
不指向任何一份具体文件。输出在 .dev/sample/（不进 git）。
"""
import json
import os
import pathlib
import shutil
from datetime import date, datetime, timedelta, timezone

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / ".dev" / "sample"
TAG = "【样本】"


def scanner_dir() -> pathlib.Path:
    """真实的 scanner 目录：环境变量，没有就读 .dev/paths.env。"""
    if os.environ.get("REAL_SCANNER_DIR"):
        return pathlib.Path(os.environ["REAL_SCANNER_DIR"])
    for line in (ROOT / ".dev" / "paths.env").read_text(encoding="utf-8").splitlines():
        if line.startswith("SCANNER_DIR="):
            return pathlib.Path(line.split("=", 1)[1].strip())
    raise SystemExit("找不到 scanner 目录：.dev/paths.env 里没有 SCANNER_DIR")


def latest_report(sdir: pathlib.Path) -> dict:
    files = sorted((sdir / "reports").glob("latest-*.json"), key=lambda p: p.stat().st_mtime)
    if not files:
        raise SystemExit(f"{sdir}/reports 里没有扫描结果")
    return json.loads(files[-1].read_text(encoding="utf-8"))


def filing(ticker, form, filed, labels, snippet, tier):
    return {
        "form": form, "filed": filed, "tier": tier,
        "labels": [[item, name, level] for item, name, level in labels],
        "snippet": f"{TAG}{snippet}",
        # 指向这家公司的申报列表，不冒充某一份具体文件
        "url": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={ticker}&type={form.split('/')[0]}",
        "amend": form.endswith("/A"),
    }


def main():
    sdir = scanner_dir()
    scan = latest_report(sdir)
    now = datetime.now(timezone(timedelta(hours=-5))).replace(hour=16, minute=5, second=0, microsecond=0)
    today = now.date()
    day = lambda n: (today + timedelta(days=n)).isoformat()

    scan["mode"] = "close"
    scan["generated_et"] = now.isoformat()
    # 首页市场状态那一格会原样显示不认识的 stage：借它在首页上标明现在看的是样本
    scan.setdefault("regime", {})["stage"] = "样本数据 · 不是真的"
    scan.pop("manual", None)
    by = {r["symbol"]: r for r in scan["results"]}

    def edit(ticker, **fields):
        if ticker in by:
            by[ticker].update(fields)

    for r in scan["results"]:                      # 行情日期跟着挪到今天，「几天后财报」才算得对
        (r.get("tech") or {})["as_of"] = today.isoformat()
        r["earnings"], r["exdiv"] = "", None
        r.pop("8k", None)
        r.pop("insider", None)

    edit("NVDA", earnings=day(3), exdiv=day(5),
         **{"8k": {"events": [
             filing("NVDA", "8-K", day(-1), [("4.02", "以前的财报不可依赖", "urgent")],
                    "审计委员会认定此前已披露的两个季度的合并财务报表不应再被依赖，原因是某一类长期供货合同的"
                    "收入确认时点需要重述；公司预计在提交修正报告之前无法给出受影响金额的确切范围，并已通知"
                    "独立审计师。这一条故意写得很长，用来看摘要折行和截断的样子。", "urgent"),
             filing("NVDA", "8-K", day(-2), [("5.02", "高管/董事变动", "important"), ("1.01", "签订重大协议", "important")],
                    "首席财务官将于本季度末离任，董事会已任命继任者；同日与一家主要客户签订多年期供货协议。", "important"),
             filing("NVDA", "8-K", day(-5), [("7.01", "Reg FD 披露", "headline")],
                    "管理层将在下周的行业会议上发言，演示材料随本报告附上。", "headline"),
         ]},
            "insider": {"summary": {"window_days": 30, "n": 5, "n_buyers": 3, "value": 12_400_000.0,
                                    "avg_price": 151.37, "cluster": True}}})

    edit("GOOG", state="CONFIRMED", prev_state="NEAR_ZONE", state_since=today.isoformat(),
         **{"8k": {"events": [
             filing("GOOG", "8-K/A", day(-1), [("2.01", "并购/处置完成", "important")],
                    "对上月报告的修正：补充被收购业务的经审计财务报表和备考财务信息。", "important"),
             filing("GOOG", "13D/A", day(-3), [("", "13D 大股东申报", "headline")],
                    "一名持股 5% 以上的股东更新了持股目的的表述，持股数量没有变化。", "headline"),
         ]}})

    edit("MSFT", state="PULLBACK", prev_state="TREND", state_since=today.isoformat())

    edit("TSLA", **{"8k": {"events": [], "error": "SEC 请求超时"}})

    edit("AAPL", insider={"summary": {"window_days": 30, "n": 1, "n_buyers": 1, "value": None,
                                      "avg_price": None, "cluster": False}})

    edit("META", **{"8k": {"events": [
        filing("META", "424B5", day(-2), [("", "定价增发 约占总股本 1.2%", "important")],
               "按每股固定价格公开发行普通股，募集资金用于一般公司用途。", "important"),
    ]}})

    edit("SOFI", zone_invalid=f"拆股 3:1 @ {day(-20)}")
    edit("COHR", error="行情取数失败：上游返回空数据")
    edit("ISRG", earnings=day(6))
    edit("COST", exdiv=day(2))

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "scanner" / "reports").mkdir(parents=True)
    (OUT / "pe").mkdir(parents=True)
    shutil.copy(sdir / "watchlist.toml", OUT / "scanner" / "watchlist.toml")
    (OUT / "scanner" / "reports" / "latest-close.json").write_text(
        json.dumps(scan, ensure_ascii=False), encoding="utf-8")

    # ---- PE 分位表
    close = lambda t: ((by.get(t) or {}).get("tech") or {}).get("close")
    labels = ["FY2027(至2027-01)", "FY2028(至2028-01)"]

    def plain(t, pe, r10, r3, fy1, fy2, lo=None, hi=None, notes=None, fy_labels=None):
        return {"ticker": t, "close": close(t), "px_date": today.isoformat(),
                "gaap": {"pe": pe, "r10": r10, "r3": r3},
                "fwd": {"fy1_pe": fy1, "fy2_pe": fy2, "fy2_pe_lo": lo, "fy2_pe_hi": hi},
                "fy_labels": fy_labels or ["FY2026", "FY2027"], "notes": notes or []}

    rows = [
        {"ticker": "QQQ", "kind": "index", "skip": "ETF/指数：SEC 没有 EPS"},
        plain("NVDA", 38.2, 22.0, 35.0, 28.4, 21.9, 18.5, 26.0, fy_labels=labels,
              notes=[f"{TAG}下财年一致预期近 30 天：上调 12 家、下调 1 家"]),
        # 有一次性项目：整组换成剔除后的口径
        {"ticker": "MSFT", "close": close("MSFT"), "px_date": today.isoformat(),
         "gaap": {"pe": 41.0, "r10": 88.0, "r3": 92.0,
                  "onetime": {"pe": 29.6, "clean": {"r10": 54.0, "r3": 61.0}}},
         "fwd": {"fy1_pe": 27.1, "fy2_pe": 23.8, "fy2_pe_lo": 21.0, "fy2_pe_hi": 26.5},
         "fy_labels": ["FY2027(至2027-06)", "FY2028(至2028-06)"],
         "notes": [f"{TAG}TTM 净利润里有一笔投资重估收益，已剔除"]},
        # 剔掉一次性项目以后是亏损
        {"ticker": "TSLA", "close": close("TSLA"), "px_date": today.isoformat(),
         "gaap": {"pe": 180.0, "r10": 97.0, "r3": 99.0, "onetime": {"pe": None, "clean": {}}},
         "fwd": {"fy1_pe": 120.5, "fy2_pe": 84.0}, "fy_labels": ["FY2026", "FY2027"]},
        plain("GOOG", 21.4, 31.0, 44.0, 19.8, 17.5, 15.9, 19.2),
        plain("AAPL", 33.9, 91.0, 85.0, 31.2, 28.7),
        plain("META", 24.8, 47.0, 63.0, 22.0, 19.4, 17.1, 21.6),
        plain("RKLB", None, None, None, None, 310.0),            # 现在亏损，只有远期有数
    ]
    (OUT / "pe" / f"pe_rank_{today.isoformat()}.json").write_text(
        json.dumps({"asof": today.isoformat(), "rows": rows}, ensure_ascii=False), encoding="utf-8")

    print(f"样本数据写到 {OUT.relative_to(ROOT)}/（底子是 {sdir} 的最近一份扫描，{len(scan['results'])} 只票）")


main()

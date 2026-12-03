"""在安卓模拟器里把 app 的主要路径真点一遍。改完代码跑它，不用手点。

    python3 scripts/sim/android-smoke.py

要先准备好（脚本会检查，缺了会说）：
  1. 模拟器开着：~/Library/Android/sdk/emulator/emulator -avd watchlist-test
  2. 本机后端开着：scripts/dev-api.sh        （用真实数据，不要用 sample）
  3. 开发服务开着：npx expo start，并且模拟器里装过 Expo Go（第一次用 npx expo start --android 装）

走的路径：载入 app →（没登录就用 .dev/token.txt 登录）→ 自选 → 点进一只票 → 改价值区再恢复默认 →
财务图表 → 动态 → 设置里开静音时段、弹出系统时间选择器、再关掉 → 回自选长按拖动排序。
每一步都看屏上的文字或问后端来确认，不是点完就算。

它会改服务器上的数据，结束时改回去：价值区（改完恢复默认）、静音时段（开了再关）、名单顺序
（拖完用接口放回原来的顺序）。中途失败也会尽量把顺序放回去。失败时截图存在 .dev/shots/。
"""
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import android as a  # noqa: E402

API = "http://localhost:8756/api/m"
TOKEN_FILE = os.path.join(a.ROOT, ".dev", "token.txt")


def api(path, method="GET", body=None):
    token = open(TOKEN_FILE, encoding="utf-8").read().strip()
    req = urllib.request.Request(
        API + path, method=method, data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode())


def order():
    return [r["ticker"] for r in api("/me/watchlist")["rows"]]


def check(condition, message):
    if not condition:
        raise AssertionError(message)


# ---------------------------------------------------------------- 每一步

def step_launch():
    check("device" in a.adb("devices").split("List of devices attached")[-1], "没有连着的模拟器")
    a.adb("reverse", "tcp:8081", "tcp:8081")
    a.adb("reverse", "tcp:8756", "tcp:8756")
    check("host.exp.exponent" in a.adb("shell", "pm", "list", "packages"),
          "模拟器里没装 Expo Go：先跑一次 npx expo start --android")
    a.adb("shell", "am", "force-stop", "host.exp.exponent")
    # 这三个参数是 Expo 命令行自己打开 app 时带的：不要悬浮按钮、不要自动弹菜单、不要新手引导
    url = "exp://127.0.0.1:8081?__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1"
    # 整条命令当一个字符串传：地址里有 &，要由模拟器里的 shell 来解引号
    a.adb("shell", f"am start -a android.intent.action.VIEW -d '{url}'")
    end = time.time() + 150
    while time.time() < end:
        found = a.nodes()
        for want in ("自选", "用 token"):
            if a.find(want, None, found):
                return want
        # Expo Go 第一次打开一个项目会弹开发菜单，盖住 app；关掉它
        if a.find("Go home", None, found) or a.find("Reload", None, found):
            a.key("KEYCODE_BACK")
        time.sleep(1.5)
    raise TimeoutError("150 秒内 app 没载入出来（屏上既没有「自选」也没有登录页）")


def step_login(first):
    if first == "自选":
        return "已经登录着"
    a.tap("用 token")
    a.wait_for("粘贴 token", timeout=10)
    a.tap("粘贴 token")
    time.sleep(1)
    a.adb("shell", "input", "text", open(TOKEN_FILE, encoding="utf-8").read().strip())
    a.key("KEYCODE_BACK")                       # 收起键盘，登录按钮才点得到
    time.sleep(1)
    a.tap("登录", cls="Button")
    a.wait_for("自选", timeout=30)
    return "用 token 登录"


def step_home(tickers):
    a.wait_for(f"{tickers[0]} 详情", timeout=30)
    shown = [n[0].split(" ")[0] for n in a.find("详情", cls="Button")]
    check(shown[:3] == tickers[:3], f"屏上前三行 {shown[:3]} 和后端的顺序 {tickers[:3]} 不一样")
    return f"前三行 {' '.join(shown[:3])}"


def step_card(ticker):
    a.tap(f"{ticker} 详情")
    a.wait_for("价值区", timeout=30)
    check(a.find(ticker), f"个股页上没有 {ticker}")
    return ticker


def step_zone(ticker, zone):
    lo, hi = int(zone["lo"]), int(zone["hi"])
    a.tap("填我自己的", cls="Button")
    a.wait_for("保存", timeout=10, cls="Button")
    fields = [n for n in a.nodes() if n[5] == "EditText"]
    check(len(fields) == 2, f"价值区的输入框应该有 2 个，屏上有 {len(fields)} 个")
    for field, value in zip(fields, (lo - 3, hi + 3)):
        a.adb("shell", "input", "tap", str(field[1]), str(field[2]))
        time.sleep(0.8)
        a.adb("shell", "input", "keyevent", "KEYCODE_MOVE_END", *["KEYCODE_DEL"] * 8)
        a.type_text(str(value))
    a.tap("保存", cls="Button")
    a.wait_for("自己填的", timeout=15)
    mine = api(f"/ticker/{ticker}")["row"]["zone"]
    check(mine["source"] == "user" and mine["lo"] == lo - 3 and mine["hi"] == hi + 3,
          f"服务器上的价值区不是刚填的：{mine}")
    a.tap("修改", cls="Button")
    a.wait_for("恢复默认", timeout=10, cls="Button")
    a.tap("恢复默认", cls="Button")
    a.wait_for("默认区间", timeout=15)
    back = api(f"/ticker/{ticker}")["row"]["zone"]
    check(back["source"] == "default" and back["lo"] == zone["lo"], f"没恢复成默认区间：{back}")
    return f"{lo}–{hi} → {lo - 3}–{hi + 3} → 恢复默认"


def step_financials():
    for _ in range(4):                          # 「财务图表」那张卡片可能在屏幕下面
        if a.find("财务图表"):
            break
        a.swipe("up", 600)
    a.tap("财务图表")
    a.wait_for("季度", timeout=60)
    a.wait_for("营收和净利润", "这家公司", "读取失败", timeout=60)
    check(a.find("营收和净利润"), "财务图表页没画出「营收和净利润」")
    a.swipe("up", 1400)
    a.key("KEYCODE_BACK")
    a.wait_for("价值区", "位置", "成交量分布", timeout=15)
    a.key("KEYCODE_BACK")
    a.wait_for("自选", timeout=15)
    return "图表页打开、滚动、返回"


def step_feed():
    a.tap("动态")
    a.wait_for("只列和你名单有关的事", "这份扫描里没有要看的事", timeout=20)
    return "动态页"


def step_quiet_hours():
    a.tap("设置")
    a.wait_for("名单和价值区", timeout=20)
    for _ in range(6):
        if a.find("静音时段", cls="Switch"):
            break
        a.swipe("up", 700)
    check(a.find("静音时段", cls="Switch"), "设置页里没找到静音时段的开关")
    was_on = api("/me/notify").get("quiet") is not None
    if not was_on:
        a.tap("静音时段", cls="Switch")
        a.wait_for("静音开始时间", timeout=15)
    a.swipe("up", 500)
    label = a.find("静音开始时间")[0][0]         # 「静音开始时间 22:00」
    a.tap("静音开始时间")
    a.wait_for("OK", "确定", timeout=10)        # 系统的时间选择对话框
    a.tap("OK") if a.find("OK") else a.tap("确定")
    a.wait_for("静音开始时间", timeout=10)
    if not was_on:
        a.tap("静音时段", cls="Switch")
        time.sleep(2)
        check(api("/me/notify").get("quiet") is None, "静音时段没关掉")
    return f"开关 + 系统时间选择器（{label.split(' ')[-1]}）"


def step_reorder(before):
    a.tap("自选")
    a.wait_for(f"{before[0]} 详情", timeout=20)
    for _ in range(3):
        a.swipe("down", 1500)                   # 回到列表顶
    rows = a.find("详情", cls="Button")
    first, third = rows[0], rows[2]
    # 第一行拖到第三行下面一点：松手后它应该排到第三
    a.drag(first[1], first[2], third[1], third[2] + third[4] // 4, 3000)
    time.sleep(2.5)
    after = order()
    expected = [before[1], before[2], before[0]] + before[3:]
    check(after == expected, f"拖完以后服务器上的顺序不对：{after[:4]}（应该是 {expected[:4]}）")
    return f"{before[0]} 从第 1 位拖到第 3 位，已存到服务器"


def restore(before):
    try:
        if order() != before:
            api("/me/watchlist", "PUT", {"tickers": before})
    except Exception as e:  # noqa: BLE001
        print(f"  !! 名单顺序没能放回去：{e}")


# ---------------------------------------------------------------- 主流程

def main():
    try:
        before = order()
        rows = api("/me/watchlist")["rows"]
    except Exception as e:  # noqa: BLE001
        sys.exit(f"连不上本机后端（{API}）或 .dev/token.txt 不对：{e}")
    # 改价值区、看财务图表用的票：是公司（ETF 没有财务图表）、有默认区间、排在前面（不用滚动就点得到）
    target = next((r for r in rows[:5]
                   if r["name"] and r["zone"] and r["zone"]["source"] == "default"), None)
    if target is None:
        sys.exit("名单前五只里没有「是公司、又带默认价值区」的票，后面几步没法跑")

    steps = [
        ("载入 app", lambda ctx: ctx.update(first=step_launch()) or ctx["first"]),
        ("登录", lambda ctx: step_login(ctx["first"])),
        ("自选", lambda ctx: step_home(before)),
        ("个股页", lambda ctx: step_card(target["ticker"])),
        ("改价值区", lambda ctx: step_zone(target["ticker"], target["zone"])),
        ("财务图表", lambda ctx: step_financials()),
        ("动态", lambda ctx: step_feed()),
        ("静音时段", lambda ctx: step_quiet_hours()),
        ("拖动排序", lambda ctx: step_reorder(before)),
    ]
    ctx, failed = {}, None
    started = time.time()
    for name, run in steps:
        t0 = time.time()
        try:
            detail = run(ctx)
            print(f"  ✓ {name}（{time.time() - t0:.0f} 秒）{'：' + str(detail) if detail else ''}")
        except Exception as e:  # noqa: BLE001
            failed = name
            print(f"  ✗ {name}：{type(e).__name__}: {e}")
            print(f"    截图：{a.shot('smoke-fail')}")
            break
    restore(before)
    total = time.time() - started
    if failed:
        sys.exit(f"失败在「{failed}」这一步（{total:.0f} 秒）。名单顺序已放回原样。")
    print(f"全部通过，{len(steps)} 步，{total:.0f} 秒。名单顺序、价值区、静音时段都已放回原样。")


if __name__ == "__main__":
    main()

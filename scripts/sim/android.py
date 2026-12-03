"""安卓模拟器上的小工具：按文字找控件并点、列出屏上文字、输入、滑动、长按拖动、截图。

先起模拟器并把本机端口转进去（模拟器里的 localhost 是它自己）：
  ~/Library/Android/sdk/emulator/emulator -avd watchlist-test &
  adb reverse tcp:8081 tcp:8081 && adb reverse tcp:8756 tcp:8756

用法（python3 scripts/sim/android.py ...）：
  android.py ls                       列出屏上有文字 / 描述的控件和位置
  android.py tap <文字> [第几个]        点文字或描述里含这段字的控件（从 0 数）；CLS=Button 只认某一类控件
  android.py at <x> <y>               点设备像素坐标
  android.py type <文字>              往当前输入框打字
  android.py typefile <文件>          把文件内容打进当前输入框（不在命令行和输出里出现）
  android.py swipe up|down [距离]      滚动
  android.py drag <x1> <y1> <x2> <y2> [毫秒]   长按后拖动
  android.py key <KEYCODE>
  android.py shot <名字>             截图并缩小，存到 .dev/shots/

android-smoke.py 把这里的函数当库用。
"""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

ADB = os.path.expanduser("~/Library/Android/sdk/platform-tools/adb")
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))


def adb(*args):
    return subprocess.run([ADB, *args], capture_output=True, text=True).stdout


def nodes():
    """屏上有文字或描述的控件：(文字, 中心 x, 中心 y, 宽, 高, 控件类名)。"""
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    xml = adb("shell", "cat", "/sdcard/ui.xml")
    out = []
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return out                      # 界面正在变，dump 出来的不完整；调用方会再试
    for n in root.iter("node"):
        label = n.get("text") or n.get("content-desc") or ""
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get("bounds", ""))
        if not label or not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        out.append((label, (x1 + x2) // 2, (y1 + y2) // 2, x2 - x1, y2 - y1, n.get("class", "").split(".")[-1]))
    return out


def find(want, cls=None, found=None):
    """有完全相同的就只认完全相同的（「登录」不要匹配到「密码登录」）；否则认包含的。"""
    found = nodes() if found is None else found
    if cls:
        found = [n for n in found if n[5] == cls]
    return [n for n in found if n[0] == want] or [n for n in found if want in n[0]]


def tap(want, cls=None, nth=0):
    hits = find(want, cls)
    if len(hits) <= nth:
        raise LookupError(f"屏上没找到 {want!r}（{len(hits)} 个）")
    label, x, y = hits[nth][:3]
    adb("shell", "input", "tap", str(x), str(y))
    return label, x, y


def wait_for(*wants, timeout=30.0, cls=None):
    """等到屏上出现 wants 里的任意一个，返回出现的那个；超时抛 TimeoutError。"""
    end = time.time() + timeout
    while time.time() < end:
        found = nodes()
        for w in wants:
            if find(w, cls, found):
                return w
        time.sleep(1.0)
    raise TimeoutError(f"{timeout:.0f} 秒内屏上没出现 {' / '.join(wants)}")


def type_text(value):
    adb("shell", "input", "text", value.replace(" ", "%s"))


def swipe(direction, dist=1200):
    y1, y2 = (1700, 1700 - dist) if direction == "up" else (700, 700 + dist)
    adb("shell", "input", "swipe", "540", str(y1), "540", str(y2), "400")


def drag(x1, y1, x2, y2, ms=2500):
    adb("shell", "input", "draganddrop", str(x1), str(y1), str(x2), str(y2), str(ms))


def key(code):
    adb("shell", "input", "keyevent", code)


def shot(name):
    out = os.path.join(ROOT, ".dev", "shots")
    os.makedirs(out, exist_ok=True)
    big = os.path.join(out, f"android-{name}.png")
    small = os.path.join(out, f"android-{name}-s.png")
    with open(big, "wb") as f:
        f.write(subprocess.run([ADB, "exec-out", "screencap", "-p"], capture_output=True).stdout)
    subprocess.run(["sips", "-Z", "1100", big, "--out", small], capture_output=True)
    return small


def main():
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "ls":
        for label, x, y, w, h, cls in nodes():
            print(f"{x:5d},{y:5d} {w:4d}x{h:<4d} {cls:14s} {label[:60]!r}")
    elif cmd == "tap":
        try:
            label, x, y = tap(args[0], os.environ.get("CLS"), int(args[1]) if len(args) > 1 else 0)
        except LookupError as e:
            sys.exit(str(e))
        print(f"tap {label[:40]!r} @ {x},{y}")
    elif cmd == "at":
        adb("shell", "input", "tap", args[0], args[1])
    elif cmd == "type":
        type_text(args[0])
    elif cmd == "typefile":
        value = open(args[0], encoding="utf-8").read().strip()
        adb("shell", "input", "text", value)
        print(f"typed {len(value)} chars")
    elif cmd == "swipe":
        swipe(args[0], int(args[1]) if len(args) > 1 else 1200)
    elif cmd == "drag":
        drag(*args[:4], *(args[4:5] or ["2500"]))
    elif cmd == "key":
        key(args[0])
    elif cmd == "shot":
        print(shot(args[0]))


if __name__ == "__main__":
    main()

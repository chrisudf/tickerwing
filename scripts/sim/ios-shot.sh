#!/bin/bash
# iPhone 模拟器：可选地先用深链接打开一个页面，再截图并缩小。输出在 .dev/shots/。
#   scripts/sim/ios-shot.sh home                 截当前屏幕
#   scripts/sim/ios-shot.sh ticker /ticker/NVDA  先打开这个页面再截
#   scripts/sim/ios-shot.sh fin /financials/NVDA 9   等 9 秒再截（默认 4 秒）
# 只能启动、开链接、截图，不能点击（要点击得把 xcode-select 指到完整的 Xcode，见 README）。
# 换设备或电脑的局域网 IP 变了：SIM_UDID=... DEV_HOST=... scripts/sim/ios-shot.sh ...
set -u
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode-27.1.app/Contents/Developer}"
UDID="${SIM_UDID:-booted}"
HOST="${DEV_HOST:-$(ipconfig getifaddr en0 2>/dev/null || echo 127.0.0.1)}"
DIR="$(cd "$(dirname "$0")/../.." && pwd)/.dev/shots"
mkdir -p "$DIR"
name="$1"; route="${2:-}"; wait="${3:-4}"
if [ -n "$route" ]; then
  xcrun simctl openurl "$UDID" "exp://$HOST:8081/--$route" || exit 1
fi
sleep "$wait"
xcrun simctl io "$UDID" screenshot "$DIR/ios-$name.png" >/dev/null 2>&1 || exit 1
sips -Z 1100 "$DIR/ios-$name.png" --out "$DIR/ios-$name-s.png" >/dev/null 2>&1
echo "$DIR/ios-$name-s.png"

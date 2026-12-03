#!/usr/bin/env bash
# 在本机起后端给 app 调试用。需要一份打过手机接口 patch 的 sec-filing-downloader
# 和一份 watchlist-scanner（读它的 watchlist.toml 和 reports/latest-*.json）。
#
# 这台电脑上它们在 ~/Desktop/watchlist-mobile-backend/，路径写在 .dev/paths.env 里（.dev/ 不进 git）。
# 没有这个文件时默认找和本项目同级的目录：
#   SFD_DIR=/path/to/sec-filing-downloader
#   SFD_PYTHON=/path/to/python          # 默认 $SFD_DIR/.venv/bin/python
#   SCANNER_DIR=/path/to/watchlist-scanner
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f .dev/paths.env ]; then set -a; . ./.dev/paths.env; set +a; fi

SFD_DIR=${SFD_DIR:-../sec-filing-downloader}
PY=${SFD_PYTHON:-$SFD_DIR/.venv/bin/python}
export SCANNER_DIR=${SCANNER_DIR:-$PWD/../watchlist-scanner}
export MOBILE_DB=${MOBILE_DB:-$PWD/.dev/mobile.db}
# 只有网页版调试需要跨域；手机上的 app 不受这个限制
export MOBILE_CORS_ORIGINS=${MOBILE_CORS_ORIGINS:-http://localhost:8081}
export SEC_DISABLE_VALUATION=1
mkdir -p .dev

case "${1:-serve}" in
  serve)
    # 0.0.0.0：同一个 Wi-Fi 下的手机（Expo Go）也能连到
    cd "$SFD_DIR" && exec "$PY" -m uvicorn app.main:app --host "${API_HOST:-0.0.0.0}" --port "${API_PORT:-8756}"
    ;;
  add-user)
    # 建一个本机调试用户，token 写进 .dev/token.txt（不进 git），不打印到屏幕
    name=${2:-dev}
    cd "$SFD_DIR" && "$PY" -m app.mobile_store add-user "$name" --owner | tail -1 > "$OLDPWD/.dev/token.txt"
    echo "用户 $name 已建，token 在 .dev/token.txt"
    ;;
  add-invite)
    # 发一个邀请码（试注册用），写进 .dev/invite.txt（不进 git），不打印到屏幕
    cd "$SFD_DIR" && "$PY" -m app.mobile_store add-invite "本机调试" | tail -1 > "$OLDPWD/.dev/invite.txt"
    echo "邀请码在 .dev/invite.txt"
    ;;
  sample)
    # 用一份「什么情况都有」的样本数据起后端：申报、内部人、PE 表、状态变化都有内容，
    # 用来看界面上平时见不到的状态。账号和名单还是同一份（.dev/mobile.db），只是扫描结果换了。
    # 样本里的申报和内部人交易都是假的，详见 scripts/make-sample-data.py
    REAL_SCANNER_DIR="$SCANNER_DIR" "$PY" scripts/make-sample-data.py
    export SCANNER_DIR="$PWD/.dev/sample/scanner"
    SAMPLE_PE="$PWD/.dev/sample/pe"
    # PE 表的目录在后端里是写死的，这里在同一个进程里先把它指到样本，再起服务（和后端测试的做法一样）
    cd "$SFD_DIR" && exec "$PY" -c "
import pathlib, sys, uvicorn
from app import pe_rank_service
pe_rank_service.OUT_DIR = pathlib.Path(sys.argv[1])
uvicorn.run('app.main:app', host=sys.argv[2], port=int(sys.argv[3]))
" "$SAMPLE_PE" "${API_HOST:-0.0.0.0}" "${API_PORT:-8756}"
    ;;
  *)
    echo "用法: scripts/dev-api.sh [serve | sample | add-user NAME | add-invite]" >&2; exit 2 ;;
esac

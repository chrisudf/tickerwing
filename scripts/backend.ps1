# Windows：起本机后端（端口 8756），给模拟器 / 网页版调试用。等于在 Git Bash 里跑 scripts/dev-api.sh。
# 用法：.\scripts\backend.ps1            起后端（真实扫描结果）
#       .\scripts\backend.ps1 sample     起后端（样本数据，看平时见不到的界面状态）
#       .\scripts\backend.ps1 add-user dev / add-invite
# 路径在 .dev/paths.env 里。只监听 127.0.0.1：模拟器经 adb reverse 进来；要真机连就设 $env:API_HOST='0.0.0.0'。
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest)

$env:PYTHONUTF8 = '1'
if (-not $env:API_HOST) { $env:API_HOST = '127.0.0.1' }
$bash = 'C:\Program Files\Git\bin\bash.exe'
& $bash (Join-Path $PSScriptRoot 'dev-api.sh') @Rest

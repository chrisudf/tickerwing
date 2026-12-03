# Windows：开安卓模拟器并在里面用 Expo Go 跑 app。
# 用法：在项目根目录跑  .\scripts\android.ps1   （模拟器名默认 tickerwing，可传 -Avd 别的）
param([string]$Avd = 'tickerwing')

$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$env:ANDROID_HOME = $sdk
$env:Path = "$sdk\platform-tools;$sdk\emulator;$env:Path"

$running = (adb devices) -match '^emulator-\d+\s+device'
if (-not $running) {
    Write-Host "启动模拟器 $Avd ..."
    Start-Process -FilePath "$sdk\emulator\emulator.exe" -ArgumentList '-avd', $Avd, '-no-snapshot-save' -WindowStyle Minimized
    adb wait-for-device
    while ((adb shell getprop sys.boot_completed 2>$null) -ne '1') { Start-Sleep 2 }
}

# 模拟器里的 localhost 是它自己：把电脑上的 Metro(8081) 和本机后端(8756) 转进去
adb reverse tcp:8081 tcp:8081 | Out-Null
adb reverse tcp:8756 tcp:8756 | Out-Null

Set-Location (Split-Path $PSScriptRoot -Parent)
npx expo start --android

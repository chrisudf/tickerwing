# TickerWing

watchlist-scanner 和 sec-filing-downloader 的手机端（iOS / 安卓），React Native + Expo SDK 58。
app 的名字是 TickerWing（2026-12-03 定的）；目录名和 `package.json` 里还叫 watchlist-mobile，没改。

计划内的功能都写完了，后端和 scanner 的改动以 patch 形式放在这个目录里。验证到的程度：浏览器的
网页版逐页点过；安卓模拟器里（Expo Go）点击、滚动、输入、拖动排序都实际操作过；iPhone 模拟器里
每个页面都打开看过，12/06 那一批界面实际点击、输入、滚动、拖动过；安卓推送在模拟器里收到过
（见「验证到哪一步」）；**真机没跑过**。
上架前要做的事另有一份清单（`docs/上架前清单.md`），没放进这个公开仓库。

## 有什么

| 页面 | 内容 |
|---|---|
| 登录 | 打开是用户名密码（加 Google 登录，首次也要邀请码）；用邀请码注册、用服务器发的 token 从下面的文字链接进；密码框可以点「显示」。忘了密码可以发重置码到绑定的邮箱。登录信息存系统钥匙串 |
| 自选 | 市场状态（VIX、期限结构）、每只票的图标、公司名、**实时**现价、涨跌（盘前 / 盘后价另起一行，跳价闪绿 / 红）、状态、相对价值区的位置、PE 分位、财报日；**长按一行拖动排序**；可以按离价值区、涨跌幅、状态排序，可以只看区内和接近的（只改这台手机上的显示）；右上角「搜索」按代码或公司名找票 |
| 个股卡片 | 报价和状态、加入 / 移出名单、价值区（可改成自己的）、价格提醒（涨到 / 跌到某个价推一条）、相对均线的位置、估值、**财报速看**、近 7 天申报、内部人、增发和 ATM、成交量分布 |
| 内部人交易 | 近一年 Form 4 的全部交易：买入 / 卖出 / 计划卖出的汇总，逐笔明细，点开是 SEC 原文 |
| 财务图表 | 近四季的四个数；营收和净利润、利润率、稀释 EPS、现金流、回购和分红、现金和债务、利润瀑布、分部营收、客户集中度；季度 / 年度切换；每张图可切成表格 |
| 动态 | 最近 14 天各份扫描里和自己名单有关的事：状态变化、跌破 20 日线、低于价值区下沿、申报、内部人、财报和除息，加上近 7 天的财报速看；没看过的条数显示在 tab 上；可以按类别筛选 |
| 编辑名单 | 勾选后批量移除；按住右边 ≡ 拖动排序；保存在右上角；加票时可以按公司名找，或者直接填代码（到 SEC 的公司表里核对）；默认名单以外的票也能加；改了没保存就离开会先问 |
| 设置 | 账号（改密码、删除账号）、登录方式（绑定 / 解绑 Google 和邮箱，都要再确认一次是本人）、登录设备（让某一台或别的全部退出）、名单、通知（开关这台设备、几个类别、静音时段）、显示（绿涨红跌 / 红涨绿跌）、关于、退出登录 |

手机端不出期权票（CSP / LEAP），不显示持仓。

外观：深色是纯黑底，列表不用卡片、一行一只票、细线分隔，标的图标是圆角方块；浅色是白底。
图标不是 app 直接去图标站取的，都找自己的服务器要（`/api/m/logo/{ticker}`），取不到显示字母方块。
拖动排序用的是 `react-native-sortables`，它要求根布局包在 `GestureHandlerRootView` 里。

app 图标和启动画面用的是 TickerWing 的蜂鸟图，原图在 `assets/brand/tickerwing.png`（透明底）。
所有尺寸由 `scripts/make-icons.py` 一次生成，只做裁边、缩放、摆位置、配白底，不改图本身：iOS 26 的
分层图标、安卓自适应图标的前景 / 背景 / 单色、网页小图标、启动画面（浅色白底、深色黑底，同一张图）。
换了原图或想调大小，改脚本顶上的比例再跑一遍：

```bash
~/Desktop/watchlist-mobile-backend/venv/bin/python scripts/make-icons.py
```

## 目录

```
src/app/                页面（Expo Router，文件即路由）
  _layout.tsx             根布局：登录守卫、数据缓存、点通知跳转
  login.tsx               登录 / 注册
  (tabs)/                 三个 tab：index 自选、feed 动态、settings 设置
  ticker/[symbol].tsx     个股卡片
  financials/[symbol].tsx 财务图表
  insider/[symbol].tsx    内部人交易明细
  edit-watchlist.tsx      编辑名单
  search.tsx              找股票（按代码或公司名）
  admin.tsx               管理员：邀请码、重置码、停用和删除用户
src/lib/                api.ts 类型和请求 · queries.ts 每屏一个查询 · session.tsx 登录状态
                        push.ts 权限 / token / 点通知跳转（网页版 push.web.ts 是空实现）· device.ts 设备登记
                        chart-theme.ts 图表配色、数字格式、ECharts 配置
                        server.ts 服务器地址（写死 / 手填、拒绝明文 http）· sorting.ts 自选页排序筛选
                        search.ts 找股票 · unread.ts 动态未读 · alerts.ts 价格提醒 · confirm.ts 确认框
                        color-convention.ts 涨跌颜色偏好
src/components/         ui.tsx 共用小件 · ticker-icon.tsx 标的图标 · zone-bar.tsx 价值区横条 · app-tabs 原生 / 网页各一份
                        chart.tsx ECharts 的薄封装 · chart-card.tsx 一张图表卡片（图 + 表格视图）
src/constants/theme.ts  颜色和间距
metro.config.js         打包配置：把 tslib 指到 ES 模块版本（echarts 需要，原因写在文件里）
eas.json                EAS 打包的三档配置
scripts/dev-api.sh      在本机起后端、建测试用户、发邀请码
backend-patches/        给 sec-filing-downloader 的 13 张 patch
scanner-patches/        给 watchlist-scanner 的 2 张 patch
```

## 后端 patch

> 这 13 张 patch 已经按顺序搬成提交，连同实时报价接口 `/api/m/quotes`（不在 patch 里）一起在
> [sec-filing-downloader#52](https://github.com/chrisudf/sec-filing-downloader/pull/52)。那个 PR 合并以后，
> 下面这节和 `backend-patches/` 就只是历史记录。


app 只认 `/api/m/*`。基座是 sec-filing-downloader main `d5fef5d`（PR #51 之后），按顺序打：

| patch | 内容 | pytest |
|---|---|---|
| `0001-mobile-api` | token 登录、名单、价值区、个股卡片、动态 | 1131 → 1154 |
| `0002-mobile-push` | 设备登记、通知类别、推送轮询和发送 | → 1180 |
| `0003-mobile-financials` | 财务和分部营收接口 | → 1186 |
| `0004-eps-split-basis` | 每股收益和股本换算到最新拆股口径 | → 1204 |
| `0005-mobile-split-note` | 手机财务页上「已按拆股换算」的说明 | → 1205 |
| `0006-mobile-quiet-hours` | 推送的静音时段 | → 1212 |
| `0007-mobile-card-details` | 内部人明细、增发、利润瀑布、客户集中度、公司名 | → 1221 |
| `0008-mobile-push-receipts` | 推送回执：确认真的送达 | → 1228 |
| `0009-mobile-accounts` | 邀请码注册、密码登录、改密码、退出、删号 | → 1240 |
| `0010-mobile-rate-limits` | 接口限流 | → 1246 |
| `0011-mobile-extra-tickers` | 别的用户加的票：给 scanner 的名单 + 并进扫描结果 | → 1248 |
| `0012-mobile-logos` | 标的图标：从上游取一次、整理成统一方图、存盘（新增依赖 Pillow） | → 1269 |
| `0013-mobile-extras-data` | 用户自己加的票也有 PE（单独一份文件，不进网页那张表）；卡片上也有申报和内部人；「不在表里」换成看得懂的话 | → 1280 |

```bash
cd /path/to/sec-filing-downloader
for p in /path/to/watchlist-mobile/backend-patches/00*.patch; do git apply "$p"; done
pytest -q
```

每张都在全新 clone 上验证过：能干净打上，打完测试全过。

`0004` 不依赖手机接口，可以单独打在 main 上（1131 → 1149）。它改的是 `valuation/fetch_facts.py`，
所以网页端的财务图表和估值管道读到的历史 EPS / 股本也跟着变，详见下面「拆股口径」。

接口说明、账号和 token 怎么建、限流、部署时 Caddy 要改的一处，都在 patch 带的 `docs/mobile-api.md` 里。

## scanner patch

`scanner-patches/` 里 2 张，基座是 watchlist-scanner main `2de33de`（PR #53 之后），按顺序打：

| patch | 做什么 | 测试 |
|---|---|---|
| `0001-extra-tickers` | 每次扫描多算一份「手机用户加的、默认名单以外的票」：价格、状态、财报日、成交量分布 | 852 → 861 |
| `0002-extras-filings-insider` | 这些票里看的人最多的 40 只，另外查近 7 天的申报和内部人买入 | → 864 |

```bash
cd /path/to/watchlist-scanner
for p in /path/to/watchlist-mobile/scanner-patches/*.patch; do git apply "$p"; done
python test_signals.py
```

主扫描的名单、报告、邮件、流水账一个字不变；这些票的结果只写进 `latest-*.json` 的 `extra_results`。
不配环境变量就不启用。说明在 patch 带的 `extras.py` 文件头和 README 一节里。

## 本机跑起来

需要：打过 patch 的 sec-filing-downloader、watchlist-scanner 和一个装好依赖的 Python 环境。
**这台电脑上已经放好了，在 `~/Desktop/watchlist-mobile-backend/`**（里面有自己的 README）：

| 目录 | 是什么 |
|---|---|
| `sec-filing-downloader/` | 工作副本：main `d5fef5d` + 13 张 patch 的改动，都没 commit |
| `watchlist-scanner/` | 工作副本：main `2de33de` + 1 张 patch 的改动，没 commit；`reports/` 里有一份手动扫描的结果 |
| `pristine/` | 两个仓库没改过的 clone，出 patch 和验证时当基座用 |
| `venv/` | Python 3.14 环境，依赖版本记在 `tools/requirements-dev.txt` |
| `tools/mkpatch.sh` | 出下一张 patch，并在全新 clone 上把整串打一遍、跑测试 |
| `cache/companyfacts/` | 约 80 家公司的 SEC 财务数据（核对拆股口径时用的，316MB，不要了可以删） |

路径写在 `.dev/paths.env` 里（`.dev/` 不进 git）。换地方就改这三行：

```bash
SFD_DIR=/path/to/sec-filing-downloader
SFD_PYTHON=/path/to/venv/bin/python
SCANNER_DIR=/path/to/watchlist-scanner
SEC_EMAIL=你的邮箱            # 财务图表、内部人、增发要去 SEC 取数
```

后端或 scanner 改了代码以后，出下一张 patch：

```bash
~/Desktop/watchlist-mobile-backend/tools/mkpatch.sh backend 0013-名字.patch
~/Desktop/watchlist-mobile-backend/tools/mkpatch.sh scanner 0002-名字.patch
~/Desktop/watchlist-mobile-backend/tools/mkpatch.sh backend --verify   # 只验证现有的整串
```

然后：

```bash
npm install
scripts/dev-api.sh add-user dev     # 建一个本机用户，token 写到 .dev/token.txt
scripts/dev-api.sh add-invite       # 想试注册的话：发一个邀请码，写到 .dev/invite.txt
scripts/dev-api.sh                  # 起后端，端口 8756
npx expo start                      # 另开一个终端
```

- **手机上看**：装 Expo Go，扫终端里的二维码。手机和电脑要在同一个 Wi-Fi；登录页点「用 token 登录」，
  服务器地址填 `http://<电脑的局域网 IP>:8756`，token 是 `.dev/token.txt` 里那串。
- **iPhone 模拟器里看**：`xcode-select` 指向命令行工具的话，要带上 Xcode 的路径：
  `DEVELOPER_DIR=/Applications/Xcode-27.1.app/Contents/Developer npx expo start --ios`。
  第一次会往模拟器里装 Expo Go。模拟器里服务器地址用 `http://localhost:8756` 就行。
- **安卓模拟器里看**：已经建了一个叫 `watchlist-test` 的模拟器（没动 `Pixel-Canva`）。
  先 `~/Library/Android/sdk/emulator/emulator -avd watchlist-test`，再
  `adb reverse tcp:8081 tcp:8081` 和 `adb reverse tcp:8756 tcp:8756`（模拟器里的 localhost 是它自己，
  要把电脑的端口转进去），然后 `ANDROID_HOME=~/Library/Android/sdk npx expo start --android`。
- **安卓上一条命令把主要路径点一遍**：`python3 scripts/sim/android-smoke.py`（约两分钟；要模拟器、本机后端、
  开发服务都开着）。登录 → 自选 → 个股 → 改价值区再恢复 → 财务图表 → 动态 → 静音时段的系统时间选择器 →
  长按拖动排序，每一步都看屏上的文字或问后端确认；它改过的数据结束时会改回去。
- **模拟器里自动点和截图**：`scripts/sim/android.py`（按文字找控件、点、输入、滑动、长按拖动、截图）
  和 `scripts/sim/ios-shot.sh`（开深链接、截图；iOS 上不能点）。截图存在 `.dev/shots/`。
- **电脑上看**：`npx expo start` 后按 `w`，或直接开 `http://localhost:8081`。网页版只用来调界面。
  `.env.local` 里的 `EXPO_PUBLIC_API_URL` 会预填登录页的服务器地址。

### 服务器地址：正式包里写死

出包时设了 `EXPO_PUBLIC_API_URL`（CI 里是仓库 Settings → Variables 的同名变量，必须是 `https://`），
正式包的登录页就**不显示服务器地址输入框**，只连这个地址；分享邀请码的那段话里也不再提地址。
原因：地址能随便填的话，有人架一个假服务器哄用户填进来，用户点「用 Google 登录」拿到的凭据（发给我们
这个客户端 ID 的 ID token，一小时内有效）就落到假服务器手里，可以转手拿去真服务器登录；密码同理。

仍然显示输入框的情况：开发环境（Expo Go、`expo start`、网页版，环境变量只当初值预填）、出包时没设这个
变量、或者显式设了 `EXPO_PUBLIC_ALLOW_CUSTOM_SERVER=1`（自己架服务器、想让一个包连不同地址）。
手填的地址里，明文 `http://` 只接受本机和局域网（`localhost`、`10.x`、`192.168.x`、`172.16–31.x`、`*.local`），
别的直接报错、不发请求。规则在 `src/lib/server.ts`。

### PE 分位表

个股页的「估值」和自选页的「PE · 10 年分位」读的是后端另一个任务的结果，不是扫描的一部分。
线上靠每周定时任务或网页上的刷新按钮生成；本机要自己跑一遍（约 5 分钟，会去 SEC 和 Yahoo 取数），
没跑过就显示「还没有 PE 分位表」：

```bash
cd ~/Desktop/watchlist-mobile-backend/sec-filing-downloader && set -a && . ~/Desktop/watchlist-mobile/.dev/paths.env && set +a && ../venv/bin/python valuation/pe_rank.py --watchlist ../watchlist-scanner/watchlist.toml
```

结果写在后端目录的 `reports/pe_rank/`（不进 git，也不进 patch）。表只覆盖默认名单里的票，
用户自己加的票显示「不在 watchlist PE 表里」；ETF 没有 PE。

### 看平时见不到的界面状态

本机那份真实的扫描结果是手动跑的：没有申报、没有内部人、没有 PE 表，卡片上那几块永远是「没有」。
要看它们有内容时的样子，用样本数据起后端（和平时那个二选一，同一个端口）：

```bash
scripts/dev-api.sh sample
```

样本拿真实结果当底（价格、均线、成交量分布是真的），再叠一层假的：NVDA 有三条申报、内部人集中买入、
几天后财报和除息；GOOG 状态变成右侧确认；MSFT 跌破 20 日线；TSLA 申报没取到、剔掉一次性项目后亏损；
SOFI 默认价值区因拆股作废；COHR 取数失败；PE 表里有普通的、剔一次性的、亏损的、ETF、不在表里的。
**都不是真事**：每条假申报的摘要以「【样本】」开头，首页市场状态那一格写着「样本数据 · 不是真的」。
要加别的情况，改 `scripts/make-sample-data.py`。看完记得换回 `scripts/dev-api.sh`；app 里的数据有缓存，
换回去以后下拉刷新一下。

改完代码跑：

```bash
npm test
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

### 实时报价

自选页在前台时连后端的推送 `WS /api/m/stream`：有成交就推，每秒最多一次。连不上、被断开时退回
每 15 秒向 `/api/m/quotes` 要一次（休市时 5 分钟一次）；app 切到后台两样都停。
把现价、涨跌、价值区横条上的点换成实时的；状态标签、PE、财报日还是扫描里的。标题下面那行写着
「实时推送 · 盘前 · 几点更新」（轮询时是「实时 · 15 秒」）。取不到时整行退回扫描里的价。
报价不存到本机（离线打开时显示扫描的价）。
数据源是 Yahoo，只限个人使用，见后端 `docs/mobile-api.md`「实时报价」「推送报价」。代码在
`src/lib/stream.ts`（推送）、`src/lib/queries.ts` 的 `useQuotes`（轮询）和 `src/lib/live.ts`（叠到一行上）。

### 测试

`npm test` 跑 `test/` 下的 27 个文件、266 个用例，一两秒跑完，不联网、不需要模拟器：

| 文件 | 测什么 |
|---|---|
| `format.test.ts` | 价格、涨跌幅、PE、价值区区间的写法；涨跌和状态的颜色；扫描时间；公司名的大小写整理；逗号小数 |
| `chart-theme.test.ts` | 金额缩写；配色按顺序取；三种图的配置（一条 y 轴、圆角、刻度单位、提示框）；利润瀑布每根柱子占的区间 |
| `api.test.ts` | 请求的地址、头、body；服务器报错怎么读；连不上和超时分开说；计时器清理；服务器地址写死和拒绝明文 http；新接口在老服务器上不存在时退回老接口 |
| `lists.test.ts` | 拖动排序后的本机顺序；动态按日期分段；只有年度数据的公司自动改要年度 |
| `small.test.ts` | 价值区横条上圆点的位置和颜色；字母方块；点通知只跳两种地址；本机存的登录信息坏了当没登录；本机缓存按人分开、哪些不落盘；涨跌颜色对调 |
| `live.test.ts` | 实时报价叠到一行上：价、涨跌、价值区位置（和服务器同一套写法）；取不到退回扫描价；跳价方向 |
| `stream.test.tsx` | 推送：地址、重连退避、推来的价叠进报价缓存；先发 token 再发名单；换名单不重连；离开页面断开 |
| `selection.test.ts` | 编辑名单的多选：勾一只、全选 / 取消全选、批量移除后其余顺序不变 |
| `admin.test.ts` | 管理页：邀请码状态（未用 / 已用 / 过期）、最近活跃的说法、重置码分组、分享出去的话；登录设备的说明；什么错才弹确认身份 |
| `release-signing.test.ts` | 出包时把 release 的签名换成正式密钥：只改 release、跑两次一样、模板对不上就报错 |
| `google-login.test.ts` | Google 登录封装（没原生模块、取消、没 Play 服务、换号）；`/auth/config` 老服务器 404 当没开 |
| `sorting.test.ts` | 自选页排序（离价值区 / 涨跌幅 / 状态）和「只看区内和接近」；本机存的排法；一行没变就不重画的比较，行上每个字段都要登记（要么参与比较，要么注明不画） |
| `search.test.ts` | 找股票：搜索词、老服务器没有搜索接口、按代码直接打开、加入 / 移出名单 |
| `unread.test.ts` | 动态的未读：第一次用全算看过、打开才算看过、「新」标记；类别筛选 |
| `alerts.test.ts` | 价格提醒：方向按目标价和现价定、一行的说法、排序 |
| `state.test.ts` | 状态标签和价值区位置说同一件事（跌破下沿不再写「价值区内」等）；20 日线的写法 |
| `price-chart.test.ts` | 价格走势图：纵轴范围和刻度、价值区横带、离得太远时标在图外 |
| `push-token.test.ts` | 推送：两个通知渠道；设备号只读一次；读不到设备号不算失败 |
| `keyboard.test.tsx` | 给键盘让位：键盘上沿换成窗口坐标、被盖住的高度、要滚多少；iOS 不多包一层 |
| `email-nudge.test.ts` | 自选页「绑定邮箱」提醒什么时候出、关掉后按服务器 + 用户名记住 |
| `login-signup.test.tsx` | 注册页：服务器要先验邮箱时填邮箱 → 发码 → 填码，填码时可以回去改；老服务器照旧直接注册；回 need_email 就地换成邮箱注册 |
| `hydration-race.test.tsx` | 本机存的设置读回来之前用户已经改了（排序、涨跌颜色）或已经退出登录（未读）：不被旧值盖掉 |
| `f13.test.ts` | 13F 大佬动向：季度和日期、动作和占组合的写法、颜色、横条分段、明细页筛选 |
| `risk.test.ts` | 风险灯：等级和亮着的灯名、只认自身键 |
| `components.test.tsx` | 图标（没登录 / 取图 / 取不到换字母方块）、状态标签、按钮、占位页 |
| `earnings.test.ts` | 财报速看：卡片显示哪种样子、判定的颜色和写法、美东时间、只开 SEC 链接、老服务器 404 当没有、管理页的模型和用量写法 |
| `earnings-card.test.tsx` | 财报速看卡片（指标行、数字出处展开、没抽出数字、还没出财报）；管理页那一块（状态、跑一遍、结果） |

为了能测，把几段算法从页面里拎成了单独的函数（`zoneBarPosition`、`reorderRows`、`groupByDate`、
`parseSession` 等），行为没变。页面本身（整屏的渲染、导航、拖动手势）没有自动测试，靠模拟器里看。
`test/setup.js` 里给 AsyncStorage 和推送模块放了替身。

## 出安卓包

合并到 main 不打包。要出包时在 main 上推一个 `build-YYYYMMDD-N` tag，GitHub Actions 打 APK
（约 20 分钟）并建一个预发布 Release，APK 附在里面。

正式密钥签的构建（tag、main 上手动 Run workflow）同时出一份 **AAB**，在 Actions 那次运行的 artifact `aab` 里
（保留 30 天，不进 Release）：Google Play 只收 AAB。它和 APK 是同一次构建、同一把密钥、同一个 versionCode，
只含 arm64。用法见下面「上架」。

**签名**：tag 构建和在 main 上手动 Run workflow 用正式密钥签（`scripts/release-signing.js` 在 prebuild 之后把
release 的签名改成从环境变量读）。密钥在仓库 Secrets 里：`ANDROID_KEYSTORE_BASE64`（PKCS12 文件的
base64）、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`。PR 构建和别的分支手动跑不碰密钥，照旧用公开的 debug 密钥
（PR 里的代码会在打包 job 里跑，不该拿得到签名密钥）。

**工作流里的 Action 都钉在 commit 上**（`uses: 名字@<40 位 commit> # v4`），不写 `@v4`：tag 上游能改写，
而打包 job 里有签名密钥。升级由 Dependabot 每周开一个 PR（`.github/dependabot.yml`，一周的升级合在一起），PR 里会同时改 commit 和
后面的版本注释。Dependabot 的 PR 和 fork 来的 PR 一样拿不到仓库 Secrets，APK 构建去掉推送配置照常打，只确认打得出来；
`gradle/actions` 停在 v5：v6 起它的缓存是专有组件，升级要接受 Gradle 的使用条款，没接受，Dependabot 也不再提 v6；手动加新 Action 时用 `git ls-remote https://github.com/<名字> 'refs/tags/<版本>^{}'` 查 commit。
CI 另跑一步 `npm audit`（只看运行时依赖的高危项，只提醒、不拦合并）。

`package.json` 的 `overrides` 是补漏洞用的：上游还没放宽版本，只能在这里指定。Expo / RN 升级后逐条试着删，`npm audit` 仍为 0 就不用留。

- `react-native-svg` 的 `css-select` → 7：带出 `css-what` 8.1、`domutils` 4.1。只有 `react-native-svg/css` 入口用它，app 没引用，不进安装包。
- `glob` 10 / 13 → 14，`minimatch` 9 / 10 → 11：jest 和 Expo 的命令行工具在用，不进安装包。

改了 `overrides` 之后 `npm install` 不会替换锁文件里已有的旧条目，要先把那几条从 `package-lock.json` 删掉再装，用 `npm ls` 确认没有 `invalid`。

正式证书的 SHA-256 指纹（打包日志里 "Show signing certificate" 一步会打出来，对得上才是正式密钥签的）：

```
58:77:DC:42:19:4E:D6:4D:22:BE:B8:71:C1:03:2A:45:2F:63:92:7B:DF:66:F9:26:2F:9B:45:BF:10:1E:32:CA
```

**keystore 丢了就再也出不了能覆盖安装的新包**，所有人只能卸载重装。原件不进仓库，在仓库外另备份。
`build-20261204-1` 及之前的包是 debug 密钥签的，换装正式签名的包要先卸载一次。

## 账号

两种进门方式并存：

- **自己用**：服务器上 `python -m app.mobile_store add-user 名字 --owner` 发 token，app 里选「用 token」。
- **给别人用**：`python -m app.mobile_store add-invite 备注` 发一个邀请码（一次性，30 天有效），
  对方在 app 里注册、自己设用户名和密码。

每个人的名单和价值区互相看不到。价值区默认显示你在 `watchlist.toml` 里的区间，每个人可以逐只改成
自己的，改了以后状态标签按他的区间算；服务器设 `MOBILE_PUBLIC_DEFAULT_ZONES=0` 后别人看不到你的。

**管理员（owner）在 app 里管**：设置 → 管理 → 邀请和用户。

- 发邀请码：写个备注（给谁的），生成后只显示这一次，点「分享给对方」发出去；没用的可以作废。
- 有人忘了密码：点他的名字 →「生成重置码」，把 8 位重置码发给他（15 分钟有效、一次性）。
  他在登录页点「忘记密码？」，填用户名、重置码、新密码，设好直接登录；他别的设备全部退出。
- 有人丢了手机：点他的名字 →「所有设备退出」，那台手机上的登录和推送都失效。
- 不想让某个人再用：点他的名字 →「停用」（登录不了，数据留着，可以恢复）或「删除账号」（找不回来）。
  别的管理员动不了，要停用管理员只能在服务器上用命令行。
- 上面这些会改东西的操作，服务器要求当前这个登录 10 分钟内确认过是本人（刚登录的算确认过）；
  过了时间页面顶上会冒出一张卡片让你输密码，输完再点一次刚才的操作。
- 一台设备 90 天没打开过 app 会自动退出登录（服务器 `MOBILE_TOKEN_IDLE_DAYS`）。

**Google 登录和邮箱**（服务器配了才显示，登录页先问 `/auth/config`）：

- 登录页「用 Google 登录」：绑过的直接进；第一次用的新人要填邀请码、起用户名，开出的号没有密码。
  已有账号的在设置 → 登录方式里「绑定」Google。没密码的人改密码 / 删号时改用 Google 确认一次。
- 设置 → 登录方式 →「绑定」邮箱：发 6 位验证码，填对了才生效。忘了密码时登录页填用户名或邮箱，
  点「发重置码到邮箱」，收到后照旧填重置码和新密码。没绑邮箱的还是找管理员要重置码。
- Google 登录用原生模块 `@react-native-google-signin/google-signin`，**Expo Go 里没有**，只在自己打的包里有；
  Expo Go 里按钮不显示。Google Cloud 项目 `tickerwing` 里建了 Web 客户端（ID token 的 aud，服务器的
  `MOBILE_GOOGLE_CLIENT_IDS` 第一个）和两个 Android 客户端（包名 + 正式签名 / debug 签名的 SHA-1）。
  换签名密钥要同步加一个 Android 客户端，否则 Google 登录报 DEVELOPER_ERROR。
  **iOS 还没配**：插件现在按 Firebase 方式注册，只有安卓的 google-services.json。将来在 Mac 上出 iOS 包时，
  要在同一个 Google Cloud 项目建 iOS 客户端，在 app.json 给插件传 `iosUrlScheme`（或加 iOS 的 GoogleService-Info.plist），
  服务器的 `MOBILE_GOOGLE_CLIENT_IDS` 不用改（iOS 拿到的 ID token aud 也是 Web 客户端）。
- 发信走 Resend（服务器 `RESEND_API_KEY`、`MOBILE_MAIL_FROM`）。

**敏感操作要再确认一次**：绑定 / 解绑 Google 和邮箱和改密码、删号一样，先输密码（没密码的人重新点
一次 Google）。只拿着一台没锁屏的手机，改不了这个账号怎么登录。每个人在设置 → 登录设备里能看到
自己在哪些设备上登录着，可以让某一台退出，或者除了本机全部退出。

注册仍然只开邀请码：开放注册等于谁都能来占服务器的 SEC 配额和行情额度。接口见后端 `docs/mobile-api.md`。

## 别的用户加的票

用户可以加默认名单以外的票。两边都配好之后（服务器 `MOBILE_SCANNER_KEY`，scanner
`SCAN_EXTRA_TICKERS_URL` 和 `SCAN_EXTRA_TICKERS_KEY`），下一次扫描就会带上它们。这些票没有默认
价值区，没有申报和内部人摘要（内部人明细、增发、财务图表照常能看，那些是直接查 SEC 的）。

## 财务图表

图表用 ECharts，通过 `@wuba/react-native-echarts` 画：手机上走 SVG（react-native-svg），网页上直接用
ECharts 本体。页面只和 `src/components/chart.tsx` 打交道，要换渲染方式只改那一个文件。

- 数据和网页端同一份缓存、同一套口径。分部营收和内部人第一次要逐份解析申报，10–60 秒。
- 一张图只有一条纵轴：金额和比率分成两张图。
- 配色是按固定顺序排的 8 个分类色（深浅模式各一组），已用脚本对着卡片底色验过色盲可分辨；
  系列只按顺序取色，超出的并进「其他」。说明在 `src/lib/chart-theme.ts` 文件头。
- 每张图右上角可以切成表格：图上的提示框只是补充，每个数都要能不靠点按读到。
- 只有年度数据的公司（TSM、ASML 这类外国发行人）自动按年度显示。
- 利润瀑布的算法在服务器上，和网页端 `dashboard.js` 的 `wfItems` 各写了一份；后端测试里拿 node
  跑网页端那份逐项对拍，谁改了口径另一边没跟上会红。网页端「营业外损益按 XBRL 组件拆解」那层没做。

### 拆股口径（0004）

原来的问题：同一期取「最后一次申报的值」，而拆股后的申报只重述它自己列报的那几期（年报三年、
季报去年同季），更早的期间永远停在拆股前的口径。NVDA 年度 EPS 曾是 Jan '22 $3.85 紧挨着
Jan '23 $0.17。查了 25 家，拆过股的 17 家都有这个问题。

修法：不另找数据源，从申报自己的重述痕迹里找拆股 —— 同一期在先后两份申报里的加权股数差了一个
整倍数，就是这两份申报之间拆过股；第一份出现新口径的申报日就是分界，最新申报早于它的期间
换算过来。换算在季度推导之前做，所以原来因为口径混用被丢掉的财年末季 EPS 也回来了。

在约 80 家公司的真实数据上核过：
- 拆股（NVDA、AAPL、AMZN、TSLA 等）、合股（GE 8 合 1、花旗 10 合 1）、同比例拆两次（ISRG、ANET）、
  外国发行人（NVO、丰田、索尼）都认出来，比例和年份与实际一致。
- 分拆子公司（IBM、PFE、DIS、MMM）、SPAC 合并（SOFI、RKLB）、会计差错更正（富国银行）不会被误认。
- 没拆过股的公司，输出和修之前逐字节相同；金额类科目一律不动。

没处理的：
- Visa 2015 年 1 拆 4 认不出来 —— 它的 EPS 和股数按股份类别分开报，SEC 的汇总接口里没有。
- 比例不整的追溯重述不碰（SIRI 2024 年并购换股是 0.0931 倍），维持原样。
- 10% 这类小比例送股不碰（低于 1.2 倍的一律当普通重述）。
- 拆股后一年内上市还不满一年的公司，可能要到第二年才认得出来。

注意：估值管道读的也是这份数据，历史 EPS 和股本会跟着变成最新口径。估值带（`pe_band.py`）
用的是它自己的拆股归一，不受影响。

## 财报速看

公司的业绩新闻稿一到 SEC，服务器就取下来让大模型读，抽出各项数字和要点，和事先存好的一致预期比：

- **个股页**多一张「财报速看」卡片：营收、EPS、毛利率、营业利润、净利润、指引各一行，写着实际数、
  预期、差多少（超预期 / 不及 / 符合）和同比；下面是要点、几个经营数字、数字出处（新闻稿原句）
  和原文链接。还没出财报时显示下次财报日和存好的预期。
- **动态**里近 7 天的速看各一条。
- **通知**多一类「财报速看」（默认开），不等扫描，文件到 SEC 一两分钟内推。
- **管理页**多一块：轮询在不在跑、配的哪家模型、最近处理的几份和用量；填一只票点「跑一遍」可以
  当场试（买好 key 以后先用它确认是通的）。

营收和 EPS 有预期可比；毛利率、营业利润、净利润没有免费的预期数据，只列实际数和同比。
超预期还是不及是程序拿数字算的，不是模型说的；模型给的每个数字都要在新闻稿原文里对得上才显示。
只管交 8-K 的公司，TSM、ASML 这类外国发行人没有。

服务器要开 `MOBILE_EARNINGS=1` 并配一个模型（Claude、OpenAI，或任何 OpenAI 兼容接口的开源模型
服务），见后端 `docs/mobile-api.md`「财报速看」。老服务器（没有这些接口）上，卡片、通知开关和管理页
那一块都不显示。服务器是新的但没开时，卡片没内容就不显示，管理页那一块写着「没开」，通知开关在但
不会有推送。代码在 `src/components/earnings-brief.tsx`、`src/components/earnings-admin.tsx`、
`src/lib/earnings.ts`。

## 推送

每来一份新扫描，服务器按用户比出新发生的事，一个用户一份扫描只推一条。发出去 15 分钟后再向 Expo
查一次回执，确认真的交到了手机上；查出设备已失效的会删掉。规则和类别见 patch 带的
`docs/mobile-api.md`「推送」一节。

**静音时段**在「设置 → 通知」里开：填开始和结束时间（可以跨午夜，默认 22:00–07:30），按这台设备
的时区算。这段时间里有事要推就先攒着，结束后合成一条推出来 —— 尾盘扫描落在布里斯班早上
6–7 点，设到 07:30 就是起床后看一条。静音对这个账号的所有设备生效。

**价格提醒和盘中进出价值区**不等扫描，按实时价触发。价格提醒在个股页里设（涨到 / 跌到某个价，
一个账号最多 50 个），触发一次就停，可以重新开启；「盘中进出价值区」是设置 → 通知里的一个类别，
默认关。两样都要服务器同时开 `MOBILE_PUSH=1` 和 `MOBILE_ALERTS=1`，没开时界面上会写明
「设了也不会触发」。静音时段里触发的同样攒到结束再推。

推送在 Expo Go 里用不了，要装 APK（CI 打的包或本机 prebuild 出的包）。通知内容（股票代码和事件
标题）会经过 Expo 的服务器。

**安卓推送的配置**（12/05 接通；iOS 还没配，要 Apple 开发者账号和 APNs 密钥）：

- Expo 项目：`app.json` 的 `owner` + `extra.eas.projectId`（`eas init --id …` 写的）。app 用它向 Expo 要推送 token。
- Firebase 项目 `tickerwing`，安卓应用包名 `com.chrisudf.tickerwing`。Expo 经 FCM 把通知交给安卓手机。
  - `google-services.json`：`app.json` 的 `android.googleServicesFile` 指向仓库根目录的这个文件，
    **不进仓库**。CI 从 Secret `GOOGLE_SERVICES_JSON_BASE64` 写出来；本机 prebuild 前从 `.dev/` 复制一份到根目录。
  - FCM V1 服务账号私钥：传在 Expo 账号的 Credentials 里，并绑到这个 app 的 FCM V1
    （`eas credentials -p android` → Google Service Account → Push Notifications (FCM V1)）。
    原件在 `.dev/`，不进仓库。
- 服务器：环境变量 `MOBILE_PUSH=1` 才会发推送（见后端 `docs/mobile-api.md`）。

## 上架

两家商店各自的流程、费用和这个 app 的卡点不在这里（行情授权、AFSL 这些不是代码）。这一节只记仓库里
为上架做了什么、还差什么。

**已经在仓库里的**

- `app.json` 的 `ios.bundleIdentifier` 是 `com.chrisudf.tickerwing`（和安卓包名相同）。**第一次传到
  App Store Connect 之后就不能改了**，要换名字趁现在。
- `ios.privacyManifests`：app 级的隐私清单（PrivacyInfo.xcprivacy），四类「要说明理由的系统接口」是把
  依赖里各个库自己声明的并起来的（UserDefaults、文件时间戳、开机时间、磁盘空间）。升级 Expo / RN 或加了
  原生库以后，用 `find node_modules -name PrivacyInfo.xcprivacy` 再对一遍。
- `expo-secure-store` 关掉了默认带的 Face ID 权限说明（app 不用生物识别，留着审核会问）。
- 隐私政策链接：登录页最下面和设置 → 关于各一个，打开服务器上的 `/api/m/legal/privacy`
  （`src/lib/legal.ts`、`src/components/privacy-link.tsx`）。两家商店都要求 app 里点得到。
- iOS 上不显示 Google 登录（`src/lib/google.ts` 的 `googleEnabledOn`）。原因见下面。
- 安卓 CI 出 AAB（见「出安卓包」）。

**iOS 上的 Google 登录为什么关着、怎么打开**

App Store 审核指南 4.8：app 里有第三方登录，就必须同时提供 Sign in with Apple 或同等的选项。现在没有；
而且插件没配 iOS 的 URL scheme，按钮显示出来一点就失败。所以 iOS 包里先不显示，只留用户名密码。
要打开得三样都做完：

1. Google Cloud 项目 `tickerwing` 里建 iOS 客户端，`app.json` 里把插件写成
   `["@react-native-google-signin/google-signin", { "iosUrlScheme": "com.googleusercontent.apps.…" }]`。
2. 做 Sign in with Apple：app 用 `expo-apple-authentication`（`app.json` 加 `ios.usesAppleSignIn: true`），
   服务器加一个验 Apple ID token 的登录接口（和 `mobile_google.py` 同一个路数），隐私政策补一条。
3. 出 iOS 包时设环境变量 `EXPO_PUBLIC_GOOGLE_IOS=1`。

**还差的，都要账号**

- Apple Developer Program（US$99/年）。之后：`eas credentials -p ios` 生成证书和 APNs 密钥（iOS 推送走 Expo，
  服务器不用改）；App Store Connect 建 app；`eas.json` 的 `submit.production` 填 `ascAppId`；
  `eas build -p ios --profile production` + `eas submit -p ios`。**iOS 包一次都没出过**，只验证过原生工程能生成。
- Google Play Console（US$25 一次性）。个人账号要先做封闭测试：至少 12 个测试者连续 14 天保持加入。
  上传 CI 出的 AAB。签名二选一：
  - 把现有 keystore 上传给 Play 当应用签名密钥：已经装了 APK 的人能直接升级，Google 登录不用动。
  - 让 Play 自己生成：已经装 APK 的人要卸载重装一次，还要把 Play 那把证书的 SHA-1 加成一个新的
    Android 客户端，否则 Google 登录报 DEVELOPER_ERROR。
- 服务器设 `MOBILE_CONTACT_EMAIL`（介绍页、隐私政策、删号说明里的联系邮箱）。商店要填的三个链接：
  隐私政策 `/api/m/legal/privacy`；Support URL `/api/m/legal`；Play「数据安全」的删号链接 `/api/m/legal/delete`。
- 给审核员的测试账号：注册要邀请码，审核备注里要给一组能登录的用户名密码。
- 商店素材：手机截图；Play 另要 512×512 图标和 1024×500 宣传图。仓库里没有。
- App Store Connect 的隐私问卷按隐私政策填：邮箱（可选，账号功能）、用户名、推送用的设备标识；
  都不用于追踪，不给第三方做广告。

## 验证到哪一步

做过的：

- 后端 13 张 patch 在全新 clone 上整串打上，1280 个测试全过；scanner 的 2 张同样，864 个全过。
- 「用户自己加的票也有数」两头真的跑过（12/03）：真实的 scanner 跑了一次，PLTR 拿到内部人买入、SHOP 拿到一条
  申报；真实的 PE 表跑了一次，PLTR / SHOP / APP 单独存了一份，app 接口里三只都有 PE。
- 安卓自动化测试 `scripts/sim/android-smoke.py` 9 步全过（12/03），包括系统时间选择器和拖动排序。
- app 的类型检查、lint、`expo-doctor` 20 项都过；iOS 和安卓的 JS 包都能打出来。
- 每个页面都在浏览器的网页版里点过，接的是本机后端和真实的 SEC 数据：登录三种方式、注册、
  改密码、删号、自选、卡片、改价值区、编辑名单、内部人明细、增发、财务图表（NVDA / SOFI / COIN /
  TSM 四种情况）、利润瀑布、客户集中度、通知开关、静音时段、深色模式。
- 「别的用户加的票」两头真的联调过：本机后端发名单，真跑了一次 scanner，app 里新加的票有了数据，
  scanner 的报告里没有它们。
- 推送的服务器这一半：假发送函数下的用例；用真实扫描数据的副本跑过完整一轮；用不存在的 token 和
  回执 id 打过真实的 Expo 接口，返回的处理是对的。

- iPhone 17 Pro 模拟器（iOS 26.0，Expo Go）：登录后用深链接把自选、个股卡片、财务图表、内部人
  明细、动态、设置、编辑名单逐页打开截图，浅色和深色都看过。原生 tab 栏、安全区留白、图表的 SVG
  渲染、token 存取都正常。发现并改了两处：返回键上显示路由组名「(tabs)」（改成只留箭头）、
  设置页一行文字在词中间折行。

- app 图标和启动画面：在一份临时拷贝里跑过 `expo prebuild`，安卓各密度的图标、单色图标、深浅两版启动图，
  iOS 的分层图标和启动图都生成出来了，两边的 app 名都是 TickerWing；iOS 的图标另用 Xcode 的 `actool` 编译通过、用 Icon Composer 的
  `ictool` 渲染出来看过。**没在装好的 app 上看过**：Expo Go 里显示的是 Expo Go 自己的图标和启动画面，
  要打开发版或正式版才看得到。
- app 的单元测试 73 个全过（`npm test`）。写测试时查出利润瀑布在亏损公司上画错（负数的柱子全朝右），已修，
  用 RKLB 在网页版里看过。
- 拖动排序：网页版里用模拟的指针事件实测过（按住、拖动、松手 → 顺序变了、存到了服务器、
  没有误触发点击）。图标：本机后端真去上游取了 22 只票，整理后的方图在网页和模拟器里都看过。

- 拖动排序在 iPhone 模拟器里由作者本人用鼠标长按拖动试过（12/03），正常。
- 安卓模拟器（Pixel 8、Android 15、Expo Go，12/03）用 `adb` 实际操作过一遍：token 登录（键盘输入）、
  自选、点进个股、上下滚动、改价值区（数字键盘输入、保存、恢复默认）、财务图表滚到底、动态、设置、
  编辑名单里加票（查到公司名）、长按拖动排序（顺序存到了服务器）、拖到屏幕底部时列表自动滚动、
  深色模式。发现并改了两处：选中的 tab 图标是白的、压在浅色指示条上看不见；tab 页往上滚时文字
  钻到状态栏底下。

没做过的：

- **12/06 之前就有的页面，iPhone 模拟器里只打开看过**（拖动排序除外）：财务图表、内部人页、
  改密码和删号的表单没在 iOS 上点过、输过。12/06 那一批点过，见下面最后一条。
- **真机没跑过。** 震动反馈只有真机有。
- 静音时段的时间选择器：安卓上点过（弹出系统对话框、确定、关闭），网页版是手打的输入框；
  **iPhone 上那个紧凑按钮没看过**（在设置页下半屏，模拟器里滚不到）。
- Expo 的 4 个补丁版本（expo 58.1.1 等）没升：这台电脑的 npm 设了「发布不到一天的包不装」，
  升级时被拦下，没有绕过。过一两天跑 `npx expo install --fix` 就行。
- **安卓推送在模拟器里跑通过（12/05）**：CI 打的 APK（带 google-services.json）装进 Android 15 模拟器，连线上服务器登录临时账号 → 开启通知（弹系统权限框）→ 设备登记到服务器 → 经 Expo → FCM 发两条：app 在后台时收到，点开跳到个股页；进程被系统回收后收到，点开冷启动并跳到动态页。没验证的：真机、iOS、服务器轮询真的按扫描发出（线上 `MOBILE_PUSH` 还没开）；被「强行停止」的 app 收不到推送是安卓的规则，不是 bug。
- 没连过线上服务器；Caddy 那处改动没在线上试过。
- 界面上平时见不到的状态，用样本数据（`scripts/dev-api.sh sample`）在网页版里逐个看过，NVDA 那页另在
  iPhone 模拟器里看过：申报（三种轻重、长摘要、取不到）、内部人买入（多人、单人没有成交价）、PE 表
  （普通、剔一次性、亏损、ETF、不在表里）、财报和除息日、状态变化和跌破 20 日线、默认价值区作废、
  取数失败、加票时公司表里查不到。改了四处：估值和内部人卡片的标签折行、取数失败的票在个股页没有提示、
  动态里还没到的日期没说是几天后、加票输入框不自动转大写。
- 真实数据仍是一份手动扫描的报告：没有申报和内部人摘要、没有 PE 分位表，卡片上这几块在真实数据下只见过
  「没有」的样子；动态里的状态变化没有真实的「上一次」可比。
- 加票时「SEC 的表里查不到」那条提示，只有后端测试覆盖，界面上没碰到过（试的 SPY 查得到）。
- **12/06 这一批**（排序筛选、涨跌颜色、找股票、动态的未读和筛选、价格提醒、登录设备、绑定 / 解绑
  再确认、管理页停用和删除）：单元测试之外，在网页版里对着本机起的后端（样本数据）点过一遍；
  在 iPhone 17 Pro 和 iPad Pro 13 寸模拟器（iOS 26.0，Expo Go）里用深链接把每个新界面开出来看过，
  浅色深色各一遍：自选页的排序筛选条、tab 上的未读数字、动态的筛选条和「新」标记、找股票、
  个股页的加入 / 移出名单和价格提醒卡片（等着的、触发过的）、设置里的登录设备和通知类别、管理页、
  编辑名单。排好序的自选页、红涨绿跌、有未读的状态是直接改模拟器里本机存的那几项摆出来的。
  看出一处毛病并改了：没有未读时 tab 上显示一个红色的 0。
  12/07 在 iPhone 17 Pro 模拟器里把这一批实际操作了一遍（点击、键盘输入、滚动、长按拖动）：
  登录页（拒绝非本机的明文 http）、自选页排序筛选和拖动排序（排好序时长按不拖）、找股票、
  个股页加入 / 移出名单（系统确认框）、价格提醒（逗号小数、删除、重新开启）、红涨绿跌、
  登录设备（让一台退出、其他全部退出）、动态的筛选和下拉刷新、管理页（确认身份、发邀请码、
  作废）、编辑名单（按公司名提示、没保存就离开先问）。点出四处并改了：按着一行开始滚动后
  灰底不消（原来就有）；隔一分钟再进动态页，下拉刷新的转圈卡在顶上；找股票的结果被键盘挡住；
  管理页确认完身份后「先确认」那句红字不撤。
  还没做的：管理页的停用 / 恢复 / 删除用户只在网页版点过，iOS 上没点；真机没跑；价格提醒没有
  真的推到手机上过。绑定 / 解绑 Google 和邮箱的界面本机起不出来（要服务器配了邮件和 Google），
  只有单元测试。

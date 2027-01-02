# DSH 声音通知

[English](README.md) | **简体中文** | [Español](README.es.md) | [Русский](README.ru.md)

[![CI](https://github.com/soozs1/dsh-sound-notifications/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/soozs1/dsh-sound-notifications/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

一个 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）网页插件：当代理需要你注意或完成工作时播放合成提示音；在 Windows 上还会显示原生 Toast 通知，并在 DSH **自带的**托盘和任务栏图标上显示未读会话数。

本模块适用于 **DSH 0.4.0-rc.1**（`0.4.x` 系列）。它是对 [AlonDan/dsh-notifications](https://github.com/AlonDan/dsh-notifications) v0.0.5 的现代化移植与扩展。

![DSH 中的声音通知设置卡片](assets/screenshot.png)

## 功能

- **六种通知事件**，每种都有独立的开关和提示音选择：代理提问、请求批准、任务完成、后台作业完成、子代理结束、错误或失败。
- **20 种内置提示音**，全部在浏览器中用 WebAudio 合成——没有音频文件，也没有网络请求。
- **总开关与主音量**滑块，每一行都有试听按钮（总开关或该行关闭时不发声）。
- **自动保存且如实反馈**：控件立即响应，写入会排队并合并；被 Host 接受的值会回流到卡片；被拒绝或失败的写入会恢复控件并显示行内错误，而不是悄悄保留未保存的值。
- **Windows Toast 通知**：包含简短的本地化事件说明和会话标题，以已注册的 **DeepSeek Harness** 应用身份（`com.deepseek.dsh`）显示真正的 WinRT Toast。
- **原生 DSH 图标上的未读徽标**：在 Windows 上，插件直接在 DeepSeek Harness **原有的**托盘图标上叠加一个小红色计数徽标，并在 DeepSeek Harness 任务栏按钮右下角显示紧凑的覆盖徽标——不会创建第二个托盘图标。
- **可配置的子代理计数**：未读徽标默认不统计子代理会话；卡片中的 **统计子代理会话** 开关（`countSubagents`）可将其纳入。
- **关闭设置界面后声音仍会播放**：监听引擎运行在插件级别。
- **界面本地化**：卡片、提示文字和 Windows Toast 文案支持 English、简体中文、Español、Русский。
- **DSH 插件管理器元数据**：本地化的标题/描述（`locale/*.json`）和原创自包含图标（`icon.svg`）。

### Windows 集成预览

| 原生 Windows Toast | 带未读徽标的原生 DSH 托盘图标 |
|---|---|
| ![来自 DeepSeek Harness 的 WinRT Toast](assets/windows-toast.png) | ![带红色计数徽标的原生 DSH 鲸鱼图标](assets/tray-badge.png) |

## 在 DSH 中的位置

1. 打开侧边栏中的 **插件（Plugins）**。
2. 选择 **sound-notifications** 包（包名 `dsh-sound-notifications`）。
3. 打开其 **设置** 标签页，通知卡片会始终展开显示在这里。

即使该页面关闭，监听引擎和原生 Windows 桥接仍在后台运行。

## 环境要求

- **DeepSeek Harness 0.4.0-rc.1**（`0.4.x` 系列；`engines.dsh` 为 `^0.4.0-rc.1`）并启用 Web 客户端。
- 包含 Web 包及其配置表单服务（`configForms`）的 profile。
- **Windows 10/11** 才能使用原生 Toast、托盘徽标和任务栏覆盖徽标。它们只依赖系统自带的 Windows PowerShell：WinForms 负责托盘/任务栏徽标，WinRT 负责 Toast——不需要下载任何额外二进制、服务或 PowerShell 模块。
- 非 Windows 主机仍可使用除原生 Windows 集成之外的全部功能：声音、设置、卡片，以及 profile 提供相应服务时的后台作业通知；Windows 桥接不会被挂载。

> 旧版 DSH：0.1.7 用户请继续使用插件 0.0.5。0.1.0–0.4.1 面向 DSH 0.4 API 系列。

## 安装

```bash
# 从发布压缩包安装（推荐最终用户）：
dsh plugin --profile web add ./dsh-sound-notifications-0.4.1.tgz

# 从本仓库检出目录安装（在仓库目录内运行）：
dsh plugin --profile web add .
```

如使用其他 profile 名称，请把 `web` 替换成你的 profile。添加插件后重启 DSH（或刷新客户端）。

在检出目录中开发时，也可以通过 DSH 的 **插件 → 添加插件** 安装本地目录。

### 从 Git 安装并通过 DSH Plugin Market 索引更新

仓库中已包含构建好的 `lib/` 产物，因此可以直接从 GitHub 的固定 commit 安装：

```bash
dsh plugin --profile web add "git+https://github.com/soozs1/dsh-sound-notifications.git#<完整40位commit>"
```

只有当 profile 依赖固定到完整的 40 位 commit 时，DSH 才会把 Git 副本视为可更新。要在 **插件 → Discover** 中手动检查更新，请添加以下插件索引地址：

```text
https://raw.githubusercontent.com/soozs1/dsh-sound-notifications/main/index.json
```

仓库地址 `git+https://github.com/soozs1/dsh-sound-notifications.git` 也可以作为 Git 索引源（DSH 读取仓库根目录的 `index.json`）。索引列出已发布版本及其固定 commit 的 Git 源。当索引中出现更新版本时，Discover 会将已安装的 Git 副本标记为有更新，并提供标准的 Update 操作；刷新索引遵循 Discover 常规的刷新/缓存行为。插件本身不包含自定义更新检查器。

### 升级

```bash
dsh plugin --profile <name> update dsh-sound-notifications
```

自 0.0.4 起设置命名空间一直是 `notifications`，因此从 0.0.4 或更新版本升级会保留已保存的值。从 0.0.3 或更早版本升级会重置设置（旧命名空间为 `dsh-notifications`）；当前版本不会迁移 0.4 之前的旧键。

### 卸载

```bash
dsh plugin --profile <name> remove dsh-sound-notifications
```

## 事件与默认值

| 事件 | 触发时机 | 默认提示音 | 默认开启 |
|---|---|---|---|
| 代理提问（Question asked） | 代理提出阻塞会话的问题（包括计划审批，以及未来除批准之外的待处理交互类型） | chime | 是 |
| 请求批准（Approval requested） | 工具调用正在等待你的批准 | pulse | 是 |
| 任务完成（Task complete） | 当前轮次无执行错误地结束 | complete | 是 |
| 后台作业完成（Background job finished） | 可见的后台作业成功完成或被停止（killed） | sparkle | 是 |
| 子代理结束（Subagent finished） | 当前会话的某个子代理停止运行 | soft-ping | 否 |
| 错误或失败（Error or failure） | 轮次以错误结束、作业失败，或作业以非零退出码结束 | alert | 是 |

只有**主视图**中显示的会话才会触发声音/Toast。当你在查看其他会话时发生的完成事件（或父会话隐藏时子代理的完成事件）不会在你返回后补播。

## 原生 Windows 集成

浏览器端只向 Host 路由发送很小的同源 JSON 更新：

```text
POST /dsh-sound-notifications/notify
```

该路由只在 Windows Host 上挂载，并强制执行：

- 至少是实时认证的 **owner** peer（路由使用 `auth: 'required'`，随后检查 `peer.principal.kind === 'owner'`）；
- 同源 `Origin`（浏览器发送时）；
- `Content-Type: application/json`；
- 16 KB 请求体上限和严格的负载校验（`kind: 'count' | 'toast'`、限制范围的未读数、清理后的文本）。

Host 桥接（`WindowsDesktopBridge`）校验负载后，向 `native/windows-notifier.ps1` 转发一行协议：

```text
COUNT|<unread>|<localized tooltip>
TOAST|<localized title>|<localized body>
```

原生助手的行为：

- **Toast**：每条 `TOAST` 都会启动 `native/windows-toast.ps1`，它构造 WinRT `ToastNotification`（`ToastText02`），通过 `ToastNotificationManager` 以 `com.deepseek.dsh` 显示（失败时尝试从开始菜单发现 AppID，最后回退到 Explorer）。标题和正文以 base64 编码的 UTF-8 传递，因此俄文/中文不会被 Windows PowerShell 5.1 的编码破坏。Toast 受总开关和对应事件开关控制。
- **原生托盘图标**：助手**不会创建自己的托盘图标**。它找到 DeepSeek Harness 的 Electron 托盘宿主窗口（`Electron_NotifyIconHostWindow`），用 `Shell_NotifyIconGetRect` 定位已有图标 id（当前为 `uID = 3`），然后通过 `Shell_NotifyIcon(NIM_MODIFY)` 原地修改该图标：使用 `resources/icon.png` 中的原生鲸鱼，并在右下角绘制 17 px 的红色徽标（白色描边、轻微阴影）。未读数为 0 或插件卸载时恢复原始 `resources/tray.ico` 句柄和 `DeepSeek Harness` 提示文字；未读期间每约 3 秒重新应用一次，以防 Electron 因 relabel 重置托盘。合成使用 `icon.png`，因为 GDI+ 的 `Icon.ToBitmap()` 会把 `tray.ico` 中 PNG 压缩的帧渲染成噪点。
- **任务栏覆盖**：在透明 32 px 画布上绘制的紧凑红色计数徽标，通过 `ITaskbarList3.SetOverlayIcon` 应用到 DeepSeek Harness 主窗口，并把本地化的未读提示作为缩略图提示文字。原生鲸鱼仍可在徽标周围看到。
- **未读数**：客户端根据 Host 状态表计算——当会话的 `completionUnread` 为真（有未读的完成/失败）或有待处理交互（提问/批准）时计数。子代理会话（`origin === 'subagent'`）**默认不计入**；打开卡片中的 **统计子代理会话**（`countSubagents`）才会纳入。开关变化或子代理行进入/离开会话目录时会立即重新计算。数值会限制范围并显示为 `1`…`99+`；当所有内容已读或已处理，徽标消失，托盘图标和提示恢复为原生状态。徽标不受通知静音开关影响；Toast 和声音遵循 `master` 与 `<event>On`。
- **生命周期**：助手随 Host 插件启动，stdin 关闭（插件卸载/Host 退出）时退出，崩溃后按需惰性重启，正常退出时恢复托盘图标。如果缺少 PowerShell 或助手启动失败，声音/设置不会受影响——路由仍返回 `native: false`。

### 兼容性与未来 DSH 更新

- 仅使用文档化的客户端可观察对象：`ctx.sessions.list`、`ctx.uiSession.pendingInteractions`，以及可选的 `ctx.uiSession.sessionStatus`、`ctx.jobs`。
- 可选来源通过 `ctx.inject([...])` 挂载；如果某个 DSH profile 或未来版本移除状态表或 jobs 服务，插件仍会加载并保留其余通知。作业服务消失只会失去作业提示音；错误判断会退化为打开会话的错误水位线。
- `engines.dsh: "^0.4.0-rc.1"` 明确划定已验证的版本边界，而不是假装兼容 `"*"`。`@deepseek-ai/schemastery` 作为直接依赖固定为 `~3.21.0`，旧版本地副本不会破坏 Host 激活。
- 卡片直接根据 `configForms` 快照渲染，只覆盖正在编辑的字段；被接受的值回流到快照，隐藏状态不会与 Host 偏离。
- 样式只使用当前 Theme 服务列出的 `--dsw-alias-*` token；token 改名只会降低外观效果，不会导致渲染失败。
- 原生 Windows 集成被隔离在 Host 桥接和 PowerShell 助手中，不需要修改 Electron 外壳；插件不会读取其他插件的文件或 DOM。

## 注意事项与限制

- 事件仅跟踪**当前主视图会话**（其轮次结束、作业和子代理）。
- 浏览器在首次用户交互之前会阻止音频。插件会在第一次指针、按键或触摸手势时创建/恢复 AudioContext，之后声音可正常播放；在此之前按浏览器策略保持静音。
- 所有提示音都在本地用 WebAudio 合成；唯一的网络请求是上述发往 Host 路由的同源本地更新，不会向机器外发送任何数据。
- 错误提示音依据 Host 报告的完成结果（`completionFailed`）和打开会话的 `lastAgentError`。如果失败轮次以完全相同的错误文本结束且用户正在查看该会话，在极少见的时序窗口中可能被识别为普通完成——Host 状态表会对可见会话隐藏未读状态。当你不查看该会话时，`completionFailed` 对重复的相同错误是权威依据。
- 需要允许 **DeepSeek Harness** 的 Windows 通知；“专注助手”/“请勿打扰”可能会隐藏 Toast 横幅，但通知仍保留在通知中心。原生功能仅支持 Windows。
- 如果未读徽标已应用且助手在存在未读项时被强制终止（例如任务管理器），合成后的托盘图标可能保留到插件重启或发送计数 0 为止。正常卸载插件/关闭 Host 会恢复原生托盘图标。
- `@deepseek-ai/schemastery` 作为直接依赖随包发布；Host 端没有其他运行时导入。

## 开发

```bash
npm ci                 # 或 npm install
npm run typecheck
npm run build          # tsdown（Host 与客户端 bundle），然后 tsc --emitDeclarationOnly -> lib/
npm test               # Host 冒烟 + 客户端冒烟 + 逻辑测试 + 桌面桥接测试
npm pack --dry-run     # 检查发布文件列表
```

仓库结构：

- `src/index.ts` — Host 半部分：volatile `Config` schema，可选的 Windows 桥接挂载。
- `src/host/desktop.ts` — 仅 owner 可用的通知路由、负载校验、助手进程生命周期。
- `src/client/` — 卡片（`NotificationsCard.tsx`）、监听引擎（`controller.ts`）、音频、语言字典、桌面报告器、设置写入路径。
- `native/windows-notifier.ps1`、`native/windows-toast.ps1` — 托盘/任务栏徽标与 WinRT Toast 助手。
- `locale/*.json`、`icon.svg` — 英文、中文、西班牙文、俄文的插件管理器元数据。
- `scripts/` — 针对编译产物的测试：`smoke-host.mjs`、`smoke-client.mjs`、`logic-test.mjs`、`desktop-test.mjs`、`run-tests.mjs`。

逻辑测试使用伪造的 DSH 0.4 数据源（带 `retainedBy.mainView` 的会话目录、待处理交互、状态表、作业列表、WebAudio、桌面报告器的 `fetch`）驱动编译后的客户端 bundle，覆盖六种事件、错误水位线回归、重复相同错误、子代理离开后的回放、作业退出码、重复的无主作业、静音/音量、写入合并/回滚、未知声音 id、SSR 卡片渲染、本地化 Toast/徽标负载以及未读数变化。桌面测试不启动 PowerShell：覆盖准入检查、行协议、助手重启与清理。

欢迎贡献——请在 [soozs1/dsh-sound-notifications](https://github.com/soozs1/dsh-sound-notifications) 提交 issue 或 pull request。

## 更新日志

### 0.4.1 — 可从 Git 安装的构建与 DSH Plugin Market 索引

- 将构建好的 `lib/` 产物提交到仓库，因此可以直接从 GitHub 的固定 commit 安装插件（`git+https://github.com/soozs1/dsh-sound-notifications.git#<40位sha>`）。
- 在仓库根目录添加 `index.json`（DSH Plugin Market format 1），列出 0.4.1 及其固定 commit 的 Git 源；在 **插件 → Discover** 中添加 `https://raw.githubusercontent.com/soozs1/dsh-sound-notifications/main/index.json`（或仓库地址）作为索引，即可获得手动更新提示和标准 Update 操作。
- 插件运行时行为没有变化；0.4.0 的所有修复（包括默认 `false` 的 `countSubagents`）均保留。

### 0.4.0 — 未读徽标中可选的子代理计数

- 新增 `countSubagents` 设置（布尔值，默认 `false`）：默认不再把子代理会话计为托盘/任务栏徽标中的未读会话；卡片中的新 **统计子代理会话** 开关可将其纳入。计数器会立即响应开关变化以及子代理行进入/离开会话目录。
- 保留现有设置（升级时新字段默认为 false）。新增 English、简体中文、Español、Русский 界面文案；Host schema 现在包含 15 个 volatile 字段。

### 0.3.0 — 发布整理

- 增加西班牙语卡片、提示与 Toast 文案（在 `en`、`zh`、`ru` 之外新增 `es` 字典）。
- 增加 DSH 插件管理器元数据：`icon.svg`、本地化 `locale/*.json` 以及 `./locale/*.json` / `./icon` 导出。
- 增加多语言文档（English、简体中文、Español、Русский）、CI 工作流、仓库元数据与截图。

### 0.2.1 — 原生 DSH 托盘与任务栏图标徽标

- 不再创建独立托盘图标：把未读徽标合成到原生 DeepSeek Harness 鲸鱼图标（`resources/icon.png`）上，通过 `Shell_NotifyIcon(NIM_MODIFY)` 原地应用到 DSH 现有的 Electron 托盘图标；未读为 0 或卸载时恢复原始图标和提示文字，未读期间定期重新应用徽标。
- 更小、更精致的徽标：鲸鱼右下角 17 px 红色圆形，带白色描边和柔和阴影；由于 GDI+ 会破坏 `tray.ico` 中 PNG 压缩帧，合成使用 `icon.png`。
- 任务栏覆盖使用相同风格的紧凑徽标（透明画布）；提示文字前缀改为 `DeepSeek Harness — …`。

### 0.2.0 — Windows 通知与未读托盘徽标

- 原生 WinRT Toast 通知，带本地化事件说明和会话标题；点击 Toast 会激活已注册的 DeepSeek Harness 应用。
- 未读会话徽标：统计有未读完成/失败或待处理提问/批准的会话（`completionUnread || pendingInteraction`），以 `1`…`99+` 显示并带本地化提示；全部已读/处理后自动归零。
- Host 桥接 `POST /dsh-sound-notifications/notify`：要求 owner 认证，检查 owner principal、同源/JSON/16 KB 限制，严格校验负载；持久化 PowerShell 助手支持惰性重启、stdin 关闭时干净退出，并在不可用时返回 `native: false`。
- 客户端报告器对未读数和事件 Toast 做防抖/合并；原生失败会被吞掉，不影响声音和设置。徽标计数独立于静音；Toast 遵循 `master` 与 `<event>On`。

### 0.1.0 — DSH 0.4 移植与修复

- 移植到 DSH 0.4.0-rc.1（`engines.dsh: ^0.4.0-rc.1`、`configForms` 条目 id `notifications`、`sessions.list`、`uiSession.pendingInteractions`、可选的 `uiSession:sessionStatus` 与 `ctx.jobs`、`@deepseek-ai/schemastery ~3.21.0`）。
- 后台作业来自 `ctx.jobs.watchRows`：completed→sparkle，killed→sparkle，failed 或非零退出→alert。
- 轮次错误：在 running 位翻转之前出现的错误不再被吞掉；重复的相同消息失败通过 Host `completionFailed` 识别；状态源可选。
- 子代理：按父会话建立基线并清理——父会话隐藏期间发生的完成不会在返回后重播；状态不会无限增长。
- 乐观卡片直接渲染 Host 快照，按字段草稿；被拒绝/失败的写入会回滚并显示行内错误；跳过无变化写入并合并重复提交。
- 音频在首次用户手势时解锁，捕获不支持/被拒绝的上下文，在 `ended` 后释放节点图，卸载时关闭 AudioContext，安全忽略未知声音 id。
- 本地化（zh/en/ru）、本地化 ARIA 标签、总开关关闭时控件真正禁用、tsdown 之后生成类型、测试接入 `npm test`、提交 `package-lock.json`。

### 更早版本

- **0.0.5** — 将 `@deepseek-ai/schemastery` 声明为直接依赖，修复 DSH 0.1.7-rc.2 上的激活失败。
- **0.0.4** — 移植到 DSH 0.1.7 设置模型（`configForms`、volatile Config）；已被 0.0.5 取代。
- **0.0.3** — 适配 DSH 1.0.0 插件 API，包更名为 `dsh-sound-notifications`。
- **0.0.1** — 初始版本。

## 致谢与许可

基于 [AlonDan/dsh-notifications](https://github.com/AlonDan/dsh-notifications) v0.0.5。MIT 许可——见 [LICENSE](LICENSE)。

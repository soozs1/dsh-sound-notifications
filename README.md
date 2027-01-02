# DSH Sound Notifications

**English** | [简体中文](README.zh.md) | [Español](README.es.md) | [Русский](README.ru.md)

[![CI](https://github.com/soozs1/dsh-sound-notifications/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/soozs1/dsh-sound-notifications/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) web plugin that plays synthesized sounds when the agent needs your attention or finishes work — and, on Windows, shows native toast notifications and an unread-chat badge on DSH's own tray and taskbar icons.

The module works on **DSH 0.4.0-rc.1** (`0.4.x` line). It is a modern port and extension of [AlonDan/dsh-notifications](https://github.com/AlonDan/dsh-notifications) v0.0.5.

![The Sound notifications card in DSH](assets/screenshot.png)

## Features

- **Six notification events**, each with its own on/off switch and sound picker:
  question asked, approval requested, task complete, background job finished, subagent finished, error or failure.
- **20 built-in sounds**, synthesized in the browser with WebAudio — no audio files and no network requests.
- **Master switch and master volume** slider, plus a preview button on every row (silent while the master switch or the row is off).
- **Auto-save with real feedback**: controls respond immediately, writes are queued and coalesced, accepted values come back from the Host, and a refused or failed write reverts the control and shows an inline error instead of silently lying.
- **Windows toast notifications** with a short localized message and the Session title, shown as real WinRT toasts under the registered **DeepSeek Harness** app identity (`com.deepseek.dsh`).
- **Unread-chat badge on the vanilla DSH icons**: on Windows the plugin draws a small red count badge on top of DeepSeek Harness's **existing** tray icon and puts a compact overlay badge in the corner of the DeepSeek Harness taskbar button — no second tray icon is created.
- **Configurable subagent counting**: the unread badge ignores subagent chats by default; the **Count subagent chats** switch in the card (`countSubagents`) opts them in.
- **Sounds keep playing while the settings UI is closed**: the observation engine runs at plugin level.
- **Localized UI**: English, 简体中文, Español and Русский for the card, tooltips and Windows toast copy.
- **DSH Plugin Manager metadata**: localized title/description (`locale/*.json`) and a self-contained original icon (`icon.svg`).

### Windows integration preview

| Native Windows toast | Vanilla DSH tray icon with unread badge |
|---|---|
| ![WinRT toast from DeepSeek Harness](assets/windows-toast.png) | ![Vanilla DSH whale icon with a red count badge](assets/tray-badge.png) |

## Where to find it in DSH

1. Open **Plugins** in the sidebar.
2. Select the **sound-notifications** bundle (package `dsh-sound-notifications`).
3. Open its **Settings** tab. The notifications card is always expanded there.

The observation engine and native Windows bridge run even while that page is closed.

## Requirements

- **DeepSeek Harness 0.4.0-rc.1** (the `0.4.x` line; `engines.dsh` is `^0.4.0-rc.1`) with the Web client.
- A profile with the Web bundle and its configuration form service (`configForms`).
- **Windows 10/11** for native toasts, the tray badge and the taskbar overlay. They use the built-in Windows PowerShell: WinForms for the tray/taskbar badge and WinRT for toasts — no extra binary, service or PowerShell module is downloaded.
- On non-Windows hosts everything except the native Windows integration works: sounds, settings, the card, and (where the profile provides the services) job notifications. The Windows bridge is not mounted there.

> Older DSH versions: 0.1.7 users should stay on plugin 0.0.5. Versions 0.1.0–0.4.1 target the DSH 0.4 API line.

## Installation

```bash
# From a release tarball (recommended for end users):
dsh plugin --profile web add ./dsh-sound-notifications-0.4.1.tgz

# From a checkout of this repository (run inside the repository folder):
dsh plugin --profile web add .
```

Replace `web` with your profile name if needed. Restart DSH (or reload the client) after adding the plugin.

You can also install the package directory through DSH's **Plugins → Add plugin** flow when working from a checkout.

### Install from Git and update through the DSH Plugin Market index

The repository includes the built `lib/` output, so it can be installed directly from GitHub at a pinned commit:

```bash
dsh plugin --profile web add "git+https://github.com/soozs1/dsh-sound-notifications.git#<full-40-char-commit>"
```

DSH marks a Git copy as updatable only when the profile dependency is pinned to a full 40-character commit. For manual updates through **Plugins → Discover**, add this plugin index URL as an index source:

```text
https://raw.githubusercontent.com/soozs1/dsh-sound-notifications/main/index.json
```

The repository URL `git+https://github.com/soozs1/dsh-sound-notifications.git` also works as a Git index source (DSH reads `index.json` at the repository root). The index lists released versions with their commit-pinned Git sources. When a newer version is listed, Discover marks the installed Git copy as having an update and offers the standard Update action; refreshing the index is the normal Discover refresh/cache behavior. The plugin itself contains no custom update checker.

### Upgrading

```bash
dsh plugin --profile <name> update dsh-sound-notifications
```

The settings namespace has been `notifications` since 0.0.4, so updating from 0.0.4 or newer keeps saved values. Updating from 0.0.3 or older resets them (the old namespace was `dsh-notifications`); the current release does not migrate that pre-0.4 key.

### Removal

```bash
dsh plugin --profile <name> remove dsh-sound-notifications
```

## Events and defaults

| Event | When it fires | Default sound | Default |
|---|---|---|---|
| Question asked | The agent asks a question that blocks the Session (including plan review, and any future pending-interaction kind other than approval) | chime | on |
| Approval requested | A tool call is waiting for your approval | pulse | on |
| Task complete | The current turn finished without an execution error | complete | on |
| Background job finished | A visible background job completed successfully or was stopped (killed) | sparkle | on |
| Subagent finished | A subagent of the current Session stopped running | soft-ping | off |
| Error or failure | The turn ended with an error, a job failed, or a job completed with a non-zero exit code | alert | on |

Only Sessions shown in the **main view** fire sounds/toasts. A completion that happens while you are looking at another Session (or while a subagent's parent is hidden) is not replayed later when you return.

## Native Windows integration

The browser half posts tiny same-origin JSON updates to the Host route:

```text
POST /dsh-sound-notifications/notify
```

The route is only mounted on a Windows Host and enforces:

- at least a live **owner** peer (the route uses `auth: 'required'`, then checks `peer.principal.kind === 'owner'`);
- same-origin `Origin` (when the browser sends it);
- `Content-Type: application/json`;
- a 16 KB body limit and strict payload validation (`kind: 'count' | 'toast'`, bounded unread count, sanitized text).

The Host bridge (`WindowsDesktopBridge`) validates the payload and forwards one line to `native/windows-notifier.ps1`:

```text
COUNT|<unread>|<localized tooltip>
TOAST|<localized title>|<localized body>
```

What the native helper does:

- **Toasts**: each `TOAST` line spawns `native/windows-toast.ps1`, which builds a WinRT `ToastNotification` (`ToastText02`) and shows it through `ToastNotificationManager` under `com.deepseek.dsh` (with a discovered Start-menu AppID fallback and finally Explorer). Title and body travel as base64-encoded UTF-8 so Russian/Chinese text never gets mangled by Windows PowerShell 5.1. TOAST copy follows the per-event switches and the master switch.
- **Vanilla tray icon**: the helper creates **no tray icon of its own**. It finds DeepSeek Harness's Electron tray host window (`Electron_NotifyIconHostWindow`), locates the existing icon id with `Shell_NotifyIconGetRect` (currently `uID = 3`), and modifies that icon in place via `Shell_NotifyIcon(NIM_MODIFY)` with the vanilla whale from `resources/icon.png` plus a 17 px red badge (white ring, soft shadow). It restores the untouched `resources/tray.ico` handle and the original `DeepSeek Harness` tooltip at count 0 and on plugin unload, and re-asserts the badge every ~3 seconds while unread in case Electron relabels its tray. The composition uses `icon.png` because GDI+'s `Icon.ToBitmap()` produces noise for the PNG-compressed frames in `tray.ico`.
- **Taskbar overlay**: a compact red count badge on a transparent 32 px canvas is applied to the DeepSeek Harness main window through `ITaskbarList3.SetOverlayIcon`, with the localized unread tooltip as the thumbnail tooltip. The vanilla whale remains visible around it.
- **Unread count**: computed on the client from the Host status table — a Session counts when `completionUnread` is true (unread completion/failure) or it has a pending interaction (question/approval). Subagent chats (`origin === 'subagent'`) are **excluded by default**; enable **Count subagent chats** (`countSubagents`) in the card to include them. The count recalculates immediately when the switch changes or subagent rows appear/leave the Session catalog. Counts are clamped and drawn as `1`…`99+`; when everything is read or resolved the badge disappears and the tray icon/tooltip return to vanilla. The badge is independent of the notification mute switches; toasts and sounds follow `master` and `<event>On`.
- **Lifecycle**: the helper is started with the Host plugin, exits on stdin close (plugin unload/Host exit), is restarted lazily after a crash, and restores the tray icon on normal exit. A missing PowerShell or a failed helper never breaks sounds/settings — the route still answers with `native: false`.

### Compatibility and future DSH updates

- Only documented Client observables are used: `ctx.sessions.list`, `ctx.uiSession.pendingInteractions`, and optionally `ctx.uiSession.sessionStatus` and `ctx.jobs`.
- Optional sources are attached via `ctx.inject([...])`; if a DSH profile or a future DSH drops the status table or the jobs service, the plugin still loads and keeps the remaining notifications. Job sounds disappear with the jobs service; error classification degrades to the open-Session error watermark.
- `engines.dsh: "^0.4.0-rc.1"` gives an explicit tested boundary instead of pretending `"*"` compatibility. `@deepseek-ai/schemastery` is pinned as a direct dependency (`~3.21.0`) so an old local copy cannot break Host activation.
- The card renders directly from the `configForms` snapshot and overlays only the field being edited; accepted values fold back into the snapshot so hidden state cannot drift from the Host.
- Styling uses only `--dsw-alias-*` tokens reported by the running Theme service; renamed tokens degrade appearance, never break rendering.
- Native Windows integration is isolated in the Host bridge and PowerShell helper; no Electron shell patching is required, and the plugin never reads another plugin's files or DOM.

## Notes and limitations

- Events are tracked for the **current main-view Session** (its turn ends, jobs and subagents).
- Browsers block audio until the first user interaction on the page. The plugin creates/resumes the AudioContext on the first pointer, key or touch gesture, so later sounds play normally; anything before that stays silent by browser policy.
- All sounds are synthesized locally with WebAudio; the only network request is the same-origin local update to the Host route described above. Nothing leaves the machine.
- The error sound uses the Host-reported completion outcome (`completionFailed`) and the open Session's `lastAgentError`. A failed turn that ends with exactly the same error text while its Session is actively viewed can still be classified as a normal completion in rare timing windows — the Host status table hides unread state for the visible Session. When you are not looking at the Session, `completionFailed` is authoritative for repeated identical errors.
- Windows notifications must be allowed for **DeepSeek Harness**; Focus Assist / Do Not Disturb can suppress toast banners while keeping them in Notification Center. The native features are Windows-only.
- If the tray badge is applied and the helper is killed abruptly (e.g. task manager) while unread items exist, the composed tray icon can remain until the plugin restarts or a count of 0 is sent. Normal plugin unload/shutdown restores the vanilla tray icon.
- `@deepseek-ai/schemastery` is shipped as a direct dependency; the Host half has no other runtime imports.

## Development

```bash
npm ci                 # or npm install
npm run typecheck
npm run build          # tsdown (Host + client bundles) then tsc --emitDeclarationOnly -> lib/
npm test               # host smoke + client smoke + logic test + desktop bridge test
npm pack --dry-run     # inspect the published file list
```

Repository layout:

- `src/index.ts` — Host half: volatile `Config` schema, optional Windows bridge mount.
- `src/host/desktop.ts` — owner-only notify route, payload validation, helper process lifecycle.
- `src/client/` — card (`NotificationsCard.tsx`), observation engine (`controller.ts`), audio, locale dictionaries, desktop reporter, settings write path.
- `native/windows-notifier.ps1`, `native/windows-toast.ps1` — tray/taskbar badge and WinRT toast helpers.
- `locale/*.json`, `icon.svg` — Plugin Manager metadata in English, Chinese, Spanish and Russian.
- `scripts/` — compiled-bundle tests: `smoke-host.mjs`, `smoke-client.mjs`, `logic-test.mjs`, `desktop-test.mjs`, `run-tests.mjs`.

The logic test drives the compiled client bundle with fake DSH 0.4 sources (Session catalog with `retainedBy.mainView`, pending interactions, status table, job rosters, WebAudio, `fetch` for the desktop reporter) and covers all six events, the error-watermark regression, repeated identical failures, subagent-away replay, job exit codes, duplicate unowned jobs, mute/volume, write coalescing/rollback, unknown sound ids, SSR card render, localized toast/badge payloads and unread count transitions. The desktop test covers the Host bridge without spawning PowerShell: admission checks, line protocol, helper restart and disposal.

Contributions are welcome — open an issue or a pull request at [soozs1/dsh-sound-notifications](https://github.com/soozs1/dsh-sound-notifications).

## Changelog

### 0.4.1 — Git-installable builds and DSH Plugin Market index

- Committed the built `lib/` output to the repository, so the plugin can be installed directly from GitHub at a pinned commit (`git+https://github.com/soozs1/dsh-sound-notifications.git#<40-char-sha>`).
- Added root `index.json` (DSH Plugin Market format 1) listing 0.4.1 with its commit-pinned Git source; add `https://raw.githubusercontent.com/soozs1/dsh-sound-notifications/main/index.json` (or the repository URL) as an index in **Plugins → Discover** to get manual update notices and the standard Update action.
- No plugin runtime behavior changed; all 0.4.0 fixes (including `countSubagents`, default `false`) remain in place.

### 0.4.0 — optional subagent counting in the unread badge

- New `countSubagents` setting (boolean, default `false`): subagent chats are no longer counted as unread chats in the tray/taskbar badge by default; a new **Count subagent chats** switch in the card opts them in. The counter reacts immediately to the switch and to subagent rows appearing/leaving the Session catalog.
- Existing settings are preserved (the new field defaults to false on upgrade). Localized UI copy added for English, 简体中文, Español and Русский; the Host schema now has 15 volatile fields.

### 0.3.0 — release polish

- Added Spanish card, tooltip and toast copy (`es` dictionary alongside `en`, `zh`, `ru`).
- Added DSH Plugin Manager metadata: `icon.svg`, localized `locale/*.json` and `./locale/*.json` / `./icon` exports.
- Added multilingual documentation (English, 简体中文, Español, Русский), CI workflow, repository metadata and screenshots.

### 0.2.1 — badge on the vanilla DSH tray and taskbar icon

- No separate tray icon anymore: the unread badge is composed onto the vanilla DeepSeek Harness whale (`resources/icon.png`) and applied in place to DSH's existing Electron tray icon via `Shell_NotifyIcon(NIM_MODIFY)`; the original icon and tooltip are restored at zero and on unload, and the badge is re-asserted periodically while unread.
- Smaller, cleaner badge: a 17 px red circle with white ring and soft shadow in the lower-right corner of the whale; `icon.png` is used for composition because GDI+ corrupts the PNG-compressed `tray.ico` frames.
- The taskbar overlay uses the same compact badge style on a transparent canvas; the tooltip prefix reads `DeepSeek Harness — …`.

### 0.2.0 — Windows notifications and unread tray badge

- Native WinRT toast notifications with localized event copy and the Session title; clicking a toast activates the registered DeepSeek Harness app.
- Unread-chat badge: Sessions with an unread completion/failure or a pending question/approval (`completionUnread || pendingInteraction`), shown as `1`…`99+` with a localized tooltip and an automatic return to 0 when everything is read/resolved.
- Host bridge `POST /dsh-sound-notifications/notify`: required owner authentication, owner-principal check, same-origin/JSON/16 KB admission, strict payload validation, persistent PowerShell helper with lazy restart, clean exit on stdin close and fail-safe `native: false`.
- Client reporter with debounced/coalesced unread counts and event toasts; native failures are swallowed so sounds and settings keep working. Badge count is independent of mute; toasts follow `master` and `<event>On`.

### 0.1.0 — DSH 0.4 port and fixes

- Ported to DSH 0.4.0-rc.1 (`engines.dsh: ^0.4.0-rc.1`, `configForms` entry id `notifications`, `sessions.list`, `uiSession.pendingInteractions`, optional `uiSession:sessionStatus` and `ctx.jobs`, `@deepseek-ai/schemastery ~3.21.0`).
- Background jobs from `ctx.jobs.watchRows`: completed→sparkle, killed→sparkle, failed or non-zero exit→alert.
- Turn errors: error visible before the running bit flips is no longer swallowed; repeated same-message failures are recognized via Host `completionFailed`; status source is optional.
- Subagents: per-parent baselining/cleanup — completion while the parent is hidden is not replayed on return; no unbounded state.
- Optimistic card rendered from the Host snapshot with per-field drafts, rollback and inline error on refused/failed writes; no-op writes skipped and duplicate commits coalesced.
- Audio unlocks on the first user gesture, catches unsupported/rejected contexts, releases the node graph on `ended`, closes the AudioContext on unload, ignores unknown sound ids safely.
- Localization (zh/en/ru), localized ARIA labels, disabled controls when the master switch is off, types emitted after tsdown, tests wired into `npm test`, `package-lock.json` committed.

### Earlier releases

- **0.0.5** — fixed activation on DSH 0.1.7-rc.2 by making `@deepseek-ai/schemastery` a direct dependency.
- **0.0.4** — ported to the DSH 0.1.7 settings model (`configForms`, volatile Config); deprecated in favour of 0.0.5.
- **0.0.3** — DSH 1.0.0 plugin API port, renamed package to `dsh-sound-notifications`.
- **0.0.1** — initial release.

## Credits and license

Based on [AlonDan/dsh-notifications](https://github.com/AlonDan/dsh-notifications) v0.0.5. MIT licensed — see [LICENSE](LICENSE).

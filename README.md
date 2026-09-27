# DSH Notifications

A [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) plugin that plays short sounds when the agent needs your attention or finishes work: questions, approval requests, turn completion, background jobs, subagents, and errors.

> **0.0.4 users:** 0.0.4 can fail to activate on DSH 0.1.7-rc.2 (a `failed to import` warning at startup): its helper library `@deepseek-ai/schemastery` was only a peer/dev dependency, so it was not installed with the plugin, and an older local copy of that library can break the import. **Update to 0.0.5:** `dsh plugin --profile <name> update dsh-sound-notifications`

![The Sound notifications card](./assets/screenshot.png)

## Features

- Six notification events, each with its own on/off toggle and sound picker
- 20 built-in sounds, synthesized in-browser with WebAudio (no audio files)
- Master enable switch and master volume slider
- Per-row test button to preview any sound
- Auto-save: changes apply immediately and persist across page reloads
- Sounds keep playing while the settings UI is closed (the engine runs at plugin level)

## Where it lives

Plugins page in the main frame: open **Plugins**, click the **sound-notifications** row, and the configuration card appears on the page (always expanded).

## Events and defaults

| Event | Meaning | Default sound | Enabled by default |
|---|---|---|---|
| Question asked | The agent asks a question that blocks the session (including plan review) | chime | yes |
| Approval requested | A tool call is waiting for your approval | pulse | yes |
| Task complete | The current turn finished successfully | complete | yes |
| Background job finished | A background job completed or was stopped | sparkle | yes |
| Subagent finished | A subagent of the current session stopped running | soft-ping | no |
| Error or failure | The turn ended with an error, or a job failed | alert | yes |

## Requirements

- DeepSeek Harness with the web client (a profile that includes the Plugins settings area)
- Tested against DSH 0.1.7. Relaxed peer dependencies let it install across DSH versions; at runtime it uses the `configForms` settings service.

## Installation

The package ships prebuilt; no build step is needed to install it.

```bash
# From a packed tarball (recommended for end users):
dsh plugin --profile web add ./dsh-sound-notifications-0.0.5.tgz

# From a checkout of this repository (run inside the repository folder):
dsh plugin --profile web add .
```

Replace `web` with your profile name if you use a different one. After adding or removing a plugin, restart DSH so the new plugin set takes effect.

## Updating

```bash
dsh plugin --profile <name> update dsh-sound-notifications
```

## Removal

```bash
dsh plugin --profile <name> remove dsh-sound-notifications
```

## Notes and limitations (v1)

- Events are tracked for the **current session** only (its jobs and subagents).
- Browsers block audio until the first user interaction on the page; until then, sounds are silent (this is not an error).
- All sounds are synthesized locally with WebAudio; no network access or files are required.

## Development

```bash
pnpm install
pnpm build        # tsc + tsdown -> lib/
pnpm typecheck
```

The package has two halves: the Host half (`src/index.ts`) exports a `Config` schemastery schema (14 fields, all `.volatile()`) and an empty `apply`, so DSH auto-serves the settings form for the `notifications` entry id (no `settings.installSection`); the browser half (`src/client/`) renders the card through the `configForms` service and runs the session observation loop. The client bundle is emitted in DSH's lazy-CJS module format (see `tsdown.config.ts`).

## Changelog

### 0.0.5
- **Fixed a startup activation failure on DSH 0.1.7-rc.2.** The plugin warned `failed to import` because `@deepseek-ai/schemastery` was declared only as a peer/dev dependency, so it was never installed together with the plugin; when an older local copy of that library (without the `volatile()` API) was present, the host entry failed to load. `@deepseek-ai/schemastery ~3.18.4` is now a direct production dependency, so it always ships with the plugin.
- Dropped the stale committed `pnpm-lock.yaml` and added a local `.npmrc` (`auto-install-peers=false`) so a fresh `pnpm install` in a checkout stays minimal and reliable.

### 0.0.4
- Superseded by 0.0.5 for the activation failure on DSH 0.1.7-rc.2 (see the note above and the 0.0.5 changelog entry).
- Ported to the DSH 0.1.7 settings model: the host exports a `Config` schemastery schema (all fields `.volatile()`) with an empty `apply`, replacing the removed `settings.installSection`; the client reads the form through `configForms` (renamed from `settingsScope`) using the `ConfigForm` type.
- Settings namespace aligned to the `notifications` cordis entry id.
- Defensive `jobsBySession` reads keep the session and job observation working across host builds.
- Relaxed peer dependencies so the plugin installs across DSH versions.
- Smoothed the master volume slider: it tracks the pointer while dragging and commits once on release, so it no longer feels laggy or keeps drifting after you let go.
- The whole settings card now responds in real time: every control updates instantly (optimistic local state) while the settings save runs in the background.

## License

[MIT](./LICENSE)

/**
 * dsh-notifications — Host half.
 * Publishes the `notifications` settings schema. DSH (0.1.7+ and the current
 * 0.4 line) serves the settings form automatically from the volatile fields,
 * so no registration is needed for the form. On a Windows Host the same half
 * also mounts the native desktop bridge: an owner-only same-origin route that
 * drives the tray icon (unread badge) and Windows toast notifications through
 * `native/windows-notifier.ps1`. On other platforms `apply` stays inert.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import z from '@deepseek-ai/schemastery'
import { SOUND_IDS } from './sound-ids'
import type { NotificationSettings } from './settings-types'
import { WindowsDesktopBridge } from './host/desktop'

export { DESKTOP_NOTIFY_PATH, WindowsDesktopBridge, normalizeUnread, parseDesktopPayload, sanitizeText } from './host/desktop'

/** The composition entry id (cordis.patch.yml) DSH serves this form under. */
export const NOTIFICATIONS_NS = 'notifications'

/** The 15 scalar fields the browser card reads and writes (shared with the client half). */
export type { NotificationSettings }

export const Config: z<any> = z.object({
  master: z.boolean().default(true).volatile(),
  volume: z.number().step(1).min(0).max(100).default(100).volatile(),
  countSubagents: z.boolean().default(false).volatile(),
  questionOn: z.boolean().default(true).volatile(),
  questionSound: z.union(SOUND_IDS).default('chime').volatile(),
  approvalOn: z.boolean().default(true).volatile(),
  approvalSound: z.union(SOUND_IDS).default('pulse').volatile(),
  taskOn: z.boolean().default(true).volatile(),
  taskSound: z.union(SOUND_IDS).default('complete').volatile(),
  jobOn: z.boolean().default(true).volatile(),
  jobSound: z.union(SOUND_IDS).default('sparkle').volatile(),
  subagentOn: z.boolean().default(false).volatile(),
  subagentSound: z.union(SOUND_IDS).default('soft-ping').volatile(),
  errorOn: z.boolean().default(true).volatile(),
  errorSound: z.union(SOUND_IDS).default('alert').volatile(),
})

/**
 * The settings form is served automatically from the Config schema above
 * (DSH's settings projection derives it from the volatile fields). The Host
 * hook mounts the optional Windows tray/toast bridge when the profile carries
 * a web server; elsewhere it does nothing.
 */
export function apply(ctx: Context, _config: NotificationSettings): void {
  if (process.platform !== 'win32') return
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const bridge = new WindowsDesktopBridge(webCtx.webServer)
      bridge.start()
      return () => bridge.dispose()
    }, 'dsh-notifications: Windows tray notifications')
  })
}

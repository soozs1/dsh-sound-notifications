/**
 * dsh-notifications — Host half.
 * Publishes the `notifications` settings schema. DSH (0.1.7+) serves the
 * settings form automatically from the volatile fields, so no registration is
 * needed here; the card and the continuous observation loop live in the
 * browser half.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { SOUND_IDS } from './sound-ids'
import type { NotificationSettings } from './settings-types'

/** The composition entry id (cordis.patch.yml) DSH serves this form under. */
export const NOTIFICATIONS_NS = 'notifications'

/** The 14 scalar fields the browser tab reads and writes (shared with the client half). */
export type { NotificationSettings }

export const Config: z<any> = z.object({
  master: z.boolean().default(true).volatile(),
  volume: z.number().step(1).min(0).max(100).default(100).volatile(),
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
 * The settings form is served automatically from the Config schema above (DSH
 * 0.1.7+ SettingsForms.describe derives it from the volatile fields), so this
 * composition hook is intentionally inert.
 */
export function apply(_ctx: Context, _config: NotificationSettings): void {
  // Intentionally inert: the form is derived from Config (volatile fields).
}

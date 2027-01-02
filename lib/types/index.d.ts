/**
 * dsh-notifications — Host half.
 * Publishes the `notifications` settings schema. DSH (0.1.7+ and the current
 * 0.4 line) serves the settings form automatically from the volatile fields,
 * so no registration is needed for the form. On a Windows Host the same half
 * also mounts the native desktop bridge: an owner-only same-origin route that
 * drives the tray icon (unread badge) and Windows toast notifications through
 * `native/windows-notifier.ps1`. On other platforms `apply` stays inert.
 */
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import type { NotificationSettings } from './settings-types';
export { DESKTOP_NOTIFY_PATH, WindowsDesktopBridge, normalizeUnread, parseDesktopPayload, sanitizeText } from './host/desktop';
/** The composition entry id (cordis.patch.yml) DSH serves this form under. */
export declare const NOTIFICATIONS_NS = "notifications";
/** The 15 scalar fields the browser card reads and writes (shared with the client half). */
export type { NotificationSettings };
export declare const Config: z<any>;
/**
 * The settings form is served automatically from the Config schema above
 * (DSH's settings projection derives it from the volatile fields). The Host
 * hook mounts the optional Windows tray/toast bridge when the profile carries
 * a web server; elsewhere it does nothing.
 */
export declare function apply(ctx: Context, _config: NotificationSettings): void;
//# sourceMappingURL=index.d.ts.map
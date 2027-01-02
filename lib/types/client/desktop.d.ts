/**
 * Client-side reporter for the Host's native Windows integration.
 * Posts tiny same-origin JSON updates to the Host route; failures are silent
 * (the Host may not be Windows, or an older Host build may not have the route).
 * The reporter also formats localized toast copy and the tray tooltip.
 */
import type { NotificationEvent } from './controller';
/** Native-integration face used by the client entry and tests. */
export interface DesktopReporter {
    /** Show a Windows toast for one notification event (subject to caller's gating). */
    notify(event: NotificationEvent, sessionTitle?: string): void;
    /** Publish the unread-chat count for the tray badge/tooltip. */
    setUnread(count: number): void;
    /** Cancel pending work and stop posting. */
    dispose(): void;
}
/**
 * Create the reporter. When there is no browser origin/fetch (unit tests,
 * SSR, non-browser hosts), every method is a no-op.
 */
export declare function createDesktopReporter(getActiveLocale: () => string): DesktopReporter;
//# sourceMappingURL=desktop.d.ts.map
/**
 * Host bridge for native Windows notifications and the unread tray badge.
 *
 * The browser half posts small JSON payloads to `POST DESKTOP_NOTIFY_PATH`
 * (same-origin, authenticated owner only). The bridge validates the payload
 * and forwards one line per update to the persistent PowerShell/WinForms
 * helper in `native/windows-notifier.ps1`, which owns the notification-area
 * icon (drawn with the unread count) and shows Windows toast notifications.
 *
 * Nothing here runs on non-Windows hosts, and a missing/failed helper never
 * breaks the plugin: the HTTP route still answers and the caller ignores it.
 */
import { spawn } from 'node:child_process';
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver';
/** Exact same-origin route the browser half posts desktop events to. */
export declare const DESKTOP_NOTIFY_PATH = "/dsh-sound-notifications/notify";
/** Minimal web-server face the bridge needs (the real `ctx.webServer`). */
export interface DesktopWebServer {
    register(route: WebRoute): () => void;
}
/** One update payload accepted by the bridge (after validation). */
export type DesktopPayload = {
    kind: 'count';
    unread: number;
    tooltip: string;
} | {
    kind: 'toast';
    title: string;
    body: string;
};
/** Options used by tests and the Host entry; production omits them. */
export interface DesktopBridgeOptions {
    platform?: NodeJS.Platform;
    spawnImpl?: typeof spawn;
    helperPath?: string;
    powershellPath?: string;
    logger?: {
        warn?: (...args: unknown[]) => void;
    };
}
/** Remove control characters and separators, collapse whitespace, bound length. */
export declare function sanitizeText(value: unknown, max: number, stripPipe?: boolean): string;
/** Normalize an unread value to an integer in [0, 9999]. */
export declare function normalizeUnread(value: unknown): number;
/** Parse and validate a decoded JSON request body. */
export declare function parseDesktopPayload(input: unknown): DesktopPayload | undefined;
/** Owns the route registration and the persistent Windows tray helper. */
export declare class WindowsDesktopBridge {
    private readonly webServer;
    private readonly options;
    private unregister;
    private child;
    private disposed;
    private currentUnread;
    private currentTooltip;
    private stderrTail;
    constructor(webServer: DesktopWebServer, options?: DesktopBridgeOptions);
    /** Register the owner-only route and start the tray helper (Windows only). */
    start(): void;
    /** Remove the route, close the helper's stdin, and stop it if it lingers. */
    dispose(): void;
    /** Whether the helper process is currently alive. */
    get nativeAvailable(): boolean;
    private platform;
    private ensureChild;
    private writeLine;
    /** Update the unread badge/tooltip; starts the helper lazily if it stopped. */
    sendCount(unread: number, tooltip: string): boolean;
    /** Show one Windows toast; starts the helper lazily if it stopped. */
    sendToast(title: string, body: string): boolean;
    /** Dispatch one validated payload to the native helper. */
    dispatch(payload: DesktopPayload): boolean;
    private handleRequest;
    private reply;
}
//# sourceMappingURL=desktop.d.ts.map
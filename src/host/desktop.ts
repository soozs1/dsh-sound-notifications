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
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { WebRoute } from '@deepseek-ai/dsh-host-webserver'

/** Exact same-origin route the browser half posts desktop events to. */
export const DESKTOP_NOTIFY_PATH = '/dsh-sound-notifications/notify'

/** Body limit for one desktop update request. */
const MAX_BODY_BYTES = 16 * 1024
/** Longest accepted toast title / body. */
const MAX_TITLE = 80
const MAX_BODY = 240

/** Minimal web-server face the bridge needs (the real `ctx.webServer`). */
export interface DesktopWebServer {
  register(route: WebRoute): () => void
}

/** One update payload accepted by the bridge (after validation). */
export type DesktopPayload =
  | { kind: 'count'; unread: number; tooltip: string }
  | { kind: 'toast'; title: string; body: string }

/** Options used by tests and the Host entry; production omits them. */
export interface DesktopBridgeOptions {
  platform?: NodeJS.Platform
  spawnImpl?: typeof spawn
  helperPath?: string
  powershellPath?: string
  logger?: { warn?: (...args: unknown[]) => void }
}

/** Remove control characters and separators, collapse whitespace, bound length. */
export function sanitizeText(value: unknown, max: number, stripPipe = false): string {
  if (typeof value !== 'string') return ''
  let out = value.replace(/[\u0000-\u001f\u007f]+/g, ' ')
  if (stripPipe) out = out.replace(/\|/g, '/')
  out = out.replace(/\s+/g, ' ').trim()
  if (out.length > max) out = out.slice(0, max)
  return out
}

/** Normalize an unread value to an integer in [0, 9999]. */
export function normalizeUnread(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return 0
  return Math.max(0, Math.min(9999, Math.floor(parsed)))
}

/** Parse and validate a decoded JSON request body. */
export function parseDesktopPayload(input: unknown): DesktopPayload | undefined {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return undefined
  const record = input as Record<string, unknown>
  if (record.kind === 'count') {
    const unread = normalizeUnread(record.unread)
    const tooltip = sanitizeText(record.tooltip, 60, true) || (unread > 0 ? `DeepSeek Harness - ${unread} unread` : 'DeepSeek Harness')
    return { kind: 'count', unread, tooltip }
  }
  if (record.kind === 'toast') {
    const title = sanitizeText(record.title, MAX_TITLE, true)
    if (title === '') return undefined
    const body = sanitizeText(record.body, MAX_BODY)
    return { kind: 'toast', title, body }
  }
  return undefined
}

function defaultHelperPath(): string {
  return fileURLToPath(new URL('../native/windows-notifier.ps1', import.meta.url))
}

function defaultPowershellPath(): string {
  const root = process.env.SystemRoot
  if (root) {
    const candidate = path.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    if (existsSync(candidate)) return candidate
  }
  return 'powershell.exe'
}

/** Owns the route registration and the persistent Windows tray helper. */
export class WindowsDesktopBridge {
  private unregister: (() => void) | undefined
  private child: ChildProcessWithoutNullStreams | undefined
  private disposed = false
  private currentUnread = 0
  private currentTooltip = 'DeepSeek Harness'
  private stderrTail = ''

  constructor(
    private readonly webServer: DesktopWebServer,
    private readonly options: DesktopBridgeOptions = {},
  ) {}

  /** Register the owner-only route and start the tray helper (Windows only). */
  start(): void {
    if (this.disposed) return
    this.unregister = this.webServer.register({
      kind: 'exact',
      path: DESKTOP_NOTIFY_PATH,
      auth: 'required',
      handler: (req, res, peer) => this.handleRequest(req, res, peer),
    })
    if (this.platform() === 'win32') {
      this.ensureChild()
      this.writeLine(`COUNT|${this.currentUnread}|${this.currentTooltip}`)
    }
  }

  /** Remove the route, close the helper's stdin, and stop it if it lingers. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    try { this.unregister?.() } catch { /* already removed */ }
    this.unregister = undefined
    const child = this.child
    this.child = undefined
    if (child !== undefined) {
      try { child.stdin.end() } catch { /* stream already closed */ }
      const timer = setTimeout(() => {
        try { child.kill() } catch { /* already gone */ }
      }, 500)
      timer.unref?.()
      child.once('exit', () => clearTimeout(timer))
    }
  }

  /** Whether the helper process is currently alive. */
  get nativeAvailable(): boolean {
    return this.child !== undefined
  }

  private platform(): NodeJS.Platform {
    return this.options.platform ?? process.platform
  }

  private ensureChild(): void {
    if (this.disposed || this.child !== undefined || this.platform() !== 'win32') return
    const spawnImpl = this.options.spawnImpl ?? spawn
    const powershell = this.options.powershellPath ?? defaultPowershellPath()
    const helper = this.options.helperPath ?? defaultHelperPath()
    const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', helper]
    try {
      // The vanilla DSH Desktop tray icon is resources/tray.ico beside the
      // Electron executable; the helper composes the unread badge onto it.
      const trayIcon = path.join(path.dirname(process.execPath), 'resources', 'tray.ico')
      const env = existsSync(trayIcon)
        ? { ...process.env, DSH_NOTIFICATIONS_TRAY_ICON: trayIcon }
        : process.env
      const child = spawnImpl(powershell, args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true, env }) as unknown as ChildProcessWithoutNullStreams
      this.child = child
      this.stderrTail = ''
      child.stdin.on('error', () => { /* EPIPE after helper exit; handled by close/exit */ })
      child.stderr?.on('data', (chunk: Buffer | string) => {
        this.stderrTail = (this.stderrTail + String(chunk)).slice(-1000)
      })
      child.on('error', () => {
        if (this.child === child) this.child = undefined
      })
      child.on('exit', (code) => {
        if (this.child !== child) return
        this.child = undefined
        if (!this.disposed && code !== null && code !== 0) {
          this.options.logger?.warn?.('dsh-sound-notifications: tray helper exited', code, this.stderrTail.slice(-300))
        }
      })
    } catch (error) {
      this.child = undefined
      this.options.logger?.warn?.('dsh-sound-notifications: could not start tray helper', String(error))
    }
  }

  private writeLine(line: string): boolean {
    const child = this.child
    if (child === undefined || child.stdin.destroyed) return false
    try {
      child.stdin.write(`${line}\n`, 'utf8')
      return true
    } catch {
      return false
    }
  }

  /** Update the unread badge/tooltip; starts the helper lazily if it stopped. */
  sendCount(unread: number, tooltip: string): boolean {
    if (this.disposed || this.platform() !== 'win32') return false
    this.currentUnread = normalizeUnread(unread)
    this.currentTooltip = sanitizeText(tooltip, 60, true) || 'DeepSeek Harness'
    this.ensureChild()
    return this.writeLine(`COUNT|${this.currentUnread}|${this.currentTooltip}`)
  }

  /** Show one Windows toast; starts the helper lazily if it stopped. */
  sendToast(title: string, body: string): boolean {
    if (this.disposed || this.platform() !== 'win32') return false
    const cleanTitle = sanitizeText(title, MAX_TITLE, true)
    if (cleanTitle === '') return false
    const cleanBody = sanitizeText(body, MAX_BODY)
    this.ensureChild()
    return this.writeLine(`TOAST|${cleanTitle}|${cleanBody}`)
  }

  /** Dispatch one validated payload to the native helper. */
  dispatch(payload: DesktopPayload): boolean {
    return payload.kind === 'count'
      ? this.sendCount(payload.unread, payload.tooltip)
      : this.sendToast(payload.title, payload.body)
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse, peer?: { principal?: { kind?: string } }): Promise<void> {
    if (peer?.principal?.kind !== 'owner') {
      this.reply(res, 403, { ok: false, error: 'owner-required' })
      return
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      this.reply(res, 405, { ok: false, error: 'method-not-allowed' })
      return
    }
    const origin = req.headers.origin
    if (typeof origin === 'string' && origin !== 'null') {
      let originHost: string | undefined
      try { originHost = new URL(origin).host } catch { originHost = undefined }
      if (originHost === undefined || originHost !== req.headers.host) {
        this.reply(res, 403, { ok: false, error: 'origin-mismatch' })
        return
      }
    }
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
    if (!contentType.startsWith('application/json')) {
      this.reply(res, 415, { ok: false, error: 'json-required' })
      return
    }
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      this.reply(res, 413, { ok: false, error: 'too-large' })
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    try {
      for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
        size += buffer.length
        if (size > MAX_BODY_BYTES) {
          this.reply(res, 413, { ok: false, error: 'too-large' })
          return
        }
        chunks.push(buffer)
      }
    } catch {
      this.reply(res, 400, { ok: false, error: 'unreadable-body' })
      return
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      this.reply(res, 400, { ok: false, error: 'invalid-json' })
      return
    }
    const payload = parseDesktopPayload(parsed)
    if (payload === undefined) {
      this.reply(res, 400, { ok: false, error: 'invalid-payload' })
      return
    }
    const delivered = this.dispatch(payload)
    this.reply(res, 200, { ok: true, native: delivered })
  }

  private reply(res: ServerResponse, status: number, body: unknown): void {
    if (res.writableEnded) return
    const text = JSON.stringify(body)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': String(Buffer.byteLength(text)),
    })
    res.end(text)
  }
}

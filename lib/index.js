import z from "@deepseek-ai/schemastery";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// src/sound-ids.ts
/** The 20 notification sound ids (canonical order, shared by Host schema and client). */
const SOUND_IDS = [
	"soft-ping",
	"blip",
	"tick",
	"pulse",
	"bubble-pop",
	"double-pop",
	"plop",
	"bloop",
	"wobble",
	"chime",
	"bell",
	"crystal",
	"music-box",
	"wind-chime",
	"rise",
	"complete",
	"climb",
	"sparkle",
	"alert",
	"knock"
];
// src/host/desktop.ts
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
/** Exact same-origin route the browser half posts desktop events to. */
const DESKTOP_NOTIFY_PATH = "/dsh-sound-notifications/notify";
/** Body limit for one desktop update request. */
const MAX_BODY_BYTES = 16384;
/** Longest accepted toast title / body. */
const MAX_TITLE = 80;
const MAX_BODY = 240;
/** Remove control characters and separators, collapse whitespace, bound length. */
function sanitizeText(value, max, stripPipe = false) {
	if (typeof value !== "string") return "";
	let out = value.replace(/[\u0000-\u001f\u007f]+/g, " ");
	if (stripPipe) out = out.replace(/\|/g, "/");
	out = out.replace(/\s+/g, " ").trim();
	if (out.length > max) out = out.slice(0, max);
	return out;
}
/** Normalize an unread value to an integer in [0, 9999]. */
function normalizeUnread(value) {
	const parsed = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(parsed)) return 0;
	return Math.max(0, Math.min(9999, Math.floor(parsed)));
}
/** Parse and validate a decoded JSON request body. */
function parseDesktopPayload(input) {
	if (input === null || typeof input !== "object" || Array.isArray(input)) return void 0;
	const record = input;
	if (record.kind === "count") {
		const unread = normalizeUnread(record.unread);
		return {
			kind: "count",
			unread,
			tooltip: sanitizeText(record.tooltip, 60, true) || (unread > 0 ? `DeepSeek Harness - ${unread} unread` : "DeepSeek Harness")
		};
	}
	if (record.kind === "toast") {
		const title = sanitizeText(record.title, MAX_TITLE, true);
		if (title === "") return void 0;
		return {
			kind: "toast",
			title,
			body: sanitizeText(record.body, MAX_BODY)
		};
	}
}
function defaultHelperPath() {
	return fileURLToPath(new URL("../native/windows-notifier.ps1", import.meta.url));
}
function defaultPowershellPath() {
	const root = process.env.SystemRoot;
	if (root) {
		const candidate = path.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
		if (existsSync(candidate)) return candidate;
	}
	return "powershell.exe";
}
/** Owns the route registration and the persistent Windows tray helper. */
var WindowsDesktopBridge = class {
	webServer;
	options;
	unregister;
	child;
	disposed = false;
	currentUnread = 0;
	currentTooltip = "DeepSeek Harness";
	stderrTail = "";
	constructor(webServer, options = {}) {
		this.webServer = webServer;
		this.options = options;
	}
	/** Register the owner-only route and start the tray helper (Windows only). */
	start() {
		if (this.disposed) return;
		this.unregister = this.webServer.register({
			kind: "exact",
			path: DESKTOP_NOTIFY_PATH,
			auth: "required",
			handler: (req, res, peer) => this.handleRequest(req, res, peer)
		});
		if (this.platform() === "win32") {
			this.ensureChild();
			this.writeLine(`COUNT|${this.currentUnread}|${this.currentTooltip}`);
		}
	}
	/** Remove the route, close the helper's stdin, and stop it if it lingers. */
	dispose() {
		if (this.disposed) return;
		this.disposed = true;
		try {
			this.unregister?.();
		} catch {}
		this.unregister = void 0;
		const child = this.child;
		this.child = void 0;
		if (child !== void 0) {
			try {
				child.stdin.end();
			} catch {}
			const timer = setTimeout(() => {
				try {
					child.kill();
				} catch {}
			}, 500);
			timer.unref?.();
			child.once("exit", () => clearTimeout(timer));
		}
	}
	/** Whether the helper process is currently alive. */
	get nativeAvailable() {
		return this.child !== void 0;
	}
	platform() {
		return this.options.platform ?? process.platform;
	}
	ensureChild() {
		if (this.disposed || this.child !== void 0 || this.platform() !== "win32") return;
		const spawnImpl = this.options.spawnImpl ?? spawn;
		const powershell = this.options.powershellPath ?? defaultPowershellPath();
		const args = [
			"-NoLogo",
			"-NoProfile",
			"-NonInteractive",
			"-STA",
			"-ExecutionPolicy",
			"Bypass",
			"-File",
			this.options.helperPath ?? defaultHelperPath()
		];
		try {
			const trayIcon = path.join(path.dirname(process.execPath), "resources", "tray.ico");
			const child = spawnImpl(powershell, args, {
				stdio: [
					"pipe",
					"ignore",
					"pipe"
				],
				windowsHide: true,
				env: existsSync(trayIcon) ? {
					...process.env,
					DSH_NOTIFICATIONS_TRAY_ICON: trayIcon
				} : process.env
			});
			this.child = child;
			this.stderrTail = "";
			child.stdin.on("error", () => {});
			child.stderr?.on("data", (chunk) => {
				this.stderrTail = (this.stderrTail + String(chunk)).slice(-1e3);
			});
			child.on("error", () => {
				if (this.child === child) this.child = void 0;
			});
			child.on("exit", (code) => {
				if (this.child !== child) return;
				this.child = void 0;
				if (!this.disposed && code !== null && code !== 0) this.options.logger?.warn?.("dsh-sound-notifications: tray helper exited", code, this.stderrTail.slice(-300));
			});
		} catch (error) {
			this.child = void 0;
			this.options.logger?.warn?.("dsh-sound-notifications: could not start tray helper", String(error));
		}
	}
	writeLine(line) {
		const child = this.child;
		if (child === void 0 || child.stdin.destroyed) return false;
		try {
			child.stdin.write(`${line}\n`, "utf8");
			return true;
		} catch {
			return false;
		}
	}
	/** Update the unread badge/tooltip; starts the helper lazily if it stopped. */
	sendCount(unread, tooltip) {
		if (this.disposed || this.platform() !== "win32") return false;
		this.currentUnread = normalizeUnread(unread);
		this.currentTooltip = sanitizeText(tooltip, 60, true) || "DeepSeek Harness";
		this.ensureChild();
		return this.writeLine(`COUNT|${this.currentUnread}|${this.currentTooltip}`);
	}
	/** Show one Windows toast; starts the helper lazily if it stopped. */
	sendToast(title, body) {
		if (this.disposed || this.platform() !== "win32") return false;
		const cleanTitle = sanitizeText(title, MAX_TITLE, true);
		if (cleanTitle === "") return false;
		const cleanBody = sanitizeText(body, MAX_BODY);
		this.ensureChild();
		return this.writeLine(`TOAST|${cleanTitle}|${cleanBody}`);
	}
	/** Dispatch one validated payload to the native helper. */
	dispatch(payload) {
		return payload.kind === "count" ? this.sendCount(payload.unread, payload.tooltip) : this.sendToast(payload.title, payload.body);
	}
	async handleRequest(req, res, peer) {
		if (peer?.principal?.kind !== "owner") {
			this.reply(res, 403, {
				ok: false,
				error: "owner-required"
			});
			return;
		}
		if (req.method !== "POST") {
			res.setHeader("Allow", "POST");
			this.reply(res, 405, {
				ok: false,
				error: "method-not-allowed"
			});
			return;
		}
		const origin = req.headers.origin;
		if (typeof origin === "string" && origin !== "null") {
			let originHost;
			try {
				originHost = new URL(origin).host;
			} catch {
				originHost = void 0;
			}
			if (originHost === void 0 || originHost !== req.headers.host) {
				this.reply(res, 403, {
					ok: false,
					error: "origin-mismatch"
				});
				return;
			}
		}
		if (!String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
			this.reply(res, 415, {
				ok: false,
				error: "json-required"
			});
			return;
		}
		const declared = Number(req.headers["content-length"]);
		if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
			this.reply(res, 413, {
				ok: false,
				error: "too-large"
			});
			return;
		}
		const chunks = [];
		let size = 0;
		try {
			for await (const chunk of req) {
				const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
				size += buffer.length;
				if (size > MAX_BODY_BYTES) {
					this.reply(res, 413, {
						ok: false,
						error: "too-large"
					});
					return;
				}
				chunks.push(buffer);
			}
		} catch {
			this.reply(res, 400, {
				ok: false,
				error: "unreadable-body"
			});
			return;
		}
		let parsed;
		try {
			parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		} catch {
			this.reply(res, 400, {
				ok: false,
				error: "invalid-json"
			});
			return;
		}
		const payload = parseDesktopPayload(parsed);
		if (payload === void 0) {
			this.reply(res, 400, {
				ok: false,
				error: "invalid-payload"
			});
			return;
		}
		const delivered = this.dispatch(payload);
		this.reply(res, 200, {
			ok: true,
			native: delivered
		});
	}
	reply(res, status, body) {
		if (res.writableEnded) return;
		const text = JSON.stringify(body);
		res.writeHead(status, {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store",
			"content-length": String(Buffer.byteLength(text))
		});
		res.end(text);
	}
};
// src/index.ts
/** The composition entry id (cordis.patch.yml) DSH serves this form under. */
const NOTIFICATIONS_NS = "notifications";
const Config = z.object({
	master: z.boolean().default(true).volatile(),
	volume: z.number().step(1).min(0).max(100).default(100).volatile(),
	countSubagents: z.boolean().default(false).volatile(),
	questionOn: z.boolean().default(true).volatile(),
	questionSound: z.union(SOUND_IDS).default("chime").volatile(),
	approvalOn: z.boolean().default(true).volatile(),
	approvalSound: z.union(SOUND_IDS).default("pulse").volatile(),
	taskOn: z.boolean().default(true).volatile(),
	taskSound: z.union(SOUND_IDS).default("complete").volatile(),
	jobOn: z.boolean().default(true).volatile(),
	jobSound: z.union(SOUND_IDS).default("sparkle").volatile(),
	subagentOn: z.boolean().default(false).volatile(),
	subagentSound: z.union(SOUND_IDS).default("soft-ping").volatile(),
	errorOn: z.boolean().default(true).volatile(),
	errorSound: z.union(SOUND_IDS).default("alert").volatile()
});
/**
* The settings form is served automatically from the Config schema above
* (DSH's settings projection derives it from the volatile fields). The Host
* hook mounts the optional Windows tray/toast bridge when the profile carries
* a web server; elsewhere it does nothing.
*/
function apply(ctx, _config) {
	if (process.platform !== "win32") return;
	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => {
			const bridge = new WindowsDesktopBridge(webCtx.webServer);
			bridge.start();
			return () => bridge.dispose();
		}, "dsh-notifications: Windows tray notifications");
	});
}
export { Config, DESKTOP_NOTIFY_PATH, NOTIFICATIONS_NS, WindowsDesktopBridge, apply, normalizeUnread, parseDesktopPayload, sanitizeText };

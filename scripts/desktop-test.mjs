/**
 * Host Windows-desktop bridge tests (no real PowerShell process is spawned):
 * payload validation, owner-only route admission, line protocol to the tray
 * helper, helper restart and disposal. Not part of the published package.
 */
import { EventEmitter } from 'node:events'
import {
  DESKTOP_NOTIFY_PATH,
  WindowsDesktopBridge,
  normalizeUnread,
  parseDesktopPayload,
  sanitizeText,
} from '../lib/index.js'

let failures = 0
let checks = 0
function check(name, cond, detail) {
  checks++
  if (cond) console.log(`ok   - ${name}`)
  else { failures++; console.log(`FAIL - ${name}${detail ? ': ' + detail : ''}`) }
}

// --- Pure payload helpers ------------------------------------------------------
check('sanitizeText strips control chars and pipes, collapses whitespace, bounds length',
  sanitizeText('  A|B\n\tC  ', 20, true) === 'A/B C' && sanitizeText('x'.repeat(50), 10) === 'x'.repeat(10))
check('normalizeUnread clamps to an integer range',
  normalizeUnread('5') === 5 && normalizeUnread(-3) === 0 && normalizeUnread(Number.NaN) === 0
    && normalizeUnread(99999) === 9999 && normalizeUnread(3.9) === 3)
check('parseDesktopPayload validates count and toast shapes',
  parseDesktopPayload({ kind: 'count', unread: 4, tooltip: 't' })?.unread === 4
    && parseDesktopPayload({ kind: 'toast', title: 'A', body: 'B' })?.kind === 'toast'
    && parseDesktopPayload({ kind: 'toast', title: '   ', body: 'B' }) === undefined
    && parseDesktopPayload({ kind: 'nope' }) === undefined
    && parseDesktopPayload(null) === undefined)

function fakeChild() {
  const child = new EventEmitter()
  child.stdin = {
    destroyed: false,
    data: [],
    on() { return this },
    write(chunk) { this.data.push(String(chunk)); return true },
    end() { this.ended = true },
  }
  child.stderr = new EventEmitter()
  child.killed = false
  child.kill = () => { child.killed = true }
  return child
}

function fakeReq({ method = 'POST', body = '', headers = {}, cookie = true } = {}) {
  const req = new EventEmitter()
  req.method = method
  req.headers = {
    'content-type': 'application/json',
    host: '127.0.0.1:14220',
    origin: 'http://127.0.0.1:14220',
    ...headers,
  }
  req[Symbol.asyncIterator] = async function* () {
    if (body !== '') yield Buffer.from(body)
  }
  return req
}

function fakeRes() {
  return {
    status: null,
    headers: {},
    body: '',
    writableEnded: false,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    writeHead(status, headers) { this.status = status; for (const [k, v] of Object.entries(headers ?? {})) this.headers[k.toLowerCase()] = v; return this },
    end(chunk) { this.writableEnded = true; if (chunk !== undefined) this.body += String(chunk); return this },
  }
}

// --- Bridge with fakes ----------------------------------------------------------
const registered = []
let unregistered = false
const webServer = {
  register(route) {
    registered.push(route)
    return () => { unregistered = true }
  },
}
const child = fakeChild()
const spawnCalls = []
const warnings = []
const bridge = new WindowsDesktopBridge(webServer, {
  platform: 'win32',
  spawnImpl: (...args) => { spawnCalls.push(args); return child },
  helperPath: 'fake-helper.ps1',
  powershellPath: 'powershell.exe',
  logger: { warn: (...args) => warnings.push(args.map(String).join(' ')) },
})
bridge.start()
check('bridge registers the exact same-origin route with required auth',
  registered.length === 1 && registered[0].kind === 'exact' && registered[0].path === DESKTOP_NOTIFY_PATH && registered[0].auth === 'required',
  JSON.stringify(registered.map(r => ({ kind: r.kind, path: r.path, auth: r.auth }))))
check('bridge spawns the PowerShell helper hidden with an STA stdin protocol',
  spawnCalls.length === 1 && spawnCalls[0][0] === 'powershell.exe'
    && spawnCalls[0][1].includes('-STA') && spawnCalls[0][1].includes('fake-helper.ps1')
    && spawnCalls[0][2].windowsHide === true, JSON.stringify(spawnCalls[0]))
check('bridge sends initial COUNT 0 with default tooltip', child.stdin.data[0] === 'COUNT|0|DeepSeek Harness\n', JSON.stringify(child.stdin.data))

async function call(body, opts = {}) {
  const req = fakeReq({ body: typeof body === 'string' ? body : JSON.stringify(body), ...opts })
  const res = fakeRes()
  const peer = opts.owner === false ? { principal: { kind: 'viewer' } } : { principal: { kind: 'owner' } }
  await registered[0].handler(req, res, peer)
  let parsed
  try { parsed = JSON.parse(res.body) } catch { parsed = undefined }
  return { status: res.status, json: parsed, res }
}

let before = child.stdin.data.length
let result = await call({ kind: 'toast', title: 'A', body: 'B' }, { owner: false })
check('non-owner peer is refused (403), no helper line written', result.status === 403 && child.stdin.data.length === before, JSON.stringify(result))

result = await call({ kind: 'toast', title: 'A', body: 'B' }, { method: 'GET' })
check('GET is refused (405) with Allow: POST', result.status === 405 && result.res.headers.allow === 'POST', JSON.stringify(result))

result = await call({ kind: 'toast', title: 'A', body: 'B' }, { headers: { 'content-type': 'text/plain' } })
check('non-JSON content type is refused (415)', result.status === 415)
result = await call({ kind: 'toast', title: 'A', body: 'B' }, { headers: { origin: 'http://evil.example' } })
check('cross-origin request is refused (403)', result.status === 403)
result = await call('{bad json')
check('invalid JSON is refused (400)', result.status === 400)
result = await call({ kind: 'toast', title: '', body: 'B' })
check('invalid payload is refused (400)', result.status === 400)
result = await call('x'.repeat(17 * 1024))
check('oversized body is refused (413)', result.status === 413, String(result.status))

result = await call({ kind: 'count', unread: 5, tooltip: 'DSH — непрочитанных чатов: 5' })
const lastCountLine = child.stdin.data.at(-1)
check('count update reaches the helper with UTF-8 tooltip (including Russian)',
  result.status === 200 && result.json?.ok === true && result.json?.native === true
    && lastCountLine === 'COUNT|5|DSH — непрочитанных чатов: 5\n', JSON.stringify(lastCountLine))

result = await call({ kind: 'toast', title: 'DSH · Задача выполнена | чат', body: 'Ход завершён\n — Мой чат' })
const lastToastLine = child.stdin.data.at(-1)
check('toast reaches the helper with sanitized title and body',
  result.status === 200 && lastToastLine === 'TOAST|DSH · Задача выполнена / чат|Ход завершён — Мой чат\n', JSON.stringify(lastToastLine))

// Disposal while the helper is running.
const firstChild = child
bridge.dispose()
check('dispose unregisters the route and closes helper stdin', unregistered === true && firstChild.stdin.ended === true)
await new Promise(r => setTimeout(r, 600))
check('dispose stops a lingering helper after the grace period', firstChild.killed === true)

// Helper crash/restart path with a fresh bridge.
const kids = [fakeChild(), fakeChild()]
let spawnN = 0
const bridge3 = new WindowsDesktopBridge(webServer, {
  platform: 'win32',
  spawnImpl: () => kids[Math.min(spawnN++, 1)],
  helperPath: 'h', powershellPath: 'p',
  logger: { warn: (...args) => warnings.push(args.map(String).join(' ')) },
})
bridge3.start()
kids[0].emit('exit', 1)
check('a failed helper exit is logged without throwing and clears availability',
  bridge3.nativeAvailable === false && warnings.some(w => w.includes('tray helper exited')), JSON.stringify(warnings))
bridge3.sendCount(1, 'DSH — unread: 1')
check('helper restarts lazily after exit and replays the current state',
  spawnN === 2 && kids[1].stdin.data[0] === 'COUNT|1|DSH — unread: 1\n', JSON.stringify(kids[1].stdin.data))
bridge3.dispose()
await new Promise(r => setTimeout(r, 600))

// Non-Windows bridge: route exists (client safe), but no helper is spawned.
const spawnsBefore = spawnCalls.length
const linuxRegistered = []
const linuxBridge = new WindowsDesktopBridge({ register(route) { linuxRegistered.push(route); return () => {} } }, { platform: 'linux', spawnImpl: () => { spawnCalls.push([]); return fakeChild() } })
linuxBridge.start()
const linuxResult = await (async () => {
  const req = fakeReq({ body: JSON.stringify({ kind: 'toast', title: 'A', body: 'B' }) })
  const res = fakeRes()
  await linuxRegistered[0].handler(req, res, { principal: { kind: 'owner' } })
  return { status: res.status, json: JSON.parse(res.body) }
})()
check('non-Windows bridge registers the route, spawns nothing, and reports native:false',
  spawnsBefore === spawnCalls.length && linuxResult.status === 200 && linuxResult.json?.native === false, JSON.stringify(linuxResult))
linuxBridge.dispose()

// Spawn failure is contained.
const failing = new WindowsDesktopBridge(webServer, {
  platform: 'win32',
  spawnImpl: () => { throw new Error('no powershell') },
  helperPath: 'h', powershellPath: 'p',
  logger: { warn: (...args) => warnings.push(args.map(String).join(' ')) },
})
let threwOnStart = false
try { failing.start() } catch { threwOnStart = true }
check('spawn failure is contained and reported, plugin stays alive',
  threwOnStart === false && failing.nativeAvailable === false && warnings.some(w => w.includes('could not start tray helper')), JSON.stringify(warnings))
failing.dispose()

console.log(`checks: ${checks}, failures: ${failures}`)
if (failures > 0) process.exit(1)
console.log('DESKTOP TEST OK')

/**
 * Headless logic test for the client bundle (DSH 0.4 API shape).
 *
 * Materializes the exported factory with a fake Client context:
 *   - `configForms.get('notifications')` → the settings scope
 *   - `sessions.list` → Session catalog (running, subagent rows, retainedBy)
 *   - `uiSession.pendingInteractions` → pending question/approval per Session
 *   - optional `uiSession.sessionStatus` (via ctx.inject) → completionFailed
 *   - optional `jobs` service (via ctx.inject) → background-job rosters
 * and drives synthetic edges through the compiled observation engine.
 * Also checks the card's SSR render, write coalescing/rollback, and the
 * unknown-sound-id hardening. Not part of the published package.
 */
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const req = createRequire(import.meta.url)

// --- WebAudio fakes ---------------------------------------------------------
const REC = { oscStarts: [], gains: [], contexts: [], closeCalls: 0, disconnects: 0 }
class FakeParam {
  constructor(v = 0) { this.value = v }
  setValueAtTime(v) { this.value = v }
  exponentialRampToValueAtTime() {}
}
class FakeOsc {
  constructor() { this.type = 'sine'; this.frequency = new FakeParam(); this.onended = null }
  connect() {}
  start() { REC.oscStarts.push({ freq: this.frequency.value, type: this.type }) }
  stop() {}
  disconnect() { REC.disconnects++ }
}
class FakeGainNode {
  constructor() { this.gain = new FakeParam(); this.gain.value = 0 }
  connect() {}
  disconnect() { REC.disconnects++ }
}
class FakeAudioContext {
  constructor() {
    this.state = 'running'
    this.currentTime = 0
    this.destination = {}
    this.closed = false
    this.gains = []
    REC.contexts.push(this)
  }
  createOscillator() { return new FakeOsc() }
  createGain() { const node = new FakeGainNode(); this.gains.push(node); REC.gains.push(node); return node }
  resume() { return Promise.resolve() }
  close() { this.closed = true; this.closeCalls = (this.closeCalls ?? 0) + 1; this.state = 'closed'; REC.closeCalls++; return Promise.resolve() }
}

globalThis.window = globalThis
window.AudioContext = FakeAudioContext
const windowListeners = new Map()
window.addEventListener = (type, fn) => {
  if (!windowListeners.has(type)) windowListeners.set(type, new Set())
  windowListeners.get(type).add(fn)
}
window.removeEventListener = (type, fn) => { windowListeners.get(type)?.delete(fn) }

// Capture the bundle factory once (module body only registers it).
const registered = {}
window.__ModuleLoader__ = { load: ({ id, factory }) => { registered[id] = factory } }
req(fileURLToPath(new URL('../lib/client.js', import.meta.url)))
const factory = registered['dsh-sound-notifications']
if (typeof factory !== 'function') {
  console.log('FAIL: no factory registered for dsh-sound-notifications')
  process.exit(1)
}
const runtimeRequire = (name) => {
  if (name === 'react' || name === 'react/jsx-runtime') return req(name)
  throw new Error(`unexpected runtime require: ${name}`)
}

// --- Assertion helpers --------------------------------------------------------
let failures = 0
let checks = 0
function check(name, cond, detail) {
  checks++
  if (cond) console.log(`ok   - ${name}`)
  else { failures++; console.log(`FAIL - ${name}${detail ? ': ' + detail : ''}`) }
}
const close = (a, b) => Math.abs(a - b) < 1e-9
const notesSince = (i) => REC.oscStarts.slice(i).map(o => o.freq)
function expectFreqs(name, from, expected) {
  const got = notesSince(from)
  check(name, got.length === expected.length && got.every((f, i) => close(f, expected[i])), `got [${got}] want [${expected}]`)
}
const CHIME = [659.25, 880]
const PULSE = [660, 660]
const COMPLETE = [523.25, 659.25, 784]
const SPARKLE = [1568, 2093, 2637]
const ALERT = [880, 659.25]
const SOFT_PING = [880]

const DEFAULTS = {
  master: true, volume: 100,
  countSubagents: false,
  questionOn: true, questionSound: 'chime',
  approvalOn: true, approvalSound: 'pulse',
  taskOn: true, taskSound: 'complete',
  jobOn: true, jobSound: 'sparkle',
  subagentOn: false, subagentSound: 'soft-ping',
  errorOn: true, errorSound: 'alert',
}
const row = (patch = {}) => ({ running: false, retainedBy: {}, blank: false, updatedAt: 0, ...patch })
const MAIN = { retainedBy: { mainView: 1 } }

/** Build one isolated fake Client context and apply a fresh bundle instance to it. */
function createEnv(options = {}) {
  const withStatus = options.withStatus !== false
  const withJobs = options.withJobs !== false
  // Recording arrays are shared across environments; remember where this one starts.
  const baseContexts = REC.contexts.length
  const baseCloseCalls = REC.closeCalls

  const settings = { ...DEFAULTS }
  const scopeListeners = new Set()
  const notifyScope = () => { for (const cb of [...scopeListeners]) cb() }
  const setCalls = []
  let setImpl = (field, value) => {
    setCalls.push({ field, value })
    settings[field] = value
    snapshot = { ...snapshot, value: { ...settings }, revision: (snapshot.revision ?? 0) + 1 }
    notifyScope()
    return Promise.resolve(true)
  }
  let snapshot = { status: 'ready', value: settings, base: undefined, user: undefined, revision: 1, writable: true }
  const scope = {
    getSnapshot: () => snapshot,
    subscribe: (cb) => { scopeListeners.add(cb); return () => scopeListeners.delete(cb) },
    set: (field, value) => setImpl(field, value),
  }

  let listState = { byId: {}, ids: [], phase: 'ready', projectionsBySession: {} }
  const listListeners = new Set()
  let pendingState = new Map()
  const pendingListeners = new Set()
  const sessionErrors = new Map()
  const bindingsAvailable = new Set(['s1'])

  let statusState = new Map()
  const statusListeners = new Set()
  const statusSource = { getSnapshot: () => statusState, subscribe: (cb) => { statusListeners.add(cb); return () => statusListeners.delete(cb) } }

  const jobRows = {}
  const jobListeners = new Set()
  const watchers = new Map()
  const jobsService = {
    state: {
      getSnapshot: () => ({ rows: { ...jobRows }, observed: {} }),
      subscribe: (cb) => { jobListeners.add(cb); return () => jobListeners.delete(cb) },
    },
    watchRows(sessionId) {
      const key = String(sessionId)
      watchers.set(key, (watchers.get(key) ?? 0) + 1)
      return () => {
        const n = watchers.get(key) ?? 0
        if (n <= 1) { watchers.delete(key); delete jobRows[key] } else { watchers.set(key, n - 1) }
        for (const cb of [...jobListeners]) cb()
      }
    },
  }

  const cleanups = []
  const localeRegs = []
  const injectCalls = []
  let cardSpec = null
  let CardComponent = null
  const runEffect = (fn, label) => {
    const off = fn()
    if (typeof off === 'function') cleanups.push({ label, off })
    return () => { if (typeof off === 'function') off() }
  }
  const baseCtx = {
    configForms: { get: (ns) => { if (ns !== 'notifications') throw new Error('bad ns ' + ns); return scope } },
    sessions: {
      list: { subscribe: (cb) => { listListeners.add(cb); return () => listListeners.delete(cb) }, getSnapshot: () => listState },
      binding: (id) => bindingsAvailable.has(String(id))
        ? { session: { getSnapshot: () => ({ lastAgentError: sessionErrors.get(String(id)) ?? null }) } }
        : undefined,
    },
    uiSession: {
      pendingInteractions: {
        getSnapshot: () => pendingState,
        subscribe: (cb) => { pendingListeners.add(cb); return () => pendingListeners.delete(cb) },
      },
    },
    locale: {
      register: (ns, dicts) => { localeRegs.push({ ns, dicts }); return () => {} },
      getSnapshot: () => ({ active: options.locale ?? 'ru' }),
    },
    slots: {
      inject: (name, gen) => { const it = gen(); it.next(); return () => {} },
      register: (spec, component) => { cardSpec = spec; CardComponent = component; return () => {} },
    },
    effect: (fn, label) => runEffect(fn, label),
    inject: (deps, cb) => {
      injectCalls.push([...deps])
      if (deps.includes('jobs') && withJobs) {
        cb({ ...baseCtx, jobs: jobsService, effect: (fn, label) => runEffect(fn, label) })
      } else if (deps.includes('uiSession:sessionStatus') && withStatus) {
        cb({ ...baseCtx, uiSession: { ...baseCtx.uiSession, sessionStatus: statusSource }, effect: (fn, label) => runEffect(fn, label) })
      }
    },
  }

  const exportsObj = factory(runtimeRequire)
  exportsObj.apply(baseCtx)

  const env = {
    settings, scope, setCalls, watchers, sessionErrors, bindingsAvailable, cleanups, localeRegs, injectCalls,
    get cardSpec() { return cardSpec },
    get CardComponent() { return CardComponent },
    getSnapshot: () => snapshot,
    setList(byIdRaw) {
      const byId = {}
      for (const [id, raw] of Object.entries(byIdRaw)) {
        byId[id] = { id, displayTitle: id, running: false, retainedBy: {}, blank: false, updatedAt: 0, ...raw }
      }
      listState = { byId, ids: Object.keys(byId), phase: 'ready', projectionsBySession: {} }
      for (const cb of [...listListeners]) cb()
    },
    setPending(mapRaw) {
      pendingState = new Map(Object.entries(mapRaw).map(([id, p]) => [id, { sessionId: id, ...p }]))
      for (const cb of [...pendingListeners]) cb()
    },
    setStatus(id, patch) {
      statusState = new Map(statusState)
      statusState.set(id, { running: undefined, pendingInteraction: undefined, completionUnread: false, completionFailed: false, ...patch })
      for (const cb of [...statusListeners]) cb()
    },
    setAgentError(id, value) { sessionErrors.set(String(id), value) },
    setSetting(key, value) {
      settings[key] = value
      snapshot = { ...snapshot, value: { ...settings }, revision: (snapshot.revision ?? 0) + 1 }
      notifyScope()
    },
    setScopeStatus(status) {
      snapshot = { ...snapshot, status, value: status === 'ready' ? settings : undefined }
      notifyScope()
    },
    overrideSet(impl) { setImpl = impl },
    setJobs(sessionId, rows) {
      jobRows[String(sessionId)] = rows.map(r => ({ ...r }))
      for (const cb of [...jobListeners]) cb()
    },
    face() { return cardSpec.inject() },
    masterGain() { return REC.contexts[baseContexts]?.gains?.[0] },
    context() { return REC.contexts[baseContexts] },
    closedCalls() { return REC.closeCalls - baseCloseCalls },
    dispose() { for (let i = cleanups.length - 1; i >= 0; i--) cleanups[i].off() },
  }
  return env
}

// ============================================================================
// A. Apply-level checks (core services only; optional ones attached via inject)
// ============================================================================
const env = createEnv()
check('card registered into plugins.bundle.config', env.cardSpec !== null && env.CardComponent !== null && env.cardSpec?.name === 'plugins.bundle.config')
check('card keyed by the bundle package name', env.cardSpec?.key === 'dsh-sound-notifications')
check('card locale is dsh.notifications', env.cardSpec?.locale === 'dsh.notifications')
const face = env.face()
check('face exposes controller + scope hook', !!face && typeof face.controller.playTest === 'function' && face.hooks.notifications === env.scope)
const dicts = env.localeRegs[0]?.dicts
const enKeys = Object.keys(dicts?.en ?? {}).sort()
check('locale registered for dsh.notifications with balanced en/zh/ru/es dictionaries',
  env.localeRegs.length === 1 && env.localeRegs[0].ns === 'dsh.notifications'
  && enKeys.length >= 20
  && JSON.stringify(enKeys) === JSON.stringify(Object.keys(dicts?.zh ?? {}).sort())
  && JSON.stringify(enKeys) === JSON.stringify(Object.keys(dicts?.ru ?? {}).sort())
  && JSON.stringify(enKeys) === JSON.stringify(Object.keys(dicts?.es ?? {}).sort()))
check('optional sources attached through ctx.inject', env.injectCalls.some(d => d.includes('jobs')) && env.injectCalls.some(d => d.includes('uiSession:sessionStatus')))
check('effect labels cover observation/status/jobs/audio/locale/styles',
  ['dsh-notifications: session observation', 'dsh-notifications: status outcome source', 'dsh-notifications: background jobs', 'dsh-notifications: audio lifecycle', 'dsh-notifications: locale', 'dsh-notifications: styles']
    .every(l => env.cleanups.some(c => c.label === l)), env.cleanups.map(c => c.label).join(' | '))

// ============================================================================
// B. Pending questions / approvals
// ============================================================================
let n = REC.oscStarts.length
env.setList({ s1: row({ running: false, ...MAIN }) }) // prime: s1 enters main
check('prime: no sound', REC.oscStarts.length === n)
env.setPending({ s1: { key: 'q1', kind: 'question' } })
expectFreqs('question edge plays chime', n, CHIME)
n = REC.oscStarts.length
env.setPending({})
check('question resolved: silent', REC.oscStarts.length === n)
env.setPending({ s1: { key: 'q2', kind: 'plan-review' } })
expectFreqs('plan-review uses question sound', n, CHIME)
n = REC.oscStarts.length
env.setPending({ s1: { key: 'a1', kind: 'approval' } })
expectFreqs('approval edge plays pulse', n, PULSE)
n = REC.oscStarts.length
env.setPending({})
check('approval resolved: silent', REC.oscStarts.length === n)
n = REC.oscStarts.length
env.setPending({ s1: { key: 'x1', kind: 'future-kind' } })
expectFreqs('unknown future pending kind uses attention sound', n, CHIME)
env.setPending({})
check('pending key change q→a without gap plays approval', (() => {
  env.setPending({ s1: { key: 'q3', kind: 'question' } })
  const before = REC.oscStarts.length
  env.setPending({ s1: { key: 'a3', kind: 'approval' } })
  const ok = notesSince(before).length === PULSE.length && notesSince(before).every((f, i) => close(f, PULSE[i]))
  env.setPending({})
  return ok
})())

// ============================================================================
// C. Turn completion and error classification
// ============================================================================
n = REC.oscStarts.length
env.setList({ s1: row({ running: true, ...MAIN }) })
check('turn start: silent', REC.oscStarts.length === n)
env.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('normal turn end plays complete', n, COMPLETE)

// C2. Error visible BEFORE the running bit flips (old bug: it was swallowed and 'task' played)
n = REC.oscStarts.length
env.setList({ s1: row({ running: true, ...MAIN }) })
env.setAgentError('s1', 'boom')
env.setList({ s1: row({ running: true, ...MAIN }) }) // any unrelated list update while the error is visible
env.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('error seen before running=false still plays alert', n, ALERT)
check('alert uses square waves', REC.oscStarts.slice(n).every(o => o.type === 'square'))

// C3. Stale error from the previous failed turn must not replay as error on the next good turn.
n = REC.oscStarts.length
env.setAgentError('s1', 'boom') // still the same stale string; completionFailed stays false
env.setStatus('s1', { completionFailed: false })
env.setList({ s1: row({ running: true, ...MAIN }) })
env.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('stale error on next successful turn plays complete', n, COMPLETE)

// C4. Repeated failure with the SAME message is recognised via Host completionFailed.
n = REC.oscStarts.length
env.setStatus('s1', { completionFailed: true })
env.setList({ s1: row({ running: true, ...MAIN }) })
env.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('repeated same-message failure with completionFailed plays alert', n, ALERT)
env.setStatus('s1', { completionFailed: false })
env.setAgentError('s1', null)

// C5. Without the optional status source, a genuinely new error still fires via the watermark.
const envNoStatus = createEnv({ withStatus: false })
envNoStatus.setList({ s1: row({ running: false, ...MAIN }) })
n = REC.oscStarts.length
envNoStatus.setList({ s1: row({ running: true, ...MAIN }) })
envNoStatus.setAgentError('s1', 'new-error')
envNoStatus.setList({ s1: row({ running: true, ...MAIN }) })
envNoStatus.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('without status source, error before running=false plays alert', n, ALERT)
check('without status source, plugin still attaches core observation', envNoStatus.injectCalls.some(d => d.includes('jobs')) && envNoStatus.injectCalls.some(d => d.includes('uiSession:sessionStatus')))
envNoStatus.dispose()

// C6. Without a binding (during teardown) completionFailed is the fallback signal.
const envNoBinding = createEnv()
envNoBinding.setList({ s1: row({ running: false, ...MAIN }) })
envNoBinding.bindingsAvailable.delete('s1')
envNoBinding.setStatus('s1', { completionFailed: true })
n = REC.oscStarts.length
envNoBinding.setList({ s1: row({ running: true, ...MAIN }) })
envNoBinding.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('no binding + completionFailed plays alert', n, ALERT)
envNoBinding.dispose()

// ============================================================================
// D. Subagents
// ============================================================================
env.setSetting('subagentOn', true)
n = REC.oscStarts.length
env.setList({ s1: row({ running: false, ...MAIN }), sa1: row({ origin: 'subagent', parentId: 's1', running: true }) })
check('subagent baseline running: silent', REC.oscStarts.length === n)
env.setList({ s1: row({ running: false, ...MAIN }), sa1: row({ origin: 'subagent', parentId: 's1', running: false }) })
expectFreqs('subagent finish plays soft-ping', n, SOFT_PING)

// D2. Completion while the parent is away must NOT replay on return (old bug).
env.setList({ s1: row({ running: false, ...MAIN }), sa2: row({ origin: 'subagent', parentId: 's1', running: true }) })
n = REC.oscStarts.length
env.setList({ s1: row({ running: false }), sa2: row({ origin: 'subagent', parentId: 's1', running: true }) }) // parent leaves main
env.setList({ s1: row({ running: false }), sa2: row({ origin: 'subagent', parentId: 's1', running: false }) }) // finishes while away
check('subagent finishing while parent away: silent', REC.oscStarts.length === n)
env.setList({ s1: row({ running: false, ...MAIN }), sa2: row({ origin: 'subagent', parentId: 's1', running: false }) }) // parent returns
check('returning to parent does NOT replay old subagent completion', REC.oscStarts.length === n, JSON.stringify(notesSince(n)))

// D3. A subagent that is still running on return finishes later → sound once.
env.setList({ s1: row({ running: false, ...MAIN }), sa3: row({ origin: 'subagent', parentId: 's1', running: true }) })
n = REC.oscStarts.length
env.setList({ s1: row({ running: false }), sa3: row({ origin: 'subagent', parentId: 's1', running: true }) })
env.setList({ s1: row({ running: false, ...MAIN }), sa3: row({ origin: 'subagent', parentId: 's1', running: true }) }) // still running on return
check('still-running subagent on return: no sound', REC.oscStarts.length === n)
env.setList({ s1: row({ running: false, ...MAIN }), sa3: row({ origin: 'subagent', parentId: 's1', running: false }) })
expectFreqs('still-running subagent finishing after return plays soft-ping', n, SOFT_PING)

// D4. Subagent that disappeared while parent was away and a new unrelated subagent appears.
env.setList({ s1: row({ running: false }), sa4: row({ origin: 'subagent', parentId: 's1', running: false }) })
n = REC.oscStarts.length
env.setList({ s1: row({ running: false, ...MAIN }), sa4: row({ origin: 'subagent', parentId: 's1', running: false }) })
check('already-finished subagent on return: silent', REC.oscStarts.length === n)

// D5. subagentOn default off in a fresh env
const envSubOff = createEnv()
envSubOff.setList({ s1: row({ running: false, ...MAIN }), sa1: row({ origin: 'subagent', parentId: 's1', running: true }) })
n = REC.oscStarts.length
envSubOff.setList({ s1: row({ running: false, ...MAIN }), sa1: row({ origin: 'subagent', parentId: 's1', running: false }) })
check('subagent sound is off by default', REC.oscStarts.length === n)
envSubOff.dispose()

// ============================================================================
// E. Background jobs via ctx.jobs
// ============================================================================
check('jobs watcher acquired for main session', env.watchers.get('s1') === 1 && env.watchers.size === 1, JSON.stringify([...env.watchers]))
n = REC.oscStarts.length
env.setJobs('s1', [{ id: 'j1', status: 'running' }])
check('job roster baseline: silent', REC.oscStarts.length === n)
env.setJobs('s1', [{ id: 'j1', status: 'completed', exitCode: 0 }])
expectFreqs('job completed plays sparkle', n, SPARKLE)

n = REC.oscStarts.length
env.setJobs('s1', [{ id: 'j1', status: 'completed', exitCode: 0 }, { id: 'j2', status: 'running' }])
check('new running job baseline: silent', REC.oscStarts.length === n)
env.setJobs('s1', [{ id: 'j1', status: 'completed', exitCode: 0 }, { id: 'j2', status: 'failed' }])
expectFreqs('job failed plays alert', n, ALERT)

n = REC.oscStarts.length
env.setJobs('s1', [{ id: 'j1', status: 'completed', exitCode: 0 }, { id: 'j2', status: 'failed' }, { id: 'j3', status: 'running' }])
env.setJobs('s1', [{ id: 'j1', status: 'completed', exitCode: 0 }, { id: 'j2', status: 'failed' }, { id: 'j3', status: 'completed', exitCode: 3 }])
expectFreqs('job completed with nonzero exit plays alert', n, ALERT)

n = REC.oscStarts.length
env.setJobs('s1', [{ id: 'j2', status: 'failed' }, { id: 'j3', status: 'completed', exitCode: 3 }, { id: 'j4', status: 'running' }])
env.setJobs('s1', [{ id: 'j2', status: 'failed' }, { id: 'j3', status: 'completed', exitCode: 3 }, { id: 'j4', status: 'killed' }])
expectFreqs('killed job plays sparkle (finished, not failed)', n, SPARKLE)

// E2. The same (unowned) job visible to two main sessions plays once.
env.setList({ s1: row({ running: false, ...MAIN }), s2: row({ running: false, ...MAIN }) })
check('watchers for both main sessions', env.watchers.get('s1') === 1 && env.watchers.get('s2') === 1, JSON.stringify([...env.watchers]))
env.setJobs('s1', [{ id: 'shared', status: 'running' }])
env.setJobs('s2', [{ id: 'shared', status: 'running' }])
n = REC.oscStarts.length
env.setJobs('s1', [{ id: 'shared', status: 'completed', exitCode: 0 }])
env.setJobs('s2', [{ id: 'shared', status: 'completed', exitCode: 0 }])
expectFreqs('shared unowned job settles once across two main sessions', n, SPARKLE)

// E3. Leaving the main view releases the watcher and drops state; returning re-baselines.
env.setList({ s1: row({ running: false }), s2: row({ running: false, ...MAIN }) })
check('watcher for session leaving main is released', env.watchers.get('s1') === undefined && env.watchers.get('s2') === 1, JSON.stringify([...env.watchers]))
n = REC.oscStarts.length
env.setJobs('s2', [{ id: 'shared', status: 'completed', exitCode: 0 }, { id: 'k2', status: 'running' }])
check('baseline after roster change: silent', REC.oscStarts.length === n)
env.setList({ s1: row({ running: false, ...MAIN }), s2: row({ running: false, ...MAIN }) })
check('re-entering main re-acquires watcher', env.watchers.get('s1') === 1)
n = REC.oscStarts.length
env.setJobs('s1', [{ id: 'shared', status: 'completed', exitCode: 0 }, { id: 'k2', status: 'running' }, { id: 'k3', status: 'failed' }])
check('already-settled jobs on re-entry: silent', REC.oscStarts.length === n, JSON.stringify(notesSince(n)))
env.setList({ s1: row({ running: false }), s2: row({ running: false, ...MAIN }) })

// E4. A missing jobs service must not break the plugin or its other sounds.
const envNoJobs = createEnv({ withJobs: false })
envNoJobs.setList({ s1: row({ running: false, ...MAIN }) })
n = REC.oscStarts.length
envNoJobs.setList({ s1: row({ running: true, ...MAIN }) })
envNoJobs.setList({ s1: row({ running: false, ...MAIN }) })
expectFreqs('plugin without jobs service still plays task completion', n, COMPLETE)
check('without jobs service no watchers are attempted', envNoJobs.watchers.size === 0)
envNoJobs.dispose()

// ============================================================================
// F. Switches, volume, test playback, hardening
// ============================================================================
env.setSetting('master', false)
n = REC.oscStarts.length
env.setPending({ s1: { key: 'q-off', kind: 'question' } })
check('master off: no sound', REC.oscStarts.length === n)
env.setPending({})
env.setSetting('master', true)
env.setSetting('taskOn', false)
n = REC.oscStarts.length
env.setList({ s1: row({ running: true, ...MAIN }) })
env.setList({ s1: row({ running: false, ...MAIN }) })
check('taskOn off: no sound', REC.oscStarts.length === n)
env.setSetting('taskOn', true)

env.setSetting('volume', 50)
n = REC.oscStarts.length
env.face().controller.playTest('task')
expectFreqs('playTest task plays complete', n, COMPLETE)
const masterGain = env.masterGain()
check('master gain follows volume 50', masterGain !== undefined && close(masterGain.gain.value, Math.pow(0.5, 1.5) * 0.9), `got ${masterGain?.gain.value}`)
env.setSetting('master', false)
n = REC.oscStarts.length
env.face().controller.playTest('task')
check('playTest stays silent while master is off', REC.oscStarts.length === n)
env.setSetting('master', true)
env.setSetting('questionOn', false)
n = REC.oscStarts.length
env.face().controller.playTest('question')
check('playTest stays silent while row is off', REC.oscStarts.length === n)
env.setSetting('questionOn', true)
env.setSetting('taskSound', '__proto__')
let threw = null
try { env.face().controller.playTest('task') } catch (e) { threw = e }
check("unknown sound id '__proto__' is ignored without throwing", threw === null, String(threw))
env.setSetting('taskSound', 'complete')

// Write path: coalescing, Host refusal, transport failure, no-op skip.
let callsBefore = env.setCalls.length
const pSame = env.face().controller.setField('master', true)
const sameAccepted = await pSame
check('no-op write of the already persisted value sends nothing', sameAccepted === true && env.setCalls.length === callsBefore)

let releaseSet
env.overrideSet((field, value) => {
  env.setCalls.push({ field, value })
  return new Promise((resolve) => { releaseSet = resolve })
})
callsBefore = env.setCalls.length
const p1 = env.face().controller.setField('volume', 40)
const p2 = env.face().controller.setField('volume', 40)
check('duplicate commit of the same value shares one request', env.setCalls.length === callsBefore + 1 && p1 === p2, `calls=${env.setCalls.length - callsBefore}`)
releaseSet(true)
check('shared request resolves true', (await p2) === true)
env.overrideSet((field, value) => { env.setCalls.push({ field, value }); return Promise.resolve(false) })
check('Host refusal resolves false', (await env.face().controller.setField('volume', 41)) === false)
env.overrideSet((field, value) => { env.setCalls.push({ field, value }); return Promise.reject(new Error('transport down')) })
let rejected = null
try { rejected = await env.face().controller.setField('volume', 42) } catch { rejected = 'threw' }
check('transport failure resolves false without rejecting', rejected === false, String(rejected))
env.overrideSet((field, value) => {
  env.setCalls.push({ field, value })
  env.setSetting(field, value)
  return Promise.resolve(true)
})

// ============================================================================
// G. Card render (React SSR, no DOM, snapshot is the source of truth)
// ============================================================================
const React = req('react')
const { renderToString } = req('react-dom/server')
function cardProps(view, overrides = {}) {
  return {
    view,
    t: key => key,
    controller: env.face().controller,
    useNotifications: () => env.getSnapshot(),
    ...overrides,
  }
}
const html = renderToString(React.createElement(env.CardComponent, cardProps('page')))
const plainHtml = html.replace(/<!-- -->/g, '')
check('page view renders card header from first ready snapshot', html.includes('dsh-notif-card') && html.includes('dsh-notif-name'))
check('all six event rows render', (html.match(/class="dsh-notif-row( off)?"/g) || []).length === 6, String((html.match(/class="dsh-notif-row( off)?"/g) || []).length))
check('every row offers all 20 sounds', (html.match(/<option/g) || []).length === 120, String((html.match(/<option/g) || []).length))
check('version from src/version.ts is rendered', plainHtml.includes('DSH Notifications v0.4.1'))
const summaryHtml = renderToString(React.createElement(env.CardComponent, cardProps('summary')))
check('non-page view renders nothing', summaryHtml === '')
const loadingHtml = renderToString(React.createElement(env.CardComponent, cardProps('page', {
  useNotifications: () => ({ ...env.getSnapshot(), status: 'loading', value: undefined }),
})))
check('loading settings render nothing', loadingHtml === '')
check('count-subagents toggle is rendered in the card', plainHtml.includes('countSubagents'))

// ============================================================================
// H. Disposal
// ============================================================================
env.dispose()
const ownContext = env.context()
check('dispose removes gesture listeners and closes the AudioContext', ownContext?.closed === true && ownContext?.closeCalls === 1 && [...windowListeners.values()].every(set => set.size === 0), `closed=${ownContext?.closed} closeCalls=${ownContext?.closeCalls} listeners=${[...windowListeners.entries()].map(([k, v]) => k + ':' + v.size).join(',')}`)
check('dispose releases every job watcher', env.watchers.size === 0, JSON.stringify([...env.watchers]))

// ============================================================================
// I. Native desktop reporter: unread badge count + localized toast payloads
// ============================================================================
const fetchCalls = []
const realFetch = globalThis.fetch
Object.defineProperty(globalThis, 'location', { value: { origin: 'http://127.0.0.1:14220' }, configurable: true, writable: true })
globalThis.fetch = (url, init) => {
  try { fetchCalls.push({ url: String(url), body: JSON.parse(init.body) }) } catch { /* ignore */ }
  return Promise.resolve({ ok: true })
}
try {
  const envDesk = createEnv({ locale: 'ru' })
  await new Promise(r => setTimeout(r, 220))
  const initialCount = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('desktop reporter publishes initial unread count 0 with tray tooltip',
    initialCount?.url === '/dsh-sound-notifications/notify' && initialCount?.body.unread === 0
      && String(initialCount?.body.tooltip).startsWith('DeepSeek Harness'), JSON.stringify(initialCount))

  envDesk.setStatus('s1', { completionUnread: true })
  envDesk.setStatus('s2', { pendingInteraction: { key: 'q1', kind: 'question' } })
  envDesk.setStatus('s3', { running: true })
  await new Promise(r => setTimeout(r, 220))
  const countCall = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('unread badge counts completionUnread and pendingInteraction Sessions (not merely running)',
    countCall?.body.unread === 2 && String(countCall?.body.tooltip).includes('непрочитанных чатов: 2'), JSON.stringify(countCall))

  envDesk.setSetting('master', true)
  envDesk.setSetting('taskOn', true)
  envDesk.setSetting('taskSound', 'complete')
  envDesk.setList({ s1: row({ running: false, ...MAIN, title: 'Мой чат' }) })
  envDesk.setList({ s1: row({ running: true, ...MAIN, title: 'Мой чат' }) })
  envDesk.setList({ s1: row({ running: false, ...MAIN, title: 'Мой чат' }) })
  await new Promise(r => setTimeout(r, 50))
  const taskToast = fetchCalls.filter(c => c.body.kind === 'toast').at(-1)
  check('desktop reporter sends localized task toast with event copy and session title',
    taskToast?.body.title === 'DSH · Задача выполнена'
      && String(taskToast?.body.body).includes('Текущий ход успешно завершён.')
      && String(taskToast?.body.body).includes('Мой чат'), JSON.stringify(taskToast))

  envDesk.setPending({ s1: { key: 'a-desk', kind: 'approval' } })
  await new Promise(r => setTimeout(r, 50))
  const approvalToast = fetchCalls.filter(c => c.body.kind === 'toast').at(-1)
  check('desktop reporter sends localized approval toast',
    approvalToast?.body.title === 'DSH · Запрошено подтверждение', JSON.stringify(approvalToast))
  envDesk.setPending({})

  const beforeMuted = fetchCalls.length
  envDesk.setSetting('master', false)
  envDesk.setList({ s1: row({ running: true, ...MAIN, title: 'Мой чат' }) })
  envDesk.setList({ s1: row({ running: false, ...MAIN, title: 'Мой чат' }) })
  await new Promise(r => setTimeout(r, 50))
  check('master off suppresses both native toast and sound', fetchCalls.length === beforeMuted, JSON.stringify(fetchCalls.slice(beforeMuted)))
  envDesk.setSetting('master', true)

  envDesk.setStatus('s1', { completionUnread: false })
  envDesk.setStatus('s2', { pendingInteraction: undefined })
  await new Promise(r => setTimeout(r, 220))
  const zeroCall = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('tray badge returns to 0 once Sessions are read/resolved',
    zeroCall?.body.unread === 0, JSON.stringify(zeroCall))

  // Subagent chats: excluded by default, included only when countSubagents is on.
  envDesk.setSetting('countSubagents', false)
  envDesk.setList({
    s1: row({ running: false, ...MAIN, title: 'Основной чат' }),
    sa1: row({ origin: 'subagent', parentId: 's1', running: false, title: 'Субагент' }),
  })
  envDesk.setStatus('s1', { completionUnread: true })
  envDesk.setStatus('sa1', { completionUnread: true })
  await new Promise(r => setTimeout(r, 220))
  let subCall = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('unread badge excludes subagent chats by default (countSubagents=false)',
    subCall?.body.unread === 1 && String(subCall?.body.tooltip).includes('непрочитанных чатов: 1'), JSON.stringify(subCall))

  envDesk.setSetting('countSubagents', true)
  await new Promise(r => setTimeout(r, 220))
  subCall = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('unread badge includes subagent chats when countSubagents is enabled',
    subCall?.body.unread === 2 && String(subCall?.body.tooltip).includes('непрочитанных чатов: 2'), JSON.stringify(subCall))

  envDesk.setSetting('countSubagents', false)
  await new Promise(r => setTimeout(r, 220))
  subCall = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('toggling countSubagents back off excludes subagents again',
    subCall?.body.unread === 1, JSON.stringify(subCall))

  envDesk.setStatus('s1', { completionUnread: false })
  envDesk.setStatus('sa1', { completionUnread: false, pendingInteraction: { key: 'sa-q', kind: 'question' } })
  await new Promise(r => setTimeout(r, 220))
  subCall = fetchCalls.filter(c => c.body.kind === 'count').at(-1)
  check('pending question on a subagent chat is excluded by default too',
    subCall?.body.unread === 0, JSON.stringify(subCall))

  envDesk.dispose()
} finally {
  globalThis.fetch = realFetch
  delete globalThis.location
}

console.log(`checks: ${checks}, failures: ${failures}`)
if (failures > 0) process.exit(1)
console.log('LOGIC TEST OK')

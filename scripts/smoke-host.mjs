/**
 * Headless smoke test for the Host half (lib/index.js): verifies the
 * schemastery Config resolves all 15 defaults (volatile accessors are read
 * through their `.get()`), accepts every sound id, rejects invalid values, and
 * that the inert apply() does not touch the Context. Not part of the published package.
 */
import { Config, apply, NOTIFICATIONS_NS } from '../lib/index.js'

let failures = 0
let checks = 0
function check(name, cond, detail) {
  checks++
  if (cond) console.log(`ok   - ${name}`)
  else { failures++; console.log(`FAIL - ${name}${detail ? ': ' + detail : ''}`) }
}

const SOUNDS = [
  'soft-ping', 'blip', 'tick', 'pulse', 'bubble-pop', 'double-pop', 'plop', 'bloop', 'wobble', 'chime',
  'bell', 'crystal', 'music-box', 'wind-chime', 'rise', 'complete', 'climb', 'sparkle', 'alert', 'knock',
]

/** Read one resolved field: volatile schemastery fields are accessor objects. */
function readField(section, key) {
  const field = section[key]
  if (field !== null && typeof field === 'object' && typeof field.get === 'function') return field.get()
  return field
}
function resolved(config = {}) {
  const section = Config(config)
  const out = {}
  for (const key of Object.keys(section)) out[key] = readField(section, key)
  return out
}

// --- Schema: defaults -------------------------------------------------------------
const EXPECTED_DEFAULTS = {
  master: true, volume: 100,
  countSubagents: false,
  questionOn: true, questionSound: 'chime',
  approvalOn: true, approvalSound: 'pulse',
  taskOn: true, taskSound: 'complete',
  jobOn: true, jobSound: 'sparkle',
  subagentOn: false, subagentSound: 'soft-ping',
  errorOn: true, errorSound: 'alert',
}
const defaults = resolved({})
check('Config({}) resolves all 15 defaults', JSON.stringify(defaults) === JSON.stringify(EXPECTED_DEFAULTS), JSON.stringify(defaults))
check('namespace is the cordis entry id', NOTIFICATIONS_NS === 'notifications', NOTIFICATIONS_NS)

// --- Schema: rejections / acceptances ---------------------------------------------
function rejects(name, input) {
  let threw = false
  try { Config(input) } catch { threw = true }
  check(name, threw)
}
rejects('unknown sound id rejected', { questionSound: 'bogus' })
rejects('volume above 100 rejected', { volume: 150 })
rejects('volume below 0 rejected', { volume: -1 })
rejects('non-boolean master rejected', { master: 'yes' })
rejects('non-boolean countSubagents rejected', { countSubagents: 'yes' })
let allSoundsAccepted = true
for (const id of SOUNDS) {
  try { allSoundsAccepted &&= resolved({ questionSound: id }).questionSound === id } catch { allSoundsAccepted = false }
}
check('every one of the 20 sound ids is accepted', allSoundsAccepted)

// --- Schema: overrides ------------------------------------------------------------
const overridden = resolved({ master: false, subagentOn: true, countSubagents: true, errorSound: 'knock', volume: 30 })
check(
  'overrides win over defaults',
  overridden.master === false && overridden.subagentOn === true && overridden.countSubagents === true && overridden.errorSound === 'knock'
    && overridden.volume === 30 && overridden.questionSound === 'chime' && overridden.errorOn === true,
  JSON.stringify(overridden),
)

// --- apply() mounts the optional Windows bridge -------------------------------
const injectCalls = []
const fakeCtx = {
  inject(deps, cb) {
    injectCalls.push([...deps])
    // Do not invoke the callback: that would start the real tray helper.
    return () => {}
  },
}
let threw = false
try { apply(fakeCtx, {}) } catch { threw = true }
if (process.platform === 'win32') {
  check('apply() attaches the optional Windows bridge through webServer injection',
    threw === false && injectCalls.length === 1 && JSON.stringify(injectCalls[0]) === JSON.stringify(['webServer']),
    JSON.stringify(injectCalls))
} else {
  check('apply() is inert on non-Windows platforms', threw === false && injectCalls.length === 0, JSON.stringify(injectCalls))
}

console.log(`checks: ${checks}, failures: ${failures}`)
if (failures > 0) process.exit(1)
console.log('HOST SMOKE OK')

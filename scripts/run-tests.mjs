/**
 * Test entry point: runs the host smoke test, the client bundle smoke test,
 * and the logic test against the freshly built `lib/`. Not part of the
 * published package.
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if (!existsSync(path.join(root, 'lib', 'client.js')) || !existsSync(path.join(root, 'lib', 'index.js'))) {
  console.error('lib/ is missing; run `npm run build` first.')
  process.exit(1)
}
const scripts = ['smoke-host.mjs', 'smoke-client.mjs', 'logic-test.mjs', 'desktop-test.mjs']
let failed = 0
for (const script of scripts) {
  console.log(`\n===== ${script} =====`)
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', script)], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) failed++
}
if (failed > 0) {
  console.error(`\n${failed} test script(s) failed`)
  process.exit(1)
}
console.log('\nALL TESTS OK')

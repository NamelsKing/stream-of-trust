import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

for (const dir of ['src', 'bin', 'test', '.github/scripts']) {
  for (const name of readdirSync(dir).filter(name => /\.(m?js)$/.test(name))) {
    const result = spawnSync(process.execPath, ['--check', join(dir, name)], { stdio: 'inherit' })
    if (result.status !== 0) process.exit(1)
  }
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
if (pkg.dependencies.hyperdht !== '6.37.0' || pkg.dependencies.ws !== '8.23.2' || Object.keys(pkg.dependencies).length !== 2 || pkg.name !== 'stream-of-trust') throw new Error('Unexpected package manifest.')
for (const name of readdirSync('.github/workflows')) {
  const workflow = readFileSync(join('.github/workflows', name), 'utf8')
  if (/pull_request|workflow_run|issue_comment|repository_dispatch|\bsecrets\./.test(workflow)) throw new Error('Unexpected CI trigger or static secret.')
  if (!workflow.includes("github.actor == 'NamelsKing'") || !workflow.includes("github.triggering_actor == 'NamelsKing'") || !workflow.includes("github.ref == 'refs/heads/main'")) throw new Error('Missing owner/main CI gate.')
  for (const match of workflow.matchAll(/uses:\s*([^\s]+)/g)) if (!/@[a-f0-9]{40}$/.test(match[1])) throw new Error('Action must be pinned by full commit SHA.')
}
console.log('Syntax and release guard checks passed.')

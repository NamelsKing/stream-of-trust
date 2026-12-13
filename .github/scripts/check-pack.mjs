import { execFileSync } from 'node:child_process'

const allowed = new Set(['LICENSE', 'README.md', 'SECURITY.md', 'package.json', 'npm-shrinkwrap.json', 'bin/stream-of-trust.js', 'bin/sandbox-entry.js', 'Dockerfile', ...['client', 'config', 'http', 'index', 'protocol', 'recipients', 'sandbox', 'server', 'state', 'store'].map(name => `src/${name}.js`)])
const [pack] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { encoding: 'utf8' }))
const found = new Set(pack.files.map(file => file.path))
if (found.size !== allowed.size || [...allowed].some(path => !found.has(path)) || [...found].some(path => !allowed.has(path))) throw new Error('Unexpected public package contents; publishing is blocked.')
console.log(`Verified ${found.size} explicitly allowed package files; no private state or test artifacts.`)

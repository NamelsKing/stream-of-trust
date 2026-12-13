import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY: repo, GITHUB_REF: ref, GITHUB_SHA: sha, GITHUB_ACTOR: actor, GITHUB_TRIGGERING_ACTOR: triggeringActor } = process.env
if (repo !== 'NamelsKing/stream-of-trust' || event !== 'workflow_dispatch' || ref !== 'refs/heads/main' || actor !== 'NamelsKing' || triggeringActor !== 'NamelsKing' || !/^[a-f0-9]{40}$/.test(sha || '')) throw new Error('Publishing requires an owner-triggered run on main.')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
if (git('rev-parse', 'HEAD') !== sha || git('rev-parse', 'refs/remotes/origin/main') !== sha) throw new Error('Release must use the exact current main commit.')
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
if (pkg.name !== 'stream-of-trust' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(pkg.version)) throw new Error('Unexpected release manifest.')
console.log(`Verified ${pkg.name}@${pkg.version} at ${sha}.`)

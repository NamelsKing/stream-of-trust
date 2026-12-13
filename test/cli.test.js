import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

const cli = (...args) => spawnSync(process.execPath, ['bin/stream-of-trust.js', ...args], { encoding: 'utf8', timeout: 5000 })
test('CLI validates usage before network or state access', () => {
  assert.equal(cli('--help').status, 0)
  assert.match(cli('--help').stdout, /10000/)
  for (const args of [['send'], ['send', '--server', 'nope'], ['server', '--daily-limit', '0'], ['send', '--server', 'a'.repeat(64), '--config', 'bad'], ['server', '--image', 'bad']]) assert.equal(cli(...args).status, 1)
})

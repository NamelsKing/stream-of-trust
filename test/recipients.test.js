import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync, existsSync, symlinkSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { addRecipient, listRecipients, removeRecipient } from '../src/recipients.js'
import { spawnSync } from 'node:child_process'

test('named recipients persist privately without server keys, reject replacement and unsafe settings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sot-recipients-'))
  const key = 'a'.repeat(64)
  try {
    assert.deepEqual(listRecipients(dir), [])
    addRecipient(dir, 'Team feedback', key.toUpperCase())
    assert.deepEqual(listRecipients(dir), [{ name: 'Team feedback', publicKey: key }])
    assert.equal(statSync(join(dir, 'servers.json')).mode & 0o777, 0o600)
    assert.equal(existsSync(join(dir, 'server.key')), false)
    assert.throws(() => addRecipient(dir, 'team feedback', 'b'.repeat(64)), /already saved/)
    assert.equal(listRecipients(dir)[0].publicKey, key)
    for (const name of ['bad\nname', '\u001b[31m', 'spoof\u202ename', '../outside']) assert.throws(() => addRecipient(dir, name, key))
    writeFileSync(join(dir, 'client.lock'), '', { mode: 0o600 })
    assert.throws(() => removeRecipient(dir, 'Team feedback'), /busy/)
    rmSync(join(dir, 'client.lock'))
    removeRecipient(dir, 'TEAM FEEDBACK')
    assert.deepEqual(listRecipients(dir), [])
    rmSync(join(dir, 'servers.json'))
    symlinkSync(join(dir, 'outside'), join(dir, 'servers.json'))
    assert.throws(() => listRecipients(dir))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
test('maximum legal Unicode server names remain readable and limits never corrupt existing settings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sot-unicode-'))
  try {
    for (let i = 0; i < 100; i++) addRecipient(dir, '𐐀'.repeat(61) + String(i).padStart(3, '0'), 'a'.repeat(64))
    assert.equal(listRecipients(dir).length, 100)
    const before = readFileSync(join(dir, 'servers.json'), 'utf8')
    assert.throws(() => addRecipient(dir, 'One more', 'b'.repeat(64)), /At most 100/)
    assert.equal(readFileSync(join(dir, 'servers.json'), 'utf8'), before)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
test('CLI add server alias, list and remove work without contacting any recipient', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sot-client-cli-'))
  const cli = (...args) => spawnSync(process.execPath, ['bin/stream-of-trust.js', 'client', ...args, '--data-dir', dir], { encoding: 'utf8', timeout: 5000 })
  try {
    assert.equal(cli('add', 'server', '--name', 'Rainbow', '--server', 'a'.repeat(64)).status, 0)
    assert.match(cli('list-servers').stdout, /Rainbow: a{64}/)
    assert.equal(cli('add-server', '--name', 'Rainbow', '--server', 'b'.repeat(64)).status, 1)
    assert.equal(cli('remove-server', '--name', 'Rainbow').status, 0)
    assert.match(cli('list-servers').stdout, /No saved servers/)
    assert.equal(cli().status, 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

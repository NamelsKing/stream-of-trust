import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { mkdtempSync, chmodSync, statSync, readFileSync, symlinkSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { config } from '../src/config.js'
import { frame, readFrame, publicKey, submission, validateText } from '../src/protocol.js'
import { InboxStore } from '../src/store.js'
import { identity, stateDirectory, databasePath, lockDirectory } from '../src/state.js'

test('public keys and configuration fail closed', () => {
  for (const value of [undefined, '', 'abc', 'a'.repeat(65), 'z'.repeat(64)]) assert.throws(() => publicKey(value))
  assert.equal(publicKey('a'.repeat(64)).length, 32)
  for (const settings of [{ dailyLimit: 0 }, { hourlyAttempts: Infinity }, { maxTextBytes: -1 }, { typo: 5 }, { windowLimit: '5' }, []]) assert.throws(() => config(settings))
})

test('only well-formed bounded plain text is accepted; attachments and extra fields rejected', () => {
  for (const value of [{ v: 1, image: 'data:image/png;base64,abc' }, { v: 1, text: 'a', name: 'sender' }, { v: 2, text: 'a' }, [], null]) assert.throws(() => submission(value, 20))
  for (const value of ['', ' ', '\u0000binary', '\u001b[2J', '\ud800', 42]) assert.throws(() => validateText(value, 20))
  assert.throws(() => validateText('😀'.repeat(6), 20))
  assert.equal(submission({ v: 1, text: 'hello\r\nworld' }, 20), 'hello\nworld')
  assert.equal(validateText('<script>alert(1)</script>'), '<script>alert(1)</script>')
})

test('bounded framing handles fragmentation, malformed UTF-8, oversize and trailing data', async () => {
  const stream = new PassThrough()
  const result = readFrame(stream, { maxBytes: 100 })
  for (const byte of frame({ v: 1, text: 'hi' })) stream.write(Buffer.from([byte]))
  assert.deepEqual(await result, { v: 1, text: 'hi' })
  for (const bytes of [Buffer.from([255, 255, 255, 255]), Buffer.from([0, 0, 0, 2, 0xff, 0xff]), Buffer.concat([frame({}), Buffer.from('bad')])]) {
    const socket = new PassThrough()
    const p = readFrame(socket, { maxBytes: 100 })
    socket.write(bytes)
    await assert.rejects(p)
    socket.destroy()
  }
  const short = new PassThrough()
  const p = readFrame(short)
  short.end(Buffer.from([0, 0]))
  await assert.rejects(p, /incomplete_frame/)
})

test('rate caps, daily cap and attempt circuit persist after restart without sender data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sot-store-'))
  const path = join(dir, 'test.sqlite')
  let now = Date.UTC(2026, 11, 13, 12)
  const options = config({ windowLimit: 2, windowMinutes: 30, dailyLimit: 3, hourlyAttempts: 2 })
  let store = new InboxStore(path, options, { now: () => now })
  try {
    assert.equal(store.attempt(), true)
    assert.equal(store.attempt(), true)
    assert.equal(store.attempt(), false)
    assert.equal(store.accept('one').ok, true)
    assert.equal(store.accept("two'; DROP TABLE messages; --").ok, true)
    assert.equal(store.accept('three').code, 'window_limit')
    store.close()
    store = new InboxStore(path, options, { now: () => now })
    assert.equal(store.attempt(), false)
    assert.equal(store.accept('three').code, 'window_limit')
    now += 31 * 60000
    assert.equal(store.accept('three').ok, true)
    assert.equal(store.accept('four').code, 'daily_limit')
    assert.deepEqual(Object.keys(store.list()[0]), ['id', 'receivedAt', 'text'])
    assert.deepEqual(store.list().map(row => row.text), ['three', "two'; DROP TABLE messages; --", 'one'])
    assert.deepEqual(store.list({ before: 2 }).map(row => row.text), ['one'])
    now += 86400000
    assert.equal(store.attempt(), true)
    assert.equal(store.accept('tomorrow').ok, true)
  } finally { store.close(); rmSync(dir, { recursive: true }) }
})

test('storage cap rejects new submissions and private files refuse unsafe paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sot-state-'))
  chmodSync(dir, 0o700)
  const store = new InboxStore(join(dir, 'test.sqlite'), config({ maxMessages: 1 }))
  try {
    assert.equal(store.accept('one').ok, true)
    assert.equal(store.accept('two').code, 'inbox_full')
    const key = identity(stateDirectory(dir)).publicKey.toString('hex')
    assert.equal(identity(dir).publicKey.toString('hex'), key)
    assert.equal(statSync(join(dir, 'server.key')).mode & 0o777, 0o600)
    databasePath(dir)
    assert.equal(statSync(join(dir, 'inbox.sqlite')).mode & 0o777, 0o600)
    const unlock = lockDirectory(dir)
    assert.throws(() => lockDirectory(dir), /locked/)
    unlock()
    chmodSync(join(dir, 'server.key'), 0o644)
    assert.throws(() => identity(dir), /readable only/)
    const target = join(dir, 'target')
    writeFileSync(target, 'private')
    rmSync(join(dir, 'server.key'))
    symlinkSync(target, join(dir, 'server.key'))
    assert.throws(() => identity(dir))
    assert.equal(readFileSync(target, 'utf8'), 'private')
  } finally { store.close(); rmSync(dir, { recursive: true }) }
})

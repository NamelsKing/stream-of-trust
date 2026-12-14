import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, chmodSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import createTestnet from 'hyperdht/testnet.js'
import { startServer } from '../src/server.js'
import { sendMessage } from '../src/client.js'
import { frame, readFrame } from '../src/protocol.js'

test('real encrypted HyperDHT submission, malformed requests, concurrency and restart caps', { timeout: 45000 }, async () => {
  const net = await createTestnet(3)
  const dir = mkdtempSync(join(tmpdir(), 'sot-net-'))
  chmodSync(dir, 0o700)
  const dhtOptions = { bootstrap: net.bootstrap, host: '127.0.0.1', firewalled: false }
  const settings = { httpPort: 0, windowLimit: 2, maxConnections: 4, timeoutMs: 2000 }
  let server
  try {
    server = await startServer({ dataDir: dir, settings, dhtOptions })
    const key = server.publicKey
    const senderKeys = new Set()
    server.node.listening.values().next().value.on('connection', socket => senderKeys.add(socket.remotePublicKey.toString('hex')))
    async function raw(value) {
      const node = net.createNode({ firewalled: false })
      const socket = node.connect(key)
      socket.on('error', () => {})
      try {
        await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
        const response = readFrame(socket)
        socket.write(frame(value))
        return await response
      } finally { socket.destroy(); await node.destroy({ force: true }) }
    }
    assert.equal((await raw({ v: 1, image: 'anything' })).code, 'invalid_message')
    const results = await Promise.all(['one', 'two', 'three'].map(text => sendMessage(key, text, { dhtOptions, timeoutMs: 10000, localInboxPort: 0 })))
    assert.equal(results.filter(result => result.ok).length, 2)
    assert.equal(results.filter(result => result.code === 'window_limit').length, 1)
    assert.equal(senderKeys.size, 4)
    assert.equal(server.store.list().length, 2)
    assert.deepEqual(Object.keys(server.store.list()[0]), ['id', 'receivedAt', 'text'])
    await server.close()
    server = await startServer({ dataDir: dir, settings, dhtOptions })
    assert.equal(server.publicKey, key)
    assert.equal((await sendMessage(key, 'restart', { dhtOptions, localInboxPort: 0 })).code, 'window_limit')
    const partial = join(dir, 'cancelled-startup')
    const controller = new AbortController()
    const startup = startServer({ dataDir: partial, settings, dhtOptions, signal: controller.signal })
    controller.abort()
    await assert.rejects(startup)
    assert.equal(existsSync(join(partial, 'server.lock')), false)
  } finally { await server?.close(); await net.destroy(); rmSync(dir, { recursive: true }) }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, get } from 'node:http'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import vm from 'node:vm'
import { publicKey, validateText } from '../src/protocol.js'

const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace('export async function sendMessage', 'async function sendMessage')
const key = 'a'.repeat(64)
async function probe(reply, { status = 200, type = 'application/json', stall = false, disabled = false } = {}) {
  let requests = 0, captured, writes = 0, destroyed = 0
  const http = createServer((request, response) => {
    requests++; assert.equal(request.url, '/recipient.json')
    if (stall) return
    response.writeHead(status, { 'Content-Type': type, Location: 'http://example.invalid/' })
    response.end(typeof reply === 'string' ? reply : JSON.stringify(reply))
  })
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve))
  class Node {
    static keyPair() { return {} }
    on() {}
    connect(recipient, options) {
      captured = { key: recipient.toString('hex'), options }
      const socket = new EventEmitter()
      socket.destroy = () => {}; socket.write = () => { writes++ }
      queueMicrotask(() => socket.emit('error', new Error('Synthetic pre-open failure')))
      return socket
    }
    async destroy() { destroyed++ }
  }
  const context = { DHT: Node, get, publicKey, validateText, setTimeout, clearTimeout, Buffer }
  vm.runInNewContext(source + '\nglobalThis.send = sendMessage', context)
  try {
    await assert.rejects(context.send(key, 'Fixture feedback', { localInboxPort: disabled ? 0 : http.address().port }), /Could not connect/)
    assert.equal(writes, 0); assert.equal(destroyed, 1)
    return { requests, captured }
  } finally { http.closeAllConnections(); await new Promise(resolve => http.close(resolve)) }
}

test('local discovery requires the exact recipient key and uses only authenticated loopback routing', async () => {
  const { requests, captured } = await probe({ v: 1, publicKey: key, dhtPort: 51273, host: 'evil.invalid' })
  assert.equal(requests, 1); assert.equal(captured.key, key)
  assert.equal(captured.options.localConnection, false)
  assert.equal(captured.options.relayAddresses.length, 1)
  assert.equal(captured.options.relayAddresses[0].host, '127.0.0.1')
  assert.equal(captured.options.relayAddresses[0].port, 51273)
})
test('unrelated, malformed, oversized or redirecting local services fall back without following URLs', async () => {
  for (const [body, options] of [
    [{ v: 1, publicKey: 'b'.repeat(64), dhtPort: 51273 }, {}],
    [{ v: 1, publicKey: key, dhtPort: 65536 }, {}],
    [{ v: 1, publicKey: key, dhtPort: '51273' }, {}],
    ['not json', {}], ['x'.repeat(513), {}],
    [{ v: 1, publicKey: key, dhtPort: 51273 }, { status: 302 }],
    [{ v: 1, publicKey: key, dhtPort: 51273 }, { type: 'text/plain' }]
  ]) {
    const { requests, captured } = await probe(body, options)
    assert.equal(requests, 1); assert.equal(captured.options.relayAddresses, undefined)
  }
})
test('stalled local services time out and local discovery can be disabled', { timeout: 5000 }, async () => {
  const stalled = await probe({}, { stall: true })
  assert.equal(stalled.captured.options.relayAddresses, undefined)
  const disabled = await probe({}, { disabled: true })
  assert.equal(disabled.requests, 0)
})

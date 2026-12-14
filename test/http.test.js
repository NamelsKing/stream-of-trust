import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { request } from 'node:http'
import { config } from '../src/config.js'
import { InboxStore } from '../src/store.js'
import { startHttp } from '../src/http.js'

test('loopback inbox authenticates reads, blocks rebinding/cross-site requests and never embeds HTML input', async () => {
  const store = new InboxStore(':memory:', config())
  const attack = '<img src=x onerror=alert(1)><script>fetch("https://evil.invalid")</script>'
  store.accept(attack)
  const token = 'b'.repeat(64)
  const inbox = await startHttp(store, { port: 0, token })
  const base = inbox.url.split('/#')[0]
  try {
    assert.equal(inbox.server.address().address, '127.0.0.1')
    const page = await fetch(base)
    assert.equal(page.status, 200)
    const shell = await page.text()
    assert.equal(shell.includes(attack), false)
    assert.match(shell, /rel="icon"[^>]+href="\/favicon\.svg"/)
    assert.match(page.headers.get('content-security-policy'), /img-src http:\/\/127\.0\.0\.1:[0-9]+\/favicon\.svg;/)
    const icon = await fetch(base + '/favicon.svg')
    assert.equal(icon.status, 200)
    assert.equal(icon.headers.get('content-type'), 'image/svg+xml; charset=utf-8')
    assert.match(icon.headers.get('content-security-policy'), /script-src 'none'; sandbox/)
    assert.equal(icon.headers.get('x-content-type-options'), 'nosniff')
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.equal(page.headers.get('cache-control'), 'no-store')
    assert.equal((await fetch(base + '/api/messages')).status, 401)
    const auth = { Authorization: `Bearer ${token}` }
    const data = await fetch(base + '/api/messages', { headers: auth })
    assert.equal((await data.json())[0].text, attack)
    assert.equal((await fetch(base + '/api/messages?before=1%20OR%201=1', { headers: auth })).status, 400)
    assert.equal((await fetch(base + '/api/messages?before=1&before=2', { headers: auth })).status, 400)
    assert.equal((await fetch(base + '/api/messages', { headers: { ...auth, Origin: 'https://evil.invalid' } })).status, 403)
    assert.equal((await fetch(base + '/api/messages', { headers: { ...auth, 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
    assert.equal((await fetch(base + '/api/messages', { method: 'POST', headers: auth })).status, 405)
    const hostStatus = await new Promise((resolve, reject) => {
      const req = request(base + '/api/messages', { headers: { ...auth, Host: 'evil.invalid' } }, res => { res.resume(); resolve(res.statusCode) })
      req.on('error', reject); req.end()
    })
    assert.equal(hostStatus, 403)
    const script = await (await fetch(base + '/app.js')).text()
    assert.match(script, /text\.textContent = message.text/)
    assert.doesNotMatch(script, /innerHTML|eval\(/)
  } finally { await inbox.close(); store.close() }
})


test('WebSocket authenticates upgrades, streams notifications and closes with the inbox', async () => {
  const store = new InboxStore(':memory:', config())
  const token = 'c'.repeat(64)
  const inbox = await startHttp(store, { port: 0, token })
  const origin = inbox.url.split('/#')[0]
  const endpoint = origin.replace('http:', 'ws:') + '/events'
  let client
  async function denied(protocols, headers = { origin }) {
    const socket = new WebSocket(endpoint, protocols, { headers })
    socket.on('error', () => {})
    const [, response] = await once(socket, 'unexpected-response')
    const status = response.statusCode
    response.resume(); socket.terminate()
    return status
  }
  try {
    assert.equal(await denied(['sot.v1', 'sot-auth.' + 'd'.repeat(64)]), 401)
    assert.equal(await denied(['sot.v1', 'sot-auth.' + token], { origin: 'https://other.invalid' }), 403)
    assert.equal(await denied(['sot.v1', 'sot-auth.' + token], {}), 403)
    assert.equal(await denied(['sot.v1', 'sot-auth.' + token], { origin, host: 'other.invalid' }), 403)
    client = new WebSocket(endpoint, ['sot.v1', 'sot-auth.' + token], { headers: { origin } })
    client.on('error', () => {})
    const [ready] = await once(client, 'message')
    assert.deepEqual(JSON.parse(ready), { type: 'ready' })
    assert.equal(client.protocol, 'sot.v1')
    assert.equal(client.extensions, '')
    const next = once(client, 'message')
    store.accept('A live update'); inbox.notify()
    assert.deepEqual(JSON.parse((await next)[0]), { type: 'inbox_changed' })
    const items = await (await fetch(origin + '/api/messages?after=0', { headers: { authorization: 'Bearer ' + token } })).json()
    assert.equal(items[0].text, 'A live update')
    const closed = once(client, 'close'); client.send('No writes over WebSocket')
    assert.equal((await closed)[0], 1008)
    client = new WebSocket(endpoint, ['sot.v1', 'sot-auth.' + token], { headers: { origin } })
    client.on('error', () => {}); await once(client, 'message')
    const shutdown = once(client, 'close'); await inbox.close(); await shutdown
  } finally { client?.terminate(); await inbox.close(); store.close() }
})

test('live catch-up pages cover every missed message in sequence and reject ambiguous cursors', async () => {
  const store = new InboxStore(':memory:', config({ windowLimit: 1000, dailyLimit: 1000 }))
  const token = 'd'.repeat(64)
  const inbox = await startHttp(store, { port: 0, token })
  const base = inbox.url.split('/#')[0]
  const headers = { authorization: 'Bearer ' + token }
  try {
    for (let i = 1; i <= 135; i++) store.accept('Message ' + i)
    let cursor = 0, all = []
    for (;;) {
      const page = await (await fetch(base + '/api/messages?after=' + cursor, { headers })).json()
      all.push(...page.map(item => item.id))
      if (page.length < 20) break
      cursor = page.at(-1).id
    }
    assert.deepEqual(all, Array.from({ length: 135 }, (_, i) => i + 1))
    const latest = await (await fetch(base + '/api/messages', { headers })).json()
    assert.equal(latest[0].id, 135); assert.equal(latest.length, 20); assert.equal(latest.at(-1).id, 116)
    for (const query of ['?before=0', '?after=1&after=2', '?before=10&after=1', '?after=-1', '?after=9007199254740992']) assert.equal((await fetch(base + '/api/messages' + query, { headers })).status, 400)
  } finally { await inbox.close(); store.close() }
})


test('local routing metadata exposes only the public key and port, with existing origin and inbox protections', async () => {
  const store = new InboxStore(':memory:', config())
  store.accept('Private fixture message')
  const token = 'e'.repeat(64), recipient = { publicKey: 'a'.repeat(64), dhtPort: 51273 }
  const inbox = await startHttp(store, { port: 0, token, recipient })
  const base = new URL(inbox.url).origin
  try {
    const response = await fetch(base + '/recipient.json')
    assert.deepEqual(await response.json(), { v: 1, ...recipient })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal((await fetch(base + '/api/messages')).status, 401)
    assert.equal((await fetch(base + '/recipient.json', { headers: { Origin: 'https://other.invalid' } })).status, 403)
    assert.equal((await fetch(base + '/recipient.json', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403)
    assert.equal((await fetch(base + '/recipient.json', { method: 'POST' })).status, 405)
    assert.equal((await fetch(base + '/recipient.json?extra=1')).status, 404)
  } finally { await inbox.close(); store.close() }
})

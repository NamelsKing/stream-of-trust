import { test } from 'node:test'
import assert from 'node:assert/strict'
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
    assert.equal((await page.text()).includes(attack), false)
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

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/http.js', import.meta.url), 'utf8')
const holder = {}
vm.runInNewContext(source.slice(source.indexOf('const js = '), source.indexOf('\n\nexport async function startHttp')).replace('const js = ', 'globalThis.script = '), holder)
const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)) }
function browser(responses) {
  const elements = new Map(), events = {}, sockets = [], timers = new Map(), requests = []
  let sequence = 0
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.textContent = ''; this.classList = { add() {}, remove() {} } }
    append(...children) { this.children.push(...children) }
    prepend(child) { this.children.unshift(child) }
    replaceChildren() { this.children = [] }
    addEventListener(name, fn) { this.listeners[name] = fn }
  }
  class Socket {
    constructor() { this.handlers = {}; this.closed = 0; sockets.push(this) }
    addEventListener(name, fn) { this.handlers[name] = fn }
    emit(name, detail = {}) { this.handlers[name]?.(detail) }
    close() { this.closed++ }
  }
  vm.runInNewContext(holder.script, {
    URLSearchParams, Set, Math, Date, JSON,
    location: { hash: '#token=' + 'a'.repeat(64), host: '127.0.0.1:8787' },
    history: { replaceState() {} }, sessionStorage: { setItem() {}, getItem: () => 'a'.repeat(64) },
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id) }, createElement: () => new Element() },
    window: { addEventListener(name, fn) { events[name] = fn } }, WebSocket: Socket,
    setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, delay }); return id }, clearTimeout(id) { timers.delete(id) },
    fetch: async url => { requests.push(url); const next = responses.shift(); if (next instanceof Error) throw next; return { ok: true, json: async () => next ?? [] } }
  })
  return { elements, events, sockets, timers, requests }
}
test('live browser recovers failed initial and subsequent reads without reloading the page', async () => {
  const b = browser([new Error('temporary'), []])
  await tick()
  assert.equal(b.timers.size, 1)
  const retry = [...b.timers.values()][0]; b.timers.clear(); retry.fn(); await tick()
  assert.equal(b.requests.length, 2)
  assert.match(b.elements.get('status').textContent, /ready/)
  b.sockets[0].emit('open')
  b.sockets[0].emit('message', { data: '{"type":"ready"}' }); await tick()
  assert.equal(b.requests.at(-1), '/api/messages?after=0')
})
test('restored pages ignore stale WebSocket events and retain one live connection', async () => {
  const b = browser([[], []]); await tick()
  const previous = b.sockets[0]
  b.events.pagehide(); b.events.pageshow({ persisted: true }); await tick()
  assert.equal(b.sockets.length, 2)
  previous.emit('close'); previous.emit('error')
  assert.equal(b.timers.size, 0)
  assert.equal(b.sockets[1].closed, 0)
  assert.equal(previous.closed, 2)
})
test('live updates preserve older rows, deduplicate notifications and render message bodies literally', async () => {
  const message = id => ({ id, receivedAt: 1000 + id, text: id === 4 ? '<img onerror=alert(1)>' : 'Message ' + id })
  const b = browser([[message(3), message(2)], [message(4), message(5)], []]); await tick()
  b.sockets[0].emit('message', { data: '{"type":"inbox_changed"}' }); await tick()
  assert.deepEqual(b.elements.get('messages').children.map(row => row.children[1].textContent), ['Message 5', '<img onerror=alert(1)>', 'Message 3', 'Message 2'])
  b.sockets[0].emit('message', { data: '{"type":"inbox_changed"}' }); await tick()
  assert.equal(b.elements.get('messages').children.length, 4)
  assert.equal(b.requests.at(-1), '/api/messages?after=5')
})

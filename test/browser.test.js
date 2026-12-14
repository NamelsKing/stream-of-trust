import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { INBOX_PAGE_SIZE } from '../src/http.js'

const source = readFileSync(new URL('../src/http.js', import.meta.url), 'utf8')
const holder = { INBOX_PAGE_SIZE }
vm.runInNewContext(source.slice(source.indexOf('const js = '), source.indexOf('\n\nexport async function startHttp')).replace('const js = ', 'globalThis.script = '), holder)
const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)) }
function browser(responses, { hash = '#token=' + 'a'.repeat(64), savedToken = null, storageBlocked = false } = {}) {
  const elements = new Map(), events = {}, sockets = [], timers = new Map(), requests = []
  let sequence = 0, reloads = 0
  const storage = new Map(savedToken === null ? [] : [['inbox-token', savedToken]])
  const authorizations = []
  const location = { hash, host: '127.0.0.1:8787', reload() { reloads++ } }
  class Element {
    constructor() { this.children = []; this.listeners = {}; this.textContent = ''; this.classList = { add() {}, remove() {} } }
    append(...children) { children.forEach(child => { child.parent = this }); this.children.push(...children) }
    prepend(child) { child.parent = this; this.children.unshift(child) }
    remove() { const children = this.parent.children; children.splice(children.indexOf(this), 1) }
    setAttribute(name, value) { this[name] = value }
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
    location,
    history: { replaceState() { location.hash = '' } },
    sessionStorage: { setItem(key, value) { if (storageBlocked) throw new Error('Storage unavailable'); storage.set(key, value) }, getItem(key) { if (storageBlocked) throw new Error('Storage unavailable'); return storage.get(key) ?? null }, removeItem(key) { if (storageBlocked) throw new Error('Storage unavailable'); storage.delete(key) } },
    document: { documentElement: { dataset: { theme: 'dark' } }, getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id) }, createElement: () => new Element() },
    window: { addEventListener(name, fn) { events[name] = fn } }, WebSocket: Socket,
    setTimeout(fn, delay) { const id = ++sequence; timers.set(id, { fn, delay }); return id }, clearTimeout(id) { timers.delete(id) },
    fetch: async (url, options) => { requests.push(url); authorizations.push(options.headers.Authorization); const next = responses.shift(); if (next instanceof Error) throw next; const status = next?.httpStatus ?? 200; return { status, ok: status >= 200 && status < 300, json: async () => next?.httpStatus ? next.body ?? [] : next ?? [] } }
  })
  return { elements, events, sockets, timers, requests, storage, location, authorizations, get reloads() { return reloads } }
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


test('default inbox stays at 20 newest rows and loading history resumes from the visible cursor', async () => {
  const message = id => ({ id, receivedAt: 1000 + id, text: 'Message ' + id })
  const b = browser([
    Array.from({ length: 20 }, (_, i) => message(40 - i)),
    [message(41), message(42), message(43)],
    Array.from({ length: 20 }, (_, i) => message(23 - i)),
    [message(44)]
  ])
  await tick()
  assert.equal(b.elements.get('messages').children.length, 20)
  b.sockets[0].emit('message', { data: '{"type":"inbox_changed"}' }); await tick()
  let rows = b.elements.get('messages').children
  assert.equal(rows.length, 20)
  assert.equal(rows[0].children[1].textContent, 'Message 43')
  assert.equal(rows.at(-1).children[1].textContent, 'Message 24')
  b.elements.get('older').listeners.click(); await tick()
  assert.equal(b.requests.at(-1), '/api/messages?before=24')
  rows = b.elements.get('messages').children
  assert.equal(rows.length, 40)
  assert.equal(rows.at(-1).children[1].textContent, 'Message 4')
  b.sockets[0].emit('message', { data: '{"type":"inbox_changed"}' }); await tick()
  rows = b.elements.get('messages').children
  assert.equal(rows.length, 41)
  assert.equal(rows[0].children[1].textContent, 'Message 44')
  assert.equal(rows.at(-1).children[1].textContent, 'Message 4')
})


test('missing or malformed private links explain authentication without polling or opening sockets', async () => {
  for (const hash of ['', '#token=', '#token=bad', '#token=' + 'a'.repeat(64) + '&token=' + 'b'.repeat(64)]) {
    const b = browser([], { hash }); await tick()
    assert.equal(b.requests.length, 0); assert.equal(b.sockets.length, 0); assert.equal(b.timers.size, 0)
    assert.equal(b.elements.get('connection-label').textContent, 'Private link required')
    assert.match(b.elements.get('status').textContent, /full private inbox link/)
    assert.equal(b.elements.get('refresh').disabled, true)
    b.elements.get('refresh').listeners.click(); await tick()
    assert.equal(b.requests.length, 0)
  }
})
test('private token survives a page reload within the tab session and does not stay in the address bar', async () => {
  const first = browser([[]]); await tick()
  assert.equal(first.location.hash, '')
  assert.equal(first.storage.get('inbox-token'), 'a'.repeat(64))
  const reloaded = browser([[]], { hash: '', savedToken: first.storage.get('inbox-token') }); await tick()
  assert.equal(reloaded.authorizations[0], 'Bearer ' + 'a'.repeat(64))
  assert.equal(reloaded.sockets.length, 1)
})
test('unauthorized reads stop retries, clear the stale token and retain the correct status after late socket events', async () => {
  const b = browser([{ httpStatus: 401 }]); await tick()
  assert.equal(b.requests.length, 1); assert.equal(b.timers.size, 0)
  assert.equal(b.storage.has('inbox-token'), false)
  assert.equal(b.elements.get('connection-label').textContent, 'Private link required')
  assert.equal(b.elements.get('refresh').disabled, true)
  assert.equal(b.sockets.length, 1); assert.equal(b.sockets[0].closed, 1)
  b.sockets[0].emit('close'); b.sockets[0].emit('message', { data: '{"type":"ready"}' }); b.events.pageshow({ persisted: true }); await tick()
  assert.equal(b.requests.length, 1); assert.equal(b.timers.size, 0); assert.equal(b.sockets.length, 1)
  assert.equal(b.elements.get('connection-label').textContent, 'Private link required')
})
test('opening a new full private link in the existing tab reloads to initialize its token', async () => {
  const b = browser([], { hash: '' }); await tick()
  b.location.hash = '#token=' + 'b'.repeat(64)
  b.events.hashchange()
  assert.equal(b.reloads, 1)
})
test('a full link works for the current page when browser session storage is unavailable', async () => {
  const b = browser([[]], { storageBlocked: true }); await tick()
  assert.equal(b.authorizations[0], 'Bearer ' + 'a'.repeat(64))
  assert.equal(b.sockets.length, 1)
})

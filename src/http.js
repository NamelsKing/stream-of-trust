import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'

const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Stream of Trust · Inbox</title>
<style>html{color-scheme:light dark;font:16px system-ui}body{max-width:1100px;margin:48px auto;padding:0 24px}header{display:flex;justify-content:space-between;align-items:center;gap:20px}h1{font-size:26px;margin:0}p{color:light-dark(#555,#aaa)}button{font:inherit;cursor:pointer;padding:9px 16px;border:1px solid light-dark(#ccc,#555);border-radius:8px;background:transparent;color:inherit}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:24px 0}th,td{text-align:left;vertical-align:top;padding:16px 10px;border-bottom:1px solid light-dark(#ddd,#333)}th:first-child{width:175px}td:last-child{white-space:pre-wrap;overflow-wrap:anywhere}#status{min-height:24px}@media(max-width:550px){body{margin:24px auto;padding:0 12px}th:first-child{width:105px}td,th{padding:12px 6px}}</style>
<header><h1>Stream of Trust</h1><button id="refresh" type="button">Refresh</button></header>
<p>Your local, text-only inbox. Newest messages first. Dates are shown in your browser’s time zone.</p>
<p id="status" role="status">Loading messages…</p>
<table><thead><tr><th scope="col">Received</th><th scope="col">Message</th></tr></thead><tbody id="messages"></tbody></table>
<button id="older" type="button" hidden>Load older messages</button>
<script src="/app.js" defer></script></html>`

const js = `'use strict';
const incoming = new URLSearchParams(location.hash.slice(1)).get('token');
if (incoming) { sessionStorage.setItem('inbox-token', incoming); history.replaceState(null, '', '/'); }
const token = sessionStorage.getItem('inbox-token');
const tbody = document.getElementById('messages');
const status = document.getElementById('status');
const older = document.getElementById('older');
const refresh = document.getElementById('refresh');
let before = null;
async function load(reset) {
 refresh.disabled = older.disabled = true;
 try {
  const response = await fetch('/api/messages' + (!reset && before ? '?before=' + before : ''), { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', credentials: 'omit' });
  if (!response.ok) throw new Error();
  const messages = await response.json();
  if (reset) tbody.replaceChildren();
  for (const message of messages) {
   const row = document.createElement('tr');
   const date = document.createElement('td');
   const text = document.createElement('td');
   date.textContent = new Date(message.receivedAt).toLocaleString();
   text.textContent = message.text;
   row.append(date, text); tbody.append(row);
  }
  if (messages.length) before = messages[messages.length - 1].id;
  else if (reset) before = null;
  older.hidden = messages.length !== 50;
  status.textContent = tbody.children.length ? tbody.children.length + ' messages shown.' : 'No messages yet.';
 } catch { status.textContent = 'Could not load inbox. Reopen the private URL printed by the server, or check that it is still running.'; }
 finally { refresh.disabled = older.disabled = false; }
}
refresh.addEventListener('click', () => load(true));
older.addEventListener('click', () => load(false));
load(true);`

export async function startHttp(store, { port = 8787, token = randomBytes(32).toString('hex') } = {}) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid inbox token.')
  let requests = 0
  let windowStart = Date.now()
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 5000, headersTimeout: 5000, keepAliveTimeout: 1000 }, (request, response) => {
    const headers = {
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
      'Cross-Origin-Opener-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    }
    function send(code, body, type = 'text/plain; charset=utf-8') { response.writeHead(code, { ...headers, 'Content-Type': type }); response.end(body) }
    if (Date.now() - windowStart >= 60000) { requests = 0; windowStart = Date.now() }
    if (++requests > 600) return send(429, 'Too many requests.')
    const expectedHost = `127.0.0.1:${server.address().port}`
    if (request.headers.host !== expectedHost || (request.headers.origin && request.headers.origin !== `http://${expectedHost}`) || (request.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(request.headers['sec-fetch-site']))) return send(403, 'Forbidden.')
    if (request.method !== 'GET' || request.headers['transfer-encoding'] || (request.headers['content-length'] && request.headers['content-length'] !== '0')) return send(405, 'Method not allowed.')
    let url
    try { url = new URL(request.url, `http://${expectedHost}`) } catch { return send(400, 'Bad request.') }
    if (url.pathname === '/' && !url.search) return send(200, html, 'text/html; charset=utf-8')
    if (url.pathname === '/app.js' && !url.search) return send(200, js, 'text/javascript; charset=utf-8')
    if (url.pathname !== '/api/messages') return send(404, 'Not found.')
    const auth = request.headers.authorization
    const provided = typeof auth === 'string' ? Buffer.from(auth) : Buffer.alloc(0)
    const wanted = Buffer.from(`Bearer ${token}`)
    if (provided.length !== wanted.length || !timingSafeEqual(provided, wanted)) return send(401, 'Unauthorized.')
    if ([...url.searchParams.keys()].some(key => key !== 'before') || url.searchParams.getAll('before').length > 1) return send(400, 'Bad request.')
    const cursor = url.searchParams.get('before')
    if (cursor !== null && !/^[1-9][0-9]{0,15}$/.test(cursor)) return send(400, 'Bad request.')
    try { return send(200, JSON.stringify(store.list(cursor ? { before: Number(cursor) } : {})), 'application/json; charset=utf-8') }
    catch { return send(400, 'Bad request.') }
  })
  server.maxConnections = 32
  server.maxRequestsPerSocket = 100
  server.on('clientError', (_error, socket) => socket.destroy())
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}/#token=${token}`,
    close: () => new Promise((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections() })
  }
}

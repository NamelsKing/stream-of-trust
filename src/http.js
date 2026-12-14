import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'

export const INBOX_PAGE_SIZE = 20

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
<title>Stream of Trust</title>
<rect width="64" height="64" rx="14" fill="#151b26"/>
<g fill="none" stroke-width="3.5" stroke-linecap="round">
<path d="M8 36a24 24 0 0 1 48 0" stroke="#ff9daa"/>
<path d="M12 36a20 20 0 0 1 40 0" stroke="#ffc77d"/>
<path d="M16 36a16 16 0 0 1 32 0" stroke="#9fdcb7"/>
<path d="M20 36a12 12 0 0 1 24 0" stroke="#a7c7fb"/>
<path d="M24 36a8 8 0 0 1 16 0" stroke="#c6acf0"/>
</g>
<g fill="#e9edf5"><rect x="12" y="34" width="42" height="17" rx="8.5"/><circle cx="27" cy="33" r="11"/><circle cx="41" cy="36" r="10"/></g>
<g fill="#45445f"><circle cx="27" cy="39" r="1.5"/><circle cx="40" cy="39" r="1.5"/></g>
<path d="M30 43q4 4 8 0" fill="none" stroke="#45445f" stroke-width="2" stroke-linecap="round"/>
</svg>`

const themeJs = `(() => {
 let theme = 'dark';
 try { const saved = localStorage.getItem('stream-of-trust-theme'); if (saved === 'light' || saved === 'dark') theme = saved; } catch {}
 document.documentElement.dataset.theme = theme;
})();`

const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Stream of Trust · Inbox</title>
<link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg">
<script src="/theme.js"></script>
<style>
:root{color-scheme:dark;--page:#0d1017;--text:#e9edf5;--muted:#aab4c6;--subtle:#98a6bb;--panel:#151b26;--heading:#111722;--border:#2b3547;--line:#263043;--hover:#222c3c;--focus:#b3a1ff;--sky-start:#172333;--sky-mid:#251e32;--sky-end:#2c221f;--sky-text:#c3b4dc;--sky-strong:#d2c3e8;--cloud:#b9c5db;--cloud-face:#45445f;--letter:#332b3e;--letter-border:#9b88aa;--arrival:#3b321d;--rainbow-opacity:.22;font:16px system-ui;color:var(--text);background:var(--page)}:root[data-theme="light"]{color-scheme:light;--page:#f7f7fc;--text:#242737;--muted:#626579;--subtle:#686d80;--panel:#fff;--heading:#fcfcfe;--border:#dfe1ed;--line:#e6e8f0;--hover:#eeeff9;--focus:#7762bd;--sky-start:#edf5ff;--sky-mid:#f7effc;--sky-end:#fff5ec;--sky-text:#746781;--sky-strong:#665976;--cloud:#fff;--cloud-face:#766d95;--letter:#fff8e9;--letter-border:#a88eae;--arrival:#fff0ce;--rainbow-opacity:.5;}*{box-sizing:border-box}body{max-width:1120px;margin:64px auto;padding:0 28px}body:before{content:'';position:fixed;inset:0 0 auto;height:5px;background:linear-gradient(90deg,#ff9daa,#ffc77d,#ede58f,#9fdcb7,#a7c7fb,#c6acf0)}.header-actions{display:flex;align-items:center;gap:10px}.theme-toggle{white-space:nowrap}button:focus-visible{outline:3px solid var(--focus);outline-offset:3px}header{display:flex;justify-content:space-between;align-items:center;gap:20px}.eyebrow{font-size:12px;letter-spacing:.13em;text-transform:uppercase;font-weight:650;color:var(--subtle);margin:0 0 12px}h1{font-size:34px;letter-spacing:-.04em;margin:0}.subtitle{color:var(--muted);line-height:1.6;margin:14px 0 30px}.badge{display:inline-flex;align-items:center;gap:8px;font-size:13px;border:1px solid var(--border);border-radius:20px;padding:8px 12px;background:var(--panel);white-space:nowrap}.dot{width:7px;height:7px;border-radius:50%;background:#a2a4b4}.live .dot{background:#42a780}.toolbar{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:0 0 12px}#status{font-size:14px;color:var(--muted);margin:0}button{font:inherit;font-size:14px;cursor:pointer;padding:9px 16px;border:1px solid var(--border);border-radius:9px;background:var(--panel);color:inherit}button:hover{background:var(--hover)}button:disabled{opacity:.5;cursor:wait}.table-wrap{border:1px solid var(--border);border-radius:14px;background:var(--panel);overflow:hidden;box-shadow:0 6px 25px #31336104}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{text-align:left;vertical-align:top;padding:22px 24px;border-bottom:1px solid var(--line)}th{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--subtle);background:var(--heading)}th:first-child{width:220px}td:first-child{font-size:13px;color:var(--muted);line-height:1.7}td:last-child{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.7;font-size:15px}tr:last-child td{border-bottom:0}#empty{text-align:center;padding:58px 24px;color:var(--muted)}#older{margin:18px 0}footer{margin:26px 0;color:var(--subtle);font-size:12px;line-height:1.7}@media(max-width:600px){body{margin:32px auto;padding:0 14px}h1{font-size:27px}th:first-child{width:115px}td,th{padding:16px 12px}header{align-items:flex-start}.header-actions{flex-direction:column;align-items:flex-end;gap:8px}.badge{font-size:12px;padding:7px 9px}}
.sky{position:relative;height:130px;margin:0 0 16px;border:1px solid var(--border);border-radius:16px;background:linear-gradient(115deg,var(--sky-start),var(--sky-mid) 58%,var(--sky-end));overflow:hidden}.sky:before{content:'';position:absolute;width:170px;height:170px;border:9px solid #f5c2d5;border-radius:50%;left:-50px;top:66px;box-shadow:0 0 0 8px #f8dcb9,0 0 0 16px #f7edc1,0 0 0 24px #d5eddf,0 0 0 32px #d9e7fa;opacity:var(--rainbow-opacity)}.delivery-cloud{position:absolute;left:54px;top:48px;width:110px;height:39px;border-radius:30px;background:var(--cloud);box-shadow:0 8px 18px #9ca5c624;z-index:2}.delivery-cloud:before,.delivery-cloud:after{content:'';position:absolute;background:var(--cloud);border-radius:50%;z-index:-1}.delivery-cloud:before{width:58px;height:58px;left:17px;top:-29px}.delivery-cloud:after{width:47px;height:47px;right:9px;top:-20px}.cloud-face{position:absolute;left:48px;top:8px;width:17px;height:12px;border-bottom:2px solid var(--cloud-face);border-radius:0 0 50% 50%}.cloud-face:before,.cloud-face:after{content:'';position:absolute;top:0;width:3px;height:4px;border-radius:50%;background:var(--cloud-face)}.cloud-face:before{left:-6px}.cloud-face:after{right:-6px}.cloud-letter{position:absolute;left:95px;top:52px;width:31px;height:24px;border:1px solid var(--letter-border);border-radius:5px;background:var(--letter);opacity:0;z-index:3;box-shadow:0 5px 10px #a99abb25}.cloud-letter:before{content:'';position:absolute;width:16px;height:16px;left:6px;top:-8px;border-right:1px solid var(--letter-border);border-bottom:1px solid var(--letter-border);transform:rotate(45deg)}.sky-copy{position:absolute;left:198px;right:22px;top:29px;font-size:13px;color:var(--sky-text);line-height:1.55}.sky-copy strong{display:block;color:var(--sky-strong);font-size:11px;font-weight:650;letter-spacing:.1em;text-transform:uppercase;margin-bottom:5px}.fresh td{animation:arrival-glow 1.8s ease-out}@keyframes arrival-glow{from{background:var(--arrival)}to{background:var(--panel)}}@media(prefers-reduced-motion:reduce){.fresh td{animation:none}}@media(max-width:600px){.sky{height:124px}.delivery-cloud{left:32px}.cloud-letter{left:73px}.sky-copy{left:165px;right:14px;top:24px;font-size:12px}}

</style>
<header><div><p class="eyebrow">🌈 A little room for honest feedback</p><h1>Stream of Trust</h1></div><div class="header-actions"><button class="theme-toggle" id="theme-toggle" type="button" aria-label="Switch to light theme">☀ Light theme</button><span class="badge" id="connection"><span class="dot" aria-hidden="true"></span><span id="connection-label">Connecting…</span></span></div></header>
<p class="subtitle">Your private, local inbox. Newest messages first. New feedback appears here automatically.</p>
<div class="toolbar"><p id="status" role="status">Loading messages…</p><button id="refresh" type="button">Sync now</button></div>
<div class="sky" aria-hidden="true"><div class="delivery-cloud" id="delivery-cloud"><span class="cloud-face"></span></div><div class="cloud-letter" id="cloud-letter"></div><div class="sky-copy"><strong>Inbox forecast</strong><span id="sky-caption">A little cloud for things worth saying.</span></div></div>
<div class="table-wrap"><table><thead><tr><th scope="col">Received</th><th scope="col">Message</th></tr></thead><tbody id="messages"></tbody></table><div id="empty" hidden>No feedback yet. A little space for something worth saying.</div></div>
<button id="older" type="button" hidden>Load more history</button>
<footer>Only on this computer · Plain text, safely displayed · Dates use your browser’s time zone<br>Keep your private inbox URL to yourself. Share only the server public key.</footer>
<script src="/app.js" defer></script></html>`

const js = `'use strict';
const pageSize = ${INBOX_PAGE_SIZE};
const themeToggle = document.getElementById('theme-toggle');
function themeButton() {
 const dark = document.documentElement.dataset.theme !== 'light';
 themeToggle.textContent = dark ? '☀ Light theme' : '☾ Dark theme';
 themeToggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}
themeButton();
themeToggle.addEventListener('click', () => {
 const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
 document.documentElement.dataset.theme = theme;
 try { localStorage.setItem('stream-of-trust-theme', theme); } catch {}
 themeButton();
});
const tbody = document.getElementById('messages');
const status = document.getElementById('status');
const older = document.getElementById('older');
const refresh = document.getElementById('refresh');
const connection = document.getElementById('connection');
const connectionLabel = document.getElementById('connection-label');
const empty = document.getElementById('empty');
const cloud = document.getElementById('delivery-cloud');
const letter = document.getElementById('cloud-letter');
const skyCaption = document.getElementById('sky-caption');
const rendered = new Map();
let before = null, newest = 0, busy = false, pending = false, initialized = false, hasOlder = false, historyExpanded = false;
let socket, retry, fetchRetry, delay = 500, stopped = false, authRequired = false;
const tokenFormat = /^[a-f0-9]{64}$/;
const incomingParams = new URLSearchParams(location.hash.slice(1));
let token = null;
if (incomingParams.has('token')) {
 const incoming = incomingParams.get('token');
 history.replaceState(null, '', '/');
 if (incomingParams.getAll('token').length === 1 && tokenFormat.test(incoming)) {
  token = incoming;
  try { sessionStorage.setItem('inbox-token', token); } catch {}
 } else { try { sessionStorage.removeItem('inbox-token'); } catch {} }
} else {
 try { const saved = sessionStorage.getItem('inbox-token'); if (tokenFormat.test(saved)) token = saved; else if (saved) sessionStorage.removeItem('inbox-token'); } catch {}
}
function privateLinkRequired(message) {
 authRequired = true; pending = false;
 clearTimeout(retry); clearTimeout(fetchRetry);
 const previous = socket; socket = null; previous?.close();
 connection.classList.remove('live'); connectionLabel.textContent = 'Private link required';
 status.textContent = message;
 skyCaption.textContent = 'This cloud needs your private link.';
 refresh.disabled = older.disabled = true;
 try { if (sessionStorage.getItem('inbox-token') === token) sessionStorage.removeItem('inbox-token'); } catch {}
}
function animate(element, frames, options) {
 if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || typeof element.animate !== 'function') return;
 for (const active of element.getAnimations()) active.cancel();
 element.animate(frames, options);
}
function cloudPuff(delivered = false) {
 animate(cloud, [{transform:'translateY(0) scale(1)'},{transform:'translateY(-7px) scale(1.06, .94)',offset:.3},{transform:'translateY(2px) scale(.97, 1.04)',offset:.65},{transform:'translateY(0) scale(1)'}], {duration:1000,easing:'ease-in-out'});
 animate(letter, [{transform:'translateY(-23px) scale(.35) rotate(-12deg)',opacity:0},{transform:'translateY(-38px) scale(1) rotate(8deg)',opacity:1,offset:.3},{transform:'translate(18px, 30px) scale(1) rotate(-6deg)',opacity:1,offset:.72},{transform:'translate(34px, 64px) scale(.8) rotate(12deg)',opacity:0}], {duration:delivered ? 1350 : 1100,easing:'ease-in-out'});
}
function row(message, prepend) {
 if (rendered.has(message.id)) return;
 const tr = document.createElement('tr');
 const date = document.createElement('td');
 const text = document.createElement('td');
 date.textContent = new Date(message.receivedAt).toLocaleString();
 text.textContent = message.text;
 tr.append(date, text);
 if (prepend) tbody.prepend(tr); else tbody.append(tr);
 rendered.set(message.id, tr);
 if (prepend && !historyExpanded && rendered.size > pageSize) {
  const oldest = Math.min(...rendered.keys());
  rendered.get(oldest).remove(); rendered.delete(oldest);
  before = Math.min(...rendered.keys()); hasOlder = true;
 }
 newest = Math.max(newest, message.id);
 return tr;
}
async function load(mode) {
 if (stopped || authRequired) return;
 if (busy) { if (mode === 'live') pending = true; return; }
 if (mode === 'live' && !initialized) { pending = true; return; }
 busy = true; refresh.disabled = older.disabled = true;
 try {
  let more;
  const arrivals = [];
  do {
   const query = mode === 'live' ? '?after=' + newest : mode === 'older' && before ? '?before=' + before : '';
   const response = await fetch('/api/messages' + query, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', credentials: 'omit' });
   if (response.status === 401) { privateLinkRequired('This private link is missing or expired. Open the full current inbox link printed by the server, including #token=… .'); return; }
   if (!response.ok) throw new Error();
   const messages = await response.json();
   if (mode === 'initial') { tbody.replaceChildren(); rendered.clear(); newest = 0; before = null; historyExpanded = false; }
   for (const message of messages) {
    const added = row(message, mode === 'live');
    if (added && mode === 'live') { arrivals.push(added); if (arrivals.length > 3) arrivals.shift(); }
   }
   more = messages.length === pageSize;
   if (mode === 'older' && messages.length) historyExpanded = true;
   if (mode !== 'live') { before = messages.length ? messages[messages.length - 1].id : before; hasOlder = more; }
  } while (mode === 'live' && more);
  if (arrivals.length) {
   cloudPuff(true);
   for (const added of arrivals) {
    added.classList.add('fresh');
    animate(added, [{opacity:0,transform:'translateY(-14px) scale(.98)'},{opacity:1,transform:'translateY(3px) scale(1.005)',offset:.7},{opacity:1,transform:'translateY(0) scale(1)'}], {duration:650,easing:'ease-out'});
   }
   skyCaption.textContent = 'Fresh feedback, with a little extra fluff.';
  } else if (mode !== 'older') skyCaption.textContent = "Clear skies. You're all caught up.";
  initialized = true;
  older.hidden = !hasOlder;
  empty.hidden = rendered.size !== 0;
  status.textContent = rendered.size ? rendered.size + ' messages shown · newest first' : 'Your inbox is ready.';
 } catch { skyCaption.textContent = 'A little cloudy. Try syncing again.'; status.textContent = 'Could not load inbox. Reopen the private URL printed by the server, or check that it is still running.'; if (!stopped && !authRequired) fetchRetry = setTimeout(() => load(initialized ? 'live' : 'initial'), 3000); }
 finally { busy = false; refresh.disabled = older.disabled = authRequired; if (pending && initialized && !stopped && !authRequired) { pending = false; void load('live'); } }
}
function connect() {
 if (stopped || authRequired || !token) return;
 clearTimeout(retry);
 const current = new WebSocket('ws://' + location.host + '/events', ['sot.v1', 'sot-auth.' + token]);
 socket = current;
 current.addEventListener('open', () => { if (socket !== current) return; delay = 500; connection.classList.add('live'); connectionLabel.textContent = 'Live updates'; });
 current.addEventListener('message', event => { if (socket === current && (event.data === '{"type":"inbox_changed"}' || event.data === '{"type":"ready"}')) void load('live'); });
 current.addEventListener('close', () => {
  if (socket !== current) return;
  connection.classList.remove('live'); connectionLabel.textContent = stopped ? 'Paused' : 'Reconnecting…';
  if (!stopped && !authRequired) { retry = setTimeout(connect, delay); delay = Math.min(delay * 2, 30000); }
 });
 current.addEventListener('error', () => current.close());
}
refresh.addEventListener('click', () => { if (authRequired) return; skyCaption.textContent = 'Looking for a little silver lining…'; cloudPuff(); void load(initialized ? 'live' : 'initial'); });
older.addEventListener('click', () => load('older'));
window.addEventListener('pagehide', () => { stopped = true; clearTimeout(retry); clearTimeout(fetchRetry); const previous = socket; socket = null; previous?.close(); });
window.addEventListener('pageshow', event => { if (event.persisted) { stopped = false; void load(initialized ? 'live' : 'initial'); connect(); } });
window.addEventListener('hashchange', () => { if (new URLSearchParams(location.hash.slice(1)).has('token')) location.reload(); });
if (!token) privateLinkRequired('Open the full private inbox link printed by the server, including #token=… . The plain localhost address cannot unlock the inbox.');
else { void load('initial'); connect(); }`

export async function startHttp(store, { port = 8787, host = '127.0.0.1', token = randomBytes(32).toString('hex'), recipient = null } = {}) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid inbox token.')
  if (!['127.0.0.1', '0.0.0.0'].includes(host)) throw new Error('Invalid inbox bind address.')
  if (recipient && (!/^[a-f0-9]{64}$/.test(recipient.publicKey) || !Number.isSafeInteger(recipient.dhtPort) || recipient.dhtPort < 1024 || recipient.dhtPort > 65535)) throw new Error('Invalid local recipient metadata.')
  const recipientJson = recipient ? JSON.stringify({ v: 1, publicKey: recipient.publicKey, dhtPort: recipient.dhtPort }) : null
  let requests = 0, windowStart = Date.now(), closing = false, closePromise
  const ws = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 128, maxFragments: 8, maxBufferedChunks: 16, handleProtocols: () => 'sot.v1' })
  const expectedHost = () => `127.0.0.1:${server.address().port}`
  function withinBudget() {
    if (Date.now() - windowStart >= 60000) { requests = 0; windowStart = Date.now() }
    return ++requests <= 600
  }
  function sameSite(request) {
    return request.headers.host === expectedHost() && (!request.headers.origin || request.headers.origin === `http://${expectedHost()}`) && (!request.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(request.headers['sec-fetch-site']))
  }
  function authenticated(value, expected) {
    const provided = typeof value === 'string' ? Buffer.from(value) : Buffer.alloc(0)
    const wanted = Buffer.from(expected)
    return provided.length === wanted.length && timingSafeEqual(provided, wanted)
  }
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 5000, headersTimeout: 5000, keepAliveTimeout: 1000 }, (request, response) => {
    const headers = {
      'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' ws://${expectedHost()}; img-src http://${expectedHost()}/favicon.svg; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin',
      'Cross-Origin-Opener-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
    }
    function send(code, body, type = 'text/plain; charset=utf-8') { response.writeHead(code, { ...headers, 'Content-Type': type }); response.end(body) }
    if (!withinBudget()) return send(429, 'Too many requests.')
    if (!sameSite(request)) return send(403, 'Forbidden.')
    if (request.method !== 'GET' || request.headers['transfer-encoding'] || (request.headers['content-length'] && request.headers['content-length'] !== '0')) return send(405, 'Method not allowed.')
    let url
    try { url = new URL(request.url, `http://${expectedHost()}`) } catch { return send(400, 'Bad request.') }
    if (url.pathname === '/' && !url.search) return send(200, html, 'text/html; charset=utf-8')
    if (url.pathname === '/favicon.svg' && !url.search) {
      response.writeHead(200, { ...headers, 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; script-src 'none'; sandbox" })
      return response.end(favicon)
    }
    if (url.pathname === '/theme.js' && !url.search) return send(200, themeJs, 'text/javascript; charset=utf-8')
    if (url.pathname === '/app.js' && !url.search) return send(200, js, 'text/javascript; charset=utf-8')
    if (url.pathname === '/recipient.json' && !url.search && recipientJson) return send(200, recipientJson, 'application/json; charset=utf-8')
    if (url.pathname !== '/api/messages') return send(404, 'Not found.')
    if (!authenticated(request.headers.authorization, `Bearer ${token}`)) return send(401, 'Unauthorized.')
    const keys = [...url.searchParams.keys()]
    if (keys.length > 1 || keys.some(key => !['before', 'after'].includes(key))) return send(400, 'Bad request.')
    const field = keys[0], cursor = field ? url.searchParams.get(field) : null
    if (cursor !== null && !/^(0|[1-9][0-9]{0,15})$/.test(cursor)) return send(400, 'Bad request.')
    try { return send(200, JSON.stringify(store.list({ ...(field ? { [field]: Number(cursor) } : {}), limit: INBOX_PAGE_SIZE })), 'application/json; charset=utf-8') }
    catch { return send(400, 'Bad request.') }
  })
  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {})
    function deny(code) { socket.end(`HTTP/1.1 ${code}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); socket.setTimeout(1000, () => socket.destroy()) }
    if (closing || !withinBudget() || ws.clients.size >= 8) return deny('429 Too Many Requests')
    if (!sameSite(request) || request.headers.origin !== `http://${expectedHost()}`) return deny('403 Forbidden')
    if (request.method !== 'GET' || request.url !== '/events' || request.headers['transfer-encoding'] || (request.headers['content-length'] && request.headers['content-length'] !== '0')) return deny('400 Bad Request')
    const protocols = request.headers['sec-websocket-protocol']?.split(',').map(value => value.trim()) ?? []
    if (protocols.length !== 2 || protocols[0] !== 'sot.v1' || !authenticated(protocols[1], `sot-auth.${token}`)) return deny('401 Unauthorized')
    ws.handleUpgrade(request, socket, head, client => {
      client.alive = true
      client.on('error', () => {})
      client.on('pong', () => { client.alive = true })
      client.on('message', () => client.close(1008, 'Read-only inbox.'))
      client.send('{"type":"ready"}')
    })
  })
  const heartbeat = setInterval(() => {
    for (const client of ws.clients) {
      if (!client.alive || client.bufferedAmount > 65536) { client.terminate(); continue }
      client.alive = false
      client.ping()
    }
  }, 30000)
  heartbeat.unref()
  server.maxConnections = 32
  server.maxRequestsPerSocket = 100
  server.on('clientError', (_error, socket) => socket.destroy())
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, () => { server.off('error', reject); resolve() })
    })
  } catch (error) { clearInterval(heartbeat); ws.close(); throw error }
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}/#token=${token}`,
    notify() {
      for (const client of ws.clients) {
        if (client.bufferedAmount > 65536) { client.terminate(); continue }
        if (client.readyState === WebSocket.OPEN) client.send('{"type":"inbox_changed"}', error => { if (error) client.terminate() })
      }
    },
    close() {
      if (closePromise) return closePromise
      closing = true
      clearInterval(heartbeat)
      for (const client of ws.clients) client.terminate()
      closePromise = Promise.all([
        new Promise(resolve => ws.close(resolve)),
        new Promise((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections() })
      ])
      return closePromise
    }
  }
}

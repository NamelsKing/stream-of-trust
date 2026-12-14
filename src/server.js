import DHT from 'hyperdht'
import { config } from './config.js'
import { InboxStore } from './store.js'
import { stateDirectory, identity, databasePath, lockDirectory } from './state.js'
import { frame, readFrame, submission } from './protocol.js'
import { startHttp } from './http.js'

export async function startServer({ dataDir, settings = {}, dhtOptions = {}, now, signal, httpHost = '127.0.0.1', onStatus = () => {} } = {}) {
  signal?.throwIfAborted()
  const options = config(settings)
  const dir = stateDirectory(dataDir)
  const unlock = lockDirectory(dir)
  const sockets = new Set()
  let store, node, listener, http
  let closing = false
  let closePromise
  let failedStorage = false
  // Avoid repeated SQLite work while the global attempt circuit is open.
  let blockedUntil = 0
  let burstStart = performance.now()
  let burstCount = 0
  const pending = new Map()
  const clock = now || Date.now
  function close() {
    if (closePromise) return closePromise
    closing = true
    signal?.removeEventListener('abort', aborted)
    closePromise = (async () => {
    for (const timer of pending.values()) clearTimeout(timer)
    pending.clear()
    for (const socket of sockets) socket.destroy()
    const results = await Promise.allSettled([http?.close(), node?.destroy({ force: true })])
    try { store?.close() } finally { unlock() }
    const failure = results.find(result => result.status === 'rejected')
    if (failure) throw failure.reason
    })()
    return closePromise
  }
  const aborted = () => { void close().catch(() => {}) }
  signal?.addEventListener('abort', aborted, { once: true })
  try {
    const keys = identity(dir)
    store = new InboxStore(databasePath(dir), options, { now: clock })
    node = new DHT({ ephemeral: true, ...dhtOptions })
    node.on('error', () => onStatus('network_error'))
    listener = node.createServer({
      shareLocalAddress: false,
      firewall(_remoteKey, payload) {
        if (closing || failedStorage || clock() < blockedUntil) return true
        // Optional LAN hints are unnecessary for this application. Normalize their
        // documented optional form before the dependency continues admission.
        if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.version !== 1) return true
        if (payload.addresses4 != null && !Array.isArray(payload.addresses4)) return true
        payload.addresses4 = []
        const tick = performance.now()
        if (tick - burstStart >= 1000) { burstStart = tick; burstCount = 0 }
        if (++burstCount > options.burstLimit) return true
        try {
          if (!store.attempt()) { blockedUntil = clock() + 60000; return true }
        } catch { failedStorage = true; onStatus('storage_error'); return true }
        return false
      },
      accept(remoteKey) {
        const key = remoteKey.toString('hex')
        if (closing || failedStorage || pending.has(key) || sockets.size + pending.size >= options.maxConnections) return false
        // HyperDHT invokes accept before opening a stream; reserve a slot for its handshake.
        const timer = setTimeout(() => pending.delete(key), options.timeoutMs)
        timer.unref()
        pending.set(key, timer)
        return true
      }
    }, socket => {
      const key = socket.remotePublicKey.toString('hex')
      clearTimeout(pending.get(key))
      pending.delete(key)
      if (closing || sockets.size >= options.maxConnections) { socket.destroy(); return }
      sockets.add(socket)
      socket.on('error', () => {})
      socket.once('close', () => sockets.delete(socket))
      const deadline = setTimeout(() => socket.destroy(), options.timeoutMs + 1000)
      socket.once('close', () => clearTimeout(deadline))
      void handle(socket)
    })
    listener.on('error', () => onStatus('network_error'))
    async function handle(socket) {
      let result
      try {
        const request = await readFrame(socket, { maxBytes: options.maxTextBytes * 6 + 128, timeoutMs: options.timeoutMs })
        const text = submission(request, options.maxTextBytes)
        result = store.accept(text)
        if (result.ok) result = { ok: true, receivedAt: result.receivedAt }
        if (result.ok) { http?.notify(); onStatus('message_received') }
      } catch (error) {
        const safe = ['invalid_message', 'frame_too_large', 'extra_data', 'incomplete_frame', 'timeout', 'connection_failed']
        if (!safe.includes(error.message)) { failedStorage = true; onStatus('storage_error') }
        result = { ok: false, code: safe.includes(error.message) ? 'invalid_message' : 'storage_unavailable' }
      }
      if (!socket.destroyed) {
        try { socket.end(frame({ v: 1, ...result })) } catch { socket.destroy() }
      }
    }
    await listener.listen(keys)
    signal?.throwIfAborted()
    http = await startHttp(store, { port: options.httpPort, host: httpHost, recipient: { publicKey: keys.publicKey.toString('hex'), dhtPort: node.localAddress().port } })
    if (closing || signal?.aborted) {
      await http.close()
      signal?.throwIfAborted()
      throw new Error('Server stopped during startup.')
    }
    return { publicKey: keys.publicKey.toString('hex'), inboxUrl: http.url, store, node, close }
  } catch (error) { signal?.removeEventListener('abort', aborted); await close(); throw error }
}

import DHT from 'hyperdht'
import { get } from 'node:http'
import { frame, publicKey, readFrame, validateText } from './protocol.js'

// Discover only public routing metadata on loopback. Noise still authenticates the recipient.
async function localRoute(serverKey, port) {
  return new Promise(resolve => {
    let body = '', bytes = 0, finished = false
    const finish = value => { if (finished) return; finished = true; clearTimeout(timer); request.destroy(); resolve(value) }
    const request = get({ hostname: '127.0.0.1', port, path: '/recipient.json', agent: false }, response => {
      if (response.statusCode !== 200 || !response.headers['content-type']?.startsWith('application/json')) { finish(null); return }
      response.on('data', chunk => { bytes += chunk.length; if (bytes > 512) finish(null); else body += chunk.toString() })
      response.on('error', () => finish(null))
      response.on('end', () => {
        try {
          const info = JSON.parse(body)
          finish(info?.v === 1 && info.publicKey === serverKey && Number.isSafeInteger(info.dhtPort) && info.dhtPort >= 1024 && info.dhtPort <= 65535 ? info.dhtPort : null)
        } catch { finish(null) }
      })
    })
    const timer = setTimeout(() => finish(null), 300)
    request.on('error', () => finish(null))
  })
}

export async function sendMessage(serverKey, text, { timeoutMs = 15000, dhtOptions = {}, localInboxPort = 8787 } = {}) {
  const key = publicKey(serverKey)
  validateText(text, 65536)
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) throw new Error('Invalid connection timeout.')
  if (!Number.isSafeInteger(localInboxPort) || localInboxPort < 0 || localInboxPort > 65535) throw new Error('Invalid local inbox port.')
  const localPort = localInboxPort ? await localRoute(key.toString('hex'), localInboxPort) : null
  const node = new DHT({ ephemeral: true, keyPair: DHT.keyPair(), ...dhtOptions })
  node.on('error', () => {})
  let socket
  const deadline = setTimeout(() => { socket?.destroy(); void node.destroy({ force: true }) }, timeoutMs)
  try {
    socket = node.connect(key, { keyPair: DHT.keyPair(), localConnection: false, ...(localPort ? { relayAddresses: [{ host: '127.0.0.1', port: localPort }] } : {}) })
    socket.on('error', () => {})
    // Send only after Noise has authenticated the exact supplied server key.
    await new Promise((resolve, reject) => {
      socket.once('open', resolve)
      socket.once('error', () => reject(new Error('Could not connect to the server.')))
      socket.once('close', () => reject(new Error('Connection closed before the server was ready.')))
    })
    const response = readFrame(socket, { maxBytes: 1024, timeoutMs })
    socket.write(frame({ v: 1, text }))
    const result = await response
    const codes = ['window_limit', 'daily_limit', 'inbox_full', 'invalid_message', 'storage_unavailable']
    if (!result || result.v !== 1 || typeof result.ok !== 'boolean') throw new Error('Invalid server response.')
    if (!result.ok && !codes.includes(result.code)) throw new Error('Invalid server response.')
    if (result.ok && !Number.isSafeInteger(result.receivedAt)) throw new Error('Invalid server response.')
    return result
  } finally {
    clearTimeout(deadline)
    socket?.destroy()
    await node.destroy({ force: true })
  }
}

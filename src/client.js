import DHT from 'hyperdht'
import { frame, publicKey, readFrame, validateText } from './protocol.js'

export async function sendMessage(serverKey, text, { timeoutMs = 15000, dhtOptions = {} } = {}) {
  const key = publicKey(serverKey)
  validateText(text, 65536)
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) throw new Error('Invalid connection timeout.')
  const node = new DHT({ ephemeral: true, keyPair: DHT.keyPair(), ...dhtOptions })
  node.on('error', () => {})
  let socket
  const deadline = setTimeout(() => { socket?.destroy(); void node.destroy({ force: true }) }, timeoutMs)
  try {
    socket = node.connect(key, { keyPair: DHT.keyPair(), localConnection: false })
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

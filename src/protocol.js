import { TextDecoder } from 'node:util'

export const MAX_FRAME_BYTES = 400000
export const PROTOCOL_VERSION = 1
const decoder = new TextDecoder('utf-8', { fatal: true })

export function publicKey(value) {
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{64}$/.test(value)) throw new Error('Server public key must be exactly 64 hexadecimal characters.')
  return Buffer.from(value, 'hex')
}

export function validateText(text, maxBytes = 16384) {
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('invalid_message')
  // Plain text only: no terminal escapes, NUL, binary control characters or malformed Unicode.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(text) || !text.isWellFormed()) throw new Error('invalid_message')
  return text.replace(/\r\n?/g, '\n')
}

export function submission(value, maxBytes) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== 'text,v' || value.v !== PROTOCOL_VERSION) throw new Error('invalid_message')
  return validateText(value.text, maxBytes)
}

export function frame(value) {
  const body = Buffer.from(JSON.stringify(value))
  if (body.length > MAX_FRAME_BYTES) throw new Error('frame_too_large')
  const header = Buffer.alloc(4)
  header.writeUInt32BE(body.length)
  return Buffer.concat([header, body])
}

// One bounded frame per connection. Never allocate using an untrusted advertised length.
export function readFrame(socket, { maxBytes = MAX_FRAME_BYTES, timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    let bytes = 0
    let expected = null
    let settled = false
    let buffer = Buffer.alloc(4)
    const timer = setTimeout(() => finish(new Error('timeout')), timeoutMs)
    function cleanup() {
      clearTimeout(timer)
      socket.off('data', onData)
      socket.off('error', onError)
      socket.off('end', onEnd)
      socket.off('close', onEnd)
    }
    function finish(error, value) {
      if (settled) return
      settled = true
      cleanup()
      socket.pause()
      if (error) reject(error)
      else resolve(value)
    }
    function onError() { finish(new Error('connection_failed')) }
    function onEnd() { finish(new Error('incomplete_frame')) }
    function onData(chunk) {
      if (bytes + chunk.length > maxBytes + 4) return finish(new Error('frame_too_large'))
      if (expected === null) {
        const headerBytes = Math.min(4 - bytes, chunk.length)
        chunk.copy(buffer, bytes, 0, headerBytes)
        bytes += headerBytes
        chunk = chunk.subarray(headerBytes)
      }
      if (expected === null && bytes === 4) {
        expected = buffer.readUInt32BE(0)
        if (expected < 2 || expected > maxBytes) return finish(new Error('frame_too_large'))
        const body = Buffer.alloc(expected + 4)
        buffer.copy(body)
        buffer = body
      }
      if (expected !== null && bytes + chunk.length > expected + 4) return finish(new Error('extra_data'))
      chunk.copy(buffer, bytes)
      bytes += chunk.length
      if (expected !== null && bytes >= expected + 4) {
        if (bytes !== expected + 4) return finish(new Error('extra_data'))
        try { finish(null, JSON.parse(decoder.decode(buffer.subarray(4)))) } catch { finish(new Error('invalid_message')) }
      }
    }
    socket.on('data', onData)
    socket.once('error', onError)
    socket.once('end', onEnd)
    socket.once('close', onEnd)
    socket.resume()
  })
}

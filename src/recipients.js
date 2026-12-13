import { constants, closeSync, existsSync, fsyncSync, fstatSync, lstatSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { stateDirectory } from './state.js'
import { publicKey } from './protocol.js'

export const defaultClientDir = () => join(homedir(), '.config', 'stream-of-trust')
const fileName = 'servers.json'
const allowed = value => value && typeof value === 'object' && !Array.isArray(value)
export function recipient(name, key) {
  if (typeof name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,63}$/u.test(name) || name !== name.trim()) throw new Error('Use a server name of 1–64 letters, numbers, spaces, dots, underscores, parentheses or hyphens.')
  return { name, publicKey: publicKey(key).toString('hex') }
}
function privateInfo(info) {
  if (!info.isFile() || (process.getuid && info.uid !== process.getuid()) || (info.mode & 0o077)) throw new Error('Client settings must be a private file owned by you.')
}
export function listRecipients(input = defaultClientDir()) {
  const dir = stateDirectory(input)
  let fd
  try { fd = openSync(join(dir, fileName), constants.O_RDONLY | constants.O_NOFOLLOW) }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
  try {
    const info = fstatSync(fd)
    privateInfo(info)
    if (info.size > 65536) throw new Error('Client settings are too large.')
    const data = JSON.parse(readFileSync(fd, 'utf8'))
    if (!allowed(data) || Object.keys(data).sort().join() !== 'servers,v' || data.v !== 1 || !Array.isArray(data.servers) || data.servers.length > 100) throw new Error('Invalid client settings.')
    const names = new Set()
    return data.servers.map(entry => {
      if (!allowed(entry) || Object.keys(entry).sort().join() !== 'name,publicKey') throw new Error('Invalid saved server.')
      const checked = recipient(entry.name, entry.publicKey)
      const id = checked.name.toLowerCase()
      if (names.has(id)) throw new Error('Duplicate saved server names.')
      names.add(id)
      return checked
    })
  } finally { closeSync(fd) }
}
function change(input, update) {
  const dir = stateDirectory(input ?? defaultClientDir())
  const lock = join(dir, 'client.lock')
  let lockFd
  try { lockFd = openSync(lock, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600) }
  catch (error) { if (error.code === 'EEXIST') throw new Error('Client settings are busy. After a crash, verify no client is saving settings before removing client.lock.'); throw error }
  const temporary = join(dir, `servers-${randomBytes(12).toString('hex')}.tmp`)
  let fd
  try {
    const servers = update(listRecipients(dir))
    if (servers.length > 100) throw new Error('At most 100 named servers can be saved.')
    fd = openSync(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
    const serialized = JSON.stringify({ v: 1, servers }) + '\n'
    if (Buffer.byteLength(serialized) > 65536) throw new Error('Client settings are too large.')
    writeFileSync(fd, serialized)
    fsyncSync(fd)
    closeSync(fd); fd = undefined
    // Refuse to replace an unexpected entry even if it appeared after the read.
    if (existsSync(join(dir, fileName))) privateInfo(lstatSync(join(dir, fileName)))
    renameSync(temporary, join(dir, fileName))
  } finally {
    if (fd !== undefined) closeSync(fd)
    try { unlinkSync(temporary) } catch (error) { if (error.code !== 'ENOENT') throw error }
    closeSync(lockFd)
    unlinkSync(lock)
  }
}
export function addRecipient(input, name, key) {
  const entry = recipient(name, key)
  change(input, servers => {
    if (servers.some(item => item.name.toLowerCase() === entry.name.toLowerCase())) throw new Error('That server name is already saved. Remove it explicitly before changing its key.')
    return [...servers, entry]
  })
  return entry
}
export function removeRecipient(input, name) {
  change(input, servers => {
    const remaining = servers.filter(entry => entry.name.toLowerCase() !== name.toLowerCase())
    if (remaining.length === servers.length) throw new Error('No saved server has that name.')
    return remaining
  })
}

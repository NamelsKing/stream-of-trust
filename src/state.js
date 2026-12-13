import { constants, closeSync, fchmodSync, fsyncSync, fstatSync, linkSync, lstatSync, mkdirSync, openSync, readSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import DHT from 'hyperdht'

export const defaultDataDir = () => join(homedir(), '.local', 'share', 'stream-of-trust')

function privateFile(path, create) {
  const fd = openSync(path, constants.O_RDWR | constants.O_NOFOLLOW | (create ? constants.O_CREAT | constants.O_EXCL : 0), 0o600)
  try {
    const info = fstatSync(fd)
    if (!info.isFile() || (process.getuid && info.uid !== process.getuid()) || (info.mode & 0o077)) throw new Error('State files must be owned by you and readable only by you.')
    return fd
  } catch (error) { closeSync(fd); throw error }
}

export function stateDirectory(input = defaultDataDir()) {
  const dir = resolve(input)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stat = lstatSync(dir)
  if (!stat.isDirectory() || stat.isSymbolicLink() || (process.getuid && stat.uid !== process.getuid()) || (stat.mode & 0o077)) throw new Error('Data directory must be owned by you with permissions 0700.')
  return dir
}

export function identity(dir) {
  const path = join(dir, 'server.key')
  let fd
  try { fd = privateFile(path, false) } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const temporary = join(dir, `identity-${randomBytes(12).toString('hex')}.key`)
    let tempFd
    try {
      tempFd = privateFile(temporary, true)
      writeFileSync(tempFd, randomBytes(32))
      fsyncSync(tempFd)
      closeSync(tempFd)
      tempFd = undefined
      try { linkSync(temporary, path) } catch (linkError) { if (linkError.code !== 'EEXIST') throw linkError }
    } finally {
      if (tempFd !== undefined) closeSync(tempFd)
      try { unlinkSync(temporary) } catch (cleanupError) { if (cleanupError.code !== 'ENOENT') throw cleanupError }
    }
    fd = privateFile(path, false)
  }
  try {
    const seed = Buffer.alloc(32)
    if (fstatSync(fd).size !== 32 || readSync(fd, seed, 0, 32, 0) !== 32) throw new Error('Invalid server identity file. Restore a trusted backup; do not overwrite it.')
    return DHT.keyPair(seed)
  } finally { closeSync(fd) }
}

export function databasePath(dir) {
  const path = join(dir, 'inbox.sqlite')
  let fd
  try { fd = privateFile(path, true) } catch (error) { if (error.code !== 'EEXIST') throw error; fd = privateFile(path, false) }
  try { fchmodSync(fd, 0o600) } finally { closeSync(fd) }
  return path
}

export function lockDirectory(dir) {
  const path = join(dir, 'server.lock')
  let fd
  try { fd = privateFile(path, true) } catch (error) {
    if (error.code === 'EEXIST') throw new Error('This inbox is locked. Stop its running server first. After a crash, verify no server is running before removing server.lock.')
    throw error
  }
  try { writeFileSync(fd, String(process.pid)) } catch (error) { unlinkSync(path); throw error } finally { closeSync(fd) }
  let released = false
  return () => { if (!released) { released = true; unlinkSync(path) } }
}

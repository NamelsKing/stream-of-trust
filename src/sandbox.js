import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtemp, mkdir, readFile, readdir, copyFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { createSocket } from 'node:dgram'
import { config } from './config.js'
import { stateDirectory } from './state.js'

const exec = promisify(execFile)
const root = fileURLToPath(new URL('../', import.meta.url))
export const runtimeFiles = ['Dockerfile', 'package.json', 'npm-shrinkwrap.json', 'bin/stream-of-trust.js', 'bin/sandbox-entry.js', ...['client', 'config', 'http', 'index', 'protocol', 'recipients', 'sandbox', 'server', 'state', 'store'].map(name => `src/${name}.js`)]
const cleanDockerEnv = { ...process.env }
for (const key of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete cleanDockerEnv[key]
export function localEndpoint(value) {
  if (typeof value !== 'string' || !value.startsWith('unix:///') || /[\r\n\0?#]/.test(value)) throw new Error('Use a local Docker Unix socket. Remote Docker engines are not allowed.')
  return value
}
async function dockerConnection() {
  let endpoint
  if (process.env.DOCKER_CONTEXT) {
    const result = await exec('docker', ['context', 'inspect', process.env.DOCKER_CONTEXT, '--format', '{{.Endpoints.docker.Host}}'], { timeout: 15000, env: cleanDockerEnv })
    endpoint = result.stdout.trim()
  } else if (process.env.DOCKER_HOST) endpoint = process.env.DOCKER_HOST
  else {
    const result = await exec('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { timeout: 15000, env: cleanDockerEnv })
    endpoint = result.stdout.trim()
  }
  localEndpoint(endpoint)
  const args = ['--host', endpoint]
  const call = (command, options = {}) => exec('docker', [...args, ...command], { timeout: 15000, maxBuffer: 1024 * 1024, env: cleanDockerEnv, ...options })
  const { stdout } = await call(['info', '--format', '{{.OSType}}'])
  if (stdout.trim() !== 'linux') throw new Error('The server sandbox requires a local Linux Docker engine.')
  return { call, args }
}
async function freePort() {
  const server = createServer()
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}
async function checkUdpPort(port) {
  const socket = createSocket({ type: 'udp4', reuseAddr: false })
  try {
    await new Promise((resolve, reject) => { socket.once('error', reject); socket.bind({ address: '0.0.0.0', port, exclusive: true }, resolve) })
  } catch { throw new Error(`UDP port ${port} is unavailable. Choose a free --dht-port; another P2P app may be using it.`) }
  finally { try { await new Promise(resolve => socket.close(resolve)) } catch {} }
}
export function sandboxArgs({ name, image, dir, settings, uid, gid }) {
  if (!Number.isSafeInteger(uid) || uid < 1 || !Number.isSafeInteger(gid) || gid < 0) throw new Error('Run the sandbox from an ordinary, non-root OS account.')
  if (/[\r\n,]/.test(dir)) throw new Error('The sandbox data path cannot contain commas or newlines.')
  return ['create', '--rm', '--init', '--log-driver=none', '--name', name, '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges:true', '--pids-limit=64', '--memory=256m', '--cpus=1', '--ulimit=nofile=1024:1024', '--stop-timeout=5', '--network=bridge', '--user', `${uid}:${gid}`, '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777', '--mount', `type=bind,src=${dir},dst=/data`, '--publish', `127.0.0.1:${settings.httpPort}:${settings.httpPort}/tcp`, '--publish', `${settings.dhtPort}:${settings.dhtPort}/udp`, '--env', `SOT_SETTINGS=${JSON.stringify(settings)}`, image]
}
export async function startSandbox({ dataDir, settings = {}, signal, onStatus = () => {} } = {}) {
  signal?.throwIfAborted()
  const options = { ...config(settings) }
  if (options.httpPort === 0) options.httpPort = await freePort()
  const uid = process.getuid?.(), gid = process.getgid?.()
  if (!uid) throw new Error('The sandbox requires macOS or Linux and an ordinary, non-root OS account.')
  await checkUdpPort(options.dhtPort)
  signal?.throwIfAborted()
  const dir = stateDirectory(dataDir)
  // Never mount a broad, pre-existing directory containing unrelated host files.
  const entries = await readdir(dir)
  if (entries.some(name => !['server.key', 'server.lock', 'inbox.sqlite', 'inbox.sqlite-journal', 'inbox.sqlite-wal', 'inbox.sqlite-shm'].includes(name))) throw new Error('Choose a dedicated inbox data directory; the sandbox refuses unrelated files.')
  let connection
  try { connection = await dockerConnection() }
  catch (error) {
    if (error.message?.includes('Remote Docker') || error.message?.includes('local Linux')) throw error
    throw new Error('Docker must be installed and running with a local Unix-socket engine. No unsandboxed server was started.')
  }
  const docker = connection.call
  const hash = createHash('sha256')
  for (const file of runtimeFiles) { hash.update(file); hash.update(await readFile(join(root, file))) }
  const image = `stream-of-trust-local:${hash.digest('hex').slice(0, 24)}`
  try { await docker(['image', 'inspect', image], { signal }) }
  catch {
    signal?.throwIfAborted()
    onStatus('sandbox_build')
    const context = await mkdtemp(join(tmpdir(), 'stream-of-trust-build-'))
    try {
      for (const file of runtimeFiles) { await mkdir(dirname(join(context, file)), { recursive: true }); await copyFile(join(root, file), join(context, file)) }
      await docker(['build', '--tag', image, context], { signal, timeout: 300000, maxBuffer: 4 * 1024 * 1024 })
    } catch { throw new Error('Could not build the pinned server sandbox. No unsandboxed server was started.') }
    finally { await rm(context, { recursive: true, force: true }) }
  }
  signal?.throwIfAborted()
  const name = 'stream-of-trust-' + randomBytes(10).toString('hex')
  await docker(sandboxArgs({ name, image, dir, settings: options, uid, gid }))
  if (signal?.aborted) { await docker(['rm', '--force', name]); signal.throwIfAborted() }
  const child = spawn('docker', [...connection.args, 'start', '--attach', name], { env: cleanDockerEnv, stdio: ['ignore', 'pipe', 'pipe'] })
  let closePromise, ready = false, output = ''
  const exited = new Promise(resolve => {
    child.once('error', () => resolve(1))
    child.once('exit', code => resolve(code ?? 1))
  })
  async function close() {
    if (!closePromise) closePromise = (async () => {
      try { await docker(['stop', '--time', '5', name], { timeout: 10000 }) } catch {}
      try { await docker(['rm', '--force', name], { timeout: 5000 }) } catch {}
      // A stop error may mean AutoRemove already removed it. Query the engine to
      // distinguish confirmed absence from an unavailable daemon/unknown outcome.
      let remaining
      try { remaining = (await docker(['ps', '--all', '--filter', `name=^/${name}$`, '--format', '{{.ID}}'], { timeout: 5000 })).stdout.trim() }
      catch { throw new Error('Could not verify sandbox shutdown. Check the local Docker engine before assuming the server stopped.') }
      if (remaining) throw new Error('The server container is still present. Stop it in your local Docker engine.')
      child.kill('SIGTERM') // Container absence is established; release a stale attach client if necessary.
      await exited
    })()
    return closePromise
  }
  const cleanup = () => { void close().catch(() => onStatus('sandbox_cleanup_error')) }

  const aborted = cleanup
  signal?.addEventListener('abort', aborted, { once: true })
  child.stderr.resume()
  const startup = new Promise((resolve, reject) => {
    const deadline = setTimeout(() => { reject(new Error('Sandbox startup timed out.')); cleanup() }, 60000)
    child.stdout.on('data', chunk => {
      output += chunk.toString()
      if (output.length > 16384) { reject(new Error('Unexpected sandbox output.')); cleanup(); return }
      let end
      while ((end = output.indexOf('\n')) !== -1) {
        const line = output.slice(0, end); output = output.slice(end + 1)
        if (line === 'message_received' || line === 'storage_error' || line === 'network_error') { onStatus(line); continue }
        if (ready) continue
        try {
          const info = JSON.parse(line)
          const url = new URL(info.inboxUrl)
          if (info.type !== 'ready' || !/^[a-f0-9]{64}$/.test(info.publicKey) || url.protocol !== 'http:' || url.host !== `127.0.0.1:${options.httpPort}` || url.pathname !== '/' || url.search || url.username || url.password || !/^#token=[a-f0-9]{64}$/.test(url.hash)) throw new Error()
          ready = true
          clearTimeout(deadline)
          resolve({ publicKey: info.publicKey, inboxUrl: info.inboxUrl, containerName: name, close, exited })
        } catch { reject(new Error('Unexpected sandbox startup response.')); cleanup() }
      }
    })
    void exited.then(code => {
      clearTimeout(deadline)
      signal?.removeEventListener('abort', aborted)
      if (!ready) reject(new Error('The server sandbox stopped before becoming ready. Check Docker, data-directory ownership and port availability.'))
      else if (code !== 0 && !closePromise) onStatus('sandbox_error')
    })
  })
  if (signal?.aborted) cleanup()
  return startup
}

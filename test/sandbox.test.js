import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createSocket } from 'node:dgram'
import { sendMessage } from '../src/client.js'
import { startSandbox, localEndpoint } from '../src/sandbox.js'

const exec = promisify(execFile)
test('sandbox rejects remote engines without starting a server', () => {
  for (const endpoint of ['tcp://127.0.0.1:2375', 'ssh://remote', 'npipe:////pipe/docker_engine', 'unix://relative', 'unix:///tmp/socket?remote=1']) assert.throws(() => localEndpoint(endpoint), /local Docker/)
  assert.equal(localEndpoint('unix:///var/run/docker.sock'), 'unix:///var/run/docker.sock')
})

async function udpSocket() {
  const socket = createSocket('udp4')
  await new Promise((resolve, reject) => { socket.once('error', reject); socket.bind(0, '0.0.0.0', resolve) })
  return socket
}
test('sandbox rejects an occupied host UDP port before starting or creating state', async () => {
  const socket = await udpSocket()
  const dir = await mkdtemp(join(tmpdir(), 'sot-port-'))
  try {
    await assert.rejects(startSandbox({ dataDir: join(dir, 'unused'), settings: { dhtPort: socket.address().port } }), /UDP port .* unavailable/)
    await assert.rejects(access(join(dir, 'unused')))
  } finally { socket.close(); await rm(dir, { recursive: true, force: true }) }
})
test('real default sandbox confines the server and shuts down without stale locks', { timeout: 360000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sot-sandbox-'))
  const outside = await mkdtemp(join(tmpdir(), 'sot-outside-'))
  const sentinel = join(outside, 'host-only.txt')
  await writeFile(sentinel, 'This file must never be mounted into the server.')
  const socket = await udpSocket()
  const dhtPort = socket.address().port
  await new Promise(resolve => socket.close(resolve))
  let server
  try {
    server = await startSandbox({ dataDir: dir, settings: { httpPort: 0, dhtPort } })
    const { stdout } = await exec('docker', ['inspect', server.containerName])
    const [container] = JSON.parse(stdout)
    assert.equal(container.HostConfig.ReadonlyRootfs, true)
    assert.deepEqual(container.HostConfig.CapDrop, ['ALL'])
    assert.ok(container.HostConfig.SecurityOpt.includes('no-new-privileges:true'))
    assert.equal(container.HostConfig.NetworkMode, 'bridge')
    assert.equal(container.HostConfig.PidsLimit, 64)
    assert.equal(container.HostConfig.Memory, 256 * 1024 * 1024)
    assert.equal(container.HostConfig.NanoCpus, 1000000000)
    assert.equal(container.HostConfig.LogConfig.Type, 'none')
    assert.equal(container.Config.User, `${process.getuid()}:${process.getgid()}`)
    const mounts = container.Mounts.filter(mount => mount.Type === 'bind')
    assert.equal(mounts.length, 1); assert.equal(mounts[0].Source, dir); assert.equal(mounts[0].Destination, '/data')
    const http = new URL(server.inboxUrl)
    assert.equal(container.HostConfig.PortBindings[`${http.port}/tcp`][0].HostIp, '127.0.0.1')
    const proof = `const fs=require('node:fs'); if(process.getuid()===0)process.exit(1); for(const p of ['/app/outside.txt', ${JSON.stringify(sentinel)}]) { try { fs.writeFileSync(p,'blocked'); process.exit(2) } catch(e) { if(!['EROFS','EACCES','ENOENT'].includes(e.code)) throw e } } if(fs.existsSync('/var/run/docker.sock'))process.exit(3); const status=fs.readFileSync('/proc/self/status','utf8'); if(!/^NoNewPrivs:\\s+1$/m.test(status)||!/^Seccomp:\\s+2$/m.test(status)||!/^CapEff:\\s+0+$/m.test(status))process.exit(4); console.log('confined');`
    assert.match((await exec('docker', ['exec', server.containerName, 'node', '-e', proof])).stdout, /confined/)
    assert.equal((await fetch(http.origin)).status, 200)
    assert.deepEqual(await (await fetch(http.origin + '/recipient.json')).json(), { v: 1, publicKey: server.publicKey, dhtPort })
    assert.equal((await fetch(http.origin + '/api/messages')).status, 401)
    assert.deepEqual(await (await fetch(http.origin + '/api/messages', { headers: { authorization: 'Bearer ' + http.hash.slice(7) } })).json(), [])
    const delivered = await sendMessage(server.publicKey, 'Synthetic host-to-container delivery.', { localInboxPort: Number(http.port), timeoutMs: 20000 })
    assert.equal(delivered.ok, true)
    const messages = await (await fetch(http.origin + '/api/messages', { headers: { authorization: 'Bearer ' + http.hash.slice(7) } })).json()
    assert.equal(messages.length, 1); assert.equal(messages[0].text, 'Synthetic host-to-container delivery.')
    await server.close(); await server.exited
    await assert.rejects(access(join(dir, 'server.lock')))
    await assert.rejects(exec('docker', ['inspect', server.containerName]))
    server = undefined
    // Cancel during the first asynchronous startup phase: no listener or lock may remain.
    const controller = new AbortController()
    const starting = startSandbox({ dataDir: dir, settings: { httpPort: 0, dhtPort }, signal: controller.signal })
    controller.abort()
    await assert.rejects(starting)
    await assert.rejects(access(join(dir, 'server.lock')))
  } finally { await server?.close(); await rm(dir, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }) }
})

// Internal container entry point. The public CLI always launches the hardened container.
import { startServer } from '../src/server.js'
import { config } from '../src/config.js'

const controller = new AbortController()
process.on('SIGINT', () => controller.abort())
process.on('SIGTERM', () => controller.abort())
let server
try {
  if (!process.env.SOT_SETTINGS || process.env.SOT_SETTINGS.length > 4096) throw new Error()
  const settings = config(JSON.parse(process.env.SOT_SETTINGS))
  server = await startServer({ dataDir: '/data', settings, signal: controller.signal, httpHost: '0.0.0.0', dhtOptions: { port: settings.dhtPort, anyPort: false }, onStatus: status => console.log(status) })
  console.log(JSON.stringify({ type: 'ready', publicKey: server.publicKey, inboxUrl: server.inboxUrl }))
  controller.signal.addEventListener('abort', () => { void server.close().catch(() => { process.exitCode = 1 }) }, { once: true })
  if (controller.signal.aborted) await server.close()
} catch {
  if (!controller.signal.aborted) { console.error('Sandbox server startup failed.'); process.exitCode = 1 }
  await server?.close()
}

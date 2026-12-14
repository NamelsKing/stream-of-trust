#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { startSandbox as startServer } from '../src/sandbox.js'
import { sendMessage } from '../src/client.js'
import { DEFAULTS, config } from '../src/config.js'
import { identity, stateDirectory } from '../src/state.js'
import { publicKey, validateText } from '../src/protocol.js'
import { addRecipient, listRecipients, removeRecipient } from '../src/recipients.js'

const help = `Stream of Trust — text-only feedback over encrypted HyperDHT

Usage:
  stream-of-trust                         Open the client picker
  stream-of-trust client [--data-dir PATH]
  stream-of-trust client add server [--name NAME --server PUBLIC_KEY]
  stream-of-trust client list-servers [--data-dir PATH]
  stream-of-trust client remove-server --name NAME [--data-dir PATH]
  stream-of-trust server [options]
  stream-of-trust public-key [--data-dir PATH]
  stream-of-trust send --server PUBLIC_KEY [--stdin]

send opens a multiline prompt on a terminal. Finish with Ctrl+D; Ctrl+C cancels.
--local-inbox-port NUMBER selects the local inbox HTTP port (default: 8787; 0 disables local discovery).
--stdin reads one UTF-8 message from standard input. No attachments or files are accepted.
The server key is always supplied by you; no recipient is baked into this package.

Server options (all optional):
  --data-dir PATH          Private local state (default: ~/.local/share/stream-of-trust)
  --config PATH            JSON file containing the numeric settings below
  --dht-port NUMBER        Sandbox UDP port (default: 49737)
  --http-port NUMBER       Local inbox port (default: 8787; 0 chooses a free port)
  --window-limit NUMBER    Accepted submissions per window (default: 5)
  --window-minutes NUMBER  Rolling window minutes (default: 30)
  --daily-limit NUMBER     Accepted submissions per UTC calendar day (default: 100)
  --hourly-attempts NUMBER  Admission attempts per rolling hour (default: 10000)
  --burst-limit NUMBER     Pre-storage admission checks per second (default: 20)
  --max-connections NUMBER Concurrent/handshaking connections (default: 16)
  --timeout-ms NUMBER      Connection lifetime in milliseconds (default: 10000)
  --max-text-bytes NUMBER  UTF-8 message size (default: 16384)
  --max-messages NUMBER    Stored message cap; reject when full (default: 10000)
  --max-database-mib NUM   SQLite file size cap (default: 256)

Privacy: no account, name, email or company login. Sender IPs are visible to
the server/network; use a trusted VPN to hide your real IP. Message wording
and timing can identify you. This is not a guarantee of absolute anonymity.
`

const mappings = Object.fromEntries(Object.keys(DEFAULTS).map(key => [key.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), key]))
const options = Object.fromEntries(['server', 'name', 'data-dir', 'config', 'local-inbox-port', ...Object.keys(mappings)].map(key => [key, { type: 'string' }]))
options.help = { type: 'boolean', short: 'h' }
options.stdin = { type: 'boolean' }
options.version = { type: 'boolean' }

function parse() {
  const { values, positionals } = parseArgs({ options, allowPositionals: true, strict: true })
  if (values.version) return { version: true }
  if (values.help || (positionals.length === 0 && !process.stdin.isTTY)) return { help: true }
  if (!positionals.length) positionals.push('client')
  const command = positionals.shift()
  let action = positionals.join(' ')
  if (command === 'client' && ['add server', 'add-server'].includes(action)) action = 'add-server'
  if (!['client', 'server', 'send', 'public-key'].includes(command) || (command !== 'client' && action) || (command === 'client' && !['', 'add-server', 'list-servers', 'remove-server'].includes(action))) throw new Error('Choose client, server, send or public-key. Use --help for usage.')
  const allowed = command === 'client' ? ['data-dir', ...(!action ? ['local-inbox-port'] : []), ...(action === 'add-server' ? ['name', 'server'] : action === 'remove-server' ? ['name'] : [])] : command === 'send' ? ['server', 'stdin', 'local-inbox-port'] : command === 'public-key' ? ['data-dir'] : ['data-dir', 'config', ...Object.keys(mappings)]
  if (Object.keys(values).some(key => !allowed.includes(key))) throw new Error('An option does not apply to this command.')
  if (values['local-inbox-port'] !== undefined && (!/^(0|[1-9][0-9]*)$/.test(values['local-inbox-port']) || Number(values['local-inbox-port']) > 65535)) throw new Error('Invalid --local-inbox-port.')
  return { command, action, values }
}

function question(prompt) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  return new Promise(resolve => {
    rl.once('SIGINT', () => { resolve(null); rl.close() })
    rl.once('close', () => resolve(null))
    rl.question(prompt, answer => { resolve(answer); rl.close() })
  })
}
function needTerminal() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Open the client in an interactive terminal. For scripts, use add server with --name and --server, or send --stdin.')
}
async function saveServer(values) {
  if (!values.name || !values.server) needTerminal()
  const name = values.name ?? await question('Name this server: ')
  if (name === null) return
  const key = values.server ?? await question('Server public key (64 hex characters): ')
  if (key === null) return
  const saved = addRecipient(values['data-dir'], name, key)
  console.log(`Saved ${saved.name}: ${saved.publicKey}`)
}
async function client(values, action) {
  if (action === 'add-server') return saveServer(values)
  if (action === 'remove-server') {
    if (!values.name) throw new Error('Choose the server to remove with --name.')
    removeRecipient(values['data-dir'], values.name)
    console.log('Saved server removed.')
    return
  }
  if (action === 'list-servers') {
    const servers = listRecipients(values['data-dir'])
    for (const entry of servers) console.log(`${entry.name}: ${entry.publicKey}`)
    if (!servers.length) console.log('No saved servers. Run stream-of-trust client add server.')
    return
  }
  needTerminal()
  console.log('Stream of Trust · Send feedback')
  for (;;) {
    const servers = listRecipients(values['data-dir'])
    console.log('\nChoose a recipient:')
    servers.forEach((entry, index) => console.log(`  ${index + 1}. ${entry.name}  (${entry.publicKey.slice(0, 12)}…)`))
    console.log('  a. Add a server\n  q. Quit')
    const choice = await question('Recipient: ')
    if (choice === null || choice.toLowerCase() === 'q') return
    if (choice.toLowerCase() === 'a') { try { await saveServer(values) } catch (error) { console.error(error.message) }; continue }
    if (!/^[1-9][0-9]{0,2}$/.test(choice) || !servers[Number(choice) - 1]) { console.log('Choose a listed number, a, or q.'); continue }
    const selected = servers[Number(choice) - 1]
    console.log(`\nTo: ${selected.name}`)
    try { await send({ server: selected.publicKey, 'local-inbox-port': values['local-inbox-port'] }) } catch (error) { console.error(error.message) }
  }
}

async function stdinText() {
  const chunks = []
  let bytes = 0
  for await (const chunk of process.stdin) {
    bytes += chunk.length
    if (bytes > 65536) throw new Error('Message exceeds 65536 UTF-8 bytes.')
    chunks.push(chunk)
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)) }
  catch { throw new Error('Standard input must contain valid UTF-8 text.') }
}

async function terminalText() {
  console.log('Write or paste your feedback. Finish on an empty line with Ctrl+D. Ctrl+C cancels.')
  const lines = []
  let bytes = 0
  let cancelled = false
  let tooLarge = false
  let unsafePaste = false
  let inPaste = false
  let escape = ''
  let rl
  // Inspect raw bracketed paste before readline can interpret control bytes as shortcuts.
  // Partial markers are retained across chunks. Pasted controls fail closed.
  const inspectPaste = chunk => {
    for (const byte of Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)) {
      const char = String.fromCharCode(byte)
      if (escape || byte === 27) {
        escape += char
        if ('\u001b[200~'.startsWith(escape) || '\u001b[201~'.startsWith(escape)) {
          if (escape === '\u001b[200~') { inPaste = true; escape = '' }
          else if (escape === '\u001b[201~') { inPaste = false; escape = '' }
          continue
        }
        if (inPaste) unsafePaste = true
        escape = ''
      }
      if (inPaste && ((byte < 32 && ![9, 10, 13].includes(byte)) || byte === 127)) unsafePaste = true
    }
    if (unsafePaste) rl?.close()
  }
  process.stdin.prependListener('data', inspectPaste)
  rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  rl.on('SIGINT', () => { cancelled = true; rl.close() })
  rl.on('line', line => {
    bytes += Buffer.byteLength(line) + 1
    if (bytes > 65536) { tooLarge = true; rl.close() }
    else lines.push(line)
  })
  await new Promise(resolve => rl.once('close', resolve))
  process.stdin.off('data', inspectPaste)
  if (unsafePaste) throw new Error('Pasted text contained control characters. Nothing was sent.')
  if (cancelled) throw new Error('Cancelled. Nothing was sent.')
  if (tooLarge) throw new Error('Message exceeds 65536 UTF-8 bytes. Nothing was sent.')
  return lines.join('\n')
}

async function send(values) {
    publicKey(values.server)
    console.log(`Recipient public key: ${values.server.toLowerCase()}`)
    console.log('No account identity is sent. Your IP and message content can still identify you; use a trusted VPN if needed.')
    if (!values.stdin && !process.stdin.isTTY) throw new Error('Use --stdin to send piped text, or run without it in an interactive terminal.')
    const text = values.stdin ? await stdinText() : await terminalText()
    validateText(text, 65536)
    if (!values.stdin) {
      console.log('\nReview your message before sending:\n' + text + '\n')
      const answer = await question('Send? [y/N] ')
      if (answer?.trim().toLowerCase() !== 'y') throw new Error('Cancelled. Nothing was sent.')
    }
    console.log('Sending one message…')
    const result = await sendMessage(values.server, text, values['local-inbox-port'] === undefined ? {} : { localInboxPort: Number(values['local-inbox-port']) })
    if (result.ok) console.log(`Accepted at ${new Date(result.receivedAt).toISOString()}.`)
    else {
      const explanations = {
        window_limit: 'Inbox rate limit reached. Try again after the configured window.',
        daily_limit: 'Inbox daily limit reached. Try another UTC day.',
        inbox_full: 'Inbox storage is full. Contact the operator through another channel.',
        invalid_message: 'Rejected: only plain text within the server size limit is accepted.',
        storage_unavailable: 'Inbox storage is unavailable. The message was not acknowledged.'
      }
      throw new Error(explanations[result.code])
    }
    return
  }

async function main() {
  const parsed = parse()
  if (parsed.help) { console.log(help); return }
  if (parsed.version) { console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version); return }
  const { command, values } = parsed
  if (command === 'public-key') { console.log(identity(stateDirectory(values['data-dir'])).publicKey.toString('hex')); return }
  if (command === 'client') return client(values, parsed.action)
  if (command === 'send') return send(values)
  let settings = {}
  if (values.config) {
    const buffer = await readFile(values.config)
    if (buffer.length > 16384) throw new Error('Configuration file is too large.')
    settings = JSON.parse(buffer.toString('utf8'))
    config(settings)
  }
  for (const [flag, key] of Object.entries(mappings)) {
    if (values[flag] !== undefined) {
      if (!/^(0|[1-9][0-9]*)$/.test(values[flag])) throw new Error(`--${flag} requires an integer.`)
      settings[key] = Number(values[flag])
    }
  }
  config(settings)
  const controller = new AbortController()
  let stopping = false
  let deadline
  const stop = () => {
    if (stopping) return
    stopping = true
    deadline = setTimeout(() => process.exit(1), 20000)
    controller.abort()
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  let server
  try { server = await startServer({ signal: controller.signal, dataDir: values['data-dir'], settings, onStatus: status => {
    if (status === 'sandbox_build') console.log('Building the pinned Docker sandbox (first start only)…')
    else if (status === 'message_received') console.log('Feedback received.')
    else if (status === 'sandbox_cleanup_error') console.error('Could not verify sandbox shutdown. Check the local Docker engine.')
    else if (status === 'storage_error') console.error('Storage unavailable; new submissions are blocked. Check local disk space.')
    else console.error('Network error. No sender details were logged.')
  } }) } catch (error) {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    clearTimeout(deadline)
    if (controller.signal.aborted) return
    throw error
  }
  if (controller.signal.aborted) { await server.close(); clearTimeout(deadline); return }
  void server.exited.then(code => { process.off('SIGINT', stop); process.off('SIGTERM', stop); if (code !== 0 && !stopping) process.exitCode = 1 })
  console.log(`Server public key: ${server.publicKey}`)
  console.log(`Private local inbox: ${server.inboxUrl}`)
  console.log('Keep the inbox URL private. Share only the server public key.')
  controller.signal.addEventListener('abort', () => {
    void server.close().then(() => { clearTimeout(deadline) }, () => { process.exitCode = 1 })
  }, { once: true })
}

main().catch(error => {
  // Never print received content, transport objects, remote addresses, private keys or stacks.
  const known = typeof error.message === 'string' && !/[\r\n\u001b]/u.test(error.message) && error.message.length < 300
  const transportCodes = ['invalid_message', 'connection_failed', 'incomplete_frame', 'timeout']
  console.error(known && !transportCodes.includes(error.message) ? error.message : 'Operation failed. Delivery may be uncertain; do not retry automatically.')
  process.exitCode = 1
})

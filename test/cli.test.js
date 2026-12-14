import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { PassThrough } from 'node:stream'
import vm from 'node:vm'
import { publicKey, validateText } from '../src/protocol.js'

const cli = (...args) => spawnSync(process.execPath, ['bin/stream-of-trust.js', ...args], { encoding: 'utf8', timeout: 5000 })
test('CLI validates usage before network or state access', () => {
  assert.equal(cli('--help').status, 0)
  assert.match(cli('--help').stdout, /10000/)
  for (const args of [['send'], ['send', '--server', 'nope'], ['server', '--daily-limit', '0'], ['send', '--server', 'a'.repeat(64), '--config', 'bad'], ['server', '--image', 'bad'], ['client', '--local-inbox-port', 'bad'], ['send', '--server', 'a'.repeat(64), '--local-inbox-port', '65536']]) assert.equal(cli(...args).status, 1)
})


// Exercise the real prompt and send function with terminal streams; keep delivery synthetic.
const cliSource = readFileSync(new URL('../bin/stream-of-trust.js', import.meta.url), 'utf8')
const questionSource = cliSource.slice(cliSource.indexOf('function question('), cliSource.indexOf('function needTerminal('))
const sendSource = cliSource.slice(cliSource.indexOf('async function send('), cliSource.indexOf('async function main('))
async function confirmation(answer) {
  const input = new PassThrough(), output = new PassThrough(), deliveries = []
  input.isTTY = true
  let promptText = '', ready
  const prompt = new Promise(resolve => { ready = resolve })
  output.on('data', chunk => { promptText += chunk.toString(); if (promptText.includes('Send? [y/N] ')) ready() })
  const context = {
    process: { stdin: input, stdout: output }, createInterface, publicKey, validateText,
    console: { log() {} }, terminalText: async () => 'Test feedback',
    sendMessage: async (server, text) => { deliveries.push({ server, text }); return { ok: true, receivedAt: 0 } }
  }
  vm.runInNewContext(questionSource + sendSource + '\nglobalThis.runSend = send', context)
  const result = context.runSend({ server: 'a'.repeat(64) }).then(() => null, error => error.message)
  await prompt
  input.write(answer)
  const error = await result
  input.destroy(); output.destroy()
  return { error, deliveries, promptText }
}

test('interactive send accepts y without a challenge, in either case', { timeout: 5000 }, async () => {
  for (const answer of ['y\n', 'Y\n', ' y \n']) {
    const result = await confirmation(answer)
    assert.equal(result.error, null)
    assert.deepEqual(result.deliveries, [{ server: 'a'.repeat(64), text: 'Test feedback' }])
    assert.doesNotMatch(result.promptText, /Type SEND|[a-f0-9]{8}/)
  }
})
test('interactive send cancels on n, Enter, other text, Ctrl+C or EOF without delivery', { timeout: 5000 }, async () => {
  for (const answer of ['n\n', 'N\n', '\n', 'other\n', '\x03', '\x04']) {
    const result = await confirmation(answer)
    assert.equal(result.error, 'Cancelled. Nothing was sent.')
    assert.deepEqual(result.deliveries, [])
  }
})

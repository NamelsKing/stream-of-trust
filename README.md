<p align="center"><img src="https://raw.githubusercontent.com/NamelsKing/stream-of-trust/main/docs/rainbow-unicorns.png" alt="Small unicorns carrying feedback across a rainbow from a client to a server" width="900"></p>

# Stream of Trust

**A little rainbow for feedback that deserves to be heard.**

Send text straight to an encrypted HyperDHT inbox. No account. No company login. No shared chat room. The operator reads incoming feedback in a private, local browser table, newest first.

> Account-free does not mean untraceable. The server can observe network addresses. Use a trusted VPN to hide your real IP from it, and keep identifying details out of your feedback. See [Security and privacy](SECURITY.md) before relying on this tool.

## Quick start

Requires **Node.js 24.11 or newer** on macOS or Linux.

```sh
npm install --global stream-of-trust
stream-of-trust server
```

The server creates a private key and SQLite database locally, then prints two things:

- **Server public key:** share this with your team.
- **Private local inbox URL:** open it in your browser and keep it to yourself.

No recipient address is baked into the npm package. The private key never leaves the server computer. The inbox binds to `127.0.0.1`; its HTTP port is not a public submission endpoint. The server must be running and reachable for feedback to arrive. HyperDHT can traverse many NATs, but UDP restrictions and some networks can still prevent connections.

## Send feedback

```sh
stream-of-trust send --server YOUR_64_CHARACTER_SERVER_PUBLIC_KEY
```

Check the full recipient public key displayed by the CLI. Type or paste a multiline message, then press **Ctrl+D on an empty line** to review it. Type the fresh confirmation phrase printed by the CLI to send. **Ctrl+C** cancels. There are no text commands, and bracketed pastes containing control characters are rejected. Each invocation sends one message with a fresh connection identity and waits for acceptance; there are no automatic retries.

For scripts or a trusted text file:

```sh
printf '%s\n' 'Here is my feedback.' | stream-of-trust send --server "$SERVER_PUBLIC_KEY" --stdin
```

Typed shell commands can remain in your shell history. Use the interactive prompt for sensitive feedback. There is no reply channel, sender directory or delivery queue while the server is offline. A connection failure can leave delivery uncertain; check before resending.

### A small launcher for your team

Save this as `leave-feedback.sh`, replacing the placeholder with your own **public** key. This customization belongs in your team’s launcher, not the package defaults:

```sh
#!/bin/sh
set -eu
exec npx --yes stream-of-trust@0.1.0 send --server 'YOUR_64_CHARACTER_SERVER_PUBLIC_KEY'
```

Run with `sh leave-feedback.sh`. It downloads the pinned client version and opens the prompt. Node.js/npm must already be installed. Anyone with the key can attempt to send; distributing it internally does not enforce employee-only membership.

## What goes into the inbox?

Plain text only. **No image uploads, binary attachments or execution of submissions.** Images were deliberately excluded: they can contain identifying metadata and add image-decoder and browser attack surfaces. HTML, scripts and shell commands inside a message appear as literal text. Nothing auto-links, fetches previews, renders Markdown or runs user content.

SQLite stores each accepted message with a receipt timestamp and a local sequence number. It also stores aggregate usage counters. It has no sender-name, email, client-key or IP columns. The browser paginates 50 messages at a time; refresh to load new arrivals. It does not automatically delete feedback.

## Server controls

```sh
stream-of-trust server --daily-limit 100 --window-limit 5 --window-minutes 30
stream-of-trust server --data-dir /private/path/to/inbox --http-port 8787
stream-of-trust public-key
stream-of-trust --help
```

An existing data directory must be owned by you and have permissions `0700`. Its files must be private. Defaults:

- **Accepted submissions:** 5 per rolling 30 minutes, across the entire inbox.
- **Daily allowance:** 100 accepted submissions per UTC calendar day.
- **Admission attempts:** 10,000 per hour, across the entire inbox.
- **Short bursts:** at most 20 admission checks per second before storage work; rejected bursts do not consume disk counter writes.
- **Concurrent/pending connections:** 16; message deadline: 10 seconds.
- **Message size:** 16 KiB UTF-8 text.
- **Storage:** 10,000 messages and a 256 MiB SQLite main-file cap.

The rate windows use minute buckets conservatively: rejection can last up to one extra minute. Counters survive ordinary restarts. Everyone shares the allowance because the service does not maintain a stable sender identity. This limits application load; **it cannot guarantee protection from DDoS or someone deliberately exhausting the allowance.**

Every numeric setting also works in a JSON configuration file; CLI flags override it:

```json
{
  "windowLimit": 5,
  "windowMinutes": 30,
  "dailyLimit": 100,
  "hourlyAttempts": 10000,
  "burstLimit": 20,
  "maxConnections": 16,
  "timeoutMs": 10000,
  "maxTextBytes": 16384,
  "maxMessages": 10000,
  "maxDatabaseMiB": 256,
  "httpPort": 8787
}
```

```sh
stream-of-trust server --config /private/path/to/config.json
```

The server stops cleanly with Ctrl+C. A lock prevents two processes opening the same inbox. After an abrupt crash, verify no instance is running before manually removing `server.lock` from the private data directory. Back up `server.key` and `inbox.sqlite` securely while the server is stopped. Neither the database nor key is encrypted by this application; use OS disk encryption and protect backups.

## Use as a library

```js
import { sendMessage, startServer } from 'stream-of-trust'

const server = await startServer({ settings: { httpPort: 8787 } })
// Keep server.inboxUrl private. Share only server.publicKey.
const result = await sendMessage(server.publicKey, 'Thanks for listening.')
await server.close()
```

## Development and publishing

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:network
npm audit --omit=dev
npm pack --dry-run --ignore-scripts
```

Network tests use an isolated loopback DHT, never teammates or the production inbox. CI runs only for `NamelsKing` actions on `main`, never on public PRs. Releases are manually dispatched from `main`, verified in a job without publishing permission, then published from a separate job using npm trusted publishing (OIDC) and provenance. [Release setup](docs/RELEASING.md) explains the one-time registry setup.

MIT licensed. Built with [HyperDHT](https://github.com/holepunchto/hyperdht). Read the [threat model](SECURITY.md) before using it for sensitive disclosures.

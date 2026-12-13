<p align="center"><img src="https://raw.githubusercontent.com/NamelsKing/stream-of-trust/main/docs/rainbow-unicorns.png" alt="Small unicorns carrying feedback across a rainbow from a client to a server" width="900"></p>

# Stream of Trust

**A little rainbow for feedback that deserves to be heard.**

Send text straight to an encrypted HyperDHT inbox. No account. No company login. No shared chat room. The operator reads incoming feedback in a private, local browser table, newest first.

> Account-free does not mean untraceable. The server can observe network addresses. Use a trusted VPN to hide your real IP from it, and keep identifying details out of your feedback. See [Security and privacy](SECURITY.md) before relying on this tool.

## Quick start

Requires **Node.js 24.11 or newer** on macOS or Linux. **Running an inbox also requires a local Linux Docker engine**, such as Docker Engine, Docker Desktop or OrbStack, already installed and running. Sending feedback does not require Docker.

```sh
npm install --global stream-of-trust
stream-of-trust server
```

The server command builds a small, pinned container image on its first start and runs the inbox inside that sandbox. It fails closed if Docker is unavailable; there is no automatic unsandboxed fallback. It creates a private key and SQLite database in its dedicated local data folder, then prints two things:

- **Server public key:** share this with your team.
- **Private local inbox URL:** open it in your browser and keep it to yourself.

No recipient address is baked into the npm package. The private key never leaves the server computer. Docker publishes the inbox HTTP port only on `127.0.0.1`; inside its private network namespace the HTTP listener binds the container interface. This is not a public submission endpoint. The server must be running and reachable for feedback to arrive. HyperDHT can traverse many NATs, but UDP restrictions and some networks can still prevent connections.

## Send feedback

Save a name and a public key once:

```sh
stream-of-trust client add server
# Prompts for the name and public key. Or supply them directly:
stream-of-trust client add server --name 'Team feedback' --server YOUR_64_CHARACTER_SERVER_PUBLIC_KEY
```

Then open the picker:

```sh
stream-of-trust
# Equivalent: stream-of-trust client
```

Choose a numbered recipient, or **a** to add another server. The CLI shows the full public key before composing. Type or paste a multiline message, then press **Ctrl+D on an empty line** to review it. Type the fresh confirmation phrase printed by the CLI to send. **Ctrl+C** cancels the draft. After delivery or cancellation, you return to the picker; **q** exits.

Named servers are stored privately in `~/.config/stream-of-trust/servers.json` (or the client’s `--data-dir`). Only recipient names and public keys are saved: drafts, message history and client identities are not. Names cannot silently replace a saved key. To manage them:

```sh
stream-of-trust client list-servers
stream-of-trust client remove-server --name 'Team feedback'
```

The original one-shot command remains available:

```sh
stream-of-trust send --server YOUR_64_CHARACTER_SERVER_PUBLIC_KEY
```

There are no text commands, and bracketed pastes containing control characters are rejected. Each submission creates a fresh connection identity and waits for acceptance; there are no automatic retries.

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
exec npx --yes stream-of-trust@0.2.2 send --server 'YOUR_64_CHARACTER_SERVER_PUBLIC_KEY'
```

Run with `sh leave-feedback.sh`. It downloads the pinned client version and opens the prompt. Node.js/npm must already be installed. Anyone with the key can attempt to send; distributing it internally does not enforce employee-only membership.

## What goes into the inbox?

Plain text only. **No image uploads, binary attachments or execution of submissions.** Images were deliberately excluded: they can contain identifying metadata and add image-decoder and browser attack surfaces. HTML, scripts and shell commands inside a message appear as literal text. Nothing auto-links, fetches previews, renders Markdown or runs user content.

SQLite stores each accepted message with a receipt timestamp and a local sequence number. It also stores aggregate usage counters. It has no sender-name, email, client-key or IP columns. The browser starts with the newest 20 messages. **Load more history** adds 20 older messages at a time. Live arrivals keep the default view at 20; once you expand history, older loaded rows stay in view. The inbox defaults to a dark theme, with a **Light theme / Dark theme** button that remembers your choice in this browser. An authenticated, read-only WebSocket announces arrivals, and the page loads and prepends new messages automatically. Reconnection catches up on missed arrivals without removing older loaded rows; **Sync now** gives the delivery cloud a little bounce; new arrivals pop into the table with a warm glow. Reduced-motion preferences are respected. **Sync now** remains available. The WebSocket carries notifications, never submissions. It does not automatically delete feedback.

## Server isolation

`stream-of-trust server` and the public library’s `startServer()` both launch the Docker sandbox. Its settings are fixed by the launcher:

- Non-root user; all Linux capabilities dropped; no privilege escalation; Docker’s default seccomp profile.
- Read-only application/system files, a small non-executable temporary filesystem, and only the dedicated inbox data folder mounted writable.
- No home directory, SSH keys, npm credentials, source checkout or Docker socket mounted into the container.
- Separate process/network namespaces; 64 processes, 256 MiB memory, one CPU and bounded file descriptors.
- Localhost-only HTTP publication; the configured UDP port is exposed for HyperDHT. Container logging is disabled so Docker does not persist the private inbox URL.
- Pinned Node image digest, locked npm dependencies and an exact build-context allowlist. Remote Docker engines are rejected.

A compromised server could still read or alter **its own inbox data and server key**, use its allowed network access, and consume its resource allowance. Container/kernel/runtime vulnerabilities can break isolation; keep Docker and the OS updated. This limits host exposure and is not a proof that every possible exploit is contained. Use a dedicated machine or VM if you need a stronger boundary. See [Security and privacy](SECURITY.md).

The data folder must be dedicated to this inbox and owned by your ordinary OS account; unrelated files make startup fail. Existing 0.1.x key/database files can be reused. Back them up before upgrading. Remote Docker, Windows, root execution, and engines with incompatible bind-mount user mapping are unsupported. Docker Engine itself is open source; desktop packaging has its own licensing.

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
- **Sandbox UDP port:** 49737 (use `--dht-port` to change it).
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
  "dhtPort": 49737,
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

In 0.2.0 `startServer()` starts an isolated process and returns `publicKey`, `inboxUrl`, `containerName`, `close()` and an `exited` promise. It no longer exposes the in-process SQLite store or DHT node. The internal in-process server exists for controlled tests/container startup; it is not exported by the package API.

## Inbox preview

Synthetic sample feedback in the dark-theme inbox, with live updates connected. [Light-theme preview](docs/inbox-light.jpg).

![Local inbox with sample feedback](https://raw.githubusercontent.com/NamelsKing/stream-of-trust/main/docs/inbox-preview.jpg)

## Dependencies

Two exact direct dependencies: [HyperDHT](https://github.com/holepunchto/hyperdht) for encrypted P2P delivery and [ws](https://github.com/websockets/ws) for the local inbox WebSocket. The lock contains 58 dependency packages: the existing 57-package HyperDHT/Holepunch tree plus `ws`, which adds no required dependencies. No CLI framework, web framework, frontend build stack, SQLite binding or runtime image-processing library is added. SQLite, HTTP, terminal prompts and configuration use Node built-ins. Docker is a server-side system prerequisite, not an npm dependency.

## Development and publishing

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:network
npm run test:sandbox
npm audit --omit=dev
npm pack --dry-run --ignore-scripts
```

Network tests use an isolated loopback DHT, never teammates or the production inbox. Sandbox tests build and run the real default container, check privilege/filesystem/mount/port limits, and verify clean shutdown. They need a running local Docker engine. CI runs only for `NamelsKing` actions on `main`, never on public PRs. Releases are manually dispatched from `main`, verified in a job without publishing permission, then published from a separate job using npm trusted publishing (OIDC) and provenance. [Release setup](docs/RELEASING.md) explains the one-time registry setup.

MIT licensed. Built with [HyperDHT](https://github.com/holepunchto/hyperdht). Read the [threat model](SECURITY.md) before using it for sensitive disclosures.

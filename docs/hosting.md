# Host an inbox

Requires **Node.js 24.11 or newer** on macOS or Linux. **Running an inbox also requires a local Linux Docker engine**, such as Docker Engine, Docker Desktop or OrbStack, already installed and running. Sending feedback does not require Docker.

```sh
npm install --global stream-of-trust
stream-of-trust server
```

The server command builds a small, pinned container image on its first start and runs the inbox inside that sandbox. It fails closed if Docker is unavailable; there is no automatic unsandboxed fallback. It creates a private key and SQLite database in its dedicated local data folder, then prints two things:

- **Server public key:** share this with your team.
- **Private local inbox URL:** open it in your browser and keep it to yourself.

No recipient address is baked into the npm package. The private key never leaves the server computer. Docker publishes the inbox HTTP port only on `127.0.0.1`; inside its private network namespace the HTTP listener binds the container interface. This is not a public submission endpoint. The server must be running and reachable for feedback to arrive. HyperDHT can traverse many NATs, but UDP restrictions and some networks can still prevent connections.

## Sandbox

`stream-of-trust server` and the public library’s `startServer()` both launch the Docker sandbox. Its settings are fixed by the launcher:

- Non-root user; all Linux capabilities dropped; no privilege escalation; Docker’s default seccomp profile.
- Read-only application/system files, a small non-executable temporary filesystem, and only the dedicated inbox data folder mounted writable.
- No home directory, SSH keys, npm credentials, source checkout or Docker socket mounted into the container.
- Separate process/network namespaces; 64 processes, 256 MiB memory, one CPU and bounded file descriptors.
- Localhost-only HTTP publication; the configured UDP port is exposed for HyperDHT. Container logging is disabled so Docker does not persist the private inbox URL.
- Pinned Node image digest, locked npm dependencies and an exact build-context allowlist. Remote Docker engines are rejected.

A compromised server could still read or alter **its own inbox data and server key**, use its allowed network access, and consume its resource allowance. Container/kernel/runtime vulnerabilities can break isolation; keep Docker and the OS updated. This limits host exposure and is not a proof that every possible exploit is contained. Use a dedicated machine or VM if you need a stronger boundary. See [Security and privacy](security.md).

The data folder must be dedicated to this inbox and owned by your ordinary OS account; unrelated files make startup fail. Existing 0.1.x key/database files can be reused. Back them up before upgrading. Remote Docker, Windows, root execution, and engines with incompatible bind-mount user mapping are unsupported. Docker Engine itself is open source; desktop packaging has its own licensing.

## Configuration and limits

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
- **Sandbox UDP port:** 49737 (use `--dht-port` to change it). Startup rejects a port already occupied by another local app; choose a free port, especially when Keet or other P2P apps are running.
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

[All guides](README.md) · [Quick start](../README.md)

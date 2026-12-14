# Send feedback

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

Choose a numbered recipient, or **a** to add another server. The CLI shows the full public key before composing. Type or paste a multiline message, then press **Ctrl+D on an empty line** to review it. At **Send? [y/N]**, type **y** (case insensitive) and press Enter to send. **n**, Enter without an answer, or any other answer cancels. **Ctrl+C** cancels the draft. After delivery or cancellation, you return to the picker; **q** exits.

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
exec npx --yes stream-of-trust@0.2.7 send --server 'YOUR_64_CHARACTER_SERVER_PUBLIC_KEY'
```

Run with `sh leave-feedback.sh`. It downloads the pinned client version and opens the prompt. Node.js/npm must already be installed. Anyone with the key can attempt to send; distributing it internally does not enforce employee-only membership.

[All guides](README.md) · [Quick start](../README.md)

### Sending from the inbox computer

The client checks `127.0.0.1:8787/recipient.json` for public routing metadata. If the public key matches your selected recipient, it connects directly over loopback HyperDHT and still authenticates that key before sending. This avoids VPN/router hairpin restrictions without sharing LAN address hints. Otherwise it uses the public DHT as usual. The metadata contains no messages, private keys or browser tokens.

For a custom local inbox HTTP port, use `stream-of-trust client --local-inbox-port 8790` (also supported by `send`). `--local-inbox-port 0` disables this discovery.

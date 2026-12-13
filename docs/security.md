# Security and privacy

Stream of Trust is an encrypted, account-free feedback inbox. It is **not an anonymity network** and makes no promise of 100% anonymity, freedom from vulnerabilities, or immunity to DDoS.

## Threat model

The intended protection is against other submitters reading your feedback, accidental collection of sender account identifiers, and active content executing in the operator’s browser. The client authenticates the server’s supplied public key using HyperDHT’s Noise connection; third parties who learn the key cannot decrypt someone else’s connection. The key is an address, not a password. Anyone who knows it can attempt submissions.

No name, email, phone number, company login, stable client identity or telemetry is requested. Every submission creates new client keys. The application stores text, a local message sequence and server receipt time, plus anonymous aggregate rate counters. It does not record sender public keys, IPs or rejected payloads in its database or application logs. HyperDHT still processes network metadata and ephemeral public keys in memory. An operator can modify this open-source software to collect them.

**The server and network infrastructure can see IP information.** A trusted full-tunnel VPN that routes this UDP traffic can hide a sender’s real IP from the recipient; split tunneling or a leaking VPN may not. It shifts trust to the VPN provider and is not an absolute anonymity guarantee. LAN address sharing/shortcuts are disabled in the application’s HyperDHT connections. Employer-managed devices, networks, endpoint monitoring, DNS, message timing, writing style and identifying message content can reveal a sender. No employee membership verification is provided: this is a public-key-addressed inbox, not a company-authenticated channel. Verify the public key through a trusted channel before sending.

## Content and local inbox

Only bounded, well-formed UTF-8 text is supported. Image uploads, attachment fields, binary attachments and executable payloads are rejected. Text that resembles HTML, scripts or commands is displayed literally and never interpreted or executed. No Markdown, link previews, auto-linking, external resources, shell invocation or content-generated commands are used. The program itself, Node.js and installed dependencies necessarily execute trusted application code; user submissions never do.

The HTTP inbox is published exclusively on the host’s `127.0.0.1` by Docker (its listener uses the container interface), requires a random bearer token for data reads, validates Host/Origin/fetch metadata, has a restrictive Content Security Policy and sends `no-store`. Its private URL holds the token in the URL fragment; the page moves it into session storage and removes the fragment from the address bar. Do not share that URL or expose this HTTP service through a reverse proxy, tunnel or port forward. The page uses DOM `textContent` for message bodies, not HTML. Live updates use a read-only WebSocket: upgrades require the exact local Origin/Host, the same private token in a WebSocket subprotocol (not a query string), and a bounded connection budget. The token is not echoed in the selected subprotocol. Compression is disabled; payloads, fragments and buffering are bounded; heartbeats clean up dead connections. Only invalidation notices are pushed; message bodies still use the authenticated, bounded HTTP API. The browser reconnects and catches up automatically. Local malware, other processes under your user account, browser extensions and someone with access to your unlocked browser are outside this protection.

SQLite and the server identity live in a private local directory. They are **not application-encrypted at rest**. Use full-disk encryption, a secure OS account and protected backups. The server key is never packaged or uploaded. Losing it changes your public address; leaking it permits server impersonation. An uncertain delivery acknowledgment must not trigger automatic retries: a message may already have been committed.

## Server sandbox

The public server CLI and exported `startServer()` use a local Docker Linux container and fail closed when it cannot start. There is no automatic in-process fallback. The build context contains only explicitly listed package/runtime files, never the inbox directory, whole checkout, credentials or other host files. The Node base image is pinned by digest and installation uses the committed shrinkwrap without lifecycle scripts or optional packages.

The server runs as the invoking non-root user with a read-only root filesystem, a 16 MiB non-executable temporary filesystem, all capabilities dropped, no-new-privileges, Docker’s default seccomp profile, separate process/network namespaces, and CPU/memory/PID/file-descriptor limits. Its only host bind mount is the dedicated private inbox directory at `/data`. The Docker socket and home directory are not mounted; remote engines are refused. Container logging is disabled because its startup response includes the private inbox token. The trusted launcher still needs access to the local Docker engine to build/start/stop its own container; that authority is never passed into the running server.

This protects unrelated host files from ordinary container code. It does **not** make an exploited server harmless: the container can access its inbox database and private key, can use network access required for HyperDHT, and may reach services available on that network. It is not a network-egress firewall or a full VM boundary on Linux. Kernel/container-runtime escapes and a malicious local Docker daemon are outside the guarantee. Keep the host, engine and image maintenance current; use a separate VM/machine for stronger isolation. Never mount unrelated files into the inbox data directory. Bind-mount user mapping must preserve private file ownership; unsupported engines fail startup rather than relaxing permissions.

Saved client recipients live separately in the private client configuration directory, outside the server mount. Their names/public keys can reveal which inboxes a user knows to someone with access to that account; no drafts or sent-message history are saved.

## Abuse limits

All limits apply globally, without identifying or fingerprinting senders. Defaults are 5 accepted submissions per 30-minute window, 100 per UTC calendar day, 10,000 admission attempts per hour, 16 active/pending connections, 10-second message deadline, 16 KiB UTF-8 text, 10,000 stored messages and a 256 MiB SQLite main-file cap. Minute-based aggregate windows are deliberately conservative and can remain closed for up to one additional minute. Caps and aggregate counters survive ordinary server restarts. A full inbox rejects new messages; it never silently deletes old feedback.

An in-memory short-burst gate defaults to 20 admission checks per second before SQLite work. The persistent hourly counter covers attempts passing this gate, not burst rejections, every IP packet or DHT lookup. After exhaustion the callback rejects without reading more message bodies, with bounded periodic counter checks. Optional LAN address hints are discarded before admission continues. Concurrency, length, time and storage bounds limit application exposure. They cannot protect an Internet link, kernel, native dependency, DHT bootstrap node or CPU from every network attack. A malicious submitter can consume the shared allowance and deny service to others; per-person fairness requires identity or a separate access-token design. Keep the public key off public channels if the intended audience is your team. Network-level protection remains an operator responsibility.

## Supply chain and disclosure

Dependencies are locked; CI installs without lifecycle scripts. Actions are pinned by commit. CI runs only for owner actions on `main`; no PR events run workflows. Publishing is manual, owner/main-gated and separates verification from the OIDC-enabled publish job, which publishes the previously packed artifact without checking out or running package code. No long-lived npm token belongs in GitHub secrets. The package has no install hooks.

Please use GitHub’s private vulnerability reporting for security findings. Do not post private keys, live inbox URLs, real feedback or exploit payloads containing personal information in public issues. This is a new project; independent reviews and passing tests reduce risk but do not constitute a formal security audit.

[All guides](README.md) · [Quick start](../README.md)

# Security and privacy

Stream of Trust is an encrypted, account-free feedback inbox. It is **not an anonymity network** and makes no promise of 100% anonymity, freedom from vulnerabilities, or immunity to DDoS.

## Threat model

The intended protection is against other submitters reading your feedback, accidental collection of sender account identifiers, and active content executing in the operator’s browser. The client authenticates the server’s supplied public key using HyperDHT’s Noise connection; third parties who learn the key cannot decrypt someone else’s connection. The key is an address, not a password. Anyone who knows it can attempt submissions.

No name, email, phone number, company login, stable client identity or telemetry is requested. Every submission creates new client keys. The application stores text, a local message sequence and server receipt time, plus anonymous aggregate rate counters. It does not record sender public keys, IPs or rejected payloads in its database or application logs. HyperDHT still processes network metadata and ephemeral public keys in memory. An operator can modify this open-source software to collect them.

**The server and network infrastructure can see IP information.** A trusted full-tunnel VPN that routes this UDP traffic can hide a sender’s real IP from the recipient; split tunneling or a leaking VPN may not. It shifts trust to the VPN provider and is not an absolute anonymity guarantee. LAN address sharing/shortcuts are disabled in the application’s HyperDHT connections. Employer-managed devices, networks, endpoint monitoring, DNS, message timing, writing style and identifying message content can reveal a sender. No employee membership verification is provided: this is a public-key-addressed inbox, not a company-authenticated channel. Verify the public key through a trusted channel before sending.

## Content and local inbox

Only bounded, well-formed UTF-8 text is supported. Image uploads, attachment fields, binary attachments and executable payloads are rejected. Text that resembles HTML, scripts or commands is displayed literally and never interpreted or executed. No Markdown, link previews, auto-linking, external resources, shell invocation or content-generated commands are used. The program itself, Node.js and installed dependencies necessarily execute trusted application code; user submissions never do.

The HTTP inbox listens exclusively on `127.0.0.1`, requires a random bearer token for data reads, validates Host/Origin/fetch metadata, has a restrictive Content Security Policy and sends `no-store`. Its private URL holds the token in the URL fragment; the page moves it into session storage and removes the fragment from the address bar. Do not share that URL or expose this HTTP service through a reverse proxy, tunnel or port forward. The page uses DOM `textContent` for message bodies, not HTML. Local malware, other processes under your user account, browser extensions and someone with access to your unlocked browser are outside this protection.

SQLite and the server identity live in a private local directory. They are **not application-encrypted at rest**. Use full-disk encryption, a secure OS account and protected backups. The server key is never packaged or uploaded. Losing it changes your public address; leaking it permits server impersonation. An uncertain delivery acknowledgment must not trigger automatic retries: a message may already have been committed.

## Abuse limits

All limits apply globally, without identifying or fingerprinting senders. Defaults are 5 accepted submissions per 30-minute window, 100 per UTC calendar day, 10,000 admission attempts per hour, 16 active/pending connections, 10-second message deadline, 16 KiB UTF-8 text, 10,000 stored messages and a 256 MiB SQLite main-file cap. Minute-based aggregate windows are deliberately conservative and can remain closed for up to one additional minute. Caps and aggregate counters survive ordinary server restarts. A full inbox rejects new messages; it never silently deletes old feedback.

An in-memory short-burst gate defaults to 20 admission checks per second before SQLite work. The persistent hourly counter covers attempts passing this gate, not burst rejections, every IP packet or DHT lookup. After exhaustion the callback rejects without reading more message bodies, with bounded periodic counter checks. Optional LAN address hints are discarded before admission continues. Concurrency, length, time and storage bounds limit application exposure. They cannot protect an Internet link, kernel, native dependency, DHT bootstrap node or CPU from every network attack. A malicious submitter can consume the shared allowance and deny service to others; per-person fairness requires identity or a separate access-token design. Keep the public key off public channels if the intended audience is your team. Network-level protection remains an operator responsibility.

## Supply chain and disclosure

Dependencies are locked; CI installs without lifecycle scripts. Actions are pinned by commit. CI runs only for owner actions on `main`; no PR events run workflows. Publishing is manual, owner/main-gated and separates verification from the OIDC-enabled publish job, which publishes the previously packed artifact without checking out or running package code. No long-lived npm token belongs in GitHub secrets. The package has no install hooks.

Please use GitHub’s private vulnerability reporting for security findings. Do not post private keys, live inbox URLs, real feedback or exploit payloads containing personal information in public issues. This is a new project; independent reviews and passing tests reduce risk but do not constitute a formal security audit.

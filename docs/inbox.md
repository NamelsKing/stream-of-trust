# Read your inbox

Plain text only. **No image uploads, binary attachments or execution of submissions.** Images were deliberately excluded: they can contain identifying metadata and add image-decoder and browser attack surfaces. HTML, scripts and shell commands inside a message appear as literal text. Nothing auto-links, fetches previews, renders Markdown or runs user content.

SQLite stores each accepted message with a receipt timestamp and a local sequence number. It also stores aggregate usage counters. It has no sender-name, email, client-key or IP columns. The browser starts with the newest 20 messages. **Load more history** adds 20 older messages at a time. Live arrivals keep the default view at 20; once you expand history, older loaded rows stay in view. The inbox defaults to a dark theme, with a **Light theme / Dark theme** button that remembers your choice in this browser. An authenticated, read-only WebSocket announces arrivals, and the page loads and prepends new messages automatically. Reconnection catches up on missed arrivals without removing older loaded rows; **Sync now** gives the delivery cloud a little bounce; new arrivals pop into the table with a warm glow. Reduced-motion preferences are respected. **Sync now** remains available. The WebSocket carries notifications, never submissions. It does not automatically delete feedback.

## Private link and browser session

Open the full private inbox URL printed by the server, including its `#token=…` fragment. The page saves the token in that tab’s session storage and removes it from the address bar. Reloading the tab stays authenticated while the server is running. A fresh tab without a saved session needs the full link again.

The plain `http://127.0.0.1:8787/` address cannot unlock an inbox by itself. A missing, malformed or expired token shows **Private link required** and stops unauthorized polling. Opening a new full private link in the same tab reloads the page to initialize it. If browser session storage is blocked, the full link works for the current page; reopen it after reloading.

A server restart generates a new private browser token. Use the latest link printed by the server; the P2P public key remains the same as long as its private key is preserved.

## Screenshots

Dark mode:

![Dark inbox with sample feedback](inbox-preview.jpg)

Light mode:

![Light inbox with sample feedback](inbox-light.jpg)

[All guides](README.md) · [Quick start](../README.md)

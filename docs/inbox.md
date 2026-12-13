# Read your inbox

Plain text only. **No image uploads, binary attachments or execution of submissions.** Images were deliberately excluded: they can contain identifying metadata and add image-decoder and browser attack surfaces. HTML, scripts and shell commands inside a message appear as literal text. Nothing auto-links, fetches previews, renders Markdown or runs user content.

SQLite stores each accepted message with a receipt timestamp and a local sequence number. It also stores aggregate usage counters. It has no sender-name, email, client-key or IP columns. The browser starts with the newest 20 messages. **Load more history** adds 20 older messages at a time. Live arrivals keep the default view at 20; once you expand history, older loaded rows stay in view. The inbox defaults to a dark theme, with a **Light theme / Dark theme** button that remembers your choice in this browser. An authenticated, read-only WebSocket announces arrivals, and the page loads and prepends new messages automatically. Reconnection catches up on missed arrivals without removing older loaded rows; **Sync now** gives the delivery cloud a little bounce; new arrivals pop into the table with a warm glow. Reduced-motion preferences are respected. **Sync now** remains available. The WebSocket carries notifications, never submissions. It does not automatically delete feedback.

## Screenshots

Dark mode:

![Dark inbox with sample feedback](inbox-preview.jpg)

Light mode:

![Light inbox with sample feedback](inbox-light.jpg)

[All guides](README.md) · [Quick start](../README.md)

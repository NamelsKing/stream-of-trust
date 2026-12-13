# Library API

```js
import { sendMessage, startServer } from 'stream-of-trust'

const server = await startServer({ settings: { httpPort: 8787 } })
// Keep server.inboxUrl private. Share only server.publicKey.
const result = await sendMessage(server.publicKey, 'Thanks for listening.')
await server.close()
```

In 0.2.0 `startServer()` starts an isolated process and returns `publicKey`, `inboxUrl`, `containerName`, `close()` and an `exited` promise. It no longer exposes the in-process SQLite store or DHT node. The internal in-process server exists for controlled tests/container startup; it is not exported by the package API.

[All guides](README.md) · [Quick start](../README.md)

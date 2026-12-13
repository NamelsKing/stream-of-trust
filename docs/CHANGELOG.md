# Changes

## 0.2.1

- A smiling delivery cloud animates on Sync now, and fresh messages pop into the inbox with a warm highlight.
- Motion respects the browser’s reduced-motion preference and catch-up animations are limited to the newest three arrivals. No new dependencies.

## 0.2.0

- Named recipient management (`client add server`, list/remove) and an interactive recipient picker; bare CLI opens the picker.
- Authenticated WebSocket inbox notifications, automatic catch-up and a refreshed local inbox view.
- Default Docker server sandbox with a pinned base image, non-root execution, a read-only system, restricted mounts/privileges/resources and local-engine enforcement. No unsandboxed fallback.
- The exported `startServer()` now returns a sandbox process handle rather than an in-process store/node. Node24.11+ plus a running local Linux Docker engine are required for server operation; clients only need Node.
- Added `ws` as the second direct dependency; existing HyperDHT dependency pins unchanged.
- New browser/recipient/WebSocket/isolation regression tests and sandbox verification in owner/main-only CI/releases.

# Changes

## 0.2.7

- Route same-computer feedback through authenticated loopback HyperDHT instead of depending on public NAT hairpinning. Local discovery exposes only the public key and UDP port; inbox messages still require the private token.
- Reject occupied host UDP ports before container startup, pin the container DHT bind to its published port, and test actual host-to-container P2P delivery.

## 0.2.6

- Replace the random send-confirmation phrase with a simple **Send? [y/N]** prompt. **y** or **Y** sends; **n**, Enter or Ctrl+C cancels. No new dependencies.

## 0.2.5

- Show a clear private-link-required state for missing, malformed or expired browser tokens; stop unauthorized retry loops and socket attempts.
- Preserve tab session authentication across reloads, handle unavailable session storage, and recover when a new full private link opens in the existing tab.

## 0.2.4

- Add a small rainbow-and-smiling-cloud favicon for the local inbox. No new dependencies.

## 0.2.3

- Keep the README to quick-start essentials and link the detailed guides under docs/.
- Update the rainbow banner to show laptop-to-laptop feedback. No runtime or dependency changes.

## 0.2.2

- Dark theme by default, with a light/dark switch that remembers the browser preference. The cloud and arrival highlight adapt to both palettes.
- Show the newest 20 messages initially; Load more history fetches 20 older messages. Live updates keep the default view bounded and preserve explicitly loaded history.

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

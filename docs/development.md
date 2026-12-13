# Development

## Dependencies

Two exact direct dependencies: [HyperDHT](https://github.com/holepunchto/hyperdht) for encrypted P2P delivery and [ws](https://github.com/websockets/ws) for the local inbox WebSocket. The lock contains 58 dependency packages: the existing 57-package HyperDHT/Holepunch tree plus `ws`, which adds no required dependencies. No CLI framework, web framework, frontend build stack, SQLite binding or runtime image-processing library is added. SQLite, HTTP, terminal prompts and configuration use Node built-ins. Docker is a server-side system prerequisite, not an npm dependency.

## Checks and publishing

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:network
npm run test:sandbox
npm audit --omit=dev
npm pack --dry-run --ignore-scripts
```

Network tests use an isolated loopback DHT, never teammates or the production inbox. Sandbox tests build and run the real default container, check privilege/filesystem/mount/port limits, and verify clean shutdown. They need a running local Docker engine. CI runs only for `NamelsKing` actions on `main`, never on public PRs. Releases are manually dispatched from `main`, verified in a job without publishing permission, then published from a separate job using npm trusted publishing (OIDC) and provenance. [Release setup](RELEASING.md) explains the one-time registry setup.

MIT licensed. Built with [HyperDHT](https://github.com/holepunchto/hyperdht). Read the [threat model](security.md) before using it for sensitive disclosures.

[All guides](README.md) · [Quick start](../README.md)

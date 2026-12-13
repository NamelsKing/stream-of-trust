<p align="center"><img src="https://raw.githubusercontent.com/NamelsKing/stream-of-trust/main/docs/rainbow-unicorns.png?v=laptops" alt="Tiny unicorns carrying notes across a rainbow between two laptops" width="900"></p>

# Stream of Trust

**A little rainbow for feedback that deserves to be heard.**

Text-only feedback from one laptop to another over encrypted HyperDHT. No account or company login. Read it in a private local browser inbox, with live updates, dark/light themes and paginated history.

## Start an inbox

Requires **Node.js 24.11+** on macOS/Linux. Hosting also needs a running **local Docker engine**.

```sh
npm install --global stream-of-trust
stream-of-trust server
```

Share the printed **public key**. Keep the **private browser link** to yourself. Your private key and messages stay on your laptop.

## Send feedback

```sh
stream-of-trust client add server
stream-of-trust client
```

Save the recipient’s name and public key, then pick it from the menu. Type or paste feedback; **Ctrl+D** reviews it, the displayed confirmation phrase sends it, and **Ctrl+C** cancels. No attachments.

**Privacy:** the recipient can see your IP. A trusted full-tunnel VPN can hide it, but wording and timing can still identify you. Account-free does not mean untraceable.

## Guides

- [Client usage and team launcher](https://github.com/NamelsKing/stream-of-trust/blob/main/docs/client.md)
- [Hosting, limits and backups](https://github.com/NamelsKing/stream-of-trust/blob/main/docs/hosting.md)
- [Security and privacy](https://github.com/NamelsKing/stream-of-trust/blob/main/docs/security.md)
- [API, development, screenshots and more](https://github.com/NamelsKing/stream-of-trust/blob/main/docs/README.md)

MIT licensed.

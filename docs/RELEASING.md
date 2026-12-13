# Release setup

Only the personal repository `NamelsKing/stream-of-trust` is an authorized publisher. Public PRs do not trigger CI. Both workflows require the actor and re-run actor to be `NamelsKing`, with `refs/heads/main` as their ref. The release guard also verifies the checkout/event SHA is the current remote main commit before running package code.

1. For a brand-new package, perform its first publish using npm’s normal interactive, user-presence-protected login. Never copy a token out of the browser or store one in GitHub secrets.
2. In npm package settings, configure a GitHub Actions trusted publisher: owner `NamelsKing`, repository `stream-of-trust`, workflow filename `publish.yml`, environment `npm`.
3. Configure the GitHub `npm` environment to allow deployment from `main` only. Keep the repository owner as its sole administrator/contributor. Do not enable PR-based, issue-comment, scheduled, reusable or externally dispatched workflows.
4. Require 2FA and disallow token publishing in npm package settings once trusted publishing is in place. Preserve the account’s existing security controls.
5. To release a new version, update the package version and CLI version together, commit to `main`, wait for CI, then manually run `Publish npm` on `main` as the owner. Never rerun an old release commit after main has advanced.

The verification job installs locked dependencies with `--ignore-scripts`, checks syntax and workflow guards, tests HTTP and isolated HyperDHT paths, audits advisories and packs an explicit allowlist. It has `contents: read` only. The publish job has no checkout and runs no repository/package code. It downloads that run’s verified tarball, uses npm 11.20.0 on Node 24, and publishes with OIDC, provenance and lifecycle scripts disabled. No dependency cache is shared with releases.

The initial bootstrap publish cannot have GitHub OIDC provenance before the trusted publisher exists; a subsequent release through the workflow verifies that OIDC is functioning. Keep this distinction explicit in release evidence. Enabling GitHub’s private vulnerability reporting is recommended.

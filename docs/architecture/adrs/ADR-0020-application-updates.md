# ADR-0020: The desktop window controls installation

**Status** Proposed

## Context

The same interface runs in the desktop window, in browsers on other devices and in the phone app. The operator of a Docker host may have pinned a version or built a different image. An account on the server must not grant control over the host.

## Decision

- Share the latest stable release through the server after the owner agrees. Keep the date and available package sizes in application settings across restarts. A phone with a server can compare the Android package with its own version. A phone without a server stays offline.
- Require the owner, the local connection and the secret of the first window for desktop updates. The window names a version. The packaged application chooses the file and constructs the URL. It asks GitHub again and checks the length and [SHA-256 digest of the release asset](https://docs.github.com/en/rest/releases/assets) before preparing it.
- Wait for a second decision before closing the window and stopping the server. Launch Windows Setup or exchange the two Linux folders in one rename on the same file system. Leave installation on a server to its operator.

## Alternatives

Granting the app access to the Docker socket would give a web process control of the host. A silent restart would interrupt work in the library. Requiring the GitHub CLI for every update would add a dependency and require a GitHub login.

## Consequences

The updater trusts the repository's published releases and GitHub over HTTPS. The digest catches a damaged download. Anyone able to replace both the asset and its digest could still publish a different program. The [manual check of build provenance](../../desktop.md#check-the-package) remains available. Linux needs room for two program folders and the archive. The previous binary alone cannot undo a database migration.

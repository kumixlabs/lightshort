# Contributing to LightShort

Thank you for your interest in contributing! LightShort is a lightweight tool for creating engaging short-form videos built with Tauri 2, React, TypeScript, @kumix/ui, and Tailwind CSS.

## Code of Conduct

This project and everyone participating in it is governed by our [Code of Conduct](./CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) 1.5.0
- [Rust](https://rustup.rs) (stable toolchain)
- [FFmpeg](https://ffmpeg.org) installed and available in `PATH`
- Platform dependencies for Tauri: see [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)
  - **Windows**: Microsoft Visual Studio C++ Build Tools + WebView2
  - **macOS**: Xcode Command Line Tools
  - **Linux**: `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev`

### Setup

```bash
git clone https://github.com/kumixlabs/lightshort.git
cd lightshort
bun install
```

### Development

```bash
bun tauri dev        # full desktop app (hot reload)
bun run dev          # frontend only (vite)
```

### Checks

Run all of these before committing:

```bash
bun run lint                                       # biome check
bun run types:check                                # tsc -b
bun test                                           # bun test
bun run build                                      # tsc -b && vite build
cargo fmt --check                                  # in src-tauri/
cargo check --locked                               # in src-tauri/
cargo clippy --locked --all-targets -- -D warnings # in src-tauri/
cargo test --locked                                # in src-tauri/
```

## Project Rules

Read [AGENTS.md](./AGENTS.md) for the full architecture notes and engineering conventions.

## Pull Request Guidelines

1. Create a feature branch from `main`.
2. Keep PRs focused on a single change.
3. Verify that lint, types, and tests pass.
4. Provide a clear description of changes in your PR.

## Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add new compositor mode
fix: silent clips rendering without audio track
docs: update README keyboard shortcuts
```

## Releases (Maintainers Only)

Releases are automated via GitHub Actions (`.github/workflows/release.yml`):

1. Bump version in **all three files** (kept in sync — enforced by `src/lib/version-sync.test.ts`): `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Run `cargo check --manifest-path src-tauri/Cargo.toml` to refresh `src-tauri/Cargo.lock` and include it in the commit. Add `## [X.Y.Z] - YYYY-MM-DD` to `CHANGELOG.md` so About shows the release date.
2. Commit, tag `vX.Y.Z`, and push. CI builds Windows (NSIS + portable), macOS (DMG + app updater bundle), and Linux (AppImage + deb), signs updater artifacts, and publishes the GitHub Release.
3. Users on older versions receive updates via the built-in updater (automatic background download with manual restart confirmation).

## Security

Report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md). Do not open public issues for security problems.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

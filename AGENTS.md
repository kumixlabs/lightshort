# Build commands

- `bun install` — install deps
- `bun test` — unit test suite
- `bun run types:check` — typescript typecheck
- `bun run lint` — biome check
- `bun run format` — biome format write
- `bun run build` — frontend build (tsc + vite)
- `cargo fmt --check --manifest-path src-tauri/Cargo.toml` — rust format check (rustfmt default style)
- `cargo check --locked --manifest-path src-tauri/Cargo.toml` — rust typecheck
- `cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` — rust strict linter check
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` — rust tests (`src-tauri/tests/`)
- `bun tauri dev` — full dev launch
- `bun tauri build` — production build

# Architecture

- Product: LightShort — A lightweight, offline-first tool for creating engaging 9:16 vertical short-form videos.
- Version: bump ALL three files together — `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Tauri reads version from `tauri.conf.json`; mismatched versions cause wrong release tags. Every bump gets a `CHANGELOG.md` entry.
- State: zustand store at `src/stores/app-store.ts` with dual persistence (`localStorage` + OS config path at `%APPDATA%/lightshort/config.json`).
- Rust backend: `src-tauri/src/lib.rs` — video probe (`ffprobe`), FFmpeg video compositor (`compose`), cancellable process killer (`cancel_compose`), system detection (`check_ffmpeg`, needs `ffmpeg` + `ffprobe`), native folder launcher (`open_folder`), config I/O, and `reset_window_state`. `probe` is parsed by `parse_probe` (unit-tested in `src-tauri/tests/`).
- Window state: `src-tauri/src/window_state.rs` saves geometry on exit and restores it on launch; `tauri-plugin-single-instance` focuses the running window instead of starting a second app.
- Frontend: React 19 + TypeScript + `@kumix/ui` + Tailwind CSS. `App.tsx` wraps content in `SoundProvider` + `TooltipProvider`; `ErrorBoundary` and `I18nProvider` wrap `App` in `main.tsx`.
- i18n: `use-intl` catalogs in `messages/en.json` + `messages/id.json`, consumed via `useTranslations("Namespace")`. Keys stay ICU-identical across locales (`src/lib/locale-parity.test.ts`) and every key used in `src/` must exist (`src/lib/i18n-usage.test.ts`).
- Settings: `src/components/settings/settings-dialog.tsx` (language, theme, manual update check); opened from the header or `Ctrl+,` (`src/hooks/use-keyboard-shortcuts.ts`).
- Compositor: `src/lib/compositor.ts` generates FFmpeg filtergraphs for 9:16 Shorts:
  - `reaction` mode: Main 9:16 framed with blurred background + chroma key green screen PiP.
  - `satisfying` mode: 9:16 blurred background + side-by-side split screen (540px Main left | 540px Satisfying right).
  - Optional CTA: spliced at mid-duration when present.
  - Optional Secondary: supports Main-only composition without secondary video.
  - Clips without an audio stream get generated silence (`anullsrc`), so `[aout]` always exists.
- Updater: manual restart. `checkForUpdates()` resolves the release once per launch, `downloadUpdate()` fetches it in the background, `installUpdate()` installs + relaunches and refuses to run while a render `queue` is active. `App.tsx` only checks + downloads on launch; the header shows **Restart to update**.
- Realtime Preview: `src/components/preview/realtime-preview.tsx` provides synchronized multi-video playback, canvas chroma keying, auto-pausing on render start, and 3-stage seamless segment transitions.
- Release CI: `.github/workflows/release.yml` (Windows/macOS/Linux matrix; release on `v*` tags). Lint/typecheck CI: `.github/workflows/lint.yml`.

# Key rules

- Offline-first desktop tool locked to 9:16 vertical format (1080×1920).
- Requires FFmpeg and FFprobe in system PATH.
- Primary brand color: `oklch(0.546 0.245 262.881)` / dark `oklch(0.623 0.214 259.815)`.
- No new runtime dependency unless stdlib/platform truly cannot do it.
- Keep `@tauri-apps/*` npm packages and the `tauri` / `tauri-plugin-*` crates on the same minor version: after bumping one side run `cargo update` in `src-tauri/`, or `tauri` CLI reports a version mismatch.
- Maintain clean modular component architecture matching Kumix OSS standards.

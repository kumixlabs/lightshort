# Build commands

Use Bun 1.5.0 as pinned in `package.json` (`packageManager`).

- `bun install` — install deps
- `bun test` — unit test suite
- `bun run types:check` — typescript typecheck
- `bun run lint` — biome check
- `bun run format` — biome format write
- `bun run build` — frontend build (tsc + vite)
- `cargo fmt --check --manifest-path src-tauri/Cargo.toml` — rust format check (rustfmt default style)
- `cargo check --locked --manifest-path src-tauri/Cargo.toml` — rust typecheck
- `cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` — rust strict linter check
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` — rust unit & integration tests (`src-tauri/src/` + `src-tauri/tests/`)
- `bun tauri dev` — full dev launch
- `bun tauri build` — production build

# Architecture

- Product: LightShort — A lightweight, offline-first tool for creating engaging 9:16 vertical short-form videos.
- Version: bump ALL three files together — `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. Tauri reads version from `tauri.conf.json`; mismatched versions cause wrong release tags. Refresh the `lightshort` entry in `src-tauri/Cargo.lock` and add a dated `CHANGELOG.md` entry for each bump.
- State: zustand store at `src/stores/app-store.ts` with dual persistence (`localStorage` + debounced OS config file `config.json` under `app.path().config_dir()/lightshort/`, e.g. `%APPDATA%/lightshort/config.json` on Windows) for settings, `opts`, `outDir`, and `lastNotifiedVersion`.
- Rust backend: `src-tauri/src/lib.rs` — video probe (`ffprobe` with dynamic `assetProtocol` file scoping), validated FFmpeg compositor (`compose`), cancellable process killer (`cancel_compose`), system detection (`check_ffmpeg`, needs `ffmpeg` + `ffprobe`), native folder launcher (`open_folder`), config I/O, update eligibility (`supports_in_app_updates`), `set_maximize_button_rect` (`src-tauri/src/snap_layout.rs`), and `reset_window_state`. `probe` is parsed by `parse_probe` (unit-tested in `src-tauri/tests/`).
- Batch rendering: `combinations` in `src/lib/utils.ts` calculates clips by index (Secondary varies fastest). Rust writes to a temporary MP4 in the output directory and uses `persist_noclobber` to publish completed renders, numbering collisions. Both FFmpeg `out_time_us` and `out_time_ms` are microseconds. Emit progress in seconds once per report.
- Window state: `src-tauri/src/window_state.rs` atomically saves geometry on exit, clamps restored bounds to `work_area()`, and restores it on launch; `src-tauri/tauri.windows.conf.json` configures borderless Windows decorations with `snap_layout.rs`; `tauri-plugin-single-instance` focuses the running window instead of starting a second app.
- Frontend: React 19 + TypeScript + `@kumix/ui` + Tailwind CSS. `App.tsx` wraps content in `SoundProvider` + `TooltipProvider`; `TitleBar` (`src/components/layout/title-bar.tsx`) hosts branding, theme toggle, menu, and Snap Layout window controls; `ErrorBoundary` and `I18nProvider` wrap `App` in `main.tsx`.
- i18n: `use-intl` catalogs in `messages/en.json` + `messages/id.json`, consumed via `useTranslations("Namespace")`. Keys stay ICU-identical across locales (`src/lib/locale-parity.test.ts`) and every key used in `src/` must exist (`src/lib/i18n-usage.test.ts`).
- Settings & About: `src/components/settings/settings-dialog.tsx` (language, theme, manual update check) and `src/components/settings/about-dialog.tsx` (version + `__APP_VERSION_DATE__`); Settings opens from `TitleBar` menu or `Ctrl+,` (`src/hooks/use-keyboard-shortcuts.ts`).
- Compositor: `src/lib/compositor.ts` generates FFmpeg filtergraphs for 9:16 Shorts:
  - `reaction` mode: Main 9:16 framed with blurred background + chroma key green screen PiP.
  - `satisfying` mode: 9:16 blurred background + side-by-side split screen (540px Main left | 540px Satisfying right).
  - Optional CTA: spliced at mid-duration when present.
  - Optional Secondary: supports Main-only composition without secondary video.
  - Clips without an audio stream get generated silence (`anullsrc`), so `[aout]` always exists. Every audio branch is normalized with `aresample=48000` + `aformat=fltp:stereo` before `concat`. Pad and trim audio to the probed video duration before splitting Main or inserting the CTA.
- **Windows cache** (`src-tauri/src/cache.rs`): `cache_size` estimates the default WebView2 disk cache. Hide the Settings action when the estimate is unavailable. After confirmation, `clear_cache` verifies the active profile and requests only `COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE`. Never accept paths or deletion flags from the frontend, delete profile files directly, or clear all browsing data.
- Updater: manual restart. `checkForUpdates()` resolves the release once per launch, `downloadUpdate()` fetches it in the background, `installUpdate()` installs + relaunches and refuses to run while a render `queue` is active. `App.tsx` checks + downloads on launch (after disk config hydration) on supported packaged builds and shows a one-time post-update toast; `TitleBar` shows **Restart to update**.
- Realtime Preview: `src/components/preview/realtime-preview.tsx` provides synchronized multi-video playback, canvas chroma keying, auto-pausing on render start, and 3-stage seamless segment transitions. Segment math is pure and unit-tested in `src/lib/timeline.ts` (`segmentAt`, `timelineTargets`); `applyTimeline(t, play)` is the single place that parks/plays clips.
- Release CI: `.github/workflows/release.yml` (Windows/macOS/Linux matrix; release on `v*` tags or `workflow_dispatch`). Lint/typecheck CI: `.github/workflows/lint.yml`.

# Key rules

- Offline-first desktop tool locked to 9:16 vertical format (1080×1920).
- Requires FFmpeg and FFprobe in system PATH.
- Primary brand color: `oklch(0.546 0.245 262.881)` / dark `oklch(0.623 0.214 259.815)`.
- No new runtime dependency unless stdlib/platform truly cannot do it.
- Keep `@tauri-apps/*` npm packages and the `tauri` / `tauri-plugin-*` crates on the same minor version: after bumping one side run `cargo update` in `src-tauri/`, or `tauri` CLI reports a version mismatch.
- Maintain clean modular component architecture matching Kumix OSS standards.

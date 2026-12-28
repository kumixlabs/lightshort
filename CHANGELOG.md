# Changelog

All notable changes to LightShort will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.5] - 2026-12-28

### Added

- Windows Settings now shows the estimated WebView2 disk cache size and offers **Clear cache** below the update button. Clearing requires confirmation and preserves cookies, local storage, and sign-in data.

### Changed

- Large batches now calculate each combination on demand instead of storing every possible combination in memory.
- Pinned Bun to 1.5.0. CI and release builds use the version in `package.json`.
- Updated frontend dependencies, including `@kumix/ui` 0.11.0 and Geist 6.0.1, and refreshed Rust dependencies.

### Fixed

- Short audio tracks now get silence at the end, and long tracks are trimmed to keep the main video and CTA in sync.
- Render progress no longer jumps to 100% when FFmpeg reports both timestamp fields.
- Renders now keep existing videos and number duplicate filenames. Failed or cancelled renders no longer leave partial output files.
- If cancellation fails, the app reports the error and lets you retry.
- Startup update checks now wait for saved settings to load.
- Updater tests now exercise the packaged app behavior under Bun 1.5.0.

## [0.2.4] - 2026-12-13

### Changed

- Background blur slider is now shown in both `reaction` and `satisfying` modes; the blur already applied to both.
- Audio from every clip is normalized to 48 kHz stereo before the CTA splice. Mixed sample rates or channel layouts no longer break `concat` on FFmpeg < 7, and every Short renders as 48 kHz stereo.

### Fixed

- Batch queue now reports how many Shorts rendered when a render is cancelled or when some renders fail.
- Preview timeline math lives in `src/lib/timeline.ts` (unit-tested) and the scrubber no longer re-renders on every animation frame.

## [0.2.3] - 2026-12-08

### Changed

- Redesigned `SettingsDialog` (`src/components/settings/settings-dialog.tsx`) with unified studio dialog chrome (`w-140`, bordered header with icon, icon-badged `SettingRow` rows with `SectionTitle` headings, `w-52` selects, `bg-muted/20` footer with ghost Reset button, `sr-only` `DialogDescription`, and destructive update error status styling).
- Aligned `BatchQueue` progress/result dialogs (`src/components/compositor/batch-queue.tsx`) and `AboutDialog` (`src/components/settings/about-dialog.tsx`) with unified `border-border`, `rounded-xl`, bordered header, and `bg-muted/20` footer dialog chrome.
- Updated `@kumix/ui` (`0.9.0`), `@fontsource-variable/geist` (`5.3.1`), `lucide-react` (`1.88.0`), `use-intl` (`4.15.2`), and transitive Rust lock dependencies.

## [0.2.2] - 2026-12-05

### Added

- **Frameless title bar & Windows 11 Snap Layouts**: added `TitleBar` (`src/components/layout/title-bar.tsx`) with draggable caption region, split-color branding, theme switcher, utility menu (`App settings`, `Check updates`, `About app`), and native-style window controls on Windows (`src-tauri/tauri.windows.conf.json` + `src-tauri/src/snap_layout.rs`), while preserving native OS frames on macOS/Linux.
- **About dialog**: added `AboutDialog` (`src/components/settings/about-dialog.tsx`) showing version and release date from `CHANGELOG.md` via `__APP_VERSION_DATE__`.
- **In-app updater safety & post-update notification**: added `supports_in_app_updates` command gating `.portable` / `-portable.exe` Windows builds, non-AppImage Linux builds, and dev builds; added 15s update check timeout and one-time post-update toast (`Updater.updated`) gated on disk config hydration.
- **Production browser hardening**: suppressed WebView context menu (`Reload`/`Save As`/`Inspect`, preserving inputs and selected text) and browser find/reload/save/print/devtools shortcuts (`F3`, `F5`, `F12`, `Ctrl+F/G/R/S/P/U`, `Ctrl+Shift+I/J`) in packaged desktop builds.
- **Test coverage**: ported all `tauri-template` v0.1.5 updater invariant tests into `src/stores/app-store.test.ts` and expanded Rust `validate_ffmpeg_args`/`parse_probe` plus `compositor.test.ts` coverage.

### Fixed

- **Backend FFmpeg & process lifecycle hardening**: scoped `assetProtocol` dynamically per probed file instead of `["**"]`, validated FFmpeg arguments/inputs/outputs (`-pix_fmt yuv420p`, strict `-crf`/`-preset`/`-b:a`/URI checks), ran `probe` and `check_ffmpeg` on async blocking threads (`spawn_blocking`), ensured missing output parent folders are created before render, terminated active `ffmpeg` child processes on `RunEvent::Exit`, eliminated the `compose`/`cancel_compose` spawn race, captured trailing 4KB `stderr`, rejected non-positive probe dimensions, and guarded `src/lib/commands.ts` with `isTauri()`.
- **Compositor, preview & batch queue reliability**: contained ultra-tall (`>9:16`) inputs without cropping, rounded `pipW` even, synchronized `bgMain`/`bgCta` play/pause and Satisfying loop timestamps in `RealtimePreview`, paused idle chroma-key `requestAnimationFrame` loops cleanly, debounced disk `config.json` writes during slider drags, deferred mid-timeline `syncTime` until metadata loads, prevented double-click/duplicate-key issues in `BatchQueue` with dismissible alerts and `toastError` on `openFolder`, and polished focus indicators and button labels.
- **Modal backdrop & reset behavior**: offset modal overlays below the `h-10` title bar so window controls remain accessible, closed `SettingsDialog` on settings reset, disabled/spun the Settings Restart button while installing updates, and guarded `MorphSelect` handlers against null clears.
- **Window state & restart focus hardening**: wrote `window-state.json` atomically (`tmp` + `rename`), clamped restored geometry to `monitor.work_area()` (`clamp_position_to_bounds`), exited fullscreen before unmaximizing in `reset_window_state`, skipped saving bounds while fullscreen, propagated filesystem errors, and raised window focus on launch (`RunEvent::Ready` + initial `PageLoadEvent::Finished`) and single-instance activation via `window_state::focus_window` so Windows auto-update restarts always open in front of other apps.

## [0.2.1] - 2026-12-02

### Added

- `src/lib/i18n-usage.test.ts` updated to support `t.rich` / `t.markup` / `t.raw` and scoped alias parsing, plus `App.commandFailed` localization in `messages/en.json` and `messages/id.json`.

### Changed

- **Template & CI alignment**: added `.gitattributes` (enforcing LF line endings on Windows checkout), anchored `/logs/` and `/dist/` in `.gitignore`, ran `.github/workflows/lint.yml` on `ubuntu-24.04`, enabled `cargo fmt --check`, `cargo check --locked`, `cargo clippy --locked --all-targets -- -D warnings`, and `cargo test --locked` in `.github/actions/checks/action.yml`, and updated `AGENTS.md`, `CONTRIBUTING.md`, `README.md`, and `.github/PULL_REQUEST_TEMPLATE.md`.
- **Dependencies & build**: updated `@kumix/ui` (`^0.8.1`), `lucide-react` (`^1.86.0`), `@vitejs/plugin-react` (`^6.3.1`), `vite` (`^8.4.1`), and split `motion` chunks cleanly in `vite.config.ts`.
- **Dynamic window reset size**: updated `window_state::reset_window_state` to read default dimensions from `tauri.conf.json` (`app.windows[0]`).

### Fixed

- **Release workflow race condition**: updated `.github/workflows/release.yml` with `create-release` and `publish-release` jobs around `publish-tauri` (`releaseId` + direct GitHub Release Assets API upload for Windows portable `.exe`) so parallel matrix jobs never collide on release creation.
- **Hardened store hydration, Settings modal & browser-dev guards**: guarded `hydrate` against corrupt non-object entries and stale ephemeral top-level flags (covered in `src/stores/app-store.test.ts`), added `pr-12` and `toastError` reset error handling in `SettingsDialog`, switched `write_app_config` in `src-tauri/src/lib.rs` to atomic temp-write + rename, and guarded Tauri event/IPC listeners outside Tauri.

## [0.2.0] - 2026-12-02

### Added

- **English and Indonesian interface**: language picker in the new **Settings** dialog. All labels, tooltips, dialogs, and render messages are translated.
- **Settings dialog** (`Ctrl+,`): language, appearance (light / dark / system), manual update check, and window layout reset. Theme switching moved here from the header.
- **Window state**: position and size are remembered across launches.
- **Single instance**: launching LightShort again focuses the running window instead of opening a second app.
- Error boundary with a one-click reload if the interface crashes.
- Lint and typecheck CI (`.github/workflows/lint.yml`).

### Changed

- **Updates now restart manually**: new versions are still checked and downloaded in the background on launch, but install only when you click **Restart to update** in the header. The **Auto-update** toggle was removed, and an update never interrupts loaded clips or a running render.
- The app shell no longer scrolls or rubber-bands; scrolling lives in the editor and preview panels only.
- Tauri crates updated to 2.13 to match the npm packages (`@tauri-apps/api`, `@tauri-apps/plugin-dialog` 2.9).

## [0.1.1] - 2026-11-26

### Added

- **Automatic updates**: checks GitHub Releases on launch and downloads and installs new versions in the background, then relaunches. While clips are loaded or a render is running, the download is staged instead and the header button turns into **Restart to update**. Toggle with **Auto-update** in the header menu (on by default); the header button also installs manually.
- **Silent clips**: videos without an audio stream (screen recordings, muted footage) now render in both `reaction` and `satisfying` modes. Missing audio is replaced by generated silence, so the output always has a valid audio track.

### Fixed

- **Robust video probing**: an unknown frame rate (`0/0`) falls back to 30 fps instead of producing an invalid filtergraph, a missing stream duration falls back to the container duration, and files without any duration fail with a clear error instead of an empty render.
- `check_ffmpeg` now also verifies that `ffprobe` is on `PATH`, since probing depends on it.
- The live preview's background dimming now matches the rendered output.

### Removed

- Unused 16:9 layout branch and `Aspect` type in the compositor; output is always 1080×1920.

## [0.1.0] - 2026-03-25

### Added

- Initial release of LightShort.
- Automated short-form video compositor locked to 9:16 vertical Shorts (1080×1920) for YouTube Shorts, TikTok, and Instagram Reels.
- **Dual Secondary Video Modes**:
  - `reaction`: Green screen chroma key PiP with live color picker, presets (#00FF00, #00B140, #0047AB), size, and margin tuning.
  - `satisfying`: Side-by-side vertical split screen (Main left | Satisfying right) with dynamic background blur.
- **Flexible Composition**: Minimum 1 Main video required; CTA and Secondary/Reaction videos are completely optional.
- **Cancellable Batch Rendering**: Instantly cancel active FFmpeg renders with automatic process tree termination and corrupt file cleanup.
- **Modal Progress Reporting**: Non-blocking render dialog with live progress bar, cancel action, error breakdown, and one-click folder opening.
- **Direct Folder Integration**: Native `open_folder` command with cross-platform OS path normalization and fallback.
- **Dual Storage Persistence**: Saves settings, mode, and output directory to both `localStorage` and OS config path (`%APPDATA%/lightshort/config.json`).
- **System Detection**: Real-time FFmpeg detection in system PATH shown in the footer with live status indicator and direct installation docs link.
- **Real-Time Live Preview**: Zero-render preview engine with seamless 3-segment clocking (Main $\rightarrow$ CTA $\rightarrow$ Main), canvas chroma keying, and auto-pause on render start.
- Auto-update capability with GitHub Releases integration and Minisign cryptographic verification.
- Modern UI built with Tauri 2, React 19, TypeScript, Tailwind CSS v4, and `@kumix/ui`.

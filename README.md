# LightShort

A lightweight desktop tool for creating engaging 9:16 vertical short-form videos.

<p align="center">
  <img src="public/logo.png" alt="LightShort Logo" width="128" height="128">
</p>

## Overview

LightShort automates the production of vertical short-form content (YouTube Shorts, TikTok, Instagram Reels) from standard desktop clips:

- **Dedicated 9:16 Output (1080×1920)** — Native vertical layout with blurred background padding and automatic aspect ratio scaling.
- **Dual Secondary Video Modes**:
  - **Reaction (Chroma Key PiP)**: Overlays a green screen reaction video in the corner with real-time chroma keying, custom hex/swatch colors, scale (10%–50%), and margin controls.
  - **Satisfying (Split Screen)**: Side-by-side vertical split screen (540px Main on the left | 540px Satisfying clip on the right) backed by a dynamically blurred background.
- **Flexible Composition** — Only a Main video is required (minimum 1). Both CTA clips and Secondary/Reaction videos are completely optional.
- **Mid-Roll CTA Insertion** — Inserts an optional call-to-action clip halfway through the Main video. LightShort trims long audio tracks and fills short or missing tracks with silence to match each video. Output audio is 48 kHz stereo.
- **Real-Time Live Preview** — Synchronized multi-video canvas preview with full scrubber controls, replay button, and seamless transitions between video segments without rendering.
- **Batch Processing with Combinations** — Renders each combination of Main, CTA, and Secondary clips. The queue calculates combinations on demand, so large batches don’t need a full list in memory.
- **Cancellable Rendering** — Cancel a batch to stop FFmpeg and discard the unfinished video. Completed videos stay in the output folder. If cancellation fails, you can retry.
- **Output files** — LightShort saves each video only after rendering succeeds. If a filename already exists, it adds ` (2)`, ` (3)`, and so on before `.mp4`.
- **Dual Persistent Storage** — Settings, compositor options, update state, and selected output folders are preserved across sessions in both `localStorage` and the OS configuration directory (`%APPDATA%/lightshort/config.json` on Windows, `~/.config/lightshort/config.json` on Linux, `~/Library/Application Support/lightshort/config.json` on macOS).
- **System PATH Detection** — Live FFmpeg and FFprobe detection displayed in the status footer with direct links for missing binaries.
- **Automatic Updates** — Checks GitHub Releases on launch (automatically skipped in portable Windows and non-AppImage Linux builds) and downloads new versions in the background. Installs only when you click **Restart to update**; never interrupts loaded clips or a running render.
- **English & Indonesian UI** — Language and appearance (light / dark / system) live in Settings (`Ctrl+,`).
- **Clear cache (Windows)** — In Settings, under Application & Updates, check the estimated cache size and confirm **Clear cache** to remove cached images and files. Cookies, sign-in data, and preferences are not cleared. The option appears only when the app can measure its WebView2 disk cache.
- **Remembers Your Window** — Position and size are restored on launch; a second launch focuses the running app instead of opening a new one.

## Tech Stack

- **Framework**: [Tauri 2](https://v2.tauri.app/)
- **Core Engine**: Rust + [FFmpeg](https://ffmpeg.org) + `ffprobe`
- **Frontend**: React 19, TypeScript, Vite
- **UI Components**: `@kumix/ui`, Base UI, Lucide Icons
- **Styling**: Tailwind CSS v4 (OKLCH color space)
- **i18n**: `use-intl` (`messages/en.json`, `messages/id.json`)
- **Package Manager**: [Bun](https://bun.sh/) 1.5.0

## Prerequisites

- [FFmpeg](https://ffmpeg.org) and `ffprobe` installed and accessible from your system `PATH`.
- [Bun](https://bun.sh/) 1.5.0
- [Rust](https://www.rust-lang.org/tools/install) (latest stable)

## Keyboard Shortcuts

| Shortcut                    | Action        |
| --------------------------- | ------------- |
| `Ctrl+,` (`Cmd+,` on macOS) | Open Settings |

## Getting Started

### Development

```bash
# Install dependencies
bun install

# Run type check, lint, tests, and frontend build
bun run lint
bun run types:check
bun test
bun run build

# Run Rust format check, check, clippy, and tests (in src-tauri/)
cargo fmt --check
cargo check --locked
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked

# Launch full desktop app in development mode
bun tauri dev
```

### Production Build

```bash
bun tauri build
```

The compiled binary is in `src-tauri/target/release/`. Installers and app bundles are in `src-tauri/target/release/bundle/`.

## License

MIT © 2026 Kumix Labs

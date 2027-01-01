# STITCH OS

**Offline-first Windows workspace for embroidery design and digitizing, from artwork to a reviewed Tajima DST file.**

[![Tests](https://github.com/KiddoEllx/stitch-os/actions/workflows/tests.yml/badge.svg)](https://github.com/KiddoEllx/stitch-os/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-0078D4)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-2021-000000?logo=rust)
![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)

> [!IMPORTANT]
> Version 0.1.0 runs from a source checkout and has no installer yet. Stitch output is verified in software only. Nothing has been tested on fabric or a real machine, so run a sew-out before production use.

## Features

- **Vector editor.** Draw with the Pen and shape tools, edit Bézier nodes, transform objects and manage layers, threads, guides and snapping. Undo and redo cover every committed edit.
- **Stitch engines.** [Running](docs/RUNNING_STITCH_ENGINE.md), [dual-rail Satin with optional underlay](docs/SATIN_STITCH_ENGINE.md) and [Tatami fill](docs/TATAMI_FILL_ENGINE.md), also with optional underlay, joined by a deterministic [sequencer](docs/STITCH_SEQUENCE_ENGINE.md) with lock stitches.
- **Reference images.** Import a local PNG or JPEG, then crop, enhance, denoise, remove the background, reduce and separate colors. The original is never modified.
- **Playback and export.** Replay the design stitch by stitch, review the complete plan and save a [Tajima DST](docs/DST_EXPORT.md) with an optional thread sheet.
- **Local by design.** Editable `.stitchos` projects, autosave and crash recovery. No account, telemetry or network service.

## Architecture

One desktop app owns two local processes. The engines are plain Python and run without the UI or HTTP.

```mermaid
flowchart LR
    UI["React UI<br/>editor, canvas, playback"] -- "Tauri IPC" --> Host["Rust host<br/>files, dialogs, image processing"]
    Host -- "authenticated loopback HTTP" --> API["FastAPI<br/>validation"]
    API --> Engines["Stitch engines<br/>geometry, sequence, DST"]
    API --> DB[("SQLite<br/>runtime metadata")]
```

The host starts Python on a free IPv4 loopback port with a random token for each launch and stops it on exit. The token never reaches JavaScript. See the [architecture](docs/ARCHITECTURE.md) and the [decision log](docs/DECISIONS.md).

## Prerequisites

Windows 10 or 11 x64, and:

| Tool | Version |
| --- | --- |
| Git | Git for Windows |
| Node.js | 22.12 or later on the 22 line |
| Python | 3.11 x64 with pip and venv |
| Rust | stable MSVC toolchain with rustfmt and clippy |
| Visual Studio 2022 Build Tools | **Desktop development with C++** and a Windows SDK |
| WebView2 | Evergreen runtime |

Install only what is missing. See also [Tauri's Windows prerequisites](https://v2.tauri.app/start/prerequisites/).

```powershell
winget install --exact --id Git.Git
winget install --exact --id OpenJS.NodeJS.LTS
winget install --exact --id Python.Python.3.11
winget install --exact --id Microsoft.EdgeWebView2Runtime
winget install --exact --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
winget install --exact --id Rustlang.Rustup
```

## Installation

Open a new 64-bit PowerShell window. Downloads are needed once.

```powershell
git clone https://github.com/KiddoEllx/stitch-os.git
Set-Location stitch-os
rustup toolchain install stable-x86_64-pc-windows-msvc --component rustfmt,clippy
rustup override set stable-x86_64-pc-windows-msvc
py -3.11 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.lock
npm.cmd --prefix frontend ci
node .\scripts\desktop.mjs cargo fetch --locked --target x86_64-pc-windows-msvc
```

Without the `py` launcher, use `python` from Python 3.11. Create the virtual environment again if you move the checkout.

## Usage

Start the app from the repository root:

```powershell
node .\scripts\desktop.mjs
```

The first Rust build can take many minutes. Close the window to stop the app and its Python process. If the command is still watching, press **Ctrl+C**.

1. Choose **Open Stitch Viewer** to open the built-in Zellige star, or start a blank design.
2. Switch to **Design outlines** or **Both** to draw and edit. Press **F1** for the [keyboard reference](docs/STITCH_VISUALIZATION.md#keyboard-shortcuts).
3. Choose **Import Reference Image** to trace artwork. Images stay out of the project unless you choose **Embed in project**, which includes the whole original and its metadata, such as GPS location.
4. Save an editable project with **Ctrl+S**.
5. Choose **Export DST**, check the jump and trim warnings, then save the `.dst`.

The [viewer guide](docs/STITCH_VISUALIZATION.md) covers every tool, the file format and [recovery](docs/STITCH_VISUALIZATION.md#editable-projects-and-recovery).

### Commands

| Command | Purpose |
| --- | --- |
| `node .\scripts\desktop.mjs` | Run the desktop app with live reload |
| `node .\scripts\desktop.mjs cargo test --locked` | Run any cargo command in the Tauri crate |
| `npm.cmd --prefix frontend test` | Run the frontend tests |
| `.\backend\.venv\Scripts\python.exe -m pytest -q backend/tests` | Run the Python tests |

See [Testing](docs/TESTING.md) for static checks, benchmarks and the scripts that drive the real desktop app.

### Configuration

Both variables are optional. Python reads them from the process environment at startup. The app does not load `.env` files.

| Variable | Default | Purpose |
| --- | --- | --- |
| `STITCH_ENV` | `development` | `development`, `test` or `production` |
| `STITCH_DATABASE` | `%LOCALAPPDATA%\StitchOS\runtime.sqlite3` | Absolute path to a writable SQLite file |

```powershell
$env:STITCH_DATABASE = 'C:\temp\stitch-dev.sqlite3'
node .\scripts\desktop.mjs
Remove-Item Env:STITCH_DATABASE
```

## Project structure

```text
stitch-os/
├── backend/
│   ├── app/
│   │   ├── domain/           Editable design and stitch plan models
│   │   ├── geometry/         Curves, polygons, offsets and clipping
│   │   ├── engines/          Running, Satin, Tatami, sequencing and DST
│   │   ├── api/, core/       Status route, settings and logging
│   │   └── infrastructure/   SQLite
│   ├── benchmarks/           Timings, sample files and audit helpers
│   └── tests/
├── frontend/
│   ├── src/                  React app, editor in src/viewer
│   └── src-tauri/            Rust host, files and image processing
├── scripts/desktop.mjs       Development launcher
├── tests/                    Scripts that drive the Windows app
└── docs/
```

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Vite port 1420 is busy | Run `Get-NetTCPConnection -LocalPort 1420 -State Listen`, then close the previous session or wait for the other app. |
| The browser reports a missing desktop bridge | Use the root launcher. The Vite page alone cannot reach the backend. |
| Python startup fails | Check the JSON logs in the terminal and reinstall `requirements.lock` in `backend\.venv`. |
| Database disconnected | Check the path, permissions and free disk space, then choose **Retry connection**. Keep existing data files. |
| npm reports an internal `edgesOut` error | In `frontend`, run `npm.cmd exec --yes --package=npm@11 -- npm ci`. |
| `link.exe` or the Windows SDK is missing | Add the C++ workload and an SDK in Visual Studio Installer, then reopen PowerShell. |
| `libgcc_eh` is missing on a local GNU toolchain | Run cargo through `scripts\desktop.mjs`, which detects the optional `.tools` toolchain. |
| The window does not open | Verify WebView2 Evergreen and check the terminal. |

## Documentation

| Topic | Documents |
| --- | --- |
| Direction | [Vision](docs/PROJECT_VISION.md), [roadmap](docs/DEVELOPMENT_ROADMAP.md), [current status](docs/DEVELOPMENT_STATUS.md) |
| Design | [Architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md), [invariants](docs/INVARIANTS.md), [design system](docs/DESIGN_SYSTEM.md) |
| Engines and formats | [Data model](docs/EMBROIDERY_DATA_MODEL.md), [geometry](docs/GEOMETRY_ENGINE.md), [DST export](docs/DST_EXPORT.md), [project files](docs/STITCH_VISUALIZATION.md#file-format) |
| Contributing | [Engineering rules](docs/ENGINEERING_RULES.md), [testing](docs/TESTING.md), [agent instructions](AGENTS.md), [Claude Code workflows](docs/CLAUDE_CODE.md) |

## License

[MIT](LICENSE). Dependencies keep their own licenses, as recorded in [decision 004](docs/DECISIONS.md#004--license-review).

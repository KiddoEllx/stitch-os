# STITCH OS

STITCH OS is an offline-first Windows desktop project for embroidery design and digitizing. Phase 01 includes the development dashboard, local API, SQLite connectivity, [embroidery data model](docs/EMBROIDERY_DATA_MODEL.md), [computational geometry](docs/GEOMETRY_ENGINE.md), [running stitches](docs/RUNNING_STITCH_ENGINE.md), [dual-rail satin stitches](docs/SATIN_STITCH_ENGINE.md), [Tatami fill](docs/TATAMI_FILL_ENGINE.md), [stitch sequencing](docs/STITCH_SEQUENCE_ENGINE.md), [stitch visualization](docs/STITCH_VISUALIZATION.md) and [Tajima DST export](docs/DST_EXPORT.md). Phase 02 adds the editor and [editable projects](docs/STITCH_VISUALIZATION.md#editable-projects-and-recovery).

## Start here

Use 64-bit PowerShell from the project root. On this prepared checkout the local tools and dependencies are already present.

```powershell
Set-Location -LiteralPath 'C:\path\to\stitch-os'
node .\scripts\desktop.mjs
```

For another checkout, open its folder in PowerShell and complete the installation below first. The launcher runs Tauri and Vite. The first Rust compilation can take many minutes. Wait for the desktop window. Its first status request starts Python. The two connection badges show the last completed probe. **Retry connection** checks again and can restart a failed service. A database error may leave Python online.

Close the desktop window to stop the app and its Python process. If the development command is still watching, press **Ctrl+C** in its PowerShell window. Avoid ending every Python or Node process.

Click **Open Stitch Viewer** for the generated Zellige star. Use **Both** or **Design outlines** to edit. **Open Project** (Ctrl+O) opens an editable `.stitchos` or a read-only schema 1 `.json` with a current finalized plan. **Save** (Ctrl+S) and **Save As** (Ctrl+Shift+S) write editable projects. The arrow returns to the dashboard.

Choose **Keyboard Shortcuts** or press **F1** to [search the keyboard reference](docs/STITCH_VISUALIZATION.md#keyboard-shortcuts). Focus the canvas for V (Select), N (Edit Nodes), P (Pen) and F (Fit). Ctrl+Shift+E opens DST review.

In a blank or editable design, choose **Import Reference Image** to [trace a local PNG or JPEG](docs/STITCH_VISUALIZATION.md#raster-reference). In **Both** or **Design outlines**, choose [Edit Image](docs/STITCH_VISUALIZATION.md#edit-image) in the Inspector to crop, move, resize, rotate or flip it. Use [Enhance](docs/STITCH_VISUALIZATION.md#enhance-a-reference) to adjust brightness, contrast, saturation, gamma and sharpness. Apply before tracing with **Pen**. Images default to **Session only**. **Embed in project** includes the entire original in projects and recovery copies, including cropped-out content and metadata such as GPS location, even when hidden.

Autosave keeps committed changes in `%LOCALAPPDATA%\app.stitchos.desktop\Recovery`. On restart choose **Recover** for an unsaved copy, **Later** to defer, or **Discard** to delete that draft. Save recovered work explicitly. See [file format and recovery](docs/STITCH_VISUALIZATION.md#editable-projects-and-recovery).

Choose **Export DST** to review the entire finalized plan. Inspect the jump trimming warnings, save the optional thread sheet separately, then use **Save DST** and choose a local .dst destination. See the [profile and sample commands](docs/DST_EXPORT.md) before using exported data.

## Install on Windows 10 or 11 x64

Use [Tauri's Windows prerequisites](https://v2.tauri.app/start/prerequisites/) for a fresh checkout. Internet access is needed to download dependencies initially. Skip components already present.

1. Install Node.js LTS (22.12+ on the Node 22 line), Python 3.11 x64, WebView2 Evergreen, Visual Studio 2022 Build Tools with **Desktop development with C++**, the x64/x86 MSVC tools and a Windows 10 or 11 SDK. If using WinGet, run only the missing installers below. Approve the installer prompts and wait for each to finish.

```powershell
winget install --exact --id OpenJS.NodeJS.LTS
winget install --exact --id Python.Python.3.11
winget install --exact --id Microsoft.EdgeWebView2Runtime
winget install --exact --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
winget install --exact --id Rustlang.Rustup
```

2. Reopen PowerShell in the project folder. On a standard Windows setup install the MSVC Rust toolchain and select it for this checkout. Python must include pip and venv.

```powershell
rustup toolchain install stable-x86_64-pc-windows-msvc --component rustfmt,clippy
rustup override set stable-x86_64-pc-windows-msvc
node --version
npm.cmd --version
python --version
python -m pip --version
rustc -vV
cargo --version
```

3. Install the locked project dependencies. These commands use a local Python environment without activation. Use `python` from Python 3.11 or replace the first command with `py -3.11 -m venv backend\.venv` if using the Windows launcher.

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.lock
npm.cmd --prefix frontend ci
node .\scripts\desktop.mjs cargo fetch --locked --target x86_64-pc-windows-msvc
node .\scripts\desktop.mjs
```

The local launcher detects this workspace's optional, ignored `.tools` Rust GNU and w64devkit installation. It uses those tools only in child processes. A new checkout uses the normal PATH and MSVC instructions above. Do not copy an existing virtual environment to a different path. Recreate it there.

## Architecture and settings

The Python package `backend/app/domain` validates editable designs and optional machine-independent stitch plans. Its UTF-8 JSON codec runs independently of the desktop. To run just these tests from the root, use `.\backend\.venv\Scripts\python.exe -m pytest -q backend/tests/domain`.

- **frontend/src** contains React, TypeScript, Vite, Tailwind, Zustand and Lucide. The UI uses Tauri for status, preview and edit requests, project files, recovery and native export.
- **frontend/src-tauri** contains the Rust shell and supervisor. No token is sent to JavaScript. A private pipe carries startup information. A new Python service chooses a free IPv4 loopback port. Rust uses authenticated HTTP without proxies or redirects.
- **backend/app** contains FastAPI, Pydantic, Uvicorn, configuration, structured logging and SQLite infrastructure. Python owns the database. System information comes from real queries.
- **docs** contains the [vision](docs/PROJECT_VISION.md), [architecture and future engines](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md), [engineering rules](docs/ENGINEERING_RULES.md), [roadmap](docs/DEVELOPMENT_ROADMAP.md) and [current status](docs/DEVELOPMENT_STATUS.md).

The API authenticates GET requests for `/api/v1/health`, `/api/v1/version` and `/api/v1/system/status` and a read-only POST to `/api/v1/preview/{kind}`. The project preview accepts selected bytes only. Direct browser requests without the session credential receive HTTP 401. Test the endpoints through Pytest. Do not expose the service on the LAN.

The default database is `%LOCALAPPDATA%\StitchOS\runtime.sqlite3`. Optional environment variables are read when the child starts. Set `STITCH_ENV` to development (default), test or production. Set `STITCH_DATABASE` to an absolute, writable SQLite file path for isolated development. These settings do not enable distribution or external networking.

## Run checks

GitHub runs the Python, frontend and Rust tests, static checks and frontend build on Windows for every push and pull request. See [the workflow](.github/workflows/tests.yml). Run the interactive desktop scripts below locally.

For the geometry and stitch engine suites and optional benchmarks, run the following from the root. The locked Python dependencies include Windows binary wheels for NumPy and Shapely with GEOS. Existing Step 1.2 checkouts should run the first command once.

```powershell
.\backend\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.lock
Push-Location backend
.\.venv\Scripts\python.exe -m pytest -q tests/geometry
.\.venv\Scripts\python.exe -m pytest -q tests/running_stitch
.\.venv\Scripts\python.exe -m pytest -q tests/satin_stitch
.\.venv\Scripts\python.exe -m pytest -q tests/tatami_fill
.\.venv\Scripts\python.exe -m pytest -q tests/stitch_sequence
.\.venv\Scripts\python.exe -m benchmarks.geometry
.\.venv\Scripts\python.exe -m benchmarks.running_stitch
.\.venv\Scripts\python.exe -m benchmarks.satin_stitch
.\.venv\Scripts\python.exe -m benchmarks.tatami_fill
.\.venv\Scripts\python.exe -m benchmarks.stitch_sequence
.\.venv\Scripts\python.exe -m benchmarks.underlay_sewout
Pop-Location
```

The last command writes a DST for a [Satin underlay sew-out](docs/SATIN_STITCH_ENGINE.md#underlay) into `.tools`. Its columns are, from left to right, None, Center run, Edge run, Zigzag and Edge run + Zigzag.

From the root, run each block. Pytest and Rust integration tests start temporary Python services. The frontend suite uses controlled IPC responses.

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\ruff.exe check app tests benchmarks
.\.venv\Scripts\ruff.exe format --check app tests benchmarks
.\.venv\Scripts\python.exe -m pytest -q
Pop-Location
```

```powershell
Push-Location frontend
npm.cmd run lint
.\node_modules\.bin\prettier.cmd --check src index.html vite.config.ts
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
Pop-Location
```

```powershell
node .\scripts\desktop.mjs cargo fmt --check
node .\scripts\desktop.mjs cargo check --locked
node .\scripts\desktop.mjs cargo test --locked
node .\scripts\desktop.mjs cargo clippy --locked --all-targets -- -D warnings
```

On an interactive Windows desktop, close other STITCH OS windows first. This optional smoke test uses a new temporary database, exercises a file lock and recovery via Retry, then checks shutdown. It leaves its isolated logs and database in the printed temporary folder.

```powershell
.\tests\desktop.ps1
```

For the [Phase 01 end-to-end review](docs/PHASE_01_E2E_REPORT.md), close STITCH OS, leave the Windows session unlocked and let the runner control its own native dialogs. Run from the repository root with the development dependencies installed.

```powershell
.\tests\phase01.ps1
```

Each run prints a new ignored `.tools\phase01-*` directory for its report, logs, screenshots, projects and native exports. It needs the locked pyembroidery reader and a working WebView2 desktop. A missing prerequisite or failed stage stops the run with an error.

For the [Phase 02 editor audit](docs/PHASE_02_E2E_REPORT.md), run the following from the root in an unlocked Windows session with STITCH OS closed:

```powershell
.\tests\phase02.ps1
```

This runs the locked suites and static checks, then drives the desktop with a fresh Tauri identifier, SQLite databases and recovery storage. `-NativeOnly` skips the suites and static checks. The runner prints the new `.tools\phase02-<GUID>` evidence directory. The matching disposable WebView2 profile and recovery directory are under `%LOCALAPPDATA%\app.stitchos.phase02-<GUID>`. It writes local test exports only.

For Step 3.1 run `.\tests\reference.ps1` in the same Windows environment. The script creates a transparent logo and an oriented JPEG, drives the native picker and Pen, compares output bytes and independently decodes the DST. See `.tools\reference-<GUID>\trace-both.png` and `reference\viewer.json` in the printed evidence directory. The isolated profile is `%LOCALAPPDATA%\app.stitchos.reference-<GUID>`.

Run `.\tests\reference.ps1 -Portable` for Step 3.2. This also checks embedding, the combined file limit, moving projects to a second disposable directory, removing the generated source images, reopening in a fresh profile and recovering a hidden reference after restart. Both evidence directories are printed. The first contains `embed\viewer.json` and `boundary\viewer.json`. The second contains `portable\viewer.json` with ordinary Save and Open timings, `logo-moved.png`, `photo-moved.png` and `draft\viewer.json`. No user projects are required.

Run `.\tests\reference.ps1 -Transform` for Step 3.3. This repeats the trace, exercises image gestures, checks landmarks against the design camera, compares exports and restarts to verify recovery and reopening. See `crop-both.png`, `transformed-both.png`, `jpeg-reopened.png`, `imageedit\viewer.json` and `imagerecover\viewer.json` in the printed directory.

For Step 3.4, choose [Edit Image → Enhance](docs/STITCH_VISUALIZATION.md#enhance-a-reference) and toggle **Show Original** to compare colors at the current placement. Run `.\tests\reference.ps1 -Enhance` separately to check the cropped EXIF JPEG, saved settings, recovery, original bytes and embroidery outputs. See `original-both.png`, `enhanced-both.png`, `enhance\viewer.json` and `enhancerecover\viewer.json` in the printed evidence directory.

Run `.\tests\reference.ps1 -Separate` for Step 3.8. Compare `separation-all.png`, `separation-hidden.png` and `separation-solo.png` for [Color Separation](docs/STITCH_VISUALIZATION.md#color-separation). The printed evidence directory includes visibility timings in `separate\viewer.json` and recovery, export and format checks in `separaterecover\viewer.json`.

For Step 3.9, run the same `-Separate` command. It also hides the orange layer with [Minimum color width](docs/STITCH_VISUALIZATION.md#minimum-color-width) Off and at 3 and counts what stays visible around the orange rectangle. Compare `separation-hidden.png` with `thin-cleaned.png`. To repeat the timings at the pixel limit without the desktop, run `node .\scripts\desktop.mjs cargo test --locked cleanup_at_the_pixel_limit -- --ignored --nocapture`.

Run `.\tests\reference.ps1 -Quantize` for Step 3.7. [Color Quantization](docs/STITCH_VISUALIZATION.md#color-quantization) starts Off. Compare `colors-before.png` and `colors-after.png` in the printed directory. See `quantize\viewer.json` for latency and denoise and mask call counts, and `quantizerecover\viewer.json` for recovery and export checks.

Run `.\tests\reference.ps1 -Background` for Step 3.6. In [Edit Image > Background Removal](docs/STITCH_VISUALIZATION.md#background-removal), pick a background pixel and compare Connected with All Matching. The printed evidence directory contains `connected.png`, `all-matching.png`, timings and denoise counts in `background\viewer.json` and recovery results in `backgroundrecover\viewer.json`.

Run `.\tests\reference.ps1 -Noise` for Step 3.5. In [Edit Image → Enhance → Noise Reduction](docs/STITCH_VISUALIZATION.md#noise-reduction), choose Edge-preserving for grain or Median for specks. Compare `noise-before.png` and `noise-after.png` in the printed directory. See `noise\viewer.json` for timings at the pixel limit and `noiserecover\viewer.json` for recovery and export checks.

To smoke-test manually, launch the app, verify the version and both connections, retry and check the new timestamp. Close the window and look for the backend shutdown message. To exercise a database error, run with a directory as the database path in a fresh shell.

```powershell
$env:STITCH_DATABASE = (Get-Location).Path
node .\scripts\desktop.mjs
Remove-Item Env:STITCH_DATABASE
```

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| Vite port 1420 busy | Run `Get-NetTCPConnection -LocalPort 1420 -State Listen`. Close your previous STITCH OS session or wait for the other app to release its port. |
| Browser reports missing desktop bridge | Run the root launcher. The Vite page alone cannot access the private backend. |
| Python startup fails | Check the terminal JSON logs and run the backend checks. Reinstall requirements in backend/.venv. Restart after changing environment variables. |
| Database disconnected | Verify folder permissions, free disk space and the configured path. Correct the problem and retry. Preserve existing data files. |
| npm reports an internal edgesOut error | Run `Push-Location frontend`, then `npm.cmd exec --yes --package=npm@11 -- npm ci` and `Pop-Location`. |
| Missing link.exe or Windows SDK | Use Visual Studio Installer to add the C++ workload and a Windows SDK. Reopen PowerShell. |
| Missing libgcc_eh on the local GNU setup | Use the root launcher, including its cargo subcommand. It selects Rust's self-contained runtime. |
| Webview does not start | Verify WebView2 Evergreen and check terminal errors. |

This is a source-checkout workflow. Vite's build produces frontend assets only. The Rust shell locates Python relative to the build checkout. Standalone packaging, an embedded interpreter and installer testing are deferred.
#   s t i t c h o s  
 

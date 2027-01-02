# Testing

[GitHub Actions](../.github/workflows/tests.yml) runs the Python, frontend and Rust suites, the static checks and the frontend build on Windows for every push and pull request. The desktop scripts need an interactive Windows session and run locally only.

| Location | Contents |
| --- | --- |
| [backend/tests](../backend/tests) | Pytest suites for the domain, geometry, engines, project files and API. [fixtures](../backend/tests/fixtures) holds projects saved by earlier builds and must never be reformatted. |
| [backend/benchmarks](../backend/benchmarks) | Optional timings, sample file generators and the Phase 01, 02 and 03 audit helpers |
| [frontend/src/viewer/test](../frontend/src/viewer/test) | Vitest and Testing Library suites with controlled IPC responses |
| [frontend/src-tauri/src](../frontend/src-tauri/src) | Rust unit and integration tests beside the code they cover |
| [tests](../tests) | Scripts that drive the real Windows app through WebView2 and its native dialogs |

Complete the [installation](../README.md#installation) first. Run every block from the repository root.

## Everyday checks

In Claude Code, the optional [project verification skill](CLAUDE_CODE.md#verify-the-change) selects from these checks. Use `/stitch-check backend`, `/stitch-check frontend`, `/stitch-check rust` or `/stitch-check all`. Interactive Windows checks stay separate.

Pytest and the Rust integration tests start temporary Python services.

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

To run one suite, pass its folder: `tests/domain`, `tests/geometry`, `tests/running_stitch`, `tests/satin_stitch`, `tests/tatami_fill` or `tests/stitch_sequence`.

```powershell
.\backend\.venv\Scripts\python.exe -m pytest -q backend/tests/domain
```

## Benchmarks and sample files

Run these from `backend`. They are optional and not part of CI.

| Command | Result |
| --- | --- |
| `.\.venv\Scripts\python.exe -m benchmarks.geometry` | [Geometry timings](GEOMETRY_ENGINE.md#reproducible-measurements) |
| `.\.venv\Scripts\python.exe -m benchmarks.running_stitch` | Running stitch timings |
| `.\.venv\Scripts\python.exe -m benchmarks.satin_stitch` | Satin timings |
| `.\.venv\Scripts\python.exe -m benchmarks.tatami_fill` | Tatami timings |
| `.\.venv\Scripts\python.exe -m benchmarks.stitch_sequence` | Sequencing timings |
| `.\.venv\Scripts\python.exe -m benchmarks.stitch_viewer` | A 100,000-stitch project for the viewer |
| `.\.venv\Scripts\python.exe -m benchmarks.dst_export` | [Sample DST files](DST_EXPORT.md#verification-and-reproducible-files) |
| `.\.venv\Scripts\python.exe -m benchmarks.underlay_sewout` | DST files for an underlay sew-out. The [Satin columns](SATIN_STITCH_ENGINE.md#underlay) are, from left to right, None, Center run, Edge run, Zigzag and Edge run + Zigzag. The [fills](TATAMI_FILL_ENGINE.md#underlay) are None and Edge run in the upper row, Fill and Edge run + Fill in the lower row. Their outlines follow in a second color. |

Generated files go to the ignored `.tools` directory.

To repeat the thin color cleanup timings at the pixel limit without the desktop:

```powershell
node .\scripts\desktop.mjs cargo test --locked cleanup_at_the_pixel_limit -- --ignored --nocapture
```

Tracing has the same kind of timings. They also print the extra memory on Linux:

```powershell
node .\scripts\desktop.mjs cargo test --locked trace_ -- --ignored --nocapture
```

## Desktop checks

Close every STITCH OS window and keep the Windows session unlocked. The scripts control their own native dialogs, use a temporary database and never need your projects. A missing prerequisite or failed stage stops the run with an error.

`phase02.ps1` and `reference.ps1` also use a disposable app profile. **`desktop.ps1` and `phase01.ps1` use your normal `app.stitchos.desktop` profile**, so they can meet your own recovery drafts and viewer preferences. Save or recover your drafts before running them.

| Script | Covers | Evidence |
| --- | --- | --- |
| `.\tests\desktop.ps1` | Startup, a locked database, recovery through Retry and shutdown | Printed temporary folder |
| `.\tests\phase01.ps1` | [Phase 01 end-to-end review](PHASE_01_E2E_REPORT.md), including all suites | `.tools\phase01-*` |
| `.\tests\phase02.ps1` | [Phase 02 editor audit](PHASE_02_E2E_REPORT.md), including all suites. `-NativeOnly` skips the suites and static checks. | `.tools\phase02-<GUID>` |
| `.\tests\reference.ps1` | Reference images, see below | `.tools\reference-<GUID>` |

The disposable profiles, with their recovery directories, are under `%LOCALAPPDATA%\app.stitchos.<run>`.

### Reference image stages

`reference.ps1` creates a transparent logo and an oriented JPEG, drives the native picker and Pen, compares output bytes and decodes the DST independently. One switch adds a stage. Each name below is relative to the printed evidence directory.

| Switch | Covers | Look at |
| --- | --- | --- |
| None | [Import and tracing](STITCH_VISUALIZATION.md#raster-reference) | `trace-both.png`, `reference\viewer.json` |
| `-Portable` | [Embedding](STITCH_VISUALIZATION.md#portable-reference-images), file limits, moved projects, reopening in a new profile and recovery. Prints two directories. | First: `embed\viewer.json`, `boundary\viewer.json`. Second: `portable\viewer.json`, `logo-moved.png`, `photo-moved.png`, `draft\viewer.json` |
| `-Transform` | [Edit Image](STITCH_VISUALIZATION.md#edit-image) gestures, landmarks, exports and recovery | `crop-both.png`, `transformed-both.png`, `jpeg-reopened.png`, `imageedit\viewer.json`, `imagerecover\viewer.json` |
| `-Enhance` | [Enhance](STITCH_VISUALIZATION.md#enhance-a-reference), saved settings, recovery and original bytes | `original-both.png`, `enhanced-both.png`, `enhance\viewer.json`, `enhancerecover\viewer.json` |
| `-Noise` | [Noise reduction](STITCH_VISUALIZATION.md#noise-reduction) and timings at the pixel limit | `noise-before.png`, `noise-after.png`, `noise\viewer.json`, `noiserecover\viewer.json` |
| `-Background` | [Background removal](STITCH_VISUALIZATION.md#background-removal), Connected against All Matching | `connected.png`, `all-matching.png`, `background\viewer.json`, `backgroundrecover\viewer.json` |
| `-Quantize` | [Color quantization](STITCH_VISUALIZATION.md#color-quantization), latency and call counts | `colors-before.png`, `colors-after.png`, `quantize\viewer.json`, `quantizerecover\viewer.json` |
| `-Separate` | [Color separation](STITCH_VISUALIZATION.md#color-separation) and [minimum color width](STITCH_VISUALIZATION.md#minimum-color-width) | `separation-all.png`, `separation-hidden.png`, `separation-solo.png`, `thin-cleaned.png`, `separate\viewer.json`, `separaterecover\viewer.json` |
| `-Combined` | The [Phase 03 review](PHASE_03_E2E_REPORT.md): every image edit on one embedded image, a shape traced by hand with lock stitches, save, recovery, DST and timings at the pixel limit | `combined-before.png`, `combined-traced.png`, `combined-recovered.png`, `compare.json`, `combined\viewer.json`, `combinedrecover\viewer.json`, `combinedlimit\viewer.json` |
| `-Trace` | [Trace color](STITCH_VISUALIZATION.md#trace-color): corners in mm after crop, rotation and flips, exact areas, soft edges and a pinhole on transparency, the logo of P3-1, the scan of `-Combined`, the earlier color rule and timings at the pixel limit | `trace-corners.png`, `trace-soft.png`, `trace-pinhole.png`, `trace-logo.png`, `trace-logo-clean.png`, `trace-scan.png`, `trace-large.png`, `trace-earlier-rule.png`, `trace-limit.png`, `trace\viewer.json` |

Add `-Versions <folder>` to `-Combined` to open and save one older project per container version. The folder must hold `v1.stitchos` to `v9.stitchos`, saved by the builds that introduced each version. The script works on copies, and each save must keep the exact bytes. Versions 7 to 9 are then moved to the current color rule with **Keep different colors apart**, saved, undone and reopened. The repository has no such files for versions 2 to 9.

```powershell
.\tests\reference.ps1 -Combined -Versions .tools\phase03-review\versions
```

### Manual smoke test

Launch the app, verify the version and both connections, choose **Retry connection** and check the new timestamp. Close the window and look for the backend shutdown message. To see a database error, use a directory as the database path:

```powershell
$env:STITCH_DATABASE = (Get-Location).Path
node .\scripts\desktop.mjs
Remove-Item Env:STITCH_DATABASE
```

# STITCH OS | Development paused after Step 3.9

**Next session**

Read this checkpoint, [Step 3.9 verification](docs/DEVELOPMENT_STATUS.md#step-39-verification), the [Phase 03 roadmap](docs/DEVELOPMENT_ROADMAP.md) and [AGENTS.md](AGENTS.md). Inspect local changes, including untracked files. **Wait for the user's development prompt.** Any further step needs separate authorization. The roadmap lists Phase 03 work through 3.9.

## Saved work and local evidence

STITCH OS 0.1.0 is a general-purpose offline Windows workspace for embroidery design, digitizing and production. Phase 03 Step 3.9 adds an optional minimum color width that cleans thin color areas. Windows tests use isolated profiles. Preserve user recovery drafts.

Step 3.8 and the lock stitch correction are on `main` (`270047f`). Step 3.9 is on branch `feat/step-3-9-thin-color-cleanup` for review and is not merged. Preserve user data and the ignored `.tools` evidence, which exists only on the Windows machine. Key paths include [React editor](frontend/src/viewer/), [Rust separation](frontend/src-tauri/src/separation.rs), [thin color cleanup](frontend/src-tauri/src/thin.rs), [portable format](frontend/src-tauri/src/portable.rs), [Python workspace](backend/app/workspace.py), [frontend tests](frontend/src/viewer/test/) and [Windows checks](tests/separate.mjs). Follow [architecture](docs/ARCHITECTURE.md) and [decision 047](docs/DECISIONS.md#047--minimum-color-width-on-quantized-labels).

The [lock stitch correction](docs/DEVELOPMENT_STATUS.md#lock-stitch-verification) is merged. See [decision 046](docs/DECISIONS.md#046--lock-stitches-as-a-second-workspace-profile).

## Invariants

- Profile `workspace-v1` has no ties and `workspace-v2` has tie-in and tie-off. Never change the options of either: opening a file compares them exactly. New blank designs use v2. Examples and existing files stay on v1. Older builds cannot open v2 files.
- Still PNG/JPEG limits are 8 MiB, 8,192 px per side and 8,388,608 pixels. Preview edge ≤1,536 px. Project ≤16 MiB.
- Start from the immutable EXIF-oriented full-resolution crop. Apply noise reduction, brightness, contrast, saturation, gamma, sharpness, removal, quantization, minimum color width, separation and display transforms in order. Background picks precede masking. Each nontransparent pixel belongs to one exact RGB layer. Solo is temporary. Apply keeps eye settings.
- Session-only is default. Applying an embedded change records one transaction for Undo/Redo, dirty tracking and recovery. Cancel, Escape, errors and stale previews leave commits intact. Reference edits preserve source bytes, stitches, DST and thread sheets without regeneration.
- [Compatibility](docs/STITCH_VISUALIZATION.md#file-format) keeps schema 1 read-only. Projects through v7 load with all colors visible. Embedded v8 adds a count and 1–32 hidden RGB triples. Reset separation for v7 readers. Embedded v9 adds the minimum color width and is written only when it is on. Reset it for v8 readers. Files without it must keep their exact bytes.

## Last recorded checks

Step 3.9, 2026-12-31: 505 Python, 148 frontend and 32 Rust tests passed, with all static checks and the build. Prettier flagged only CRLF checkouts of nine unchanged files. [Windows evidence](.tools/reference-8246fc5da98f4f49b12bc9f09df5eb0f/) from `.\tests\reference.ps1 -Separate`: exit 0. Hiding orange left 651 visible preview pixels around the rectangle with the setting Off and 6 at width 3. At the pixel limit a width change took about 3.1 s against 2.4 s for Off in development. Release timing, photographs and physical sew-out are not verified.

Lock stitches, 2026-12-31: 505 Python, 144 frontend and 27 Rust tests, all static checks and the build passed. Four Viewer tests failed while other suites ran, then all 60 passed alone. Native evidence: [reference](.tools/reference-c2791341b4e94d84844652f393960515/) and [phase02](.tools/phase02-b4d1361015844047ab239ded20ebd98f/), both exit 0. Holding strength on fabric is not verified.

Step 3.8, also verified 2026-12-31. See [README](README.md) and the [detailed record](docs/DEVELOPMENT_STATUS.md#step-38-verification).

- All 33 focused frontend tests, TypeScript, ESLint, Prettier and the production build passed. The last recorded full frontend run (138 tests) belongs to Step 3.7.
- All 27 Rust tests, `cargo fmt`, locked check, development build and Clippy with warnings denied passed. Ruff lint/format and `pytest -q tests/test_workspace.py` (4 only) passed.
- [Windows evidence](.tools/reference-00b6e7cad2bf43f6b8068edbef6f4d89/) from `.\tests\reference.ps1 -Separate` on `82f65ea`: exit 0, three passing stages with clean shutdowns. At the pixel limit, bilateral, removal and quantization took 8.56 s cold in development. Ten visibility changes took 583 ms median and repeated no denoising, masking or quantization.
- The faint line in `separation-hidden.png` is a blended JPEG edge one pixel wide, assigned to another color. Step 3.9 confirmed the cause and the edge check now covers it. Discarded native work can delay the next decode. Release performance and physical sew-out remain unverified.

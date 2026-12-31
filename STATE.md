# STITCH OS | Development paused after Step 3.8

**Next session**

Read this checkpoint, [Step 3.8 verification](docs/DEVELOPMENT_STATUS.md#step-38-verification), the [Phase 03 roadmap](docs/DEVELOPMENT_ROADMAP.md) and [AGENTS.md](AGENTS.md). Inspect local changes, including untracked files. **Wait for the user's development prompt.** Step 3.9 needs separate authorization. The roadmap lists work through 3.8.

## Saved work and local evidence

STITCH OS 0.1.0 is a general-purpose offline Windows workspace for embroidery design, digitizing and production. Phase 03 Step 3.8 adds non-destructive color separation. Windows tests use isolated profiles. Preserve user recovery drafts.

The implementation through Step 3.8 is committed and pushed to `main` (`b4953ec`). Preserve user data and the ignored `.tools` evidence, which exists only on the Windows machine. Key paths include [React editor](frontend/src/viewer/), [Rust processing and tests](frontend/src-tauri/src/separation.rs), [portable format](frontend/src-tauri/src/portable.rs), [Python workspace](backend/app/workspace.py), [frontend tests](frontend/src/viewer/test/) and [Windows checks](tests/separate.mjs). Follow [architecture](docs/ARCHITECTURE.md) and [decision 044](docs/DECISIONS.md#044--reference-color-visibility-and-temporary-solo).

## Invariants

- Still PNG/JPEG limits are 8 MiB, 8,192 px per side and 8,388,608 pixels. Preview edge ≤1,536 px. Project ≤16 MiB.
- Start from the immutable EXIF-oriented full-resolution crop. Apply noise reduction, brightness, contrast, saturation, gamma, sharpness, removal, quantization, separation and display transforms in order. Background picks precede masking. Each nontransparent pixel belongs to one exact RGB layer. Solo is temporary. Apply keeps eye settings.
- Session-only is default. Applying an embedded change records one transaction for Undo/Redo, dirty tracking and recovery. Cancel, Escape, errors and stale previews leave commits intact. Reference edits preserve source bytes, stitches, DST and thread sheets without regeneration.
- [Compatibility](docs/STITCH_VISUALIZATION.md#file-format) keeps schema 1 read-only. Projects through v7 load with all colors visible. Embedded v8 adds a count and 1–32 hidden RGB triples. Reset separation for v7 readers.

## Last recorded checks

Verified 2026-12-31 for Step 3.8. See [README](README.md) and the [detailed record](docs/DEVELOPMENT_STATUS.md#step-38-verification).

- All 33 focused frontend tests, TypeScript, ESLint, Prettier and the production build passed. The last recorded full frontend run (138 tests) belongs to Step 3.7.
- All 27 Rust tests, `cargo fmt`, locked check, development build and Clippy with warnings denied passed. Ruff lint/format and `pytest -q tests/test_workspace.py` (4 only) passed.
- [Windows evidence](.tools/reference-00b6e7cad2bf43f6b8068edbef6f4d89/) from `.\tests\reference.ps1 -Separate` on `82f65ea`: exit 0, three passing stages with clean shutdowns. At the pixel limit, bilateral, removal and quantization took 8.56 s cold in development. Ten visibility changes took 583 ms median and repeated no denoising, masking or quantization.
- Open: a faint line remains along the bottom edge of a hidden color in `separation-hidden.png`. The cause is unconfirmed and the three-point check does not cover it. Discarded native work can delay the next decode. Release performance and physical sew-out remain unverified.

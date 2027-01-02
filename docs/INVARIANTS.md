# Invariants

Rules that existing files and users depend on. Read them before changing generation, project files or image processing. The linked decisions explain each one.

## Saved projects

- Profile `workspace-v1` has no ties and `workspace-v2` has tie-in and tie-off. Never change the options of either. Opening a file compares them exactly and refuses a difference. New blank designs use v2. Examples and existing files stay on v1. Older builds cannot open v2 files. See [decision 046](DECISIONS.md#046--lock-stitches-as-a-second-workspace-profile).
- The design in a file is authoritative. If only its stitches differ from regeneration, it opens with the regenerated stitches and a warning. Damaged files are refused. See [decision 050](DECISIONS.md#050--open-files-whose-stitches-changed).
- The Satin and Tatami underlay stitches and their engine default inset of 0.5 mm are part of saved plans. Changing either makes files with underlay open with that warning. `inset_mm` is left out of JSON when unset. Change starting values only in [underlay.ts](../frontend/src/viewer/underlay.ts). See decisions [048](DECISIONS.md#048--satin-underlay-as-its-own-pass) and [052](DECISIONS.md#052--tatami-underlay-as-separate-runs).
- Underlay lanes merge points only when a stitch would be shorter than 0.15 mm. Changing that limit, or merging every lane, changes the stitches of affected files. See [decision 049](DECISIONS.md#049--merge-underlay-lane-points-that-are-too-close-to-sew).
- [File versions](STITCH_VISUALIZATION.md#file-format) keep schema 1 read-only. Projects through v7 load with all colors visible. Embedded v8 adds a count and 1–32 hidden RGB triples. Reset separation for v7 readers. Embedded v9 adds the minimum color width and is written only when it is on. Reset it for v8 readers. Files without it must keep their exact bytes.
- Embedded v10 has the v9 fields, allows width 0 and selects the distinct color rule. Embedded v7 to v9 keep weighted median cut, because their hidden RGB values depend on its palette. Never change either rule for existing versions. A better rule needs another version. See [decision 055](DECISIONS.md#055--keep-different-colors-apart).

## Reference images

- PNG and JPEG inputs are limited to 8 MiB, 8,192 px per side and 8,388,608 pixels. The preview edge is at most 1,536 px. A project is at most 16 MiB.
- Start from the immutable EXIF-oriented full-resolution crop. Apply noise reduction, brightness, contrast, saturation, gamma, sharpness, removal, quantization, minimum color width, separation and display transforms in that order. Background picks precede masking.
- Each nontransparent pixel belongs to one exact RGB layer. Solo is temporary. Apply keeps the eye settings.
- Tracing reads the full-resolution labels after the minimum color width, never the preview. Without simplification and a smallest area, the traced area equals the number of pixels of that color with an alpha of at least 128. Only tracing leaves out fainter pixels and fills see-through holes below 0.1 mm². Labels, palette and counts keep them. Filling never covers a solid pixel of another color and never joins two areas. Never trace with the earlier color rule, and never switch the rule for the user. A trace is never saved and never shown after its color, settings or image changed. See [decision 056](DECISIONS.md#056--trace-one-color-in-rust-on-pixel-edges), [057](DECISIONS.md#057--trace-only-pixels-that-are-at-least-half-opaque) and [058](DECISIONS.md#058--fill-tiny-see-through-holes-while-tracing).
- Session only is the default. Applying an embedded change records one transaction for Undo, Redo, dirty tracking and recovery. Cancel, Escape, errors and stale previews leave committed state intact.
- Reference edits preserve source bytes, stitches, DST and thread sheets without regeneration.

## User data

- Never delete or overwrite a user's recovery drafts, projects or database. The Phase 02 and reference image scripts use isolated profiles. `desktop.ps1` and `phase01.ps1` do not, see [testing](TESTING.md#desktop-checks).
- Keep `.tools/` on the development machine. It holds the evidence cited in the [verification log](history/VERIFICATION_LOG.md).

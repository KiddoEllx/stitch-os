# Phase 03 · Image processing review

1 January 2027 · Steps 3.1 to 3.9 · STITCH OS 0.1.0 · Windows 10 build 19045, Python 3.11, Tauri 2 / WebView2 development desktop

## Decision

**Ready for Phase 04** for software development, since 2 January 2027. The only blocking defect, P3-1, was fixed after the review. See [decision 055](DECISIONS.md#055--keep-different-colors-apart) and the [verification](history/VERIFICATION_LOG.md#color-rule-verification). The owner then checked their own images and confirmed that the colors look right. The images and limits they used were not recorded. Starting Phase 04 still needs separate authorization.

The rest of this report describes the code at the time of the review.

### Original decision, 1 January 2027

**Not ready for Phase 04.** Color quantization can give two clearly different shapes the same color. A flat logo with four colors and a limit of four loses its navy, which becomes the same color as the turquoise. Phase 04 would trace those color areas, so it would start from wrong shapes. See [defect P3-1](#p3-1-color-quantization-merges-distinct-colors).

Everything else that Phase 03 promises worked. Importing, placing, editing, embedding, saving, recovering and exporting passed every desktop check. Original images stayed byte-identical, and every DST matched its plan in the independent reader. No other defect was found.

**No stitch has been sewn on a machine. Nothing here is approved for production.**

## Scope and reproduction

The review started from `main` at `ef2c062`, with lock stitches, Step 3.9, Satin underlay and Tatami underlay present. No application code, format or dependency changed. The review added one desktop scenario, `-Combined`, and one check of older files, `-Versions`. [TESTING.md](TESTING.md#reference-image-stages) describes both.

```powershell
.\tests\phase02.ps1 -NativeOnly
```

```powershell
.\tests\reference.ps1 -Combined -Versions .tools\phase03-review\versions
```

The seven existing switches ran once each: `-Portable`, `-Transform`, `-Enhance`, `-Noise`, `-Background`, `-Quantize` and `-Separate`. Each run used a disposable profile, database and recovery directory.

## Steps 3.1 to 3.9

Rust tests are in [src-tauri/src](../frontend/src-tauri/src), frontend tests in [viewer/test](../frontend/src/viewer/test). Every listed test and Windows check passed.

| Step | Promised behavior | Automated tests | Windows check | Gap |
| --- | --- | --- | --- | --- |
| 3.1 Import | Local still PNG or JPEG, EXIF applied once, placed in mm, traced by hand, not in project or DST | `raster.rs`, `Viewer.test.tsx` | Every `reference.ps1` run, `reference` stage, 14 checks | None found |
| 3.2 Embedding | Optional unchanged original in the project, moved and recovered with it, 16 MiB limit | `portable.rs`, `projects.rs`, `portable.test.ts` | `-Portable`: `embed` 7, `boundary` 3, `portable` 10, `draft` 2 | No committed files from older builds for versions 2 to 9 |
| 3.3 Crop and transform | Crop in source pixels, size, rotation and flips in mm, one Undo step | `imageGeometry.test.ts`, `portable.rs` | `-Transform`: `imageedit` 18, `imagerecover` 7 | None found |
| 3.4 Enhancement | Five adjustments at full resolution, original comparison | `enhance.rs`, `enhancement.test.tsx` | `-Enhance`: `enhance` 10, `enhancerecover` 7 | None found |
| 3.5 Noise reduction | Edge-preserving and Median with strength and bypass | `enhance.rs`, `enhancement.test.tsx` | `-Noise`: `noise` 7, `noiserecover` 5 | Slow at the pixel limit, see [measurements](#image-operations-at-8388608-pixels) |
| 3.6 Background removal | Connected region or all matches from a picked pixel | `background.rs`, `reference.rs` | `-Background`: `background` 11, `backgroundrecover` 4 | None found |
| 3.7 Quantization | At most 2 to 32 colors, palette shown | `quantize.rs`, `reference.rs` | `-Quantize`: `quantize` 8, `quantizerecover` 4 | **P3-1.** The tests check the documented rule, repeatability and limits. None checks that distinct colors stay distinct. |
| 3.8 Separation | Hide, show and Solo per color, counts at source resolution | `separation.rs`, `reference.rs` | `-Separate`: `separate` 24, `separaterecover` 9 | Separates what 3.7 delivers, so P3-1 applies |
| 3.9 Minimum color width | Remove areas thinner than 3, 5 or 7 px | `thin.rs`, `separation.rs`, `thinColors.test.tsx` | Same `-Separate` run | Cannot restore a color that 3.7 merged |

## Combined scenario

Evidence: `.tools/reference-9def67f2444846658d33689295005828/`. Nine checks in `combined`, seven in `combinedrecover`, two in `combinedlimit` and nine in `versions` passed, each stage with a clean backend shutdown.

The image is a 2,000 × 1,200 px JPEG stored turned, with a dark border, turquoise, navy and orange shapes, a 3 px navy line and 10,000 specks. The scenario:

1. Crops to 1,700 × 1,000 px, sets 85 × 50 mm, moves the center to (3, −2) mm and rotates by 30°.
2. Applies Median 100%, removes the connected background, limits to 4 colors, sets a minimum width of 5 px and hides the circle.
3. Embeds the image and traces the turquoise rectangle with the Pen, with lock stitches on.
4. Saves, exports, moves the shape by 1 mm, waits for autosave and destroys the window.
5. Restarts without the original file, recovers, saves and exports again, then reopens the first project.

| Check | Result |
| --- | --- |
| Original image | The source file, both embedded copies and the draft are identical: 185,389 bytes, SHA-256 `49290d5c…87a4bd` |
| Edited pixels | Same SHA-256 before saving, after recovery and after reopening |
| Position | Image landmarks within 0.0000015 mm of the calculated position. Traced nodes within 0.00002 mm. |
| Saved settings | Version 9 header fields match every setting. Checksum valid. |
| DST, first project | 713 bytes, 66 sewn targets. All records match the plan in both independent readers. |
| DST, recovered project | 713 bytes, 66 sewn targets. All records match its plan, which is moved by 1 mm. |
| Sewn outline | All points within 0.07 mm of a rectangle calculated separately from the editor |
| Reopened project | DST, thread sheet and saved project identical to the first files |

The scenario also exposed P3-1. The hidden orange circle had the color `#87A488`, a grey-green. The scenario hides the color nearest to orange, so it still passes.

## Older files

One real file per container version, each saved by the build that introduced it, opened in the desktop app and was saved with Ctrl+S. All nine kept their exact bytes and showed no warning. Versions 2 to 9 showed their image. Each design also exports to DST in Python.

| Version | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bytes | 3,335 | 23,089 | 23,117 | 84,818 | 909,912 | 3,608 | 84,827 | 84,831 | 85,014 |

The files are local evidence in `.tools/phase03-review/versions/`. A clone cannot repeat this check without its own files.

## Measurements

One development computer with an i7-6600U and 16 GB, and a development build. Chrome and VS Code were using the processor during at least part of the runs. These are individual measurements, not guarantees.

### Image operations at 8,388,608 pixels

| Operation | Time |
| --- | ---: |
| **All operations together, edge-preserving**, per change of an adjustment | 11.3, 11.5 and 11.9 s |
| All operations together, Median | 9.3, 9.9 and 9.9 s |
| Edge-preserving alone | 8.2 s |
| Median alone | 6.4 s |
| First result with noise reduction and background removal, in three runs | 8.8 to 9.0 s |
| Import | 3.4 s |
| Save As of the embedded image, including the dialog | 2.7 s |
| Reopen | 3.6 s |
| Minimum width change, 3, 5 or 7 px | 2.0 to 2.2 s |
| Minimum width Off | 1.7 s |
| Color limit change, median | 0.9 s |
| Color visibility change, median | 0.6 s |

Noise reduction is the slowest step. It repeats after each change of an adjustment, because the cache keeps only the result after all adjustments. Changes to background, colors and visibility reuse it.

### 100,000-stitch design

Evidence: `.tools/phase02-5a564a8593b5471f8ab1b98b8c916ea0/workload/viewer.json`. The design and its 4,910,986-byte file have the same size as in Phase 02.

| Operation | Phase 02 | Now |
| --- | ---: | ---: |
| **Save, Ctrl+S until done** | 33.5 s | **6.5 s** |
| Open | 21.7 s | 20.0 s |
| Move by 1 mm | 13.7 s | 11.3 s |
| Undo | 16.5 s | 12.6 s |
| Export with both dialogs | 15.4 s | 15.7 s |

Saving is faster because the backend no longer regenerates stitches that it has just produced. In Python alone, generation took 14.2 s, saving 7.7 s and opening 7.3 s. The same steps took 24.9, 37.8 and 57.3 s while Chrome and VS Code kept the processor at 100%.

## Defects

### P3-1 Color quantization merges distinct colors

**Severity:** blocks Phase 04. **Not fixed in this review.** Fixed afterwards, see [decision 055](DECISIONS.md#055--keep-different-colors-apart).

Steps to reproduce in the app:

1. Draw a 1,000 × 600 px PNG with smooth edges on cream `#F4EFE2`: a turquoise `#1DD3BB` rectangle of about 500 × 300 px, a navy `#000080` bar of 80 × 200 px and an orange `#FF6C46` circle of 180 px diameter.
2. Import it, open **Edit Image → Color Quantization**, turn on **Limit colors** and set **Maximum colors** to 4.
3. Expected: cream, turquoise, navy and orange. Actual: the bar and the rectangle have the same color, `#1ABFB5`.

The table comes from a small program that compiles the unchanged Rust image code. For the combined scenario it returned the same colors as the desktop app. The PNG case was not repeated by hand in the app.

| Image | Navy equals turquoise | All colors close to the original | Cost of a higher limit |
| --- | --- | --- | --- |
| Flat logo, smooth edges, no noise | Limits 3 and 4 | From 5 | None seen |
| JPEG scan, no noise filter | Limits 2 to 6 | From 14 | At 16 the flat turquoise area splits into 8 colors, the largest covers 86% |
| JPEG scan, Median 100% | Limits 2 to 6 | From 10 | At 10 the turquoise area splits into 3 colors, the largest covers 81% |
| Same, background removed | Limit 2 | From 7 | At 4 the orange circle is grey-green, `#87A488` |

At the default limit of 8, the unfiltered scan shows orange as `#FDBDA7` and navy as `#0B5D92`.

**Cause.** [quantize.rs](../frontend/src-tauri/src/quantize.rs) follows [decision 043](DECISIONS.md) correctly. Weighted median cut splits each group where half of the pixels lie. A large area therefore takes several palette entries, and a small area is averaged with what remains.

**Workaround.** Raise the limit until the palette shows every color, then hide the extra colors. This works for tracing by hand. It can split flat areas, so it does not help automatic tracing.

**Effect on Phase 04.** Merged shapes cannot be told apart later, and split areas give false outlines. Minimum color width can remove thin slivers but cannot bring back a merged color.

**Why it is not a small fix.** Files store the color limit and the hidden RGB values, not the palette. A new rule would change how saved version 7 to 9 projects look, and hidden colors could reappear. The fix needs a decision on compatibility, such as a new container version or a stored palette, and its own tests.

### Smaller findings

| Finding | Effect on Phase 04 |
| --- | --- |
| A change of an adjustment at the pixel limit takes up to 11.9 s | A tracing preview at full size would wait at least as long after such a change |
| No older files for versions 2 to 9 in the repository | A later format change could break them without a failing test in CI |

## Test suites

| Suite | At the start | At the end |
| --- | ---: | ---: |
| Python / Pytest | 680 | 680 |
| Frontend / Vitest, 15 files | 167 | 167 |
| Rust / Cargo | 32, 1 ignored | 32, 1 ignored |

All tests passed both times. The ignored Rust test is an optional timing. Pip check, Ruff, ESLint, TypeScript, the Vite build, cargo fmt, check and Clippy also passed both times.

Prettier failed at the start on 16 files that this checkout still held with CRLF line endings. Converting the working copies to LF, as `.gitattributes` asks, fixed it without a content change. It passed at the end.

## Evidence

All paths are local and ignored by Git.

| Run | Directory under `.tools/` |
| --- | --- |
| Combined and versions | `reference-9def67f2444846658d33689295005828` |
| `phase02.ps1 -NativeOnly`, 49 checks | `phase02-5a564a8593b5471f8ab1b98b8c916ea0` |
| `-Portable` | `reference-4e8552d51a734db087d5b3ea2ca20ecf`, `reference-a14cd1527b67437e8751edb343a20dac` |
| `-Transform` | `reference-ce67ac8bff81488a8ddb166c85a02f84` |
| `-Enhance` | `reference-2388bb38a7d2469ebc3dcd0ac3bc2873` |
| `-Noise` | `reference-0d1ebf6997c243c7959b85248648c579` |
| `-Background` | `reference-412f3498267d42b19c109fdcd5658d6a` |
| `-Quantize` | `reference-9835d355907a4ab4bed615369b4b6be0` |
| `-Separate` | `reference-fcb2d2f7e92a4a2a957718a9d531910e` |
| Logs, palette measurement and older files | `phase03-review` |

## Not verified

- Sewing on a machine, fabric, lock stitches and underlay in thread
- Windows 11, an installed release build and its speed
- Real photos and scans. All test images were drawn by the scripts.
- Tatami underlay choices in the desktop app. The `phase02.ps1` run covers Satin underlay only.
- Power loss, a full disk and memory use at the pixel limit
- Files from older builds other than the nine above

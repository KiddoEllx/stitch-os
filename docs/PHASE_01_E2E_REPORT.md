# Phase 01 end-to-end review · Step 1.10

28 December 2026 · STITCH OS 0.1.0 · Windows development desktop

## 1. Decision

**READY FOR PHASE 02** for editor development. The tested designs kept their ordered movements through generation, sequencing, schema 1 reload, WebView2 replay, Windows Save As and independent decoding from disk. The only differences accepted were the [classic profile transformations](DST_EXPORT.md#profile). The desktop recovered from a locked database, relaunched, rejected stale input and shut down cleanly. No editor work started. Production and machine qualification remain open.

## 2. Measured checks

I measured the baseline in this checkout before editing. Earlier step reports are historical. The root had uncommitted files and no commits. Existing projects and root DST files were left alone.

| Suite | Baseline passed | Final passed | Failed, skipped, unavailable in either run |
| --- | ---: | ---: | --- |
| Python / Pytest | 440 | 448 | 0, 0, 0 |
| React and TypeScript / Vitest | 19 | 19 | 0, 0, 0 |
| Rust / Cargo | 3 | 3 | 0, 0, 0 |
| Unique suite cases | 462 | 470 | 0, 0, 0 |

Both runs passed pip dependency checks, Ruff lint and format, ESLint, Prettier, strict TypeScript, Vite production build, Cargo fmt, locked check, Clippy with warnings denied and locked tests. Pytest reported the existing Starlette TestClient HTTPX deprecation in both. The added tests cover five project chains, legacy and damaged input, and two decimal rounding regressions. The Windows save test now also exercises a read-only destination. Repeated probes, benchmarks, native cases and negative reproductions are excluded from the suite totals.

- Baseline logs are in `.tools/phase01-baseline-acc48e9e/`. The full run directory below contains `report.json` with commands, working directories, exit codes, case values and timings, plus suite logs, JUnit XML and `viewer.json`. See [the harness](../backend/benchmarks/phase01.py) for the exact invocations.
- Windows 10 Pro 10.0.19045 x64, Core i7-6600U, 16 GB RAM, Windows PowerShell 5.1, WebView2 159, Tauri debug at 1280 × 720 CSS pixels with device pixel ratio 1. Node 22.23.3, npm 10.9.9, React 19.3.1, TypeScript 5.9.3, Vite 7.3.8, Vitest 4.1.12, ESLint 9.39.5, Prettier 3.10.3, Tauri CLI 2.13.1, Rust and Cargo 1.101.0 GNU.
- Python 3.11.0, Pytest 9.2.0, Ruff 0.17.8, FastAPI 0.168.5, Pydantic 2.14.4, Shapely 2.1.2. Existing locked dependencies sufficed. No new packages, lockfile changes or machine configuration.

## 3. Movement and file comparisons

Both 20 × 10 mm rectangles use the existing Step 1.7–1.9 reference configuration. Rows alternate from y = 0.5 to 9.5 mm at 1 mm spacing with balanced 4 mm sewing. The first fragment sets the origin. One thread, protected trims across the opening, no stagger, compensation, extra positioning, distance trims, ties or final trim.

| Metric | Solid expected | Solid actual | Hole expected | Hole actual |
| --- | ---: | ---: | ---: | ---: |
| Tatami fragments | 10 | 10 | 14 | 14 |
| Sewn STITCH | 50 | 50 | 46 | 46 |
| Logical JUMP | 9 | 9 | 13 | 13 |
| TRIM | 0 | 0 | 4 | 4 |
| Commands with END | 60 | 60 | 64 | 64 |
| Sewn mm | 200 | 200 | 184 | 184 |
| Travel mm | 9 | 9 | 25 | 25 |
| Encoded JUMP including markers | 9 | 9 | 25 | 25 |
| Records with END | 60 | 60 | 72 | 72 |
| Bytes | 692 | 692 | 728 | 728 |

Both started at (0, 0.5) mm and ended at (0, 9.5) mm. The span was 20 × 9 mm, final displacement (0, +90) in tenths, ST fields 59 and 71, CO 0. Both had one 512-byte header, one final 00 00 F3 and no trailing byte.

| Commands applied | Expected command, position in mm, sewn count | Actual viewer |
| ---: | --- | --- |
| 20 | STITCH (12, 3.5), 17 | STITCH (12, 3.5), 17 |
| 21 | TRIM (12, 3.5), 17 | TRIM (12, 3.5), 17 |
| 22 | JUMP (8, 3.5), 17 | JUMP (8, 3.5), 17 |
| 23 | STITCH (4, 3.5), 18 | STITCH (4, 3.5), 18 |
| 22 backward | JUMP (8, 3.5), 17 | JUMP (8, 3.5), 17 |

At k = 22 the hidden-travel canvas retained 17 sewn lines with a clear gap, including after backward seek and at 1.4× zoom. The file still contained the complete plan. At relative y = 30 and 50 the three jumps returned to x = 120, travel reached 80 and the next penetration reached 40. At y = 40 and 60 the corresponding values were 80, 120 and 160. Shapely checked each entire decoded sewn segment, including endpoints, against the open interior (8, 3) to (12, 7) mm. No penetration or chord entered it.

### Independent checks

The [integration cases](../backend/tests/test_phase01.py) use the production generators, sequencing and replay. They compare each source slice, revision, starting position, controls, single END, ordered objects, geometry, thread IDs and plan across serialization. The older Step 1.8 sample retained 57 commands without invented provenance. Playback paused at STOP 6, resumed to END and export rejected the unsupported STOP.

The [desktop test](../tests/phase01.mjs) supplied the actual saved JSON to the viewer's file input via WebView2 debugging. It observed the real worker and Canvas calls. For both rectangles, the motif and the mixed design it compared every replay prefix including attachment state, counts and thread identity, then projected the expected line endpoints and checked order, style and highlighting. The application received no replacement replay or export data. The JSON stayed byte-identical. Each native file matched the full pre-reload encoding under the same label and options.

The writer is the STITCH OS 0.1.0 Step 1.9 classic encoder with the rounding correction below. For all eight native files a test-only bit-weight decoder and **pyembroidery 1.5.1** agreed record for record. The latter ran with trim inference and clipping disabled and its Y axis converted back to positive up. [Independent rational arithmetic](../backend/tests/test_dst.py) checked target rounding, source ranges and split jumps. The checks covered header fields, extents, offsets, counts and termination. Each trim produced (+2,+2), (−4,−4), (+2,+2) in tenths, returning to the source. Marker excursions and intermediate split jumps are separate from target error.

| Project | Source stitches | Commands | DST records | Bytes | Max X / Y error, mm |
| --- | ---: | ---: | ---: | ---: | --- |
| solid | 50 | 60 | 60 | 692 | 0.00000000 / 0.00000000 |
| hole | 46 | 64 | 72 | 728 | 0.00000000 / 0.00000000 |
| star | 1964 | 2182 | 2345 | 7547 | 0.04995593 / 0.04995593 |
| mixed | 48 | 73 | 81 | 755 | 0.05000000 / 0.05000000 |
| holes | 320 | 420 | 500 | 2012 | 0.00000000 / 0.00000000 |
| 1k | 1000 | 1010 | 1010 | 3542 | 0.00000000 / 0.00000000 |
| 10k | 10000 | 10100 | 10100 | 30812 | 0.00000000 / 0.00000000 |
| 100k | 100000 | 101000 | 101000 | 303512 | 0.00000000 / 0.00000000 |

- The Zellige motif preserved the star, border, eight kite/tile/spoke groups, eight satin bands and central Tatami in order. The running rings and fill rings were counterclockwise. Both rails of each satin band followed increasing angle. Bounds were ±43 mm on both axes. Starting at (43, 0), it finished at displacement (−432, +148) tenths. The sheet listed G1 gold, T2 teal and I3 ivory. Color changes at commands 788 and 1749 mapped to records 844 and 1821 (one-based).
- The two-layer asymmetric mixed design started at (−41.25, −3.15) mm. Its 48 original stitches included the Triple Running retrace and 30 split satin stitches. Sequencing added 16 tie stitches. The two distinct IDs shared #0011FF. Both project and sheet retained A/B/A, with changes at commands 20 and 56, records 26 and 64. Three logical jumps expanded to five ordinary jumps. Three trims added nine marker records. Every target passed the 0.05 mm per-axis limit with 1e−9 mm numerical allowance.

## 4. Evidence, performance and fixes

The full run is in **`C:\Users\omarh\Documents\project\stitch-os\.tools\phase01-r1taydr8`**. All files below are relative to this ignored directory. Reruns create a new directory.

| Sample | Schema 1 project | Native binary | UTF-8 sheet | Screenshot |
| --- | --- | --- | --- | --- |
| Solid | solid.json | solid.dst | solid.txt | — |
| Opening | hole.json | hole.dst | hole.txt | hole.png, hole-hidden.png, hole-travel.png |
| Zellige | star.json | star.dst | star.txt | motif.png, preflight.png |
| Equal RGB | mixed.json | mixed.dst | mixed.txt | — |

Files ending in `.expected.dst` are comparison outputs. The plain `.dst` files came from the native host. The startup and relaunch evidence covers the database lock, Retry recovery, second dashboard, navigation, playback, cancellation and shutdown. The harness checked the recorded backend PIDs after exit. The dashboard still identifies Step 1.9 as the last feature. This review changed no editor or dashboard functionality.

### Timings

One run, milliseconds. Synthetic fills were 400 mm wide with 1 mm rows and nominal 4 mm stitches. Budgets allowed 100,000 original stitches and 150,000 total commands. The four-hole case used an 80 × 20 mm region with four 8 × 10 mm openings, 60 fragments and 40 trims.

| Case | Generate | Sequence | JSON load | Encode and validate | Write and sync | Raw decode | Reader and comparison |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| holes | 134.28 | 69.04 | 4.04 | 26.87 | 7.86 | 1.01 | 20.69 |
| 1k | 29.99 | 58.69 | 16.58 | 45.55 | 7.78 | 3.26 | 54.74 |
| 10k | 449.64 | 425.09 | 290.49 | 785.39 | 2.26 | 22.13 | 1227.80 |
| 100k | 5322.21 | 5308.43 | 1580.41 | 2707.45 | 2.46 | 272.50 | 6220.67 |

| Case | IPC through worker index | First full draw | Seek drawing calls at 25%, 90%, 10%, 100% | Same seeks through second animation callback |
| --- | ---: | ---: | --- | --- |
| holes | 207.2 | 5.7 | 0.1 / 0.1 / 0.1 / 0.2 | 17.8 / 28.4 / 28.4 / 28.8 |
| 1k | 179.6 | 0.2 | 0.2 / 0.2 / 0.0 / 0.6 | 20.8 / 28.5 / 32.5 / 28.8 |
| 10k | 852.1 | 4.4 | 0.9 / 1.9 / 0.1 / 1.7 | 18.6 / 26.7 / 30.7 / 30.9 |
| 100k | 3825.8 | 18.8 | 2.7 / 10.8 / 1.9 / 8.9 | 131.9 / 31.1 / 64.1 / 32.3 |

Python used perf_counter. JSON load excludes disk reading. Write includes creation, flush and fsync for the reference file, excluding human dialog time. The raw pass reads records from memory. The reader column includes file reopening, pyembroidery, header checks and independent rational comparison. WebView2 measured from IPC invocation to indexed response and timed Canvas submission separately from presentation. The drawing observer was removed before these four workloads. PeakWorkingSet64 for the Python runner through generation was **630.8 MiB**. This is a process high-water mark across cases, excluding child processes and the later decode phase. No per-case memory claim or timing threshold applies.

The [earlier Step 1.8 measurements](STITCH_VISUALIZATION.md#measurements) recorded a 3,557 ms load and 22.5 ms first draw for the large fill. Two additional desktop probes here measured 2,552 and 3,215 ms loads with 14.8 ms draws. The first seek consistently had more latency than drawing alone (96.9, 121.3 and 131.9 ms to the second callback). The following three seeks were quicker in each run. This first interaction remains worth profiling. No hang was observed. A displayed 0.0 ms denotes timer precision.

The [Step 1.9 result](DST_EXPORT.md#verification-and-reproducible-files) for 100k encoding was 2.33 s. To investigate variation, I compared the same validated 100k plan under ordinary 28-digit arithmetic and the corrected context. One four-call run showed 3.48–4.21 s ordinary versus 6.75–7.80 s isolated. Reversing the order yielded 2.77–3.22 s ordinary versus 2.58–3.39 s isolated. A 10k repeat also showed overlapping ranges. All bytes matched on this integer-grid workload. These samples show variability and do not establish a consistent regression or a throughput guarantee. See `precision-comparison.log`, `precision-reverse.log` and `precision-repeat.log` for the supplementary runs.

### Corrections and limits

The encoder used the caller's decimal precision during subtraction. At 28 digits an origin of 1e−30 mm and target of 0.15 mm encoded as +2 instead of +1. At three digits a 1.2499 mm target encoded as +13 instead of +12. Both new signed-axis tests failed before the change. A local 650-digit context keeps shortest binary64 spellings exact through the grid decision. Both cases passed on rerun, including the independent reader comparison. The wire schema, tie handling, profile and public signature stayed intact.

One intermediate Canvas assertion counted the two strokes of a visible trim symbol as travel or sewing. The harness now captures the event overlay separately and switches it off for the movement comparison. No renderer change was needed.

Negative suite cases include stale revisions, unknown threads, missing or duplicate END, empty sewing, corrupt bytes, budgets, grid collapse, strict trim rejection, canceled open, repeated saves and stale tickets. The Rust save test uses a disposable file, verifies that a locked or read-only destination keeps its old contents with no stray sibling, then verifies successful replacement. The live run canceled a Windows save, saved a separate sheet and wrote `تطريز test.dst` with matching bytes. It rejected a stale project while identifying the retained sample.

In the same-revision race, the harness held delivery of the real revision 1 motif response, closed that review and opened the revision 1 hole project. Releasing the response after the new review appeared left its contents and warnings unchanged. No automatic save appeared. A subsequent intentional save produced the exact hole file in `after-race.dst`. This tests out-of-order delivery. It does not require a canceled backend calculation to terminate immediately.

## 5. Reproduction and manual checks

Follow the [installation instructions](../README.md) including the development dependencies. Close STITCH OS and leave an interactive Windows session unlocked. From the repository root run

```powershell
.\tests\phase01.ps1
```

Allow the runner to control its windows and Save As dialogs. The launcher uses local Vite port 1420, isolated databases, loopback IPC and an ephemeral WebView2 debugging port on relaunch. Each run prints its own new evidence path and stops on failure. The Windows dialog automation and Tauri debug callback observation depend on the current platform and development runtime. The JSON file input is automated directly. Canceled open is covered in React tests. The native save dialog is exercised separately.

Windows 11, packaging, fresh MSVC installation, power loss, remote filesystems, physical clearance, trimming, anchoring and fabric sew-out remain unverified. Schema 1 cannot restore absent transient settings or provenance. Classic DST carries changes without RGB or thread identity. Keep the sheet and verify machine settings separately. No hardware connection, machine transfer or distribution was performed.

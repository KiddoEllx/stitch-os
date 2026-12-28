# Stitch Viewer · Phase 01 Step 1.8

The Windows desktop viewer plays finalized schema 1 instructions in two dimensions. The canvas shows the planned needle path. It cannot verify anchoring, physical trims, actual floats, tension or fabric coverage.

## Launch and inspect

On the prepared Windows checkout use PowerShell. For a fresh checkout follow the [installation guide](../README.md) first.

```powershell
Set-Location -LiteralPath 'C:\Users\omarh\Documents\project\stitch-os'
node .\scripts\desktop.mjs
```

1. Wait for the dashboard. Click **Open Stitch Viewer**. The default example opens paused at the end, fitted to the window. The back arrow returns to the dashboard, where **Retry connection** can restart a failed backend.
2. **Zellige star** is an original eight-point design assembled from editable objects in one ordered layer. G1 uses gold Running outlines, T2 uses teal Satin bands and I3 uses horizontal ivory Tatami with a star opening. Click a thread to dim the others. Click it again to clear. The palette uses IDs even when RGB values match.
3. Choose **Example · Protected central hole**. Enable **Events**, use the wheel over the lower edge of the opening and drag to pan. Enter **20** in Command. Press the single right arrow three times. At 21 the pink cut stays at x=12. At 22 the needle moves to x=8. **Travel** reveals a dashed violet line. Hide it to inspect the empty gap. At 23 the new sewn line goes from x=8 to x=4. Step back, resize and toggle Travel to check again. The four crossing jumps occur at 22, 29, 36 and 43.
4. **Open Project JSON** reads a selected native project once. A failed or canceled load keeps the preceding valid design. An error identifies the design still shown. No file is saved or modified. Close the window to release the child process.

Step 1.9 adds [Export DST](DST_EXPORT.md) for the complete plan. The preview worker returns the original bytes with its index. Opening export pauses playback without changing its cursor, filters or camera.

In the [Step 2.1 controls](DESIGN_SYSTEM.md), **Active** follows the current thread. A check mark identifies the thread you highlighted. They can differ. Use Tab and Enter to review the export, then Escape to return focus to Export DST.

## Controls and cursor

| Control | Meaning |
| --- | --- |
| Start / End, Home / End | Seek to zero or the full plan |
| Single arrows, Left / Right | Apply or undo one command |
| Double arrows, Shift + Left / Right | Seek to the previous or next STITCH, including intervening controls |
| Play / Pause, Space | Restart at zero from END, otherwise continue or pause |
| Timeline, command field | Direct seek to an applied count, including past a STOP |
| Speed | 1 to 5,000 commands per second, including controls |
| Wheel, drag, − / +, Fit | Pointer-centered zoom, pan, center zoom and restore movement bounds |
| Travel, Points, Events | Dash jumps, mark STITCH targets, show cuts (cross), stops (square) and thread changes (circle) |
| Grid, sun / moon, right panel | Adaptive mm grid, work surface contrast and inspector visibility |

Keyboard shortcuts leave input fields and menus alone. Space on a focused button operates that button. Use Tab to reach controls. In a narrow window the canvas tools use icons with labels on hover. The inspector scrolls and starts collapsed below 850 CSS pixels.

Cursor **k** counts applied commands. At zero the needle is at the initial position with the initial thread selected and detached. Every STITCH adds a line from the preceding position and attaches the thread. JUMP changes position without sewing or changing attachment. An attached jump is shown in orange as a possible float. A detached jump is violet. TRIM detaches in place. COLOR_CHANGE selects the referenced thread detached. STOP consumes one command and pauses automatic playback. END contributes no movement. Movement count includes STITCH and JUMP. Tie stitches count toward STITCH.

The inspector reports movement spans, including the initial position. For example, the 20 × 10 mm rectangle has a 20 × 9 mm movement span because the outer rows are inset 0.5 mm. Coordinates are absolute millimeters with X right and Y up. Displayed measurements round to three decimals. Zoom is relative to Fit. The grid and scale express model units without claiming physical monitor calibration.

## Data and limits

- [Python preview](../backend/app/preview.py) builds the two examples through the original generators and [Step 1.7](STITCH_SEQUENCE_ENGINE.md). The finalized plan, palette, revision, available half-open source ranges and diagnostics travel together. Ranges use zero-based command offsets, so the current command at k > 0 has offset k − 1.
- Imports use the [project codec](EMBROIDERY_DATA_MODEL.md) and a command-state validation pass. The project must contain a nonempty finalized plan for the current design and revision with referenced threads and one final END. Zero-length movements, redundant thread changes and detached trims are rejected. Schema 1 omits generator results, transient settings, warnings and source ranges. Imports cannot reproduce a full source audit or identify tie stitches or protected spaces. They display the stored commands as supplied.
- The picker checks size before reading. Tauri accepts raw bytes, allows only motif, hole and project, and calls the authenticated loopback POST `/api/v1/preview/{kind}`. Rust disables redirects and proxies. No user paths, tokens or file servers enter the webview. Python checks streamed size and command count before constructing command models. Loads are limited to 12 MiB UTF-8 JSON, 150,000 commands, 1,024 threads, coordinates within ±1 billion mm and a revision below 2⁵³. The response limit is 16 MiB with a 90 s request timeout.
- A web worker decodes the returned bytes and builds [indexed replay state](../frontend/src/viewer/replay.ts). Superseding a request discards late results and terminates its worker. An already dispatched backend request can finish. Python serializes preview builds. An open preview remains local during playback.
- Prefix arrays retain coordinates, active thread, attachment, stitch and movement counts for every k. Positions are binary64. Indexed stitch locations support direct stepping. Binary search locates the next STOP and the active range. Animation frames integrate elapsed time with at most 100 ms catch-up. Slower machines can play below the selected rate.
- [Canvas drawing](../frontend/src/viewer/draw.ts) uses equal scale and one Y inversion. Backing dimensions track the device pixel ratio. Batches break on every control and jump. Forward playback extends the painted prefix. Backward seek, layer changes or a changed camera redraw up to k. The needle is a separate marker. Dense crossings can obscure earlier paths. Inspect them by stepping backward and zooming.

## Reference verification

Both fixtures use horizontal 1 mm rows starting at y=0.5, alternating from left to right with balanced 4 mm stitches. Travel starts at the first fragment. Excluded gaps are trimmed. There is no compensation, stagger, tying, distance trim, final trim or jump splitting. The hole runs from (8, 3) to (12, 7) mm.

| Case | STITCH | JUMP | TRIM | END | Commands | Sewn mm | Travel mm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Solid | 50 | 9 | 0 | 1 | 60 | 200 | 9 |
| Hole | 46 | 13 | 4 | 1 | 64 | 184 | 25 |

| Applied | Last | Needle mm | STITCH |
| ---: | --- | --- | ---: |
| 0 | None | (0, 0.5) | 0 |
| 20 | STITCH | (12, 3.5) | 17 |
| 21 | TRIM | (12, 3.5) | 17 |
| 22 | JUMP | (8, 3.5) | 17 |
| 23 | STITCH | (4, 3.5) | 18 |
| 64 | END | (0, 9.5) | 46 |

Pytest reproduces the [fixture data](../frontend/src/viewer/test/plans.json) with actual Step 1.7 replay and checks equality. Vitest compares every cursor to Python, captures Canvas path operations across all four crossings and exercises a third plan with same-RGB A/B/A changes, STOP, Triple Running, split Satin and ties. To intentionally refresh the test data and generate the large local project, run from the root.

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m tests.test_preview
.\.venv\Scripts\python.exe -m benchmarks.stitch_viewer
Pop-Location
Push-Location frontend
.\node_modules\.bin\prettier.cmd --write src/viewer/test/plans.json
Pop-Location
```

## Measurements

One development run on Windows 10 x64 build 19045, Intel Core i7-6600U, 16 GB RAM, Python 3.11.0, Tauri debug and WebView2 159 at 1280 × 720, DPR 1. Open `.tools/viewer-100k.json` using the picker. This 400 × 1,000 mm synthetic fill has 100,000 source STITCH commands, 999 jumps and END. Input size was 4,908,896 bytes and the preview was 4,908,271 bytes.

| Phase | Time |
| --- | ---: |
| Python source generation | 2.335 s |
| Python sequence and verification | 1.874 s |
| Standalone Python project validation and preview construction | 1.860 s |
| Standalone Python response serialization | 146 ms |
| Actual Tauri request and response including backend work | 3,434 ms |
| Worker decode, parse and index | 85.3 ms |
| Invoke start through indexed result including worker startup and handoff | 3,557 ms |
| First full canvas drawing calls | 22.5 ms |

| Seek | Drawing calls | Input to second animation callback |
| --- | ---: | ---: |
| 101000 → 25000 | 4.6 ms | 14.5 ms |
| 25000 → 90000 | 11.2 ms | 40.3 ms |
| 90000 → 10000 | 1.6 ms | 84.5 ms |
| 10000 → 101000 | 10.0 ms | 22.6 ms |

The standalone and round-trip samples overlap in scope. The round trip includes backend validation and encoding. It does not isolate network latency. In development, inspect `performance.getEntriesByName("viewer.load")` and `performance.getEntriesByName("viewer.draw")` in the webview after each action. Drawing measures submission of Canvas calls and excludes GPU presentation. The second callback is a responsiveness sample. A 50 ms interval ran during loading with a largest observed tick gap of 92.7 ms. Play from END at 5,000 commands/s restarted and paused successfully at k=4580 in the sample. These observations provide no sustained frame-rate guarantee or machine validation.

# Classic Tajima DST export · Phase 01 Step 1.9

## Save a design on Windows

Use the [installation steps](../README.md) for a fresh checkout. On the prepared machine start in PowerShell.

```powershell
Set-Location -LiteralPath 'C:\Users\omarh\Documents\project\stitch-os'
node .\scripts\desktop.mjs
```

1. Open **Stitch Viewer** from the dashboard. Select a generated example or **Open Project JSON**. Check the displayed design and revision. After an import failure the last successful design stays visible.
2. Select **Export DST**. Playback pauses while the dialog is open. It reviews the full plan even if you are at the start, viewing a single thread or hiding travel. Closing the dialog restores the prior playback state.
3. Check the starting point, placement offset, final offset, movement span, error, thread order and operator warnings. Choose **Strict · Reject trims** if your machine cannot use three-jump markers. Changing the policy discards the previous preparation. Blocking errors identify the offending command using the viewer's one-based numbering where applicable.
4. **Save thread sheet** opens a separate native picker for a UTF-8 .txt operator reference. **Save DST** opens Windows Save As for the binary .dst. Choose each destination explicitly. Windows asks before replacing an existing file. Cancel returns to the review without writing. Use the close button or Escape to leave review.
5. Confirm thread order, hoop placement, machine limits, jump settings and fabric suitability separately. The app sends nothing to a machine.

## Data flow and integrity

The worker returns the exact UTF-8 preview buffer to the viewer with its playback index. [PlanSnapshot](../backend/app/engines/plan_review.py) includes the full schema 1 plan, palette, design ID and revision, optional project name and hoop, diagnostics and available provenance. Editable geometry stays in the project. Preview and export share the plan-state checks. Generation, sequencing and tie insertion never run during export. Imports without provenance remain eligible and receive a warning about unavailable tie and gap audits.

The [pure encoder](../backend/app/engines/dst.py) accepts a validated snapshot and a trim rejection flag. Its frozen result includes binary bytes, an ordered report, a Unicode thread sheet and one zero-based half-open record range per source command. A collapsed jump has an empty range. The header is outside record numbering. Validation checks the final stream for legal movement fields, termination, extent, count and header consistency.

The existing authenticated loopback POST accepts `dst` or `dst-strict` under `/api/v1/preview/`. The request carries the retained buffer, bounded at 16 MiB. The response contains one JSON line with report and sheet followed by DST bytes. The native host keeps the file data. React receives the report. A unique ticket binds each preparation to its own result, including same-revision replacements. Canceled jobs can finish computing. Discard invalidates the ticket and stale completions cannot initiate a save. The only write operation requires a separate user action and native selection.

[The Windows host](../frontend/src-tauri/src/export.rs) opens GetSaveFileNameW with overwrite confirmation and the correct extension filter. It validates the selected suffix, serializes saves, checks the ticket again, creates an exclusive sibling temporary file, writes and synchronizes it, closes it and renames it over the selected destination. Failures attempt temporary cleanup. No backend file path parameter, general filesystem permission or browser download exists. Local Windows replacement was tested. Network filesystem behavior, removal of storage and power-loss durability are unverified.

## Profile

Step 1.10 isolates decimal arithmetic during encoding. A precision of 650 significant digits covers the difference between two shortest binary64 decimal spellings across decimal places +308 through −324, including carry and scaling. This prevents rounding before the final grid decision, including when a caller has lowered the ambient precision.

- Coordinates are tenths of a millimeter with X right and Y up. Start is (0, 0) in DST. Subtract the plan start from every absolute target, multiply by ten and round decimal halves away from zero. The implementation uses the shortest decimal spelling of each binary64 coordinate. Subtract the previous emitted integer target only after rounding. There is no automatic centering, starting line or return. To restore original placement, position the needle at the displayed original start. The placement offset shown is the translation applied during export.
- The report measures largest absolute X and Y errors and largest Euclidean displacement at original movement targets. Each axis is within 0.05 mm plus numerical tolerance. Span includes origin, travel and all trim excursions. No machine-specific physical stitch limit is declared by this plan contract. Check diagonal lengths separately.
- Each movement has two data bytes and a flag byte that also carries the ±81 components. The bit pairs below are positive/negative, numbered from bit zero in each byte. STITCH begins with flag 03 hex and JUMP with 83 hex. Each component has balanced ternary digits, allowing −121 through +121 independently.

| Weight | Byte (zero-based) | X bits | Y bits |
| ---: | ---: | --- | --- |
| 1 | 0 | 0/1 | 7/6 |
| 3 | 1 | 0/1 | 7/6 |
| 9 | 0 | 2/3 | 5/4 |
| 27 | 1 | 2/3 | 5/4 |
| 81 | 2 | 2/3 | 5/4 |

- A sewn command outside either limit or collapsed onto its predecessor blocks export. A long jump uses the smallest number of legal equal-fraction integer steps, with intermediate interpolation ties toward positive infinity and the last point exact. A collapsed jump is omitted with a warning. Controls retain their order.
- TRIM emits relative jumps (+2,+2), (−4,−4), (+2,+2). Any following travel is encoded separately. The setting must match the target machine. Three or more consecutive ordinary emitted jumps also raise a warning about unintended cutting. Strict mode blocks every source TRIM. Detached trims are invalid before encoding.
- COLOR_CHANGE emits stationary `00 00 C3`. Thread order starts with the initial thread and retains each referenced ID, including equal RGB and returns. STOP is blocked because this profile cannot reliably distinguish it from a change. END is exactly one terminal `00 00 F3` with no trailing byte.
- The usable hoop polygon, when declared, is evaluated at original placement. Every emitted movement segment must be covered, including intermediate jumps, markers and hole boundaries. Curves are flattened at 0.001 mm. Near-boundary clearance remains subject to approximation and physical placement. Nominal dimensions alone leave fit unverified.
- Limits include 150,000 source commands, 1,024 palette entries, 500,000 emitted records including END, 999 changes and five-digit directional extents. A thread sheet has a one-million-character budget for source text fields, counting repeated thread details. Limits block expansion and field overflow. Unavailable catalog values are omitted.

### Fixed 512-byte header

Offsets are zero-based. Fields use ASCII, a colon after the two-character tag and one CR terminator each. Numeric fields are right-aligned with space padding. Signed fields have a separate explicit sign.

| Byte starts | Tags | Value |
| --- | --- | --- |
| 0 | LA | 16 printable ASCII bytes, right padded. Control and non-ASCII characters become spaces. Empty results use STITCH OS. The sheet preserves the Unicode name on one line. |
| 20, 31 | ST, CO | Seven digits for records before END, including jumps and changes. Three digits for emitted color changes. |
| 38, 47, 56, 65 | +X, -X, +Y, -Y | Five positions each for unsigned distances from zero |
| 74, 84 | AX, AY | Sign and five positions for the final relative position |
| 94, 104 | MX, MY | Signed zero |
| 114 | PD | Six asterisks |
| 124, 125 | Terminator, padding | 1A hex followed by 387 spaces |

## Verification and reproducible files

Run from the repository root using the locked Python environment. The benchmark creates a fresh ignored directory under .tools and prints the path.

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m pytest -q tests/test_dst.py
.\.venv\Scripts\python.exe -m benchmarks.dst_export
Pop-Location
```

The [interoperability checks](../backend/tests/test_dst.py) use pyembroidery 1.5.1 as an independent reader. They disable trim inference and clipping via `read_dst(path, settings={"trim_at": None, "clipping": False})`, invert the reader's downward Y once and compare the file to independently rounded rational targets and command ranges. Direct layout assertions catch header and terminal defects that a permissive reader might ignore. The two movement modes each cover all 59,049 pairs using the independent reader's delta decoders.

| Generated design | Source | Sewn | Source jumps | Trims | Emitted jumps | Changes | Records incl. END | Bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Solid | 60 | 50 | 9 | 0 | 9 | 0 | 60 | 692 |
| Hole | 64 | 46 | 13 | 4 | 25 | 0 | 72 | 728 |
| Zellige star | 2,182 | 1,964 | 137 | 78 | 378 | 2 | 2,345 | 7,547 |

Both rectangles have 20 × 9 mm sewn spans, final offset (0, +90) units and zero target error. At the first hole crossing the marker leaves (120, 30), reaches (122, 32), then (118, 28), then returns to (120, 30). Ordinary travel ends at (80, 30) and sewing resumes to (40, 30). All four crossings remained unsewn. The star's maximum error was 0.04995593 mm on each axis and 0.06569191 mm radially. Its 86.2 × 86 mm emitted span includes a trim excursion. The order was G1, T2, I3.

On Windows 10 x64 build 19045, Core i7-6600U, 16 GB, Python 3.11.0, one 100,000-stitch run produced 101,000 records and 303,512 bytes. Snapshot serialization took 142.439 ms for 4,908,271 bytes. Encoding including validation took 2.329088 s. Creating, writing, flushing and synchronizing the local test file took 3.316 ms. These samples exclude generation, native dialog time, transport and the subsequent independent comparison. There is no timing threshold.

## Sources and compatibility

The [EduTech Wiki DST description](https://edutechwiki.unige.ch/en/Embroidery_format_DST) and [pyembroidery writer](https://github.com/EmbroidePy/pyembroidery/blob/main/pyembroidery/DstWriter.py) informed the bit layout, header and jump convention. ST is an explicit profile choice because library counts and expanded records can differ. The [pyembroidery project](https://github.com/EmbroidePy/pyembroidery) supports normalization during export. The application writes its own fixed profile to keep each source penetration and uses the MIT-licensed reader only in development.

[Ink/Stitch thread guidance](https://inkstitch.org/docs/thread-color/) explains the palette limitation. A [Brother operator manual, jump trimming settings](https://download.brother.com/welcome/doch102285/884t23_om01en.pdf#page=111) documents machine-specific handling. The brief's page 230 reference did not identify a manual edition. No particular machine configuration or physical result has been verified.

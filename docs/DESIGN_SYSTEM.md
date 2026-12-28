# Desktop design system · Phase 02, Step 2.1

The dashboard opens the existing read-only viewer. The viewer keeps the design central while the inspector describes the current command and the export dialog reviews the complete plan. Navigation, generation, replay state, file formats, desktop permissions and application version remain unchanged.

## What the baseline showed

At 1280 × 720 the dashboard scrolled, the oversized system heading dominated and the viewer link had similar weight to Retry. **Open Stitch Viewer** now leads the page. Connections share a compact status area with labeled checks, timestamps and an explicit retry. The development context stays below it.

The original palette showed ID and RGB but left the operator to match the needle ID to its row. **Active** now follows the command cursor independently from the check mark and outline for a highlighted thread. The current command, signed X/Y millimeters, attachment state, applied command count and sewn count are separate.

Preflight used equally weighted figures and a dense block of warnings. The output span now leads file details. Ordered thread swatches and itemized operator checks sit alongside them. Narrow dialogs scroll the review locally, keeping the policy and actions accessible.

## Source of truth

Use [styles/index.css](../frontend/src/styles/index.css) for the Tailwind 4 theme and common native control styles. [Dashboard](../frontend/src/styles/dashboard.css), [viewer](../frontend/src/viewer/viewer.css) and [export](../frontend/src/viewer/export.css) styles own local layout. Read tokens using `var(--color-panel)` or the corresponding Tailwind utility. Keep stored embroidery colors and event markers separate from UI styling.

| Role | Token or rule | Value |
| --- | --- | --- |
| App and dark canvas | background | #101317 |
| Panels and dialog | panel | #191D24 |
| Fields and hover | raised, hover | #242A34, #303947 |
| Separator and interactive boundary | edge, control-edge | #343C49, #77859A |
| Text and supporting labels | primary, secondary | #F1F4F8, #ADB8C8 |
| Action, hover and text | accent, action-hover, on-accent | #2960D6, #356BD8, white |
| Selection and keyboard ring | selected, focus | #1B376A, #89B9FF |
| Positive, warning and error | success, warning, danger | #65D6A3, #F4C66B, #FF9096 |
| Light canvas and its scale | paper, ink | #F3F4F6, #13171C |
| Detached jump and possible float | jump, float | #A984FF, #FF983C |
| Type | font-sans, text-label/body/title/heading | Segoe UI Variable Text, Segoe UI, Tahoma, Arial, sans-serif · 12/13/16/20 px |
| Spacing and size | spacing, spacing-control, spacing-icon | 4 px unit, 32 px controls, 16 px Lucide icons |
| Shape and depth | radius-control, radius-panel, shadow-panel | 5 and 8 px radii, shadow for the modal |
| Focus and motion | ring, default-transition-duration | 2 px ring with 2 px offset, 110 ms color transitions, zero under reduced motion |

The local font stack includes Arabic glyph fallback. Use isolated or auto-direction text for names and IDs. Keep signed coordinates left-to-right. Tabular figures and fixed transport columns keep changing digits from moving neighboring controls. Use a local scroll region for long names or large palettes. The application performs no runtime font fetch.

## Reusing controls

Keep native button, link, select, number and range semantics. Apply `primary` to the leading action. Use `button` on links styled as controls. Keep domain decisions and event handlers with the screen. The [tool button](../frontend/src/components/ToolButton.tsx) renders a named native button and a tooltip for hover and keyboard focus.

```tsx
<ToolButton label="Travel" aria-pressed={travel} onClick={toggleTravel}>
  <Route />
  <span className="caption">Travel</span>
</ToolButton>
<button className="primary" disabled={saving} onClick={saveDst}>
  <Download /> Save DST
</button>
<div className="metric">Output span <b>{spanMm} mm</b></div>
```

- Use the disabled attribute for unavailable actions. Show pending or error text with status or alert roles. Playback counters stay out of live regions.
- Hover changes the surface. Pressed tools retain a filled state, edge and underline. Keyboard focus has a separate outer ring. Use `aria-pressed` for a toggle and `aria-current` for the current thread. The neutral swatch border and independent highlight outline leave actual RGB untouched.
- Tab to a control. Enter or Space activates it. Outside fields, Left and Right step commands and Shift with either arrow steps stitches. Home and End seek to the limits. Escape dismisses a hint or the active dismissible surface. Export opens with the trim policy focused, pauses playback and restores the trigger on close. A native save in progress keeps dismissal disabled. A canceled save leaves the review available for another attempt.
- The canvas observes its own dimensions and pixel ratio. Surface lightness and the aligned grid are CSS layers. Hover and surface lightness have no effect on the worker index, source commands or Canvas drawing cache. Camera and visibility changes retain the Phase 01 rules for redraws.
- Examples of rendered state changes are in [dashboard tests](../frontend/src/App.test.tsx) and [viewer tests](../frontend/src/viewer/test/Viewer.test.tsx). The [desktop runner](../tests/phase01.mjs) drives the real application via WebView2 and the native save dialog.

## Verification

From the repository root, use an unlocked Windows desktop with STITCH OS closed and the [development prerequisites](../README.md) installed.

```powershell
.\tests\phase01.ps1
```

Each invocation creates a unique ignored evidence directory. Compare `dashboard.png`, `motif.png`, `hole-hidden.png`, `hole-travel.png` and `preflight.png` at the same 1280 × 720 viewport. The two hole captures use the same camera settings as their respective baseline captures. Travel is hidden at Fit and shown at 140% with Events. The harness also verifies hidden travel at 140%. The exported plan always contains all commands.

### Measured on 28 December 2026

The checkout used Windows 10 Pro x64 build 19045, a Core i7-6600U, 16 GB RAM, WebView2 159 and the Tauri 2.13.1 development host. Both runs used the existing Python 3.11.0 environment, Node 22.23.3, React 19.3.1, TypeScript 5.9.3, Vite 7.3.8, Tailwind 4.3.5 and Lucide React 0.577.0. No dependencies changed.

| Check | Before | After |
| --- | ---: | ---: |
| Pytest | 448 | 448 |
| Vitest | 19 | 22 |
| Rust | 3 | 3 |
| Passed across suites | 470 | 473 |
| Native viewer observations, counted separately | 47 | 62 |
| Independently decoded native sample files | 8 | 8 |

Both runs had zero failed or skipped suite cases. pip checks, Ruff check and format, ESLint, Prettier, strict TypeScript, Vite production build, Cargo fmt, locked check, Clippy with warnings denied and locked tests passed. The existing Starlette TestClient HTTPX warning remains. React tests use jsdom with controlled IPC. The desktop cases exercised native Tauri and WebView2 with isolated databases, dashboard Retry, relaunch, playback, cancellation, Windows Save As and shutdown. No browser download was substituted.

**Baseline** `.tools/phase01-el9z7t7d/`  
**After** `.tools/phase01-kyac87dn/`

Use `report.json` and `viewer.json` in each directory to trace stages and cases. The additional one-time comparison is in the after directory's `comparison.json`. All eight project files and corresponding native DSTs matched the baseline byte for byte, along with the four saved thread sheets. Both runs independently checked record order with the raw decoder and pyembroidery 1.5.1. The solid file remained 692 bytes, protected hole 728 bytes and Zellige 7,547 bytes.

At k = 20 through 23 the hole viewer showed STITCH (12, 3.5), TRIM (12, 3.5), JUMP (8, 3.5) and STITCH (4, 3.5) mm. Sewn counts were 17, 17, 17 and 18. Hidden travel retained an empty gap before and after backward seek. All four crossings passed the whole-segment checks. In the motif the keyboard advanced to TRIM 193. Tab reached Export DST, Enter opened review, and Escape restored focus and retained the cursor.

### Rendered contrast

Ratios below use computed sRGB foreground and background colors captured from WebView2 in `colors.json`. For each channel normalized to 0–1, linearize at the 0.04045 breakpoint, then use luminance weights 0.2126, 0.7152 and 0.0722. Divide the brighter luminance plus 0.05 by the darker plus 0.05. The proposed #2457CB filled button measured 2.66 against the panel. The adjusted cobalt maintains at least 3 for that boundary and 4.5 for white text. Quiet separators group content and do not identify active controls.

| State | Foreground / background | Ratio |
| --- | --- | ---: |
| Primary button | #FFFFFF / #2960D6 | 5.62:1 |
| Control boundary | #77859A / #242A34 | 3.85:1 |
| Action against panel | #2960D6 / #191D24 | 3.01:1 |
| Title | #F1F4F8 / #191D24 | 15.32:1 |
| Secondary text | #ADB8C8 / #191D24 | 8.42:1 |
| Pressed tool | #FFFFFF / #1B376A | 11.66:1 |
| Focus ring | #89B9FF / #191D24 | 8.41:1 |
| Toolbar icon | #ADB8C8 / #191D24 | 8.42:1 |
| Warning | #F4C66B / #191D24 | 10.57:1 |

### Display and timing limits

The unmodified WebView2 window reported 1100 × 780 CSS pixels at 125% scale. See `motif-native.png`. The other checks used WebView2 viewport emulation in that same Windows application. They covered 640 × 600 and 1280 × 720 at 100%, 1366 × 768 at 125% and 1920 × 1080 at 150%. Size-suffixed captures show the dashboard, motif and review. The minimum-size check keeps the inspector open through a resize. It scrolls locally and starts collapsed on narrow launches. The long bilingual name and black/white thread case is in `names-640.png` and `names-review-640.png`. Windows scaling was never changed.

On the 100,000-stitch plan the four seeks applied 25,250, 90,900, 10,100 and 101,000 commands, starting at END. The first sample was the first seek after opening the project. Times are milliseconds at 1280 × 720, DPR 1. Each column uses one run. The input measurement ends on the second animation callback and includes scheduling.

| Measurement | Before | After |
| --- | --- | --- |
| First full Canvas draw | 20.1 | 12.1 |
| Input through second callback, first / subsequent | 129.7 / 24.7 / 63.0 / 29.4 | 131.2 / 31.8 / 64.3 / 32.7 |
| Canvas calls only, first / subsequent | 3.6 / 12.9 / 2.3 / 16.3 | 5.3 / 11.8 / 2.1 / 14.9 |

Hovering the light-surface control and switching the surface twice retained the worker result, load count and last draw entry. The timing samples do not isolate GPU presentation or establish a sustained frame rate. First-seek variation remains a separate profiling item.

Hardware scaling at 100% and 150%, a screen-reader session, Windows 11, packaging and physical sew-out remain unverified. Step 2.1 ends with the existing screens. Step 2.2 has not started.

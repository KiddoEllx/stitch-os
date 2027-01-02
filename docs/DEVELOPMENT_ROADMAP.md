# Development roadmap

The roadmap describes intended work. Completion and verification are recorded in [development status](DEVELOPMENT_STATUS.md) and the [verification log](history/VERIFICATION_LOG.md).

## Phase 01 — Functional Core

| Step | Scope |
| --- | --- |
| 1.1 | Project Foundation and Architecture |
| 1.2 | [Embroidery Data Model](EMBROIDERY_DATA_MODEL.md) · schema 1, design and plan structures, JSON |
| 1.3 | [Computational Geometry Engine](GEOMETRY_ENGINE.md) · curves, measurements, topology, offsets and parallel clipping |
| 1.4 | [Running Stitch Engine](RUNNING_STITCH_ENGINE.md) · single and segment-based repeated running, placement, diagnostics and statistics |
| 1.5 | [Satin Stitch Engine](SATIN_STITCH_ENGINE.md) · dual rails, direction guides, density, split satin and geometric compensation |
| 1.6 | [Tatami Fill Engine](TATAMI_FILL_ENGINE.md) · clipped rows, independent fragments, stagger, offsets and geometric coverage |
| 1.7 | [Stitch Sequence Engine](STITCH_SEQUENCE_ENGINE.md) · design order, protected travel, thread changes, optional anchors and verified plans |
| 1.8 | [Basic Stitch Visualization and Playback](STITCH_VISUALIZATION.md) · read-only project preview, generated examples and local command replay |
| 1.9 | [Real DST Export Engine](DST_EXPORT.md) · classic binary profile, full-plan review, Windows Save As and thread sheet |
| 1.10 | [End-to-end testing and Phase 01 review](PHASE_01_E2E_REPORT.md) · complete, ready for Phase 02 development |

## Phase 02 — Professional UI/UX and Editor

| Step | Scope |
| --- | --- |
| 2.1 | [Desktop design system](DESIGN_SYSTEM.md) · dashboard, read-only viewer and export review · complete |
| 2.2 | [Professional Workspace Layout](STITCH_VISUALIZATION.md#workspace-layout) · viewer toolbar, responsive inspector, canvas and playback · complete |
| 2.3 | [Interactive Design Canvas](STITCH_VISUALIZATION.md#interactive-design-canvas) · source outlines, combined view, millimeter cursor and rectangle zoom · complete |
| 2.4 | [Selection and transform tools](STITCH_VISUALIZATION.md#selection-and-transforms) · object and group transforms, in-memory regeneration and export guards · complete |
| 2.5 | [Pen Tool and Bézier Editor](STITCH_VISUALIZATION.md#pen-and-edit-nodes) · blank designs, Running paths and node editing · complete |
| 2.6 | [Geometric Shape Tools](STITCH_VISUALIZATION.md#geometric-shape-tools) · drag and numeric creation of editable Running outlines · complete |
| 2.7 | [Layers and Object Manager](STITCH_VISUALIZATION.md#layers-and-object-manager) · sewing order, visibility, locks, drawing layer and object selection · complete |
| 2.8 | [Stitch Properties Inspector](STITCH_VISUALIZATION.md#stitch-properties) · Running, Triple Running, Satin, Tatami, explicit fill copies and mixed selection · complete |
| 2.9 | [Thread Color Manager](STITCH_VISUALIZATION.md#thread-color-manager) · project palette, drawing thread, assignment, shared edits and sewing order · complete |
| 2.10 | [Undo, redo and history](STITCH_VISUALIZATION.md#undo-redo-and-history) · session navigation, validated restoration and bounded history · complete |
| 2.11 | [Grid, rulers, guides and snapping](STITCH_VISUALIZATION.md#grid-rulers-guides-and-snapping) · millimeter reference tools and pointer snapping · complete |
| 2.12 | [Manual digitizing tools](STITCH_VISUALIZATION.md#manual-digitizing-tools) · explicit movements, dual-rail Satin, fill direction and traversal · complete |
| 2.13 | [Editable projects, Save, Open, Autosave and Recovery](STITCH_VISUALIZATION.md#editable-projects-and-recovery) · Windows project files and independent recovery copies · complete |
| 2.14 | [Keyboard shortcuts and in-app reference](STITCH_VISUALIZATION.md#keyboard-shortcuts) · focus-aware dispatch, toolbar hints and searchable reference · complete |
| 2.15 | [Complete editor audit](PHASE_02_E2E_REPORT.md) · desktop workflow, independent DST checks, recovery, size boundaries and 100,000-stitch measurements · complete |

## Phase 03 · Image Processing

| Step | Scope |
| --- | --- |
| 3.1 | [Import and position a raster reference](STITCH_VISUALIZATION.md#raster-reference) · local still PNG/JPEG, session placement and manual tracing · complete |
| 3.2 | [Portable reference images and recovery](STITCH_VISUALIZATION.md#portable-reference-images) · optional original image, placement, history and recovery · complete |
| 3.3 | [Non-destructive crop, resize and transform](STITCH_VISUALIZATION.md#edit-image) · oriented pixel crop, physical dimensions, placement, rotation, reflection and embedded history · complete |
| 3.4 | [Non-destructive image enhancement](STITCH_VISUALIZATION.md#enhance-a-reference) · brightness, contrast, saturation, gamma, sharpness and original comparison · complete |
| 3.5 | [Non-destructive noise reduction](STITCH_VISUALIZATION.md#noise-reduction) · edge-preserving and median filters, strength and independent comparison · complete |
| 3.6 | [Non-destructive background removal](STITCH_VISUALIZATION.md#background-removal) · pick a source pixel, remove a connected region or all matches and preview transparency · complete |
| 3.7 | [Non-destructive color quantization](STITCH_VISUALIZATION.md#color-quantization) · limit the visible crop to 2–32 colors and inspect the used palette · complete |
| 3.8 | [Non-destructive color separation](STITCH_VISUALIZATION.md#color-separation) · per-color visibility and temporary Solo for the quantized reference · complete |
| 3.9 | [Non-destructive thin color cleanup](STITCH_VISUALIZATION.md#minimum-color-width) · optional minimum color width of 3, 5 or 7 source pixels after quantization · complete |

The [Phase 03 review](PHASE_03_E2E_REPORT.md) found every step working as documented, except that Step 3.7 could give different shapes the same color. That is corrected, and Phase 03 is complete and **ready for Phase 04** development. Phase 04 needs its own authorization.

## Brought forward from Phase 06

| Scope | State |
| --- | --- |
| [Satin underlay](SATIN_STITCH_ENGINE.md#underlay) · Center run, Edge run and Zigzag with editable length, spacing and inset | Complete in software, not tested on fabric |
| [Tatami underlay](TATAMI_FILL_ENGINE.md#underlay) · Edge run and Fill with editable length, row spacing and inset | Complete in software, not tested on fabric |

## Subsequent phases

Phase numbers are names and stay fixed, because other records cite them. The **execution order** below decides what comes next. Steps marked *proposed* need the owner's authorization before work starts, and their scope may change with earlier results.

### Execution order

| Order | Work | Result for the user | Gate before moving on |
| ---: | --- | --- | --- |
| 1 | Correct [P3-1](PHASE_03_E2E_REPORT.md#p3-1-color-quantization-merges-distinct-colors) | Different colors stay different | Phase 03 report says "Ready for Phase 04" and the owner's own images look right · passed on 2 January 2027 |
| 2 | Phase 04 · Smart Vectorization | A logo image or SVG becomes editable shapes | Four test designs traced, phase review passed |
| 3 | Step 15.1 · Test installer | The app runs without developer tools | Installs, opens and exports on a second Windows computer |
| 4 | Step 5.1 · First sew-out | Real evidence for the stitches | Results recorded, severe faults corrected and sewn again |
| 5 | Rest of Phase 05 · Automatic Digitizing | A simple logo becomes a proposed design | A generated logo is sewn and accepted |
| 6 | Phase 06 · Lettering and stitch generation | Latin and Arabic names, more stitch types | Lettering sewn at its smallest supported size |
| 7 | Step 12.1 · PES | Brother home machines | A file read and sewn by a real machine |
| 8 | Phase 07 · Fabric Intelligence | Settings suggested per fabric | Cotton, denim and jersey sewn |
| 9 | Phase 08 · Path Optimization | Fewer trims, jumps and color changes | Same appearance with measured savings |
| 10 | Phase 09 · Quality Control | Problems found before sewing | Detects the faults recorded in earlier sew-outs |
| 11 | Phase 10 · Simulation | Realistic preview | Compared with photos of real sew-outs |
| 12 | Rest of Phase 12 · Machines and formats | More machine brands | Each format confirmed on a named machine |
| 13 | Phase 13 · Advanced techniques | Puff, appliqué, lace and others | Each technique sewn on suitable equipment |
| 14 | Phase 11 · AI Design Studio | Artwork from a written idea | Generated artwork passes the normal digitizing path |
| 15 | Phase 14 · Production | Orders, costs and batches | Used for real orders by one shop |
| 16 | Rest of Phase 15 · Release | Signed public version | Release review passed |

Three choices here differ from the phase numbers. The installer and PES come early because people cannot test without them. AI generation comes late because it only produces artwork, and weak digitizing would spoil it.

### How each step runs

1. **Define.** One step has one result, a list of what it excludes, and checks that can fail. The owner approves it.
2. **Build.** One branch and one pull request. Existing projects must still open.
3. **Check.** Automated tests, then the Windows app, then a matching [reviewer](CLAUDE_CODE.md).
4. **Try.** The owner tries it on their own work. Findings are fixed before the next step.
5. **Record.** Update the [status](DEVELOPMENT_STATUS.md), including what was not checked.

Every phase ends with a review like those of Phases 01 to 03. A blocking defect stops the next phase. A new idea goes into its phase below and does not interrupt the current step.

State evidence for stitch values as one of three levels: **guess**, **published** (with its source) or **sewn** (with machine, fabric, needle, thread and stabilizer). Never present a guess as a recommendation.

### Phase 04 · Smart Vectorization

| Step | Scope | State |
| --- | --- | --- |
| 4.1 | [Trace one separated color](STITCH_VISUALIZATION.md#trace-color) into an outline preview | Complete in software, the Windows desktop check `-Trace` has not been run |
| 4.2 | Create editable objects from the preview, with Undo | Proposed |
| 4.3 | Trace all colors with shared edges, without gaps between neighbors | Proposed |
| 4.4 | Smooth curves and keep sharp corners | Proposed |
| 4.5 | Import SVG paths directly, because a vector logo should not be traced from pixels | Proposed |
| 4.6 | Run the first four designs of the [test library](PROJECT_VISION.md#test-library) from image to shapes, then review the phase | Proposed |

### Phase 05 · Automatic Digitizing

| Step | Scope | State |
| --- | --- | --- |
| 5.1 | First sew-out: one file with Running, Satin, Tatami, underlay and lock stitches, on woven cotton. An embroidery shop can sew it. | Proposed |
| 5.2 | Correct density, compensation and underlay starting values from the measurements | Proposed |
| 5.3 | Suggest Running, Satin or Tatami for each shape, with the reason shown | Proposed |
| 5.4 | Build Satin rails and direction guides from an outline, and split branches | Proposed |
| 5.5 | Suggest fill direction, underlay and overlap between neighboring shapes | Proposed |
| 5.6 | Suggest sewing and color order | Proposed |
| 5.7 | Guided flow for simple logos: image, size, fabric, proposal. Warn about photos, tiny details and unsupported input. Every result stays editable. | Proposed |
| 5.8 | Sew a generated logo, then review the phase | Proposed |

Step 5.1 comes first because 5.3 to 5.7 repeat the same values in every design. A wrong value found later would affect all of them.

### Phase 06 · Advanced Stitch Generation

| Step | Scope | State |
| --- | --- | --- |
| 6.1 | Latin lettering: editable text, size, spacing and baseline, with a smallest safe size | Proposed |
| 6.2 | Arabic lettering: right to left, joined forms, dots and marks | Proposed |
| 6.3 | Zigzag, E-stitch, and an editable repeat count for Bean stitch, which the Running engine already supports | Proposed |
| 6.4 | Contour, spiral and radial fills | Proposed |
| 6.5 | Motif fill, stippling and cross stitch | Proposed |
| 6.6 | Variable density for gradients, then review the phase | Proposed |

Check the license of each bundled font. Satin and Tatami underlay were [brought forward](#brought-forward-from-phase-06).

### Phases 07 to 15

Define the steps of a phase when the one before it in the execution order is in review.

| Phase | Scope | Limit |
| --- | --- | --- |
| 07 Fabric Intelligence | Versioned profiles for density, length, underlay, compensation, needle, thread, stabilizer and speed, with their evidence level. Start with cotton, denim and jersey, then extend by family: stretch, pile, delicate, leather, open. | Cannot guarantee a result on every fabric |
| 08 Path Optimization | Fewer jumps, trims and color changes, with hidden travel | Never change the visible layering silently |
| 09 Quality Control | Short stitches, excessive density, thin details, missing ties, hoop and machine limits. Offer corrections with Undo. | Passing is not proof of a good sew-out |
| 10 Simulation | Realistic 2D thread first, then 3D fabric and garments | Appearance only until compared with real pieces |
| 11 AI Design Studio | Artwork from text, image analysis and suggestions | Optional. Core work stays offline and free. Choosing local or online models needs a decision. |
| 12 Machines and Formats | 12.1 PES, then machine and hoop profiles, then JEF, VP3, EXP and others by demand | No support claim without a test on that model |
| 13 Advanced Techniques | Appliqué, puff, patches, lace, cutwork, photo stitch. Sequins, chenille, cording and beads last. | Specialized equipment is needed for some |
| 14 Production | Orders, costs, quantities, batches and job history | Needs reliable machine and time data first |
| 15 Testing and Distribution | 15.1 test installer, then performance, Windows 11, signing and updates | Dependency licenses reviewed before publishing |

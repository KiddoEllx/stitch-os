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

The [Phase 03 review](PHASE_03_E2E_REPORT.md) found every step working as documented, but **not ready for Phase 04**. Step 3.7 can give different shapes the same color. Phase 04 waits for a correction that needs its own authorization.

## Brought forward from Phase 06

| Scope | State |
| --- | --- |
| [Satin underlay](SATIN_STITCH_ENGINE.md#underlay) · Center run, Edge run and Zigzag with editable length, spacing and inset | Complete in software, not tested on fabric |
| [Tatami underlay](TATAMI_FILL_ENGINE.md#underlay) · Edge run and Fill with editable length, row spacing and inset | Complete in software, not tested on fabric |

## Subsequent phases

| Phase | Scope |
| --- | --- |
| 04 | Smart Vectorization |
| 05 | Automatic Digitizing |
| 06 | Advanced Stitch Generation |
| 07 | Fabric Intelligence |
| 08 | Path Optimization |
| 09 | Quality Control and Automatic Corrections |
| 10 | Realistic 2D and 3D Simulation |
| 11 | AI Design Studio |
| 12 | Machine Compatibility and File Formats |
| 13 | Advanced Embroidery Techniques |
| 14 | Production and Business Management |
| 15 | Testing, Performance and Windows Distribution |

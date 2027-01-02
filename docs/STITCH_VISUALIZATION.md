# Stitch Viewer

The Windows desktop viewer plays finalized schema 1 instructions in two dimensions. The canvas shows the planned needle path. It cannot verify anchoring, physical trims, actual floats, tension or fabric coverage.

## Launch and inspect

On the prepared Windows checkout use PowerShell. For a fresh checkout follow the [installation guide](../README.md) first.

```powershell
Set-Location -LiteralPath 'C:\path\to\stitch-os'
node .\scripts\desktop.mjs
```

1. Wait for the dashboard. Click **Open Stitch Viewer**. The default example opens paused at the end, fitted to the window. The back arrow returns to the dashboard, where **Retry connection** can restart a failed backend.
2. **Zellige star** is an original eight-point design assembled from editable objects in one ordered layer. G1 uses gold Running outlines, T2 uses teal Satin bands and I3 uses horizontal ivory Tatami with a star opening. Click a thread to dim the others. Click it again to clear. The palette uses IDs even when RGB values match.
3. Choose **Example · Protected central hole**. Enable **Events**, use the wheel over the lower edge of the opening and drag to pan. Enter **20** in Command. Press the single right arrow three times. At 21 the pink cut stays at x=12. At 22 the needle moves to x=8. **Travel** reveals a dashed violet line. Hide it to inspect the empty gap. At 23 the new sewn line goes from x=8 to x=4. Step back, resize and toggle Travel to check again. The four crossing jumps occur at 22, 29, 36 and 43.
4. **Open Project** (Ctrl+O) reads an editable project or a schema 1 review file. A failed or canceled load keeps the preceding valid design and history. See [editable projects and recovery](#editable-projects-and-recovery).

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

## Keyboard shortcuts

Open **Keyboard Shortcuts** (keyboard icon on narrow windows) or press **F1** on the dashboard or in the viewer. Search by group, action, key or context, for example `Ctrl+Shift+E` or `rung`. Escape or Close returns focus to the previous control. Toolbar hints and the reference use the same bindings.

- Click or Tab to the canvas for single letters. **F** fits the design. In **Both** or **Design outlines**, **V** activates Select, **N** edits unlocked Running paths and **P** activates Pen on an unlocked drawing layer. Locked or read-only artwork stays protected.
- With an editable selection and playback stopped, arrows nudge 0.1 mm, or 1 mm with Shift. Holding repeats as regeneration finishes. Without a selection, Left/Right step through playback as above. The inspector divider and tabs have their own arrow controls.
- During drawing, **Enter** finishes an open Pen path, finishes manual stitches, advances Satin rails or applies changes. **Backspace** removes the last point during placement. **Delete** removes the selected node, point or rung. Hold **Alt** to bypass snapping. Escape cancels one interaction at a time, so closing a panel leaves a drawing draft intact.
- **Ctrl+O**, **Ctrl+S** and **Ctrl+Shift+S** use the existing project dialogs and guards. **Ctrl+Z** undoes, **Ctrl+Y** or **Ctrl+Shift+Z** redoes. **Ctrl+Shift+E** opens DST preflight. Review the settings and confirm the native Save As separately.
- Inputs retain text editing, numeric arrows and undo. Space and Enter activate focused buttons. Tab moves between controls. Dialogs take priority. The app uses the displayed letter, so Ctrl+Z follows Z on AZERTY and QWERTY. AltGr, dead keys and input composition do not start commands. Use the toolbar if the operating system intercepts a key.

## Workspace layout

Step 2.2 keeps the design name and file actions above the canvas and playback below it. Use **Inspector** at the upper right to collapse or reopen the panel. Drag its left edge or focus the divider and use Left to widen and Right to narrow by 16 CSS pixels. Home and End select the minimum and maximum widths. Enter or **Reset inspector width** returns to the 288 px default.

The panel accepts 248–448 px, limited by available space. Below 850 px it closes automatically. You can reopen it there without changing the saved desktop visibility. The wider layout returns when space allows. Fit follows the canvas size. After zooming or panning, resizing preserves the scale and center in millimeters, so the percentage relative to Fit can change.

## Interactive design canvas

The view selector sits above the canvas. Examples and imports open in **Stitches**. New blank designs open in **Both**.

| View | Display and playback |
| --- | --- |
| Stitches | The applied plan prefix, needle and enabled stitch overlays. Fit uses the full movement span so playback does not move the camera. |
| Design outlines | Complete visible source paths in thread colors. Playback pauses at the current command. The inspector retains the needle coordinates. |
| Both | Dashed source outlines over the applied stitches. Fit uses the union of the two spans. Travel still controls jumps only. |

Leaving Design outlines keeps playback paused. Press Play to resume. Highlights, overlay choices and manual camera settings survive mode changes. A fitted view follows the new bounds. Fit includes Bézier control points, which can leave extra space around curves. Export reviews the full plan in every mode.

**Cursor** shows pointer coordinates in millimeters with Y increasing upward. It clears outside the canvas. Use **Pan** to drag or use the wheel to zoom around the pointer. For a closer view, choose **Zoom area** and drag a rectangle, or hold Shift while panning. Release to center the region. Both sides must reach 8 CSS pixels. Escape or lost capture discards the rectangle and restores the prior tool.

Cursor **k** counts applied commands. At zero the needle is at the initial position with the initial thread selected and detached. Every STITCH adds a line from the preceding position and attaches the thread. JUMP changes position without sewing or changing attachment. An attached jump is shown in orange as a possible float. A detached jump is violet. TRIM detaches in place. COLOR_CHANGE selects the referenced thread detached. STOP consumes one command and pauses automatic playback. END contributes no movement. Movement count includes STITCH and JUMP. Tie stitches count toward STITCH.

The inspector reports movement spans, including the initial position. For example, the 20 × 10 mm rectangle has a 20 × 9 mm movement span because the outer rows are inset 0.5 mm. Coordinates are absolute millimeters with X right and Y up. Displayed measurements round to three decimals. Zoom is relative to Fit. The grid and scale express model units without claiming physical monitor calibration.

## Raster reference

1. Open a blank or editable design on Windows. Choose **Import Reference Image** and select one local still PNG or JPEG. The Inspector shows the oriented pixel dimensions. Import switches Stitches to Both. The control is unavailable for read-only schema 1 projects.
2. The image starts at (0, 0) mm, 100 mm wide and 65% opacity. Enter **Center X**, **Center Y** or **Width** in millimeters. Enter or leaving the field applies a valid number. Escape reverts the field. Centers allow ±1,000,000 mm and width allows 0.001 to 1,000,000 mm. Height follows the oriented aspect ratio. For example, 1,200 × 600 px at 60 mm spans 60 × 30 mm. File DPI does not set the physical size.
3. In **Design outlines** and **Both**, Fit includes the visible image, even on a blank canvas. A fitted camera follows placement changes. Zoom or pan to keep a manual camera while adjusting the reference. Y increases upward. **Reset placement** restores center and width. **Hide** preserves the image and placement; **Show** reveals it again. Stitches view always omits the image.
4. Trace with **Pen**. For a 20 mm line, turn on 5 mm grid snapping, set the Running length to 2.5 mm, click (−10, 0) and (10, 0), then **Finish open**. New blank designs have [Lock stitches](#lock-stitches) on, so this gives twelve sewn movements: eight along the line and two at each end. With the switch off it gives eight. Hide or remove the reference, save the project and choose **Export DST**.

**Session only** is the default. A successful replacement resets the image controls. Canceling or failing an import keeps the previous image. Session-only changes stay outside history and persistence. Reimport after reopening. A reference cannot enable export on a blank design.

**Limits.** The encoded file may be at most 8 MiB, with at most 8,388,608 decoded pixels and 8,192 px per side. Larger inputs must be resized or re-exported. The display copy uses RGBA8, up to 1,536 px per side and 9 MiB of pixel data. This bound excludes original bytes, full-resolution decoding, orientation, IPC copies and graphics resources. Transparency is retained. The preview is for tracing; embedded color profiles are not used for color matching. Animated PNG and other formats require exporting one still frame. The importer checks the content and expects a complete terminal PNG IEND or JPEG EOI.

### Edit Image

In **Design outlines** or **Both**, choose **Edit Image** in the Inspector. The preview pauses playback and takes over canvas editing. Wheel zoom, Fit and panning remain available. Drag outside the image or middle-drag to pan. Fit includes all four transformed corners. A hidden reference is temporarily shown during editing.

- **Crop**: drag an edge or square corner, or set X, Y, width and height in whole source pixels after EXIF orientation. X starts at the left and Y at the top. The crop must have positive area and lie inside the original. You can change two fields in either order; Apply waits for valid input. Drag back toward the dashed source boundary or choose **Reset Crop** to reveal pixels without shifting retained landmarks.
- **Transform**: drag inside to move, or enter the visible center in design millimeters. Round handles resize from the opposite anchor. Numeric dimensions resize around the center. **Lock aspect ratio** starts on; unlock to change each dimension independently. Relocking preserves the current proportions.
- Rotation is counterclockwise for positive degrees. The ±90° buttons turn around the visible center. Flips mirror along the image's own horizontal or vertical direction before rotation. **Reset Transform** keeps the crop, centers it at (0, 0), restores 100 mm width and the crop's natural ratio, locks proportions and clears rotation and flips.
- **Apply** accepts the preview in one step. **Cancel** or Escape discards it. Embedded edits support Undo and Redo. Session-only edits stay outside the project. The original file and stitch plan stay unchanged.

Example: start with 1,200 × 600 px at (0, 0), 60 × 30 mm. Set crop X to 200 and width to 1,000. The result is 50 × 30 mm at (5, 0), with the right edge still at X = 30 mm. A 90° turn gives 30 × 50 mm world bounds.

### Enhance a reference

In **Edit Image → Enhance**, use the sliders or enter numeric values. Each curved arrow resets its own setting. **Reset Enhancements** resets all five while retaining crop, size, placement, rotation, reflections and opacity. Drag on the canvas to pan in Enhance. Toggle **Show Original** for a temporary comparison at the same placement and zoom. Returning to another mode or changing a value ends the comparison. Apply saves the chosen settings even if Show Original is on.

The editor waits for a valid preview before enabling Apply. If processing fails, retry, reset or cancel. Escape and Cancel discard the whole draft. A single Apply includes all changes across Crop, Transform and Enhance. The session-only and embedded rules below still apply.

Processing starts with [noise reduction](#noise-reduction) on the oriented crop. The five adjustments then use normalized sRGB channels in the following order.

| Control | Range | Default | Operation |
| --- | --- | --- | --- |
| Brightness | −1 to 1 | 0 | Add the offset to each channel |
| Contrast | 0 to 2 | 1 | Multiply the difference from 0.5, then add 0.5 |
| Saturation | 0 to 2 | 1 | Gray + saturation × (channel − gray), with gray = 0.2126 R + 0.7152 G + 0.0722 B |
| Gamma | 0.25 to 4 | 1 | Clamp to [0,1], then raise to 1/gamma |
| Sharpness | 0 to 2 | 0 | Add sharpness × (channel − local blur) |

The blur uses a **3 × 3 box in source pixels**, including the center and excluding samples outside the crop. Each channel is weighted by alpha and divided by summed alpha. Fully transparent pixels contribute no color. Alpha stays unchanged at source resolution. The final channels are clamped; rounding occurs at RGBA8 output. Previews integrate pixel area with alpha weighting when reduced. The neutral path reuses the original display bitmap. Live rendering can take longer for large sources; zooming does not change the operation.

### Noise reduction

In **Both** or **Design outlines**, choose **Edit Image → Enhance → Noise Reduction**. Start with **Off** or choose **Edge-preserving** for grain and **Median** for isolated specks. **Median can erase fine details**, including thin lines. The slider and number field set Strength in whole percentages from 0 to 100. Selecting a filter starts at 50%. Switching between filters keeps the strength.

**Bypass Noise Reduction** temporarily hides only the filter. **Show Original** bypasses noise reduction, the five adjustments, background removal, quantization and separation. Both comparisons keep the same framing and leave Apply tied to the selected settings. **Reset Noise Reduction** returns to Off. **Reset Enhancements** leaves noise reduction intact. Cancel or Escape discards the draft.

Both filters use a 3 × 3 window in oriented source pixels clipped to the crop, including the center. Edge-preserving uses a bilateral Gaussian with spatial σ = 1 pixel and range σ = 25 on the 0–255 scale of root-mean-square RGB distance. All channels share the same weight. Median takes the weighted median of each channel, averaging adjacent values at an exact half-weight tie. Both weight by alpha, exclude fully transparent neighbors and leave transparent centers unchanged. Strength mixes filtered RGB with input RGB linearly before brightness, contrast, saturation, gamma and sharpness. Alpha is unchanged. Off and 0% skip filtering. Zoom and display scaling never affect this computation.

### Background removal

In **Both** or **Design outlines**, open **Edit Image → Background Removal**. Removal starts Off. Click a visible background pixel to start Connected at tolerance 0. Pick again to replace the seed. The swatch, oriented source coordinates and count refer to full-resolution pixels. This panel shows the crop at full opacity over a checkerboard. Leaving the panel restores the reference opacity. Use the wheel to zoom and middle-drag to pan.

- **Connected** follows matching pixels up, down, left and right. It preserves enclosed areas and excludes diagonal-only paths.
- **All Matching** searches the entire crop and **can erase interior details**.
- **Tolerance** accepts integers from 0 to 255 via the slider or number field. A pixel matches when the largest absolute difference from the picked red, green or blue channel is at most the tolerance. Zero means an exact RGB match. Transparent pixels cannot be picked and block traversal. Partially transparent pixels qualify. Only the removed pixels' alpha changes to zero.

The seed is sampled after noise reduction and all five enhancements, before masking, preview reduction and placement. Upstream edits resample the same point. Cropping it out suspends removal until the point returns or you repick. **Show Original** bypasses all pixel edits. **Reset Background Removal** clears only the pick and removal settings. Apply confirms the selected settings even during comparison. Cancel or Escape discards the draft. Embedding always retains the entire original, including removed areas.

### Color quantization

In **Design outlines** or **Both**, open **Edit Image → Color Quantization**. Turn on **Limit colors** and set **Maximum colors** with the slider or number field. The range is 2–32 whole colors, starting at 8. **Reducing colors may merge subtle details.** The output count and ordered swatches show the colors actually used at source resolution. Hover over a swatch for its hex value. A transparent crop has zero output colors.

The colors are chosen so that clearly different ones stay apart, even when one covers much more of the image than another. A limit below the number of different colors still has to merge some, and a high limit can split a noisy flat area into shades. Check the swatches against the original.

**Projects saved before version 10 keep their earlier color rule**, which could give clearly different colors the same color. The panel says so and offers **Keep different colors apart**. That button, or any change of the limit, switches to the current rule as one undoable edit. The palette then changes, so hidden colors can reappear.

Compare the result at full opacity on the checkerboard. **Show Original** temporarily hides all pixel edits. **Reset Color Quantization** clears only this limit and returns the control to Off. Apply confirms one embedded change. Cancel or Escape discards the draft. Session-only references stay outside saved projects.

The full EXIF-oriented crop passes through denoising, the five adjustments and optional background removal before quantization. Picking and matching always use the unmasked, unquantized crop. Display reduction, transforms and opacity come last. Zoom and display size cannot change the palette. Display resampling can mix colors at edges.

1. Skip alpha-zero pixels, keeping their RGBA untouched. Count exact visible RGB triples up to the limit plus one. If they fit, return the original pixels and their sorted visible palette.
2. Otherwise accumulate a 32 × 32 × 32 histogram from the upper five bits of each sRGB byte. Each visible pixel adds its alpha byte to the bin weight and alpha times each original eight-bit channel to unsigned 64-bit sums.
3. Give each occupied bin the total weight and mean color of itself and its up to 26 neighbors. Take the heaviest as the first color. Then repeatedly take the bin with the largest weight × distance⁴, where distance is the sRGB distance from its mean to the nearest color already taken. Ties prefer the lexicographically first bin. Stop at the limit or when every distance is zero.
4. Four times, assign each bin's own mean to the nearest color and move that color to the weighted mean of its bins. Round to nearest with exact halves up, then drop duplicates.
5. Map each visible RGB to the closest color by summed squared eight-bit sRGB differences. Ties prefer the lexicographically smallest RGB. Preserve every alpha byte. No dithering is applied. Report unique, used RGB triples in ascending lexicographic order.

Versions 7 to 9 replace steps 3 and 4 with weighted median cut. Start with all occupied bins. Choose the group maximizing total weight times its longest channel range in bin coordinates. Ties prefer the first group, then R, G, B for equal axis ranges. Sort by that axis then lexicographic RGB bin key. Cut after the first bin reaching half the weight, moving the cut back one bin if necessary to keep both groups nonempty. Replace the group with its lower then upper halves. Stop at the limit or when all groups are single bins. Divide each group's channel sums by its weight, rounding to nearest with exact halves up.

### Minimum color width

Blended edges and JPEG noise can leave slivers one or two pixels wide in a color that belongs to neither side. In **Edit Image → Color Quantization**, turn on **Limit colors** and choose **Minimum color width**: Off (default), 3, 5 or 7 source pixels. **This can erase thin lines that belong to the artwork.** The panel shows how many source pixels changed and how many thin pixels were left. **Reset Minimum Color Width** returns to Off and keeps the color limit. Turning off quantization also resets it. Cancel, Escape, Apply, Undo, embedding and recovery work as for the other image settings.

The cleanup runs on the full-resolution color labels of the crop, after quantization and before separation and display reduction. Zoom cannot change it.

1. A visible pixel is thin when no N × N square of its own color, fully inside the crop, covers it. All other visible pixels survive. An area cut to less than N pixels by the crop edge is therefore thin.
2. Each thin pixel takes the color of the nearest surviving pixel, counted in steps up, down, left and right through other thin pixels. Equal distances take the color that comes first in the ascending RGB palette.
3. Transparent pixels never change, never supply a color and block spreading. Thin pixels that no surviving color can reach keep their color and are counted as left.
4. Alpha bytes stay the same. The palette and counts describe the result, so a color that loses every pixel disappears from the list. A hidden choice for such a color stays remembered.

A thin branch attached to a wide area of the same color keeps its color near that area, because its own color is the nearest one there.

### Color separation

In **Design outlines** or **Both**, open **Edit Image → Color Separation**. If color quantization is Off, choose **Set up Color Quantization**, enable **Limit colors**, then return to Color Separation. All colors start visible.

- Each row shows a swatch, hex RGB, source pixel count and percentage of the visible crop before separation. Partial alpha counts as one pixel. Fully transparent pixels, including the removed background, belong to no row.
- Use the eye buttons to hide or show colors in the reference. Hidden pixels appear transparent on the checkerboard. Hiding every color is allowed. **Reset Color Separation** restores all colors and leaves the quantization limit intact.
- **Solo** previews just one color, including a hidden one. Press it again to return to the visibility choices. **Show Original** bypasses all pixel edits. **Apply** saves only the eye settings, even while comparing. Cancel or Escape discards the draft.
- Visibility follows exact RGB values. If processing changes the palette, new colors are visible. Absent hidden colors remain remembered until you edit visibility again, reset separation or switch off quantization.

The layers are parts of the reference image. They leave embroidery objects, threads and stitches unchanged. Session-only settings last for the session. Embed the reference to keep visibility in saved projects and recovery.

### Trace color

**Edit Image → Color Separation → Trace color** outlines one color of the image. It is a preview only: nothing is added to the design, the history or saved data, and nothing can be sewn from it yet. It needs **Limit colors** to be on.

1. Choose the color, the **Smallest area (mm²)** to keep and the **Simplification (mm)**. They start at 1 mm² and 0.1 mm. These are starting values, not sewing recommendations.
2. Press **Trace color**. The purple outline appears over the image, with the number of areas, holes and points and of the smaller areas that were ignored.
3. Any change of the color, a setting, the image, its crop or its placement removes the outline. Trace again to see the new result. Hiding colors and Solo do not affect it.

**The outline follows the pixels that have this color, which may not be the shape you see.** Blended edges between two colors can take a third one. At a limit of 4, the edge of a navy bar on cream becomes a turquoise sliver. Two shapes with the same color are traced together, so check the palette first. A [minimum color width](#minimum-color-width) of 3 pixels removes such slivers.

**Images with the earlier color rule are not traced**, because that rule can give different shapes the same color. The panel explains this. **Use new color rule…** opens Color Quantization, where **Keep different colors apart** makes the change. Opening it changes nothing.

- Tracing uses the full-resolution color labels after the minimum color width, never the reduced preview. Zoom and display size cannot change it.
- Pixels belong to one area when they share a side. Two pixels that only touch at a corner are two areas. Transparent pixels belong to no color.
- **Pixels that are less than half opaque are left out of the outline**, and the panel counts them. A soft edge on a transparent background covers its pixels only partly, so this puts the outline where the shape really ends. Color Separation still counts every visible pixel. Lines thinner than about one pixel, soft shadows and artwork below 50% opacity are therefore not traced. A color without any pixel of at least half opacity is refused with an explanation. Soft edges that are blended into an opaque background are not affected.
- Each area has one closed outer boundary and a boundary for every hole. The smallest area counts the pixels of an area without its holes.
- **See-through holes below 0.1 mm² are filled**, and the panel counts them. They are usually single pixels at the end of a narrowing gap, and a thread of about 0.4 mm would close them anyway. A hole stays when it contains a solid pixel of another color, lies at the edge of the crop or separates two areas. Holes are never filled above the smallest area, so nothing is filled when that is 0. Logos on an opaque background have no see-through holes. A [minimum color width](#minimum-color-width) removes their specks.
- With both settings at 0 the outline follows the pixel edges, and its area equals the number of pixels of that color that are at least half opaque.
- Simplification drops corners while the boundary stays within the tolerance of the pixel edges. Where that would make boundaries cross, or a hole leave its area, corners return until it is safe. The panel counts those sections. If that fails, the trace stops and asks for a smaller tolerance.
- At most 20,000 areas and 100,000 points are shown. More ends with a message that names the setting to change.

### Portable reference images

Check **Embed in project** in the Inspector to carry the original image with the embroidery. The image, crop, transform, enhancement, removal, quantization and color visibility settings, opacity and visibility travel together on Save, Save As and recovery. **Embedding preserves cropped-out pixels and original metadata, potentially including GPS coordinates**, even when hidden. Share embedded projects only when it is appropriate to share the entire original. Neither the thread sheet nor DST contains a reference.

Embedding, changing the placement, hiding, showing, replacing and removing an embedded reference are undoable project changes. Projects with embedded images reopen in **Both**. Importing a replacement while embedded keeps embedding enabled. Uncheck **Embed in project** to retain the current image for this session and exclude it on the next save. Remove clears the image. Neither action modifies an external source file or copies already saved elsewhere. A recovered document starts unsaved and asks for its own destination.

The total limit is **16,777,216 bytes**. The editor measures the actual UTF-8 embroidery serialization and adds the exact [versioned header](#file-format) size and original file length before embedding, replacing or expanding the header. If space runs out, the editor keeps the previous state and reports required and available bytes. The session-only option explicitly accepts the proposed image without embedding. A design edit that would exceed the combined limit rolls back; switch to Session only before retrying. No image is recompressed to make it fit.

## Selection and transforms

Open a built-in example or finish a new path and choose **Design outlines** or **Both**, then **Select**. **Stitches** remains view-only. Imported schema 1 plans lack the settings required for regeneration. You can inspect their source and export their original valid plans.

- Click a contour or a Tatami fill to select the topmost eligible object. Holes let clicks reach objects underneath. Running paths and Satin rails respond along their strokes. The tolerance is five CSS pixels at any zoom. Hidden or locked objects and layers are excluded.
- Shift-click toggles membership. Drag from empty space to enclose whole objects. Click empty space to clear. Drag selected geometry to move the group. Arrows move it by 0.1 mm or 1 mm with Shift while focus is outside inputs and the inspector divider.
- Drag a square to resize from the opposite anchor. Shift keeps proportions. Drag the circle to rotate around the selection center. **Flip horizontal** mirrors left to right and **Flip vertical** mirrors top to bottom.
- In **Inspector**, center X and Y are the midpoint of the axis-aligned source bounds in millimeters, including actual curve extrema. Apply sets the dimensions about that center, rotates by the entered angle in degrees and places the center at the requested coordinates. Positive angles turn counterclockwise. A zero extent is disabled. For **Running line**, set Width to 40 mm and apply. With 2.5 mm pitch and ties off, the count changes from 8 to 16 stitches.

During a drag, playback pauses, stitches disappear and export is blocked. Escape or capture loss cancels the drag. Release or confirm to regenerate and resequence once. Escape during rebuilding discards the result. A successful edit advances the revision once and shows the full plan paused. Failure keeps the last valid design and plan and reports the reason.

**Unsaved** marks edits awaiting an explicit project save. Opening another design or returning to the dashboard asks before discarding them. Export DST saves machine instructions only.

## Pen and Edit Nodes

Choose **New blank design** in the header for a visible, unlocked layer with turquoise A and gold B. The canvas starts without stitches. Playback and export become available after the first valid path. To append to an editable design, choose **Design outlines** or **Both** and click **Pen** or press **P**. New objects go at the end of the active drawing layer.

1. Choose a palette thread and a positive **Stitch length** in millimeters. The default is 2.5 mm. The Pen thread is independent of playback and highlighting.
2. Click for a corner or drag for a smooth anchor. The dashed preview follows the pointer. Backspace removes the last draft anchor. Escape cancels the draft.
3. Press Enter or choose **Finish open** to end an open path. For a closed outline, click the ring at the first anchor. A curved petal can use two anchors. A straight closed outline needs at least three non-collinear anchors. An invalid draft remains available for correction.
4. Choose **Edit Nodes**. Click a Running or Triple Running path. Drag an anchor to move its handles too. **Smooth** aligns opposing handles, while **Corner** lets you move them independently. Drag a handle to adjust curvature. Double-click a segment to insert an anchor at its nearest interior point. Delete removes a selected anchor if the remaining path is valid.

Node and handle targets use a seven CSS pixel radius. Wheel zoom uses the same camera as the stitch canvas. The editor keeps source lines and cubic curves, converting quadratics exactly when edited. Insertion subdivides the source curve with De Casteljau interpolation. Closed Running paths remain outlines. A completed change regenerates stitches once, so the sampled stitch positions can change even when an inserted node preserves the curve.

## Geometric shape tools

In **Design outlines** or **Both**, choose **Shapes** on a blank design or editable example. Set the Running thread and stitch length as for Pen. Drag on the canvas to see live dimensions, or open **Inspector**, enter exact millimeter values and choose **Create shape**. Negative coordinates are valid. Positive Y points up.

| Tool | Drag | Inspector |
| --- | --- | --- |
| Line | Start to end. Hold Shift for 45° increments. | Start and end X and Y. Horizontal and vertical lines are valid. |
| Rectangle, Rounded rectangle | Opposite corners in either direction. Hold Shift for a square. | Minimum X and Y, width and height. The corner radius is capped at half the shorter side. Zero gives square corners. |
| Ellipse, Circle | Opposite corners of the bounding box. Shift makes an ellipse circular. | Minimum X and Y, then width and height or circle diameter. |
| Polygon, Star | Center to the first outer vertex. | Center, outer radius and first tip angle counterclockwise from positive X. Use 3–64 sides or tips. Set the star's inner radius as a fraction strictly between 0 and 1, or choose **Moroccan · 8 tips**. |

Release to create one Running path. Only lines stay open. Escape or lost pointer capture cancels the drag. The previous plan and export remain available after cancellation or a failed rebuild. A successful rebuild selects the new object for transforms. Choose **Edit Nodes** to change the outline. Shape settings apply to creation only.

## Layers and object manager

Open **Layers** in the resizable inspector. For editable designs the first visible object at the top sews first. **Stitches** and saved projects without a regeneration profile are read-only. An imported hierarchy shows saved design order. Its stored machine plan remains authoritative.

- Choose **New layer** or click a visible, unlocked layer name. The **Drawing** label identifies the destination for Pen and Shapes. Selecting objects leaves the drawing layer unchanged. Hiding, locking or deleting it falls back to the first eligible layer. If none qualifies, show or unlock a layer or create one.
- Select an object on the canvas or by name. Shift-click to toggle additional objects. Drag the grip to the insertion line and release. Drop objects on a layer heading to append to that layer. Escape cancels. The **…** actions include **Move up**, **Move down** and a destination selector. Group moves keep original sewing order.
- The same actions let you rename a row, duplicate it or delete it after confirming the count. Copies start in place with independent geometry and the same thread. Unlock protected children before moving, copying or deleting their layer. Deleting the last layer leaves a new empty drawing layer.
- The eye controls design visibility. **Hidden objects do not sew and are excluded from DST.** Review exclusions in Export DST. Hiding all content clears the plan until you show or draw an object. A lock protects editing while visible stitches remain in the plan. Unlocking a parent restores the effect of each child's own lock.
- Collapsing a layer, switching tabs, highlighting and canvas display options leave the design and export untouched. Changes are session-only.

## Stitch properties

In **Both** or **Design outlines**, select an object on the canvas or in **Layers**, then open **Properties**. The header shows the thread, type and available sewn count. Multi-selection shows compatible fields only. A **Mixed** value is preserved on each object until you change that field. Stitches view, imported projects without regeneration settings, hidden objects and locked objects or layers are read-only.

- **Running** and **Triple Running** share stitch length in mm. Changing to Triple uses three traversals of each sampled span, forward, back and forward. Existing Triple paths retain their total repeat count when length changes. Geometry and constrained endpoints stay in place.
- **Satin** requires an existing dual-rail column. Same-side spacing is twice the advance per pass. Pull compensation adds the entered amount on each side, so +0.2 mm adds 0.4 mm to the width. The maximum split piece must fit within the maximum stitch length. A column that exceeds the maximum with splitting off can fail generation.
- **Tatami** uses row spacing in mm. Smaller values make denser rows. The first grid phase is half a spacing from the origin. Choose a positive length up to 4 mm and an angle from 0° up to, but excluding, 360°. None uses balanced lengths. Half, Third and Quarter use the stagger grid. Positive compensation expands outer boundaries and shrinks holes.
- **Create Tatami copy** is available on one simple closed Running or Triple Running outline. The new fill uses the same thread, 1 mm rows, 4 mm balanced length, 0°, zero compensation and no underlay. The fill is selected and sews immediately before the retained outline. Both will sew unless hidden. Open paths and self-intersecting boundaries are ineligible.

**Apply** submits one edit and shows the actual change in sewn movements. **Cancel** or Escape in the form discards the draft. Changing selection or leaving the panel also clears unapplied fields. Export is blocked during a draft or regeneration. A rejected edit restores the prior settings and plan. Changes are session-only.

### Satin underlay

**Underlay** in Properties offers None, Center run, Edge run, Zigzag and Edge run + Zigzag for Satin. None is the default and existing objects keep their setting. Each layer has its own stitch length and inset, and Zigzag also has a spacing. They start at 2.5 mm, 0.5 mm and 2 mm. The panel shows **Not tested on fabric** beside them because no sew-out has been made.

Underlay sews first, in the same thread, and leads into the top stitches without a jump or trim. The object count reads, for example, *145 sewn · 63 underlay*, where the first number includes the second, and Inspector shows **Underlay stitches**. A layer that does not fit is skipped and named in the panel. A layer combination outside the five choices shows as **Custom layers** and is kept until you choose another one. Invalid values are rejected and the last valid plan stays. See the [exact rules](SATIN_STITCH_ENGINE.md#underlay).

### Tatami underlay

For Tatami, **Underlay** offers None, Edge run, Fill and Edge run + Fill. None is the default and existing objects keep their setting. Fill is a sparse fill at 90° to the top rows. Each layer has its own stitch length and inset, and Fill also has a row spacing. They start at 3 mm, 0.5 mm and 3 mm, with **Not tested on fabric** beside them. Stitch length is limited to 4 mm as for the top rows.

All underlay of the object sews before its top rows. Around holes and between parts it jumps, and trims where the top rows would. Counts, Custom layers, skipped layers and rejected values behave as for Satin. The panel also says when a layer leaves out parts that are too narrow for its inset, and when the Fill rows miss a part such as a narrow arm. Edge run + Fill or a smaller row spacing usually reaches it. See the [exact rules](TATAMI_FILL_ENGINE.md#underlay).

### Lock stitches

The **Lock stitches** switch in **Inspector** applies to the whole design. When on, the sequencer adds a two-stitch tie of up to 0.5 mm at each thread start and before each trim, thread change and END. New blank designs start with it on. Built-in examples and files saved before the switch existed start with it off and keep their exact stitches until you change it.

Use **Both** or **Design outlines** to change it. Each change regenerates the plan as one edit, so Undo, Redo and Unsaved work as usual. If a tie does not fit, the plan omits it. The panel shows how many were left out and **Warnings** lists each `TIE_OMITTED`. Schema 1 imports have no regeneration settings and show no switch.

DST export writes the ties already in the plan and never adds its own. Tie length and position are computational choices. Their holding strength on fabric is not verified.

## Thread color manager

Open **Threads** beside **Properties**. Use **Both** or **Design outlines** for editing. **Stitches** and legacy projects without regeneration settings allow inspection and export only. Search the project palette by name, ID, HEX, manufacturer or catalog number. Counts include hidden objects. If the review hierarchy is unavailable, usage is marked unavailable.

- Choosing a swatch displays its actions. **Set active for Pen & Shapes** changes only the thread for future objects. **Assign to selection** changes all selected editable objects to this ID in one transaction. Playback highlighting remains in **Inspector**.
- **New thread** accepts a name, color and optional manufacturer and catalog number. Use the picker, a six-digit `#RRGGBB` value or integer RGB channels from 0 to 255. **Duplicate** creates an independent entry with a fresh ID. Both actions preserve existing assignments and the drawing choice.
- **Edit everywhere** previews the affected count and updates every reference, including hidden ones. A locked object or layer blocks this action. **New for editable uses** creates an edited copy for the visible, unlocked references only. **Delete unused** requires confirmation and is disabled for an active or referenced entry.
- A form stays local until submission. Cancel, Escape in the form or leaving the panel discards the draft. Export waits for a canceled draft or a validated result. The session retains the previous valid plan on failure.
- **Sewing order** shows the initial plan thread and every subsequent change, including repeated IDs. Search does not filter this sequence. Identical RGB values can still require changes. Save the ordered UTF-8 sheet with the DST to retain the actual thread identities and colors.

## Manual digitizing tools

In **Both** or **Design outlines**, choose **Digitize**. New objects use the active drawing layer and thread. To edit an object, select it on the canvas or in Layers first. Open Inspector for exact coordinates. Only visible, unlocked objects in editable sessions can be changed.

- **Manual Stitch** starts at point 0. Each following click adds a numbered target. Watch the next segment length and movement count. Backspace removes the last point, Enter finishes and Escape abandons the draft. You can also type X and Y and press **Add point**. Select **Edit manual points** to drag targets, or choose a point by number for **Insert after**, **Move point** or **Delete point**. Use **Apply points** once. Overlapping numbers identify intentional returns. DST rounds to 0.1 mm and rejects stitches that disappear or exceed 12.1 mm along either axis.
- **Satin Column** starts with rail A. Click for corners or drag for smooth Bézier anchors. Choose **Next rail**, draw B in the same direction and choose **Finish rails**. Drag from rail A to rail B to add a direction rung. Drag either endpoint to move it, or choose its number and delete it. These rungs control stitch correspondence and stay with the object. Ruler guides remain session references. Use **Edit rails** to move anchors or handles. Keep the rails separate and the rungs in matching order. Choose **Apply column** to validate and sew. Reopen with **Edit Satin**. New columns start at 0.5 mm same-side spacing, a 7 mm maximum, no split and zero compensation. Adjust in Properties.
- **Tatami direction** draws a line on the selected area. Right is 0° and up is 90°. Release to apply the angle. The Properties angle field follows the drag. A numeric Apply uses the exact angle entered. Holes and stagger remain intact.
- **Entry and exit** marks the actual first and last sewn positions. Reverse an open Running or Triple Running path, or choose a closed path anchor for its seam. For open Satin, reverse progress along both rails or swap the starting rail. Other types have fixed traversal here. The sequencer handles travel.

In **Edit rails**, select an anchor in Inspector or on the canvas. **Divide segment** adds a point halfway through the following segment’s parameter range. **Smooth anchor** adds Bézier handles. Rungs project back onto their rails after edits.

Pointer snapping follows Precision settings. Hold Alt to bypass it. Rung endpoints must still lie on their respective rails. Applying a draft creates one history step when the document changes. If validation rejects a column, correct the draft or cancel to return to the previous export.

## Grid, rulers, guides and snapping

**Rulers** reserves space above and to the left of the canvas. Measurements are in design millimeters. X increases to the right and Y increases upward. The ruler marks follow the shared camera and cursor. **Grid** on the left toggles the grid. **Precision** sets spacing in mm and tolerance in CSS pixels. Enter or leave a field to apply a valid value. Escape drops a numeric draft. The initial spacing is 5 mm. When zoomed out, only a multiple of that interval is drawn.

Drag from the top ruler for a horizontal guide or from the left for a vertical one. Move it with its triangular handle. Escape cancels a drag. For exact placement, open **Precision**, choose Vertical X or Horizontal Y, enter a coordinate and click **Add guide**. Each row supports exact repositioning, visibility, locking and deletion. A locked guide can still attract snaps. Hide it to remove it from snapping. These guides stay with the open session through undo and redo and clear when a replacement succeeds. They never appear in stitches or exports.

**Snap** starts off. In editable views choose any combination of grid, visible guides, anchors, centers and outline bounds. Grid snapping uses the configured spacing independently of the display toggle. The default tolerance is 6 CSS pixels. The diamond and readout identify the closest target and coordinates. Hold **Alt** to bypass snapping. Numeric creation and transform fields always use their entered values.

Use snapping for Pen anchors, shape endpoints, node anchors, moving selections and resizing. A group moves together using its bounding box corners, side midpoints and center. Shift constraints continue to apply. Rotation, curve handles, pan, zoom and playback stay independent.

## Undo, redo and history

In **Design outlines** or **Both**, use **Undo** (Ctrl+Z) and **Redo** (Ctrl+Y or Ctrl+Shift+Z). Each button names the action it will reverse or repeat. Open **History** to see the current state marked with a dot and choose any retained earlier or later state. The panel lists the original state first while it is retained. Escape or a click outside closes the panel. Text fields keep their native shortcuts. Finish or cancel drafts and close export review before navigating.

Each successful document transaction adds one entry, including a whole drag or a multi-object Apply. Selecting, highlighting, moving the camera and playing stitches leave the history unchanged. Navigation pauses playback and rebuilds the plan when the embroidery source changes. Reference-only history reuses the same replay and export snapshot. A failed restore leaves the current design and history intact. Only a successful new edit after undo replaces later states. Blank or fully hidden states have no export until a plan is available again.

The session keeps up to 51 states. A 32 MiB budget covers serialized sources and unique original image bytes. A separate 18 MiB budget covers retained RGBA previews. Placements share the source, original and bitmap. The oldest states expire first. Clean state compares the complete source, embedded image identity and settings against the last explicit save or the original opened state. A successful new design or replacement starts another session. Legacy imports without regeneration settings have no editable history.

## Editable projects and recovery

- **Open Project** (Ctrl+O) accepts `.stitchos` and legacy schema 1 `.json`. The latter supports inspection and DST export with its stored current finalized plan. The schema 1 Python import and export functions remain available. There is no automatic conversion.
- If a file's stitches differ from what this version makes, it opens with regenerated stitches and a warning that gives both counts. Check them before exporting. The file on disk stays unchanged until you save. Damaged files are still refused.
- **Save** (Ctrl+S) uses the current project path. The first save of an example, new design or recovered copy asks for a `.stitchos` filename. **Save As** (Ctrl+Shift+S) switches the destination on success. If the original changes or disappears, choose another filename or cancel. Finish or cancel local tool edits before saving.
- **New**, opening a file or example, leaving the viewer and closing the window prompt for unsaved work. **Save** must succeed to continue. **Discard** abandons the changes when leaving or after a replacement passes validation. **Cancel** keeps the current session. Local drafts must be finished to include them. DST export has a separate destination and never clears **Unsaved**.
- Committed dirty changes, including untitled designs, schedule a recovery copy after 1.2 seconds of inactivity or at most 6 seconds of continuing edits, plus queue and write time. An interruption before the write finishes can lose recent changes. Files use the project format under `%LOCALAPPDATA%\app.stitchos.desktop\Recovery\<document UUID>.draft`. Each session has its own identity even when two designs share the same design ID.
- On restart **Recover** opens an unsaved copy. **Later** leaves it for a later launch. **Discard** permanently removes that copy. Recovery remains available until explicitly discarded or safely saved. An opened recovery copy stays unchanged on disk until you edit or save, so its original stitches are not replaced. The newest drafts appear first. An unreadable recovery copy can be kept with **Later**.

### File format

Version 1 is UTF-8 JSON, up to 16 MiB. Required fields are `workspace_version` (integer 1), `source` (`profile` and the full design), `options` (Running, Satin, Tatami and sequencing settings) and `stitch_plan` (a finalized schema 1 plan, or `null` for blank or fully hidden designs). Options must match the profile exactly. Tatami resolves null phase to half the row spacing and selects distribution from stagger. Traversal lives in path and rail order, directed rungs and entry/exit coordinates. IDs, revisions, layers, ordered objects, locks, visibility, palette, geometry and parameters are retained. History, selection, ruler guides, display preferences and export choices stay outside the file.

The profile selects the sequencing options. Files with any other combination are rejected.

| Profile | Lock stitches | Used by |
| --- | --- | --- |
| `workspace-v1` | `tie_in` and `tie_off` false | Built-in examples, all files saved before v2 and designs with the switch off |
| `workspace-v2` | `tie_in` and `tie_off` true, `tie_length_mm` 0.5, `strict_ties` false | New blank designs and designs with the switch on |

All other options are identical. `workspace_version` stays 1 and v1 files keep their exact bytes. **Older builds cannot open v2 files**, including v2 projects inside the image containers below. They reject the unknown profile without changing the file. To share a design with an older build, turn Lock stitches off and save a copy. Its thread ends are then not tied.

An underlay layer saved from Properties carries `inset_mm`. The key is left out when it has no value, so files without it keep their exact bytes. **Older builds reject a file that contains `inset_mm`** or a Satin object with active underlay. Builds made after [decision 050](DECISIONS.md#050--open-files-whose-stitches-changed) but before Tatami underlay open a fill with underlay without its underlay stitches, and say that the stitches changed. Set Underlay to None and save a copy to share a design with one.

Versions 2–10 are binary containers for embedded references. Numbers are little-endian. No sidecar, source path, bitmap or history is stored. Version 2 uses H = 52 bytes for a full, unreflected and unrotated image with the original proportions locked. Version 3 (H = 80 bytes) adds crop and transform settings. Both load with neutral enhancements. Version 4 (H = 120 bytes) includes the same transform fields plus five enhancement values. Version 5 (H = 122 bytes) adds the selected filter and strength, even at 0%. Versions 1–4 open with noise reduction Off. Version 6 (H = 128 bytes) adds a pick, including when suspended. Versions 1–5 open with removal Off. Version 7 (H = 129 bytes) adds the maximum color count. Versions 1–6 load with quantization Off. Version 8 (H = 130 + 3K bytes) stores K hidden colors. Versions 1–7 start with all colors visible. Version 9 (H = 131 + 3K bytes) adds the minimum color width and allows K = 0. It is written only when the width is on. Versions 1–8 load with it Off. Version 10 (H = 131 + 3K bytes) has the version 9 fields, allows a width of 0 for Off and selects the current color rule. It is written for every color limit set since then. Versions 7–9 keep weighted median cut and their exact bytes. Writers use the smallest compatible version. For readers through version 9, reset quantization and save a copy. For files that still use the earlier color rule and readers through version 8, reset the minimum color width and save a copy. For readers through version 7, reset separation and save a copy. For readers through version 6, also reset quantization. For readers through version 5, also reset background removal. For readers through version 4, also set Noise Reduction to Off.

| Byte offset | Content |
| --- | --- |
| 0–7 | ASCII `STITCHOS` |
| 8–11 | Four bytes for version (2–10), format (1 PNG or 2 JPEG), visible (0 or 1), opacity (0–100) |
| 12–23 | Three u32 values: oriented pixel width, oriented pixel height, original byte count N |
| 24–47 | Three binary64 values: center X, center Y and positive physical width, in mm |
| 48–51 | IEEE CRC-32 over the header excluding these four bytes, then the original image; detects accidental corruption |
| 52–59 (v3+) | Four u16 values: crop X, Y, width and height in oriented pixels |
| 60–75 (v3+) | Two binary64 values: displayed height in mm and rotation in degrees (−180 to 180) |
| 76–79 (v3+) | u32 flags: bit 0 horizontal flip, bit 1 vertical flip, bit 2 aspect lock; remaining bits zero |
| 80–119 (v4+) | Five finite binary64 values for brightness, contrast, saturation, gamma and sharpness in the ranges above |
| 120–121 (v5+) | Two unsigned bytes for method (1 Edge-preserving or 2 Median) and whole-percent strength (0–100). Versions 6 and later also accept 0, 0 for Off |
| 122–127 (v6+) | Two u16 pixel coordinates X and Y in the oriented source, then mode (1 Connected or 2 All Matching) and tolerance (0–255) as unsigned bytes. Versions 7 and later use six zero bytes for Off |
| 128 (v7+) | Unsigned byte for maximum colors (2–32) |
| 129 (v8+) | Unsigned byte K for hidden color count (1–32, or 0–32 in versions 9 and 10) |
| 130 through 129+3K (v8+) | K distinct RGB8 triples in ascending red, green, blue order |
| H−1 (v9+) | Unsigned byte for minimum color width in source pixels (3, 5 or 7). Version 10 also accepts 0 for Off |
| H through H+N−1 | Original encoded bytes, exactly once |
| H+N through EOF | Ordinary version 1 workspace JSON |

Open checks the combined size, framing, checksum, finite placement and ranges. It decodes the original offline, checks content format and oriented dimensions, and rebuilds a bounded preview. The workspace codec checks fields, references, version and limits, regenerates the visible design and compares the complete plan. If only the stitches differ, the design opens with the regenerated ones and a warning. Unknown versions and missing settings fail closed. Both recovery and project writes use a flushed temporary file in the destination directory followed by atomic rename. Keep independent backups for disk or machine failure.

## Data and limits

- [Python preview](../backend/app/preview.py) builds the three examples through the original generators and [Step 1.7](STITCH_SEQUENCE_ENGINE.md). The finalized plan, palette, revision, available half-open source ranges and diagnostics travel together. Ranges use zero-based command offsets, so the current command at k > 0 has offset k − 1.
- The same response includes ordered, validated thread IDs and paths from visible layers and objects, including locked objects. Polygon exteriors, holes and each Satin rail have separate paths. Manual objects supply their own explicit positions. Hidden source objects do not change the finalized stitch plan. The worker builds [outline paths](../frontend/src/viewer/outlines.ts) once from this data. A preview without visible paths, with paths outside the coordinate range or with outlines that exceed the response budget remains usable in Stitches when the plan fits. No shape is reconstructed from commands.
- Imports use the [project codec](EMBROIDERY_DATA_MODEL.md) and a command-state validation pass. The project must contain a nonempty finalized plan for the current design and revision with referenced threads and one final END. Zero-length movements, redundant thread changes and detached trims are rejected. Schema 1 omits generator results, transient settings, warnings and source ranges. Imports cannot reproduce a full source audit or identify tie stitches or protected spaces. They display the stored commands as supplied.
- Tauri uses bounded reads and calls the authenticated loopback POST `/api/v1/preview/{kind}`. Rust disables redirects and proxies. No user paths, tokens or file servers enter the webview. Schema 1 loads and edit requests are limited to 12 MiB UTF-8 JSON. Editable projects, history restore and preview responses allow up to 16 MiB. Other limits include 150,000 commands, 1,024 threads, coordinates within ±1 billion mm, a revision below 2⁵³ and a 90 s request timeout.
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

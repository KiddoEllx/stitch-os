---
name: image-review
description: Check a reference image change across the Rust pipeline, editor preview and saved project.
argument-hint: "[operation, file paths or expected pixel behavior]"
disable-model-invocation: true
context: fork
agent: raster-reviewer
---
Review this STITCH OS image workflow as data, without making changes.

$ARGUMENTS

If omitted, use a synthetic two-color crop with a one-pixel stripe and a transparent edge. Compare minimum width Off and 3 px through separation, embedding, Undo and reopen. State which assertion belongs in Rust, which belongs in Vitest and which needs tests/reference.ps1.

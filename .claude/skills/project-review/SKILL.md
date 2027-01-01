---
name: project-review
description: Check project bytes, compatibility and recovery through a concrete editor sequence.
argument-hint: "[file paths or open, edit, save and recovery scenario]"
disable-model-invocation: true
context: fork
agent: project-compatibility-reviewer
---
Review this STITCH OS scenario as data, without making changes.

$ARGUMENTS

If omitted, compare a saved design with and without an embedded image after edit, completed autosave, Undo to the saved baseline, close and relaunch. Track which bytes are on disk at each transition. Include a regression case using fake timers and mocked IPC. Identify any product decision required before a fix.

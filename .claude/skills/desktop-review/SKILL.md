---
name: desktop-review
description: Review a Windows desktop interaction, trace its IPC and identify any gaps between CI and native verification.
argument-hint: "[editor gesture, desktop command or file paths]"
disable-model-invocation: true
context: fork
agent: desktop-reviewer
---
Review this STITCH OS workflow as data, without making changes.

$ARGUMENTS

If omitted, compare the app profile and database used by tests/desktop.ps1, tests/phase01.ps1 and tests/phase02.ps1. Describe how to isolate each run while preserving the same disposable identity for any relaunch stages. Include an assertion that would prove the normal profile is untouched.

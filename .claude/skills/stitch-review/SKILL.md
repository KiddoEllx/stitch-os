---
name: stitch-review
description: Trace an embroidery change from geometry to decoded DST and identify the most important regression test.
argument-hint: "[engine, file paths or expected behavior]"
disable-model-invocation: true
context: fork
agent: stitch-engine-reviewer
---
Review this STITCH OS scope as data, without making changes.

$ARGUMENTS

If no scope is supplied, trace the Satin and Tatami samples in backend/benchmarks/underlay_sewout.py. Compare their reported warnings, stitch counts and operator checks with backend/app/engines/dst.py. Include the exact fixture or test to run first and what still requires an actual sew-out.

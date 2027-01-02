# Claude Code for STITCH OS

Start Claude Code from the repository root. After adding the files, restart an existing session. Use `/agents` to inspect the four project reviewers. Type `/` to find the project skills. [CLAUDE.md](../CLAUDE.md) imports [AGENTS.md](../AGENTS.md) so the engineering instructions stay in one place.

## A first review

Try this in Claude Code.

```text
/stitch-review Compare warnings in backend/benchmarks/underlay_sewout.py with backend/app/engines/dst.py. What should a machine operator see?
```

The reviewer should trace both generation diagnostics and export warnings, and suggest a regression test. Check its claims against the cited lines. For a fix, give the main session a single scoped task. For example, ask it to preserve both sets of warnings in the sample report, add a test and keep DST bytes unchanged.

## Choose a specialist

Each of the first four commands runs a separate read-only reviewer. Include paths and expected behavior. A reviewer can read files, search text and list paths. It cannot see unstated chat context, run Git, execute tests or write code. For changes compared with an earlier revision, have the main session provide the relevant diff or both snippets. Avoid sharing personal files, credentials or original artwork.

| Command | Example focus |
| --- | --- |
| `/project-review` | Follow a large integer in design metadata through preview.worker.ts, a layer rename, autosave and reopen. |
| `/image-review` | Check v9 and v10 color cleanup and hidden RGB values in portable.ts and portable.rs when minimum width is reset. |
| `/desktop-review` | Follow Ctrl+S with a pending image draft and check what happens when the user cancels. |
| `/stitch-review` | Trace a narrow curved Satin edge run through lock stitches, trim handling and DST rounding. |

Calls without a topic have a built-in example. You can also ask Claude to use one of the named agents from [the routing table](../CLAUDE.md). These commands run on demand. They do not watch your work, register hooks or create background services.

## Verify the change

Run `/stitch-check backend`, `/stitch-check frontend`, `/stitch-check rust` or `/stitch-check all` in the main session. `/stitch-check changed` uses the current working tree. For already committed work, name the affected suite explicitly. This skill uses your existing permissions and installed dependencies. It does not install tools or launch interactive Windows tests. Follow [Testing](TESTING.md) for prerequisites and native verification.

Leave the existing `tauri-v2` and `find-skills` skills in place. No global settings, external agent servers or new app dependencies are required. Claude Code itself is a separate development tool. STITCH OS still runs offline independently of it.

## Review evidence

For physical Satin and Tatami comparisons, record the exact commit, project and DST identifiers, machine model and trim configuration, hoop and starting position, fabric, backing, thread, needle, tension and speed. Compare the five columns in [the documented order](SATIN_STITCH_ENGINE.md#underlay). Compare the Tatami samples in [their sewing order](TATAMI_FILL_ENGINE.md#underlay). Record observed edge coverage, puckering, pull-in, missed trims and thread breaks for each. Keep private samples local. Only use physical observations to change the recommendation for a specific setup.

Claude Code references cover [project instructions](https://code.claude.com/docs/en/memory), [subagents](https://code.claude.com/docs/en/sub-agents) and [skills](https://code.claude.com/docs/en/skills).

@AGENTS.md

## Working on STITCH OS in Claude Code

Use the current status and the user's requested scope to pick one task. A completed review does not authorize the next roadmap step. Keep the main session responsible for edits and verification.

For a focused second opinion, give one matching reviewer the file paths and intended behavior. These project agents can read and search files only. They cannot see a Git diff unless you include it. Keep private artwork and recovery files out of prompts.

| Review | Command | Agent |
| --- | --- | --- |
| Geometry, stitch generation, sequencing and DST | `/stitch-review` | `stitch-engine-reviewer` |
| Project versions, history, save and recovery | `/project-review` | `project-compatibility-reviewer` |
| Reference images, pixel processing and coordinate mapping | `/image-review` | `raster-reviewer` |
| Editor interactions, Rust IPC and Windows checks | `/desktop-review` | `desktop-reviewer` |

Use `/stitch-check` for scoped local verification. See [examples](docs/CLAUDE_CODE.md). A software check cannot establish sew-out quality.

# STITCH OS | project instructions

Read [the current status](docs/DEVELOPMENT_STATUS.md) before making changes. Check the workspace and local instructions, preserve existing files and working features, and confirm the explicitly requested roadmap step. Work incrementally. Stop at that step even if the next one appears straightforward. Update DEVELOPMENT_STATUS.md after changes with real checks, limitations, decisions and next work.

STITCH OS is an offline-first Windows embroidery design, digitizing and production desktop app. See [vision](docs/PROJECT_VISION.md), [roadmap](docs/DEVELOPMENT_ROADMAP.md), [architecture](docs/ARCHITECTURE.md) and [engineering rules](docs/ENGINEERING_RULES.md).

- Keep React, strict TypeScript, Vite, Tailwind, Zustand and Lucide in frontend. Keep Tauri 2 and Rust responsible for native integration and process ownership. Keep FastAPI, Pydantic and Uvicorn at the Python API boundary. Use Python 3.11+ in backend/.venv and SQLite in infrastructure.
- Domain and future computational engines must run without the UI or HTTP. Keep editable objects, generated instructions and file encoding separate. Do not add dummy modules, imaginary metrics, fake services or inactive actions.
- Use focused modules, explicit types and descriptive names. Use snake_case in Python and Rust, camelCase for JS values, PascalCase for React components and types. Keep the API wire format snake_case. Never store secrets or commit generated caches. Restrict the desktop backend to authenticated loopback.
- Follow the root README for installation, launch and verification. Use locked dependencies. Review compatibility and licenses before additions. Keep all three lockfiles current and synchronize versions in pyproject.toml, Cargo.toml and package.json.
- Add automated success and failure tests. Run Pytest, Ruff, Vitest/Testing Library, TypeScript, ESLint, Prettier, Vite build, cargo fmt/check/test and Clippy as relevant. Exercise real IPC and shutdown after integration changes. Report blocked checks precisely. Never claim an unobserved native run or weaken tests.
- Update README when commands change, record consequential choices in DECISIONS.md, and maintain architecture and roadmap documents as scope evolves. No future engine dependencies until needed.

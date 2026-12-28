// Run from the checkout. Process-scoped settings keep portable tools off the system PATH.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const frontend = join(root, "frontend");
const tools = join(root, ".tools");
const env = { ...process.env };
const cargo = join(tools, "cargo");
const kit = join(tools, "w64devkit", "bin");
const portable =
  process.platform === "win32" &&
  existsSync(join(cargo, "bin", "cargo.exe")) &&
  existsSync(join(kit, "windres.exe"));

if (portable) {
  env.CARGO_HOME = cargo;
  env.RUSTUP_HOME = join(tools, "rustup");
  env.RUSTUP_TOOLCHAIN = "stable-x86_64-pc-windows-gnu";
  env.RUSTFLAGS = [env.RUSTFLAGS, "-C link-self-contained=yes"].filter(Boolean).join(" ");
  env.CARGO_PROFILE_DEV_DEBUG ??= "0";
  env.PATH = [kit, join(cargo, "bin"), process.env.PATH].join(delimiter);
}

function run(program, args, cwd) {
  const result = spawnSync(program, args, { cwd, env, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (process.argv[2] === "cargo") {
  run("cargo", process.argv.slice(3), join(frontend, "src-tauri"));
} else {
  // Refuse an occupied Vite address before Tauri can navigate to another server.
  const probe = createServer();
  probe.once("error", (error) => {
    console.error("STITCH OS needs 127.0.0.1:1420 for Vite.", error.message);
    process.exitCode = 1;
  });
  probe.listen(1420, "127.0.0.1", () => {
    probe.close(() => {
      const cli = join(frontend, "node_modules", "@tauri-apps", "cli", "tauri.js");
      run(process.execPath, [cli, "dev", ...process.argv.slice(2)], frontend);
    });
  });
}

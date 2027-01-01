"""Run from backend using python -m benchmarks.phase01. Windows interactive session required."""

import json
import os
import platform
import re
import shutil
import subprocess
import sys
import traceback
import xml.etree.ElementTree as ET
from importlib.metadata import version
from pathlib import Path
from tempfile import mkdtemp
from time import perf_counter

ROOT = Path(__file__).resolve().parents[2]
PY = sys.executable
CARGO = ["node", "scripts/desktop.mjs", "cargo"]
PS = ["powershell.exe", "-NoProfile", "-NonInteractive", "-File", "tests/desktop.ps1"]


def main() -> None:
    if not __debug__:
        raise RuntimeError("Assertions must be enabled.")
    (ROOT / ".tools").mkdir(exist_ok=True)
    folder = Path(mkdtemp(prefix="phase01-", dir=ROOT / ".tools"))
    print("Evidence", folder, flush=True)
    stages = []
    report = {
        "system": platform.platform(),
        "python": platform.python_version(),
        "writer": "STITCH OS 0.1.0 classic Step 1.9",
        "manual": "Windows 11, packaging and physical machine checks outside this run",
        "stages": stages,
    }

    def persist() -> None:
        (folder / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8"
        )

    def check(case: str, command: list[str], cwd: Path = ROOT) -> None:
        start = perf_counter()
        log = folder / f"{case}.log"
        stage = dict(
            id=case, expected="exit 0", command=command, cwd=str(cwd), evidence=log.name
        )
        stages.append(stage)
        print(case, flush=True)
        try:
            with log.open("xb") as stream:
                run = subprocess.run(
                    command,
                    cwd=cwd,
                    stdout=stream,
                    stderr=subprocess.STDOUT,
                    env=dict(
                        os.environ,
                        STITCH_DATABASE=str(folder / "isolated.sqlite3"),
                        STITCH_ENV="test",
                    ),
                )
            stage["actual"] = run.returncode
            output = log.read_text("utf8", errors="replace")
            if case in ("pytest", "vitest") and (xml := folder / f"{case}.xml").exists():
                tests = ET.parse(xml).findall(".//testcase")
                if not tests:
                    raise RuntimeError(f"No {case} cases recorded.")
                stage["suite"] = {
                    "cases": len(tests),
                    "failures": sum(
                        t.find("failure") is not None or t.find("error") is not None
                        for t in tests
                    ),
                    "skipped": [
                        (t.get("name"), s.get("message") or s.text or "No reason given")
                        for t in tests
                        if (s := t.find("skipped")) is not None
                    ],
                }
            if case == "rust":
                stage["suite"] = re.findall(r"test result: [^\n]+", output)
                if not run.returncode and not re.search(r"ok\. [1-9]\d* passed", output):
                    raise RuntimeError("Rust tests unavailable.")
            if run.returncode:
                print(output[-1600:])
                raise RuntimeError(f"{case} failed. See {log}")
        except FileNotFoundError:
            stage["actual"] = "unavailable"
            raise
        finally:
            stage["seconds"] = perf_counter() - start
            persist()

    try:
        if sys.platform != "win32":
            raise RuntimeError("Windows desktop verification unavailable on this platform.")
        for package in ("pyembroidery", "pytest", "ruff", "shapely", "fastapi", "pydantic"):
            report[package] = version(package)
        if report["pyembroidery"] != "1.5.1":
            raise RuntimeError("Install the locked independent reader.")
        for name, cmd in [
            ("node", ["node", "-v"]),
            ("npm", ["npm.cmd", "-v"]),
            ("toolchain", [*CARGO, "-vV"]),
        ]:
            check(name, cmd)
        backend = ROOT / "backend"
        frontend = ROOT / "frontend"
        check("pip", [PY, "-m", "pip", "check"], backend)
        for tool, args in [("ruff", ["check"]), ("format", ["format", "--check"])]:
            check(
                tool,
                [str(Path(PY).with_name("ruff.exe")), *args, "app", "tests", "benchmarks"],
                backend,
            )
        check(
            "pytest",
            [PY, "-m", "pytest", "-ra", "--tb=short", "--junitxml", str(folder / "pytest.xml")],
            backend,
        )
        check(
            "vitest",
            [
                "npm.cmd",
                "test",
                "--",
                "--reporter=verbose",
                "--reporter=junit",
                f"--outputFile.junit={folder / 'vitest.xml'}",
            ],
            frontend,
        )
        check("eslint", ["npm.cmd", "run", "lint"], frontend)
        check(
            "prettier",
            [
                str(frontend / "node_modules/.bin/prettier.cmd"),
                "--check",
                "src",
                "index.html",
                "vite.config.ts",
                "../tests/phase01.mjs",
            ],
            frontend,
        )
        check("build", ["npm.cmd", "run", "build"], frontend)
        for name, args in [
            ("rustfmt", ["fmt", "--check"]),
            ("check", ["check", "--locked"]),
            ("clippy", ["clippy", "--locked", "--all-targets", "--", "-D", "warnings"]),
            ("rust", ["test", "--locked"]),
        ]:
            check(name, [*CARGO, *args])
        from tests.test_phase01 import CASES, build, verify

        for key in CASES:
            print("Generate", key, flush=True)
            stages.append({"id": f"generate-{key}", "evidence": key + ".json"})
            stages[-1].update(build(folder, key))
            persist()
        report["python_peak_working_set_bytes"] = int(
            subprocess.check_output(
                [
                    "powershell.exe",
                    "-NoProfile",
                    "-Command",
                    f"(Get-Process -Id {os.getpid()}).PeakWorkingSet64",
                ]
            )
        )
        shutil.copyfile(backend / "tests/fixtures/legacy_step18.json", folder / "legacy.json")
        check("startup", [*PS, "-Evidence", str(folder)])
        check("native", [*PS, "-Evidence", str(folder), "-Viewer"])
        report["viewer"] = json.loads((folder / "viewer.json").read_text("utf8"))
        for key in CASES:
            stages.append({"id": f"decode-{key}"})
            stages[-1].update(verify(folder, key))
            persist()
        report["status"] = "passed"
        print("PASS", folder, flush=True)
    except BaseException:
        report["status"] = "incomplete"
        report["reason"] = traceback.format_exc()
        report["skipped"] = "Subsequent stages did not run after this failure."
        raise
    finally:
        persist()


if __name__ == "__main__":
    main()

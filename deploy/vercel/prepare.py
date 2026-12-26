"""Assemble an allowlisted Vercel deployment from this working tree."""

import json
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def copy(source: Path, target: Path) -> None:
    if source.is_symlink() or not source.is_file() or not source.resolve().is_relative_to(ROOT):
        raise ValueError(f"Not a regular repository file: {source}")
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value) -> None:
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def prepare() -> Path:
    workspace = ROOT / ".cache"
    workspace.mkdir(exist_ok=True)
    if not workspace.resolve().is_relative_to(ROOT):
        raise ValueError("The artifact directory must be inside the repository.")
    bundle = Path(tempfile.mkdtemp(prefix="vercel-test-", dir=workspace))
    web, api = bundle / "web", bundle / "api"
    listing = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--",
         "frontend/", "backend/sweetcommerce/", "db/migrations/"], cwd=ROOT,
    )
    for item in set(listing.decode("utf-8").split("\0")) - {""}:
        rel = Path(item)
        if any(part.startswith(".") for part in rel.parts):
            continue
        if rel.parts[0] == "frontend":
            if rel.suffix not in {".ts", ".tsx", ".mjs", ".json", ".css", ".js", ".html", ".png", ".webp", ".svg", ".ico", ".woff2"}:
                continue
            copy(ROOT / rel, web / Path(*rel.parts[1:]))
        elif rel.suffix in {".py", ".sql"}:
            copy(ROOT / rel, api / rel)

    copy(ROOT / "package-lock.json", web / "package-lock.json")
    package = read_json(ROOT / "package.json")
    package["scripts"] = {"build": "next build", "dev": "next dev", "start": "next start"}
    write_json(web / "package.json", package)
    types = read_json(ROOT / "tsconfig.json")
    types["compilerOptions"]["paths"]["@/*"] = ["./*"]
    types["include"] = ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"]
    write_json(web / "tsconfig.json", types)
    next_config = web / "next.config.mjs"
    next_config.write_text(
        next_config.read_text(encoding="utf-8").replace('new URL("../", import.meta.url)', 'new URL("./", import.meta.url)'),
        encoding="utf-8",
    )
    copy(HERE / "proxy.ts", web / "proxy.ts")

    for name in ("pyproject.toml", "uv.lock"):
        copy(ROOT / name, api / name)
    for name in ("main.py", "staging.py", "worker.py", "Dockerfile.worker"):
        copy(HERE / name, api / name)
    logo = Path("frontend/public/gather-dessert-invoice-logo.webp")
    copy(ROOT / logo, api / logo)
    copy(HERE / "vercel.json", bundle / "vercel.json")
    (bundle / ".vercelignore").write_text(
        "**/.env*\n**/node_modules\n**/.next\n**/.venv\n**/__pycache__\n**/*.tsbuildinfo\n",
        encoding="utf-8",
    )
    return bundle


if __name__ == "__main__":
    print(prepare())

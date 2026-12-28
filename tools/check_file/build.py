"""
Builds "check file.exe" in the project folder.
1. Writes manifest.json: every project file that is shared (path, size, SHA-256). Private and generated files are
   left out (backend/.env, backend/data/, caches, datasets, documents, Neon tooling, git).
2. Packs check_file.py + manifest.json into one .exe with PyInstaller (pip install pyinstaller).

    python tools/check_file/build.py        (run again whenever files change before sharing)
"""
import hashlib
import json
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FOLDERS = ["frontend", "backend", "database", "src", "models", "scripts", "reports"]
FILES = ["README.md"]
SKIP_PARTS = {"__pycache__", ".pytest_cache", "node_modules", "data", ".git", ".agents"}
SKIP_NAMES = {".env", "check file.exe"}
SKIP_SUFFIX = {".pyc", ".db", ".sqlite", ".sqlite3", ".log"}


def wanted(p: Path):
    rel = p.relative_to(ROOT)
    return (p.is_file() and not (set(rel.parts) & SKIP_PARTS) and p.name not in SKIP_NAMES
            and p.suffix not in SKIP_SUFFIX and not p.name.startswith(".env."))


def sha256(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def main():
    files = {}
    for f in FOLDERS:
        for p in sorted((ROOT / f).rglob("*")):
            if wanted(p):
                files[p.relative_to(ROOT).as_posix()] = {"size": p.stat().st_size, "sha256": sha256(p)}
    for f in FILES:
        if (ROOT / f).is_file():
            files[f] = {"size": (ROOT / f).stat().st_size, "sha256": sha256(ROOT / f)}
    # the .env template is shared (it has no secrets)
    ex = ROOT / "backend" / ".env.example"
    if ex.is_file():
        files["backend/.env.example"] = {"size": ex.stat().st_size, "sha256": sha256(ex)}
    (HERE / "manifest.json").write_text(json.dumps({"made": str(date.today()), "files": files}, indent=1), encoding="utf-8")
    print(f"manifest.json: {len(files)} files")

    work = HERE / "build"
    subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--windowed", "--name", "check file",
                    "--add-data", f"{HERE / 'manifest.json'};.", "--distpath", str(work / "dist"),
                    "--workpath", str(work / "tmp"), "--specpath", str(work), str(HERE / "check_file.py")], check=True)
    shutil.copy2(work / "dist" / "check file.exe", ROOT / "check file.exe")
    shutil.rmtree(work, ignore_errors=True)
    print(f"built: {ROOT / 'check file.exe'}")


if __name__ == "__main__":
    main()

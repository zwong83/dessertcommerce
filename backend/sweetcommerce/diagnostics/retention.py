"""Conservative cleanup of owned, inactive run directories only."""
import shutil
import time
from pathlib import Path

from sweetcommerce.diagnostics.constants import LoggingDefaults


def prune(root: Path, current_run: str, *, now=None, max_age_days=LoggingDefaults.RETENTION_DAYS,
          max_runs=LoggingDefaults.MAX_INACTIVE_RUNS, max_bytes=LoggingDefaults.TOTAL_BYTES_TARGET):
    now = time.time() if now is None else now
    root = root.resolve()
    candidates = []
    total = 0
    for entry in root.iterdir():
        if (entry.is_symlink() or entry.is_junction() or not entry.is_dir()
                or entry.resolve().parent != root or not (entry / ".sweetcommerce-run").is_file()):
            continue
        files = list(entry.rglob("*"))
        if any(item.is_symlink() or item.is_junction() for item in files):
            continue
        size = sum(item.stat().st_size for item in files if item.is_file())
        total += size
        if entry.name == current_run or any(item.name == ".active" for item in files):
            continue
        modified = max([entry.stat().st_mtime, *(item.stat().st_mtime for item in files)])
        candidates.append((modified, entry, size))
    candidates.sort(key=lambda value: value[0])
    remaining = len(candidates)
    for modified, entry, size in candidates:
        if now - modified <= max_age_days * 86400 and remaining <= max_runs and total <= max_bytes:
            continue
        # Recheck ownership, activity and resolved containment immediately before deletion.
        if entry.resolve().parent != root or any(entry.rglob(".active")) or entry.is_symlink() or entry.is_junction():
            continue
        shutil.rmtree(entry)
        total -= size
        remaining -= 1

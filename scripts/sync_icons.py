#!/usr/bin/env python3
"""Download icon assets referenced by compiled docs/data/*.json into docs/assets/icons/."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import urllib.error
import urllib.request
from pathlib import Path
from typing import Iterable

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "docs" / "data"
REF_DIR = ROOT_DIR / "data" / "ref"
ICONS_DIR = ROOT_DIR / "docs" / "assets" / "icons"

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TeyvatArchive/1.0"


def extract_filename(url: str) -> str | None:
    """Extract the PNG filename from an icon URL or local ./assets/icons/ path."""
    if not url or not isinstance(url, str):
        return None
    name = url.split("?")[0].rstrip("/").rsplit("/", 1)[-1]
    return name if name.endswith(".png") else None


def collect_target_urls(include_all_ref: bool = False) -> dict[str, list[str]]:
    """Collect unique icon filenames and candidate upstream URLs."""
    by_name: dict[str, list[str]] = {}

    def register(url: str | None) -> None:
        if not url or not url.startswith("http"):
            return
        fname = extract_filename(url)
        if not fname:
            return
        candidates = [
            url,
            f"https://enka.network/ui/{fname}",
            f"https://gi.yatta.moe/assets/UI/{fname}",
        ]
        existing = by_name.setdefault(fname, [])
        for c in candidates:
            if c not in existing:
                existing.append(c)

    # First collect from raw/compiled docs/data + ref lookup
    for json_name in ("characters.json", "weapons.json", "artifacts.json", "recipes.json", "materials.json"):
        path = DATA_DIR / json_name
        if not path.exists():
            continue
        rows = json.loads(path.read_text(encoding="utf-8"))
        for row in rows:
            register(row.get("icon_url"))
            for sp in row.get("specialties") or []:
                register(sp.get("icon_url"))

    # Also resolve any icon URLs from data/ref/*.ref.json for items currently in docs/data
    # (useful when docs/data already has local ./assets/icons/ paths and new items were added).
    ref_files = (
        ("characters.ref.json", "characters.json"),
        ("weapons.ref.json", "weapons.json"),
        ("artifact-sets.ref.json", "artifacts.json"),
        ("foods.ref.json", "recipes.json"),
        ("materials.ref.json", "materials.json"),
    )
    for ref_name, data_name in ref_files:
        ref_path = REF_DIR / ref_name
        if not ref_path.exists():
            continue
        ref_data = json.loads(ref_path.read_text(encoding="utf-8"))
        if include_all_ref:
            for entry in ref_data.values():
                register(entry.get("icon_url"))
                for slot_url in (entry.get("slot_icons") or {}).values():
                    register(slot_url)
                for sp in entry.get("specialties") or []:
                    register(sp.get("icon_url"))
        else:
            data_path = DATA_DIR / data_name
            if not data_path.exists():
                continue
            rows = json.loads(data_path.read_text(encoding="utf-8"))
            for row in rows:
                key = row.get("set_key") if data_name == "artifacts.json" else row.get("key")
                entry = ref_data.get(key)
                if not entry:
                    continue
                if data_name == "artifacts.json":
                    slot_icons = entry.get("slot_icons") or {}
                    register(slot_icons.get(row.get("slot_key")) or entry.get("icon_url"))
                else:
                    register(entry.get("icon_url"))
                    for sp in entry.get("specialties") or []:
                        register(sp.get("icon_url"))

    return by_name


def download_one(item: tuple[str, list[str]], dest_dir: Path, force: bool) -> tuple[str, str]:
    """Download a single icon into dest_dir trying candidate URLs in order."""
    fname, urls = item
    target = dest_dir / fname
    if target.exists() and target.stat().st_size > 0 and not force:
        return fname, "cached"

    for url in urls:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = resp.read()
            if resp.status == 200 and len(data) > 100 and data[:4] == b"\x89PNG":
                target.write_bytes(data)
                return fname, "downloaded"
        except (urllib.error.URLError, TimeoutError, OSError):
            continue

    return fname, "missing"


def sync_icons(include_all_ref: bool = False, force: bool = False, workers: int = 16) -> int:
    """Download all missing icons locally into docs/assets/icons/."""
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    targets = collect_target_urls(include_all_ref=include_all_ref)
    if not targets:
        print("No remote icon URLs found to sync.")
        return 0

    counts = {"cached": 0, "downloaded": 0, "missing": 0}
    missing_names: list[str] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(download_one, item, ICONS_DIR, force) for item in sorted(targets.items())]
        for fut in concurrent.futures.as_completed(futures):
            fname, status = fut.result()
            counts[status] += 1
            if status == "missing":
                missing_names.append(fname)

    print(
        f"Icons sync complete: {counts['downloaded']} downloaded, "
        f"{counts['cached']} already cached, {counts['missing']} unavailable "
        f"(total local target dir: {ICONS_DIR})."
    )
    if missing_names:
        print("Unavailable icons:", ", ".join(sorted(missing_names)[:15]))
    return 0


def parse_args(argv: Iterable[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Cache icon PNGs locally in docs/assets/icons/.")
    parser.add_argument(
        "--all-ref",
        action="store_true",
        help="Download all icons from data/ref/*.ref.json instead of only active docs/data/ items.",
    )
    parser.add_argument("--force", action="store_true", help="Re-download existing cached icons.")
    parser.add_argument("--workers", type=int, default=16, help="Concurrent download threads.")
    return parser.parse_args(list(argv) if argv is not None else None)


def main() -> int:
    args = parse_args()
    return sync_icons(include_all_ref=args.all_ref, force=args.force, workers=args.workers)


if __name__ == "__main__":
    raise SystemExit(main())

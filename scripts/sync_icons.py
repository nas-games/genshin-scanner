#!/usr/bin/env python3
"""Download icon assets referenced by compiled docs/data/ account datasets into docs/assets/icons/."""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Iterable

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "docs" / "data"
ACCOUNTS_MANIFEST_PATH = DATA_DIR / "accounts.json"
REF_DIR = ROOT_DIR / "data" / "ref"
ICONS_DIR = ROOT_DIR / "docs" / "assets" / "icons"

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TeyvatArchive/1.0"


def extract_filename(url: str) -> str | None:
    """Extract the PNG filename from an icon URL or local ./assets/icons/ path."""
    if not url or not isinstance(url, str):
        return None
    name = url.split("?")[0].rstrip("/").rsplit("/", 1)[-1]
    return name if name.lower().endswith(".png") and len(name) > 4 else None


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8-sig"))


def discover_target_data_dirs(account: str | None = None) -> list[Path]:
    """Discover compiled account data directories from docs/data/accounts.json (with root fallback)."""
    dirs: list[Path] = []
    registered_slugs: list[str] = []

    if ACCOUNTS_MANIFEST_PATH.exists():
        try:
            accounts_doc = _load_json(ACCOUNTS_MANIFEST_PATH)
            for acc in accounts_doc.get("accounts") or []:
                if isinstance(acc, dict) and acc.get("slug"):
                    registered_slugs.append(str(acc["slug"]))
        except json.JSONDecodeError as exc:
            raise json.JSONDecodeError(
                f"Failed to parse {ACCOUNTS_MANIFEST_PATH}: {exc.msg}",
                exc.doc,
                exc.pos,
            ) from exc
        except OSError as exc:
            raise OSError(f"Failed to read {ACCOUNTS_MANIFEST_PATH}: {exc}") from exc

    if account:
        target_slug = account.strip()
        if registered_slugs and target_slug not in registered_slugs:
            available = ", ".join(registered_slugs)
            raise ValueError(
                f"Unknown account slug '{target_slug}' in {ACCOUNTS_MANIFEST_PATH} (available: {available})."
            )
        acc_dir = DATA_DIR / target_slug
        if acc_dir.is_dir():
            return [acc_dir]
        raise FileNotFoundError(
            f"Compiled data directory missing for account '{target_slug}': {acc_dir}. Run scripts/build_db.py first."
        )

    for slug in registered_slugs:
        acc_dir = DATA_DIR / slug
        if acc_dir.is_dir() and acc_dir not in dirs:
            dirs.append(acc_dir)

    # Always include root docs/data when compiled files exist there (default account mirror or legacy layout)
    if DATA_DIR.is_dir() and DATA_DIR not in dirs:
        dirs.append(DATA_DIR)

    return dirs


def collect_target_urls(
    include_all_ref: bool = False,
    account: str | None = None,
) -> dict[str, list[str]]:
    """Collect unique icon filenames and candidate upstream URLs across compiled accounts."""
    by_name: dict[str, list[str]] = {}

    def register(url: str | None) -> None:
        if not url or not isinstance(url, str) or not url.startswith("http"):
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

    ref_tables: dict[str, dict[str, Any]] = {}
    for ref_name in (
        "characters.ref.json",
        "weapons.ref.json",
        "artifact-sets.ref.json",
        "foods.ref.json",
        "materials.ref.json",
    ):
        ref_path = REF_DIR / ref_name
        ref_tables[ref_name] = _load_json(ref_path) if ref_path.exists() else {}

    chars_ref = ref_tables["characters.ref.json"]
    weapons_ref = ref_tables["weapons.ref.json"]

    if include_all_ref:
        for ref_data in ref_tables.values():
            for entry in ref_data.values():
                if not isinstance(entry, dict):
                    continue
                register(entry.get("icon_url"))
                for slot_url in (entry.get("slot_icons") or {}).values():
                    register(slot_url)
                for sp in entry.get("specialties") or []:
                    if isinstance(sp, dict):
                        register(sp.get("icon_url"))
        return by_name

    data_dirs = discover_target_data_dirs(account=account)
    ref_files = (
        ("characters.ref.json", "characters.json"),
        ("weapons.ref.json", "weapons.json"),
        ("artifact-sets.ref.json", "artifacts.json"),
        ("foods.ref.json", "recipes.json"),
        ("materials.ref.json", "materials.json"),
    )

    for data_dir in data_dirs:
        # 1. Core inventory, character, recipe, and material datasets
        for ref_name, data_name in ref_files:
            data_path = data_dir / data_name
            if not data_path.exists():
                continue
            rows = _load_json(data_path)
            if not isinstance(rows, list):
                continue
            ref_data = ref_tables.get(ref_name, {})
            for row in rows:
                if not isinstance(row, dict):
                    continue
                register(row.get("icon_url"))
                for sp in row.get("specialties") or []:
                    if isinstance(sp, dict):
                        register(sp.get("icon_url"))

                key = row.get("set_key") if data_name == "artifacts.json" else row.get("key")
                entry = ref_data.get(key) if key else None
                if not isinstance(entry, dict):
                    continue
                if data_name == "artifacts.json":
                    slot_icons = entry.get("slot_icons") or {}
                    register(slot_icons.get(row.get("slot_key")) or entry.get("icon_url"))
                else:
                    register(entry.get("icon_url"))
                    for sp in entry.get("specialties") or []:
                        if isinstance(sp, dict):
                            register(sp.get("icon_url"))

        # 2. Saved teams (slots[].char_key -> characters.ref.json)
        teams_path = data_dir / "teams.json"
        if teams_path.exists():
            teams = _load_json(teams_path)
            if isinstance(teams, list):
                for team in teams:
                    if not isinstance(team, dict):
                        continue
                    for slot in team.get("slots") or []:
                        if not isinstance(slot, dict):
                            continue
                        char_key = slot.get("char_key")
                        char_entry = chars_ref.get(char_key) if char_key else None
                        if isinstance(char_entry, dict):
                            register(char_entry.get("icon_url"))

        # 3. Wish pity tracker (history[].item_key, history[].icon_url, banners.*.fate_target_key)
        pity_path = data_dir / "pity.json"
        if pity_path.exists():
            pity_doc = _load_json(pity_path)
            if isinstance(pity_doc, dict):
                for entry in pity_doc.get("history") or []:
                    if not isinstance(entry, dict):
                        continue
                    register(entry.get("icon_url"))
                    item_key = entry.get("item_key")
                    item_type = entry.get("item_type")
                    if item_key:
                        if item_type == "character" and item_key in chars_ref:
                            register(chars_ref[item_key].get("icon_url"))
                        elif item_type == "weapon" and item_key in weapons_ref:
                            register(weapons_ref[item_key].get("icon_url"))
                        else:
                            if item_key in chars_ref:
                                register(chars_ref[item_key].get("icon_url"))
                            if item_key in weapons_ref:
                                register(weapons_ref[item_key].get("icon_url"))

                banners = pity_doc.get("banners") or {}
                if isinstance(banners, dict):
                    for banner_cfg in banners.values():
                        if not isinstance(banner_cfg, dict):
                            continue
                        target_key = banner_cfg.get("fate_target_key")
                        if target_key:
                            if target_key in chars_ref:
                                register(chars_ref[target_key].get("icon_url"))
                            if target_key in weapons_ref:
                                register(weapons_ref[target_key].get("icon_url"))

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


def sync_icons(
    include_all_ref: bool = False,
    force: bool = False,
    workers: int = 16,
    account: str | None = None,
    strict: bool = False,
) -> int:
    """Download all missing icons locally into docs/assets/icons/."""
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    targets = collect_target_urls(include_all_ref=include_all_ref, account=account)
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
        if strict:
            return 1
    return 0


def parse_args(argv: Iterable[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Cache icon PNGs locally in docs/assets/icons/.")
    parser.add_argument(
        "--all-ref",
        action="store_true",
        help="Download all icons from data/ref/*.ref.json instead of only active docs/data/ items.",
    )
    parser.add_argument(
        "--account",
        default=None,
        help="Sync icons only for the specified account slug (defaults to all accounts in docs/data/accounts.json).",
    )
    parser.add_argument("--force", action="store_true", help="Re-download existing cached icons.")
    parser.add_argument("--strict", action="store_true", help="Exit non-zero if any icon fails to download.")
    parser.add_argument("--workers", type=int, default=16, help="Concurrent download threads.")
    return parser.parse_args(list(argv) if argv is not None else None)


def main() -> int:
    args = parse_args()
    return sync_icons(
        include_all_ref=args.all_ref,
        force=args.force,
        workers=args.workers,
        account=args.account,
        strict=args.strict,
    )


if __name__ == "__main__":
    raise SystemExit(main())

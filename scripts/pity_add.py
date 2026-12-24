#!/usr/bin/env python3
"""Compact CLI updater for account wish pity, resources, and pull history."""

from __future__ import annotations

import argparse
from datetime import date
import json
import os
from pathlib import Path
import subprocess
import sys
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent


def _resolve_slug(requested: str | None) -> str:
    reg = json.loads((REPO_ROOT / "data" / "accounts" / "accounts.json").read_text(encoding="utf-8-sig"))
    return requested.strip() if requested else str(reg.get("default_account") or "main")


def _write_json_atomic(path: Path, data: Any) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp, path)


def apply_pull_to_banner(
    pity_doc: dict[str, Any],
    banner: str,
    rarity: int,
    outcome: str,
) -> None:
    """Update banner pity, guarantees, Radiance, and Fate Points after a pull."""
    b = pity_doc.setdefault("banners", {}).setdefault(banner, {})
    hard5 = 80 if banner == "weapon" else 90
    hard4 = 10

    if rarity == 5:
        b["pity_5"] = 0
        if banner == "character":
            rad = int(b.get("radiance_counter") or 0)
            if outcome == "lost_50_50":
                b["guaranteed_featured_5"] = True
                b["radiance_counter"] = min(3, rad + 1)
            elif outcome == "capturing_radiance":
                b["guaranteed_featured_5"] = False
                b["radiance_counter"] = 0
            elif outcome == "won_50_50":
                b["guaranteed_featured_5"] = False
                b["radiance_counter"] = max(0, rad - 1)
            else:
                b["guaranteed_featured_5"] = False
        elif banner == "weapon":
            if outcome in ("fate_path", "featured", "won_50_50", "guaranteed"):
                b["guaranteed_featured_5"] = False
                b["fate_points"] = 0
            elif outcome == "off_banner":
                b["guaranteed_featured_5"] = False
                b["fate_points"] = 1
            elif outcome in ("lost_50_50", "standard"):
                b["guaranteed_featured_5"] = True
                b["fate_points"] = 1
        elif banner == "chronicled":
            if outcome in ("fate_path", "featured", "won_50_50", "guaranteed"):
                b["fate_points"] = 0
            elif outcome in ("lost_50_50", "off_banner"):
                b["fate_points"] = 1
    elif rarity == 4:
        b["pity_4"] = 0
        b["pity_5"] = min(hard5 - 1, int(b.get("pity_5") or 0) + 1)
        if banner in ("character", "weapon"):
            b["guaranteed_featured_4"] = outcome in ("off_banner", "standard")
    else:
        b["pity_4"] = min(hard4 - 1, int(b.get("pity_4") or 0) + 1)
        b["pity_5"] = min(hard5 - 1, int(b.get("pity_5") or 0) + 1)


def apply_pity_update(
    pity_doc: dict[str, Any],
    *,
    banner: str | None = None,
    item_key: str | None = None,
    item_type: str | None = None,
    rarity: int | None = None,
    pity_val: int | None = None,
    outcome: str | None = None,
    wish_date: str | None = None,
    notes: str | None = None,
    auto_update: bool = True,
    set_pity_5: int | None = None,
    set_pity_4: int | None = None,
    guaranteed_5: bool | None = None,
    guaranteed_4: bool | None = None,
    radiance: int | None = None,
    fate_points: int | None = None,
    fate_target: str | None = None,
    primogems: int | None = None,
    intertwined: int | None = None,
    acquaint: int | None = None,
    starglitter: int | None = None,
    chars_ref: dict[str, Any] | None = None,
    weapons_ref: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Apply wish history and/or counter/resource updates to `pity_doc` in place."""
    banners = pity_doc.setdefault("banners", {})
    resources = pity_doc.setdefault("resources", {})
    history = pity_doc.setdefault("history", [])
    summary: dict[str, Any] = {"added_wish": None, "updated_fields": []}

    if item_key:
        if not banner or rarity is None or pity_val is None or not outcome:
            raise ValueError("Logging a wish requires --banner, --item, --rarity, --pity, and --outcome.")
        inferred_type = item_type
        if not inferred_type:
            if chars_ref and item_key in chars_ref:
                inferred_type = "character"
            elif weapons_ref and item_key in weapons_ref:
                inferred_type = "weapon"
            else:
                raise ValueError(f"Cannot infer --type for unknown item '{item_key}'; pass --type character|weapon.")

        existing_ids = {str(h.get("id")) for h in history if isinstance(h, dict)}
        day_str = (wish_date or date.today().isoformat()).replace("-", "")
        seq = 1
        while f"wish_{day_str}_{seq}" in existing_ids:
            seq += 1
        wish_id = f"wish_{day_str}_{seq}"

        item_name = item_key
        if inferred_type == "character" and chars_ref and item_key in chars_ref:
            item_name = chars_ref[item_key]["name"]
        elif inferred_type == "weapon" and weapons_ref and item_key in weapons_ref:
            item_name = weapons_ref[item_key]["name"]

        entry: dict[str, Any] = {
            "id": wish_id,
            "banner": banner,
            "item_key": item_key,
            "item_name": item_name,
            "item_type": inferred_type,
            "rarity": int(rarity),
            "pity": int(pity_val),
            "outcome": outcome,
            "date": wish_date or date.today().isoformat(),
        }
        if notes:
            entry["notes"] = notes
        history.insert(0, entry)
        summary["added_wish"] = entry
        if auto_update:
            apply_pull_to_banner(pity_doc, banner, int(rarity), outcome)
            summary["auto_updated_banner"] = banner

    target_banner = banner or "character"
    b_cfg = banners.setdefault(target_banner, {})
    for field, val in (
        ("pity_5", set_pity_5),
        ("pity_4", set_pity_4),
        ("guaranteed_featured_5", guaranteed_5),
        ("guaranteed_featured_4", guaranteed_4),
        ("radiance_counter", radiance),
        ("fate_points", fate_points),
        ("fate_target_key", fate_target),
    ):
        if val is not None:
            b_cfg[field] = val
            summary["updated_fields"].append(f"banners.{target_banner}.{field}")

    for field, val in (
        ("primogems", primogems),
        ("intertwined_fate", intertwined),
        ("acquaint_fate", acquaint),
        ("starglitter", starglitter),
    ):
        if val is not None:
            resources[field] = int(val)
            summary["updated_fields"].append(f"resources.{field}")

    return summary


def import_uigf_history(
    pity_doc: dict[str, Any],
    uigf_doc: dict[str, Any],
    *,
    chars_ref: dict[str, Any],
    weapons_ref: dict[str, Any],
    uid: str | None = None,
) -> dict[str, Any]:
    """Import 4★/5★ pulls and current pity from a UIGF v2/v3 or v4 JSON export."""
    records: list[dict[str, Any]] = []
    if isinstance(uigf_doc.get("hk4e"), list):
        hk_list = uigf_doc["hk4e"]
        target = next((h for h in hk_list if uid and str(h.get("uid")) == str(uid)), hk_list[0] if hk_list else None)
        if isinstance(target, dict) and isinstance(target.get("list"), list):
            records = list(target["list"])
    elif isinstance(uigf_doc.get("list"), list):
        records = list(uigf_doc["list"])
    else:
        raise ValueError("Unsupported UIGF JSON structure (expected 'hk4e[].list' or 'list').")

    gacha_map = {"301": "character", "400": "character", "302": "weapon", "500": "chronicled", "200": "standard"}
    char_by_name = {v["name"].lower(): k for k, v in chars_ref.items() if isinstance(v, dict) and v.get("name")}
    wpn_by_name = {v["name"].lower(): k for k, v in weapons_ref.items() if isinstance(v, dict) and v.get("name")}
    standard_5_chars = {"Diluc", "Jean", "Mona", "Qiqi", "Keqing", "Tighnari", "Dehya", "YumemizukiMizuki"}

    # Sort chronologically oldest -> newest so exact pity counters accumulate cleanly.
    records.sort(key=lambda r: (str(r.get("time") or ""), int(r.get("id") or 0) if str(r.get("id") or "").isdigit() else 0))

    pity5 = {"character": 0, "weapon": 0, "chronicled": 0, "standard": 0}
    pity4 = {"character": 0, "weapon": 0, "chronicled": 0, "standard": 0}
    existing = pity_doc.setdefault("history", [])
    seen_ids = {str(h.get("id")) for h in existing if isinstance(h, dict)}
    added: list[dict[str, Any]] = []

    for idx, rec in enumerate(records):
        gtype = str(rec.get("uigf_gacha_type") or rec.get("gacha_type") or "")
        banner = gacha_map.get(gtype)
        if not banner:
            continue
        rank = int(rec.get("rank_type") or 3)
        pity5[banner] += 1
        pity4[banner] += 1

        if rank not in (4, 5):
            continue

        used_pity = pity5[banner] if rank == 5 else pity4[banner]
        if rank == 5:
            pity5[banner] = 0
        else:
            pity4[banner] = 0

        name = str(rec.get("name") or "").strip()
        itype_raw = str(rec.get("item_type") or "").lower()
        itype = "weapon" if "weapon" in itype_raw or name.lower() in wpn_by_name else "character"
        ikey = char_by_name.get(name.lower()) if itype == "character" else wpn_by_name.get(name.lower())
        ikey = ikey or "".join(ch for ch in name if ch.isalnum()) or f"item_{idx}"

        if banner == "standard":
            outcome = "standard"
        elif rank == 5 and banner == "character":
            outcome = "lost_50_50" if ikey in standard_5_chars else "won_50_50"
        elif rank == 5 and banner in ("weapon", "chronicled"):
            outcome = "featured"
        else:
            outcome = "featured"

        raw_id = str(rec.get("id") or f"uigf_{idx}")
        wid = f"wish_{raw_id}" if not raw_id.startswith("wish_") else raw_id
        if wid in seen_ids:
            continue
        seen_ids.add(wid)

        entry = {
            "id": wid,
            "banner": banner,
            "item_key": ikey,
            "item_name": name or ikey,
            "item_type": itype,
            "rarity": rank,
            "pity": max(1, used_pity),
            "outcome": outcome,
            "date": str(rec.get("time") or "")[:10] or None,
        }
        added.append(entry)

    # Prepend newest first
    pity_doc["history"] = list(reversed(added)) + existing
    banners = pity_doc.setdefault("banners", {})
    for b_key in ("character", "weapon", "chronicled", "standard"):
        b_cfg = banners.setdefault(b_key, {})
        if any(str(r.get("uigf_gacha_type") or r.get("gacha_type") or "") in k for k, v in gacha_map.items() if v == b_key for r in records):
            b_cfg["pity_5"] = pity5[b_key]
            b_cfg["pity_4"] = pity4[b_key]
    return {"imported_count": len(added), "computed_pity_5": pity5, "computed_pity_4": pity4}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Update wish pity counters, resources, or pull history.")
    parser.add_argument("--account", default=None, help="Account slug (defaults to default_account).")
    parser.add_argument("--import-uigf", default=None, help="Import UIGF JSON wish export into pity.source.json.")
    parser.add_argument("--uigf-uid", default=None, help="Target UID when importing multi-UID UIGF v4 JSON.")
    parser.add_argument("--banner", choices=["character", "weapon", "chronicled", "standard"], default=None)
    parser.add_argument("--item", dest="item_key", help="PascalCase item key (e.g. Varesa, VividNotions).")
    parser.add_argument("--type", dest="item_type", choices=["character", "weapon"], default=None)
    parser.add_argument("--rarity", type=int, choices=[3, 4, 5], default=None)
    parser.add_argument("--pity", dest="pity_val", type=int, default=None)
    parser.add_argument(
        "--outcome",
        choices=["featured", "won_50_50", "lost_50_50", "capturing_radiance", "guaranteed", "fate_path", "standard", "off_banner"],
        default=None,
    )
    parser.add_argument("--date", dest="wish_date", default=None)
    parser.add_argument("--notes", default=None)
    parser.add_argument("--auto-update", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--set-pity-5", type=int, default=None)
    parser.add_argument("--set-pity-4", type=int, default=None)
    parser.add_argument("--guaranteed-5", action=argparse.BooleanOptionalAction, default=None)
    parser.add_argument("--guaranteed-4", action=argparse.BooleanOptionalAction, default=None)
    parser.add_argument("--radiance", type=int, default=None)
    parser.add_argument("--fate-points", type=int, default=None)
    parser.add_argument("--fate-target", default=None)
    parser.add_argument("--primogems", type=int, default=None)
    parser.add_argument("--intertwined", type=int, default=None)
    parser.add_argument("--acquaint", type=int, default=None)
    parser.add_argument("--starglitter", type=int, default=None)
    parser.add_argument("--sync-db", action=argparse.BooleanOptionalAction, default=True)
    args = parser.parse_args(argv)

    slug = _resolve_slug(args.account)
    pity_path = REPO_ROOT / "data" / "accounts" / slug / "overrides" / "pity.source.json"
    pity_doc = json.loads(pity_path.read_text(encoding="utf-8-sig"))
    chars_ref = json.loads((REPO_ROOT / "data" / "ref" / "characters.ref.json").read_text(encoding="utf-8-sig"))
    weapons_ref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8-sig"))

    if args.import_uigf:
        uigf_doc = json.loads(Path(args.import_uigf).read_text(encoding="utf-8-sig"))
        result = import_uigf_history(
            pity_doc,
            uigf_doc,
            chars_ref=chars_ref,
            weapons_ref=weapons_ref,
            uid=args.uigf_uid,
        )
    else:
        result = apply_pity_update(
            pity_doc,
            banner=args.banner,
            item_key=args.item_key,
            item_type=args.item_type,
            rarity=args.rarity,
            pity_val=args.pity_val,
            outcome=args.outcome,
            wish_date=args.wish_date,
            notes=args.notes,
            auto_update=args.auto_update,
            set_pity_5=args.set_pity_5,
            set_pity_4=args.set_pity_4,
            guaranteed_5=args.guaranteed_5,
            guaranteed_4=args.guaranteed_4,
            radiance=args.radiance,
            fate_points=args.fate_points,
            fate_target=args.fate_target,
            primogems=args.primogems,
            intertwined=args.intertwined,
            acquaint=args.acquaint,
            starglitter=args.starglitter,
            chars_ref=chars_ref,
            weapons_ref=weapons_ref,
        )
    _write_json_atomic(pity_path, pity_doc)

    out: dict[str, Any] = {"status": "ok", "account": slug, **result}
    if args.sync_db:
        proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "scripts" / "build_db.py"), "--account", slug],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
        out["build_exit_code"] = proc.returncode
        if proc.returncode != 0:
            out["status"] = "error"
            out["stderr"] = proc.stderr.strip()
            print(json.dumps(out, indent=2))
            return 1

    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

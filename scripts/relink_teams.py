#!/usr/bin/env python3
"""Detect and relink orphaned artifact/weapon IDs in teams.source.json after rescans.

When an artifact is leveled up and a substat changes, its deterministic ``art_<hash>``
changes. This script compiles the account's current raw inventory directly (so it works
even if ``build_db.py`` fails validation on broken IDs) and proposes or applies safe
relinks in ``data/accounts/<slug>/overrides/teams.source.json``.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import sys
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build_db  # noqa: E402


def _resolve_slug(requested: str | None) -> str:
    reg = json.loads((REPO_ROOT / "data" / "accounts" / "accounts.json").read_text(encoding="utf-8-sig"))
    return requested.strip() if requested else str(reg.get("default_account") or "main")


def _sub_map(art: dict[str, Any]) -> dict[str, float]:
    return {
        str(s["key"]): float(s["value"])
        for s in (art.get("substats") or [])
        if isinstance(s, dict) and s.get("key")
    }


def _find_prev_artifact(art_id: str, rev: str, slug: str, sets_ref: dict[str, Any]) -> dict[str, Any] | None:
    """Look up an orphaned artifact's prior definition from git history (if available)."""
    for rel in (f"docs/data/{slug}/artifacts.json", f"data/accounts/{slug}/raw/good-export.json"):
        proc = subprocess.run(
            ["git", "show", f"{rev}:{rel}"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        if proc.returncode != 0 or not proc.stdout.strip():
            continue
        parsed = json.loads(proc.stdout.lstrip("\ufeff"))
        if rel.endswith("artifacts.json") and isinstance(parsed, list):
            for row in parsed:
                if row.get("id") == art_id:
                    return row
        elif isinstance(parsed, dict):
            errs: list[str] = []
            for row in build_db.compile_artifacts(parsed.get("artifacts") or [], sets_ref, errs):
                if row.get("id") == art_id:
                    return row
    return None


def suggest_relinks(
    teams: list[dict[str, Any]],
    compiled_arts: list[dict[str, Any]],
    compiled_wpns: list[dict[str, Any]],
    *,
    prev_arts_by_id: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Find orphaned artifact/weapon IDs in `teams` and rank candidate replacements."""
    arts_by_id = {a["id"]: a for a in compiled_arts}
    wpns_by_id = {w["id"]: w for w in compiled_wpns}
    prev_lookup = prev_arts_by_id or {}

    orphaned_weapons: list[dict[str, Any]] = []
    orphaned_artifacts: list[dict[str, Any]] = []

    for team in teams:
        tid = team.get("id")
        for slot in team.get("slots") or []:
            char_key = slot.get("char_key")
            wid = slot.get("assigned_weapon_id")
            if wid and wid not in wpns_by_id:
                orphaned_weapons.append({"team_id": tid, "char_key": char_key, "weapon_id": wid})

            for aid in slot.get("assigned_artifact_ids") or []:
                if aid in arts_by_id:
                    continue
                prev = prev_lookup.get(aid)
                candidates: list[dict[str, Any]] = []
                if prev:
                    prev_subs = _sub_map(prev)
                    for cand in compiled_arts:
                        if (
                            cand.get("set_key") != prev.get("set_key")
                            or cand.get("slot_key") != prev.get("slot_key")
                            or int(cand.get("rarity", 0)) != int(prev.get("rarity", 0))
                            or cand.get("main_stat_key") != prev.get("main_stat_key")
                        ):
                            continue
                        cand_subs = _sub_map(cand)
                        shared_keys = set(prev_subs) & set(cand_subs)
                        if len(shared_keys) < min(3, len(prev_subs)):
                            continue
                        # Values on an upgraded artifact should stay >= previous values (allow 0.1 OCR tolerance).
                        monotonic = all(cand_subs[k] + 0.11 >= prev_subs[k] for k in shared_keys)
                        if not monotonic:
                            continue
                        equipped_bonus = 2 if cand.get("equipped_char_key") == char_key else 0
                        level_bonus = 1 if int(cand.get("level", 0)) >= int(prev.get("level", 0)) else 0
                        score = len(shared_keys) * 10 + equipped_bonus + level_bonus
                        candidates.append(
                            {
                                "id": cand["id"],
                                "level": cand["level"],
                                "total_cv": cand["total_cv"],
                                "equipped_char_key": cand.get("equipped_char_key"),
                                "score": score,
                            }
                        )
                    candidates.sort(key=lambda c: (-c["score"], -c["level"], -c["total_cv"]))

                orphaned_artifacts.append(
                    {
                        "team_id": tid,
                        "char_key": char_key,
                        "old_id": aid,
                        "prev_summary": (
                            f"{prev.get('set_key')} {prev.get('slot_key')} {prev.get('main_stat_key')} Lv.{prev.get('level')}"
                            if prev
                            else None
                        ),
                        "candidates": candidates[:3],
                    }
                )

    return {
        "orphaned_weapons": orphaned_weapons,
        "orphaned_artifacts": orphaned_artifacts,
    }


def apply_artifact_relinks(
    teams: list[dict[str, Any]],
    suggestions: dict[str, Any],
) -> list[dict[str, str]]:
    """Apply unambiguous top artifact candidate relinks in-place on `teams`."""
    mapping: dict[str, str] = {}
    for item in suggestions.get("orphaned_artifacts") or []:
        cands = item.get("candidates") or []
        if len(cands) == 1 or (len(cands) >= 2 and cands[0]["score"] > cands[1]["score"]):
            mapping[item["old_id"]] = cands[0]["id"]

    applied: list[dict[str, str]] = []
    if not mapping:
        return applied

    for team in teams:
        for slot in team.get("slots") or []:
            aids = slot.get("assigned_artifact_ids") or []
            new_aids: list[str] = []
            for aid in aids:
                if aid in mapping:
                    new_id = mapping[aid]
                    new_aids.append(new_id)
                    applied.append({"team_id": team["id"], "char_key": slot["char_key"], "old_id": aid, "new_id": new_id})
                else:
                    new_aids.append(aid)
            slot["assigned_artifact_ids"] = new_aids
    return applied


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Suggest or apply relinks for orphaned team artifact IDs.")
    parser.add_argument("--account", default=None, help="Account slug (defaults to default_account).")
    parser.add_argument("--base", default="HEAD", help="Git ref to recover previous artifact metadata from (default: HEAD).")
    parser.add_argument("--apply", action="store_true", help="Write unambiguous relinks to teams.source.json and run build_db.py.")
    args = parser.parse_args(argv)

    slug = _resolve_slug(args.account)
    good_path = REPO_ROOT / "data" / "accounts" / slug / "raw" / "good-export.json"
    teams_path = REPO_ROOT / "data" / "accounts" / slug / "overrides" / "teams.source.json"

    raw_good = json.loads(good_path.read_text(encoding="utf-8-sig"))
    teams = json.loads(teams_path.read_text(encoding="utf-8-sig"))
    wref = build_db.load_json(REPO_ROOT / "data" / "ref" / "weapons.ref.json")
    aref = build_db.load_json(REPO_ROOT / "data" / "ref" / "artifact-sets.ref.json")

    errs: list[str] = []
    compiled_wpns = build_db.compile_weapons(raw_good.get("weapons") or [], wref, errs)
    compiled_arts = build_db.compile_artifacts(raw_good.get("artifacts") or [], aref, errs)

    arts_by_id = {a["id"]: a for a in compiled_arts}
    prev_map: dict[str, dict[str, Any]] = {}
    for team in teams:
        for slot in team.get("slots") or []:
            for aid in slot.get("assigned_artifact_ids") or []:
                if aid not in arts_by_id and aid not in prev_map:
                    found = _find_prev_artifact(aid, args.base, slug, aref)
                    if found:
                        prev_map[aid] = found

    suggestions = suggest_relinks(teams, compiled_arts, compiled_wpns, prev_arts_by_id=prev_map)
    out: dict[str, Any] = {"account": slug, "compile_errors": errs, **suggestions}

    if args.apply:
        applied = apply_artifact_relinks(teams, suggestions)
        if applied:
            with teams_path.open("w", encoding="utf-8", newline="\n") as handle:
                json.dump(teams, handle, indent=2, ensure_ascii=False)
                handle.write("\n")
            proc = subprocess.run(
                [sys.executable, str(REPO_ROOT / "scripts" / "build_db.py"), "--account", slug],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
            )
            out["build_exit_code"] = proc.returncode
        out["applied"] = applied

    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Compare saved team loadouts against currently equipped in-game gear."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent


def _resolve_slug(requested: str | None) -> str:
    reg = json.loads((REPO_ROOT / "data" / "accounts" / "accounts.json").read_text(encoding="utf-8-sig"))
    return requested.strip() if requested else str(reg.get("default_account") or "main")


def compute_equip_diff(
    teams: list[dict[str, Any]],
    weapons: list[dict[str, Any]],
    artifacts: list[dict[str, Any]],
    *,
    team_id: str | None = None,
) -> list[dict[str, Any]]:
    """Build a per-team swap checklist comparing target vs current equipped gear."""
    wpns_by_id = {w["id"]: w for w in weapons}
    arts_by_id = {a["id"]: a for a in artifacts}
    results: list[dict[str, Any]] = []

    for team in teams:
        if team_id and team.get("id") != team_id:
            continue
        swaps: list[dict[str, Any]] = []
        already_ok = 0

        for slot in team.get("slots") or []:
            char_key = slot.get("char_key")
            wid = slot.get("assigned_weapon_id")
            if wid:
                w = wpns_by_id.get(wid)
                if not w:
                    swaps.append({"char_key": char_key, "kind": "weapon", "item_id": wid, "status": "missing"})
                elif w.get("equipped_char_key") == char_key:
                    already_ok += 1
                else:
                    swaps.append(
                        {
                            "char_key": char_key,
                            "kind": "weapon",
                            "item_id": wid,
                            "item_name": f"{w.get('name')} (Lv.{w.get('level')} R{w.get('refinement')})",
                            "currently_on": w.get("equipped_char_key") or "unequipped",
                        }
                    )

            for aid in slot.get("assigned_artifact_ids") or []:
                a = arts_by_id.get(aid)
                if not a:
                    swaps.append({"char_key": char_key, "kind": "artifact", "item_id": aid, "status": "missing"})
                elif a.get("equipped_char_key") == char_key:
                    already_ok += 1
                else:
                    swaps.append(
                        {
                            "char_key": char_key,
                            "kind": a.get("slot_key"),
                            "item_id": aid,
                            "item_name": f"{a.get('set_name')} ({a.get('main_stat_key')} Lv.{a.get('level')})",
                            "currently_on": a.get("equipped_char_key") or "unequipped",
                        }
                    )

        results.append(
            {
                "team_id": team.get("id"),
                "team_name": team.get("name"),
                "already_equipped": already_ok,
                "swaps_needed_count": len(swaps),
                "swaps_needed": swaps,
            }
        )
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate an in-game gear swap checklist for saved teams.")
    parser.add_argument("--account", default=None, help="Account slug (defaults to default_account).")
    parser.add_argument("--team", default=None, help="Filter to a specific team id (e.g. team_abyss_12_1).")
    args = parser.parse_args(argv)

    slug = _resolve_slug(args.account)
    data_dir = REPO_ROOT / "docs" / "data" / slug
    teams = json.loads((data_dir / "teams.json").read_text(encoding="utf-8-sig"))
    weapons = json.loads((data_dir / "weapons.json").read_text(encoding="utf-8-sig"))
    artifacts = json.loads((data_dir / "artifacts.json").read_text(encoding="utf-8-sig"))

    report = {
        "account": slug,
        "teams": compute_equip_diff(teams, weapons, artifacts, team_id=args.team),
    }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

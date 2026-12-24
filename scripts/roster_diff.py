#!/usr/bin/env python3
"""Compact, token-efficient delta summary for Genshin account updates.

Compares the working tree (after a scan or override edit) against a git ref
(default: ``HEAD``) and prints a concise JSON summary instead of multi-thousand-line
``git diff`` output.
"""

from __future__ import annotations

import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
import sys
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent


def _read_json(path: Path) -> Any:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _read_git_json(rev: str, rel_path: str) -> Any:
    proc = subprocess.run(
        ["git", "show", f"{rev}:{rel_path}"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        return None
    return json.loads(proc.stdout.lstrip("\ufeff"))


def _resolve_slug(requested: str | None) -> str:
    reg = _read_json(REPO_ROOT / "data" / "accounts" / "accounts.json") or {}
    if requested:
        return requested.strip()
    return str(reg.get("default_account") or "main")


def _diff_characters(before: list[dict[str, Any]], after: list[dict[str, Any]]) -> dict[str, Any]:
    b_map = {c["key"]: c for c in before if isinstance(c, dict) and c.get("key")}
    a_map = {c["key"]: c for c in after if isinstance(c, dict) and c.get("key")}
    added = sorted(set(a_map) - set(b_map))
    removed = sorted(set(b_map) - set(a_map))
    changed: list[dict[str, Any]] = []
    for key in sorted(set(a_map) & set(b_map)):
        bc, ac = b_map[key], a_map[key]
        delta: dict[str, Any] = {}
        for field in ("level", "ascension", "constellation"):
            if bc.get(field) != ac.get(field):
                delta[field] = f"{bc.get(field)}->{ac.get(field)}"
        if bc.get("talent") != ac.get("talent"):
            bt = bc.get("talent") or {}
            at = ac.get("talent") or {}
            t_diff = {
                k: f"{bt.get(k)}->{at.get(k)}"
                for k in ("auto", "skill", "burst")
                if bt.get(k) != at.get(k)
            }
            if t_diff:
                delta["talent"] = t_diff
        if delta:
            changed.append({"key": key, **delta})
    return {"added": added, "removed": removed, "changed": changed}


def _weapon_sig_counter(items: list[dict[str, Any]]) -> Counter[tuple[Any, ...]]:
    return Counter(
        (
            w.get("key"),
            int(w.get("level", 1)),
            int(w.get("ascension", 0)),
            int(w.get("refinement", 1)),
            w.get("location") or "",
        )
        for w in items
        if isinstance(w, dict)
    )


def _diff_weapons(before: list[dict[str, Any]], after: list[dict[str, Any]]) -> dict[str, Any]:
    bc = _weapon_sig_counter(before)
    ac = _weapon_sig_counter(after)
    removed_items = list((bc - ac).elements())
    added_items = list((ac - bc).elements())

    def fmt(items: list[tuple[Any, ...]]) -> list[str]:
        out = [f"{k} Lv.{lv} R{r}" + (f" ({loc})" if loc else "") for k, lv, _asc, r, loc in items]
        if len(out) > 20:
            return out[:20] + [f"... (+{len(out) - 20} more)"]
        return out

    return {
        "added_or_upgraded": fmt(added_items),
        "removed_or_replaced": fmt(removed_items),
    }


def _artifact_sig(a: dict[str, Any]) -> tuple[Any, ...]:
    subs = tuple(
        sorted((s.get("key"), round(float(s.get("value", 0)), 1), bool(s.get("unactivated", False))) for s in (a.get("substats") or []))
    )
    return (
        a.get("setKey"),
        a.get("slotKey"),
        int(a.get("rarity", 5)),
        a.get("mainStatKey"),
        int(a.get("level", 0)),
        a.get("location") or "",
        subs,
    )


def _diff_artifacts(before: list[dict[str, Any]], after: list[dict[str, Any]]) -> dict[str, Any]:
    bc = Counter(_artifact_sig(a) for a in before if isinstance(a, dict))
    ac = Counter(_artifact_sig(a) for a in after if isinstance(a, dict))
    added = list((ac - bc).elements())
    removed = list((bc - ac).elements())
    five_star_added = sum(1 for x in added if x[2] >= 5)
    equipped_changed = sum(1 for x in added if x[5])
    return {
        "before_count": len(before),
        "after_count": len(after),
        "added_or_modified": len(added),
        "five_star_added_or_modified": five_star_added,
        "equipped_added_or_moved": equipped_changed,
        "removed_or_replaced": len(removed),
    }


def build_diff(slug: str, base_rev: str = "HEAD") -> dict[str, Any]:
    rel_good = f"data/accounts/{slug}/raw/good-export.json"
    rel_recipes = f"data/accounts/{slug}/raw/recipes-export.json"
    rel_teams = f"data/accounts/{slug}/overrides/teams.source.json"
    rel_pity = f"data/accounts/{slug}/overrides/pity.source.json"

    b_good = _read_git_json(base_rev, rel_good) or {}
    a_good = _read_json(REPO_ROOT / rel_good) or {}

    b_chars = b_good.get("characters") or []
    a_chars = a_good.get("characters") or []
    b_wpns = b_good.get("weapons") or []
    a_wpns = a_good.get("weapons") or []
    b_arts = b_good.get("artifacts") or []
    a_arts = a_good.get("artifacts") or []
    b_mats = b_good.get("materials") or {}
    a_mats = a_good.get("materials") or {}

    b_rec = (_read_git_json(base_rev, rel_recipes) or {}).get("recipes") or []
    a_rec = (_read_json(REPO_ROOT / rel_recipes) or {}).get("recipes") or []

    b_teams = _read_git_json(base_rev, rel_teams) or []
    a_teams = _read_json(REPO_ROOT / rel_teams) or []
    b_pity = _read_git_json(base_rev, rel_pity)
    a_pity = _read_json(REPO_ROOT / rel_pity)

    return {
        "account": slug,
        "base_rev": base_rev,
        "counts": {
            "characters": {"before": len(b_chars), "after": len(a_chars), "delta": len(a_chars) - len(b_chars)},
            "weapons": {"before": len(b_wpns), "after": len(a_wpns), "delta": len(a_wpns) - len(b_wpns)},
            "artifacts": {"before": len(b_arts), "after": len(a_arts), "delta": len(a_arts) - len(b_arts)},
            "materials": {"before": len(b_mats), "after": len(a_mats), "delta": len(a_mats) - len(b_mats)},
            "recipes": {"before": len(b_rec), "after": len(a_rec), "delta": len(a_rec) - len(b_rec)},
        },
        "characters": _diff_characters(b_chars, a_chars),
        "weapons": _diff_weapons(b_wpns, a_wpns),
        "artifacts": _diff_artifacts(b_arts, a_arts),
        "overrides_changed": {
            "teams": b_teams != a_teams,
            "pity": b_pity != a_pity,
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Compact token-saving diff for Genshin account updates.")
    parser.add_argument("--account", default=None, help="Account slug (defaults to default_account).")
    parser.add_argument("--base", default="HEAD", help="Git ref to compare against (default: HEAD).")
    args = parser.parse_args(argv)
    slug = _resolve_slug(args.account)
    print(json.dumps(build_diff(slug, base_rev=args.base), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

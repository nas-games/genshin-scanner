#!/usr/bin/env python3
"""Validate and compile multi-account GOOD v3, reference, and override JSON data into docs/data/."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

ROOT_DIR = Path(__file__).resolve().parent.parent
ACCOUNTS_DIR = ROOT_DIR / "data" / "accounts"
ACCOUNTS_REGISTRY_PATH = ACCOUNTS_DIR / "accounts.json"
REF_DIR = ROOT_DIR / "data" / "ref"
OVERRIDES_DIR = ROOT_DIR / "data" / "overrides"
SCHEMAS_DIR = ROOT_DIR / "schemas"
OUT_DIR = ROOT_DIR / "docs" / "data"
ICONS_DIR = ROOT_DIR / "docs" / "assets" / "icons"

SCHEMA_VERSION = "1.0.0"

NON_STACKING_4PC_SETS = {
    "NoblesseOblige",
    "DeepwoodMemories",
    "TenacityOfTheMillelith",
    "ScrollOfTheHeroOfCinderCity",
    "Instructor",
}

ER_2PC_SETS = {
    "EmblemOfSeveredFate",
    "EmpyreanSojourn",
    "SilkenMoonsSerenade",
    "TheExile",
    "Scholar",
}

RESONANCE_LABELS = {
    "Pyro": "Fervent Flames (Pyro)",
    "Hydro": "Soothing Water (Hydro)",
    "Cryo": "Shattering Ice (Cryo)",
    "Electro": "High Voltage (Electro)",
    "Anemo": "Impetuous Winds (Anemo)",
    "Geo": "Enduring Rock (Geo)",
    "Dendro": "Sprawling Greenery (Dendro)",
}

STAT_LABELS = {
    "hp": "Flat HP",
    "hp_": "HP%",
    "atk": "Flat ATK",
    "atk_": "ATK%",
    "def": "Flat DEF",
    "def_": "DEF%",
    "eleMas": "EM",
    "enerRech_": "ER%",
    "heal_": "Healing Bonus",
    "critRate_": "CRIT Rate%",
    "critDMG_": "CRIT DMG%",
    "anemo_dmg_": "Anemo DMG%",
    "cryo_dmg_": "Cryo DMG%",
    "dendro_dmg_": "Dendro DMG%",
    "electro_dmg_": "Electro DMG%",
    "geo_dmg_": "Geo DMG%",
    "hydro_dmg_": "Hydro DMG%",
    "physical_dmg_": "Physical DMG%",
    "pyro_dmg_": "Pyro DMG%",
}

ROLE_LABELS = {
    "on_field_dps": "On-Field DPS",
    "off_field_dps": "Off-Field DPS",
    "driver": "Driver",
    "buffer": "Buffer",
    "healer": "Healer",
    "shielder": "Shielder",
    "hybrid": "Hybrid",
    "flex": "Flex",
    "battery": "Battery",
    "grouping": "Grouping",
}

ACCOUNT_DATASETS = (
    "characters",
    "weapons",
    "artifacts",
    "teams",
    "recipes",
    "materials",
    "pity",
    "manifest",
)


def load_json(path: Path) -> Any:
    """Load and parse a UTF-8 JSON file."""
    with path.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def write_json(path: Path, data: Any) -> None:
    """Write formatted UTF-8 JSON with trailing newline."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False)
        handle.write("\n")


def short_hash(text: str) -> str:
    """Return an 8-character deterministic SHA-256 hex digest."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:8]


def compile_weapons(
    raw_weapons: list[dict[str, Any]],
    weapons_ref: dict[str, dict[str, Any]],
    errors: list[str],
) -> list[dict[str, Any]]:
    """Compile GOOD weapons with deterministic wpn_<hash> IDs and reference metadata."""

    def sort_key(w: dict[str, Any]) -> tuple[Any, ...]:
        ref = weapons_ref.get(w["key"], {})
        return (
            -int(ref.get("rarity", 0)),
            -int(w.get("refinement", 1)),
            -int(w.get("level", 1)),
            -int(w.get("ascension", 0)),
            w.get("key", ""),
            w.get("location", ""),
        )

    occurrences: dict[str, int] = defaultdict(int)
    compiled: list[dict[str, Any]] = []

    for w in sorted(raw_weapons, key=sort_key):
        key = w["key"]
        ref = weapons_ref.get(key)
        if ref is None:
            errors.append(f"Weapon key '{key}' not found in data/ref/weapons.ref.json.")
            continue

        occ = occurrences[key]
        occurrences[key] += 1
        sig = f"wpn:{key}" if occ == 0 else f"wpn:{key}:{occ}"
        wpn_id = f"wpn_{short_hash(sig)}"
        location = w.get("location") or None

        entry: dict[str, Any] = {
            "id": wpn_id,
            "key": key,
            "name": ref["name"],
            "weapon_type": ref["weapon_type"],
            "rarity": int(ref["rarity"]),
            "icon_url": ref.get("icon_url"),
            "level": int(w["level"]),
            "ascension": int(w["ascension"]),
            "refinement": int(w["refinement"]),
            "locked": bool(w.get("lock", False)),
            "equipped_char_key": location,
            "substat_key": ref.get("substat_key"),
            "passive_tags": list(ref.get("passive_tags", [])),
        }
        for opt_key in (
            "base_atk_max",
            "er_value_max",
            "effect_name",
            "effect_template",
            "refinements",
            "description",
            "ascension_materials",
        ):
            val = ref.get(opt_key)
            if val is not None and (opt_key != "er_value_max" or float(val) > 0):
                entry[opt_key] = val
        compiled.append(entry)

    return compiled


def compute_artifact_cv(
    level: int,
    main_stat_key: str,
    substats: list[dict[str, Any]],
    rarity: int = 5,
) -> tuple[float, float]:
    """Compute activated substat CV and total CV (including Crit circlet main stat)."""
    substat_cv = 0.0
    for sub in substats:
        if sub.get("unactivated", False):
            continue
        if sub["key"] == "critRate_":
            substat_cv += float(sub["value"]) * 2.0
        elif sub["key"] == "critDMG_":
            substat_cv += float(sub["value"])

    substat_cv = round(substat_cv, 2)
    main_cv = 0.0
    if main_stat_key in ("critRate_", "critDMG_"):
        if rarity >= 5:
            max_cv, max_lv = 62.2, 20
        elif rarity == 4:
            max_cv, max_lv = 46.4, 16
        else:
            max_cv, max_lv = 30.8, 12
        main_cv = max_cv * (min(max(level, 0), max_lv) / float(max_lv))

    total_cv = round(substat_cv + main_cv, 2)
    return substat_cv, total_cv


def compute_artifact_fodder(
    level: int,
    rarity: int,
    main_stat_key: str,
    equipped_char_key: str | None,
    astral_mark: bool,
    elixir_crafted: bool,
    substats: list[dict[str, Any]],
) -> tuple[bool, str | None]:
    """Identify low-value unequipped 5-star Lv.0-4 pieces suitable for Strongbox/salvage."""
    if equipped_char_key is not None or astral_mark or elixir_crafted:
        return False, None
    if rarity < 5 or level > 4:
        return False, None
    if main_stat_key in ("critRate_", "critDMG_", "eleMas", "enerRech_", "heal_") or main_stat_key.endswith("_dmg_"):
        return False, None

    crit_subs = sum(1 for s in substats if s["key"] in ("critRate_", "critDMG_"))
    util_subs = sum(1 for s in substats if s["key"] in ("critRate_", "critDMG_", "enerRech_", "eleMas"))
    if crit_subs == 0 and util_subs <= 1:
        return True, f"Lv.{level} unequipped 5★: 0 Crit & {util_subs} utility stat"
    return False, None


def compile_artifacts(
    raw_artifacts: list[dict[str, Any]],
    sets_ref: dict[str, dict[str, Any]],
    errors: list[str],
) -> list[dict[str, Any]]:
    """Compile GOOD artifacts with deterministic art_<hash> IDs and CV metrics."""

    def substat_sig(substats: list[dict[str, Any]]) -> str:
        parts = [
            f"{s['key']}={round(float(s['value']), 1)}"
            for s in sorted(substats, key=lambda x: x["key"])
        ]
        return ",".join(parts)

    def sort_key(a: dict[str, Any]) -> tuple[Any, ...]:
        return (
            -int(a.get("rarity", 5)),
            -int(a.get("level", 0)),
            a.get("setKey", ""),
            a.get("slotKey", ""),
            a.get("mainStatKey", ""),
            substat_sig(a.get("substats", [])),
            a.get("location", ""),
        )

    occurrences: dict[str, int] = defaultdict(int)
    compiled: list[dict[str, Any]] = []

    for a in sorted(raw_artifacts, key=sort_key):
        set_key = a["setKey"]
        ref = sets_ref.get(set_key)
        if ref is None:
            errors.append(f"Artifact setKey '{set_key}' not found in data/ref/artifact-sets.ref.json.")
            continue

        raw_subs = a.get("substats", [])
        norm_subs = [
            {
                "key": s["key"],
                "value": float(s["value"]),
                "unactivated": bool(s.get("unactivated", False)),
            }
            for s in raw_subs
        ]

        rarity = int(a["rarity"])
        base_sig = (
            f"art:{set_key}:{a['slotKey']}:{rarity}:"
            f"{a['mainStatKey']}:{substat_sig(norm_subs)}"
        )
        occ = occurrences[base_sig]
        occurrences[base_sig] += 1
        sig = base_sig if occ == 0 else f"{base_sig}:{occ}"
        art_id = f"art_{short_hash(sig)}"

        level = int(a["level"])
        substat_cv, total_cv = compute_artifact_cv(level, a["mainStatKey"], norm_subs, rarity=rarity)
        location = a.get("location") or None
        astral_mark = bool(a.get("astralMark", False))
        elixir_crafted = bool(a.get("elixirCrafted", False))
        fodder_candidate, fodder_reason = compute_artifact_fodder(
            level=level,
            rarity=rarity,
            main_stat_key=a["mainStatKey"],
            equipped_char_key=location,
            astral_mark=astral_mark,
            elixir_crafted=elixir_crafted,
            substats=norm_subs,
        )

        slot_key = a["slotKey"]
        slot_icons = ref.get("slot_icons") or {}
        icon_url = slot_icons.get(slot_key) or ref.get("icon_url")

        compiled.append(
            {
                "id": art_id,
                "set_key": set_key,
                "set_name": ref["name"],
                "slot_key": slot_key,
                "rarity": rarity,
                "icon_url": icon_url,
                "level": level,
                "main_stat_key": a["mainStatKey"],
                "locked": bool(a.get("lock", False)),
                "astral_mark": astral_mark,
                "elixir_crafted": elixir_crafted,
                "equipped_char_key": location,
                "substats": norm_subs,
                "substat_cv": substat_cv,
                "total_cv": total_cv,
                "fodder_candidate": fodder_candidate,
                "fodder_reason": fodder_reason,
            }
        )

    return compiled


def compile_characters(
    raw_chars: list[dict[str, Any]],
    chars_ref: dict[str, dict[str, Any]],
    char_meta: dict[str, dict[str, Any]],
    weapons: list[dict[str, Any]],
    errors: list[str],
) -> list[dict[str, Any]]:
    """Compile GOOD characters merged with reference metadata and role overrides."""
    equipped_weapon_by_char: dict[str, list[str]] = defaultdict(list)
    for wpn in weapons:
        if wpn["equipped_char_key"] is not None:
            equipped_weapon_by_char[wpn["equipped_char_key"]].append(wpn["id"])

    compiled: list[dict[str, Any]] = []
    for c in raw_chars:
        key = c["key"]
        ref = chars_ref.get(key)
        if ref is None:
            errors.append(f"Character key '{key}' not found in data/ref/characters.ref.json.")
            continue

        wpn_ids = equipped_weapon_by_char.get(key, [])
        if len(wpn_ids) > 1:
            errors.append(
                f"Equip exclusivity violation: character '{key}' has {len(wpn_ids)} weapons equipped ({wpn_ids})."
            )

        meta = char_meta.get(key, {})
        level = int(c["level"])
        default_status = "built" if level >= 80 else ("in_progress" if level >= 50 else "unbuilt")

        team_meta: dict[str, Any] = {
            "primary_role": meta.get("primary_role", "hybrid"),
            "roles": list(meta.get("roles", [])),
            "scaling_stats": list(meta.get("scaling_stats", ["ATK"])),
            "burst_cost": meta.get("burst_cost", ref.get("burst_cost")),
            "off_field_app": bool(meta.get("off_field_app", False)),
            "archetypes": list(meta.get("archetypes", [])),
        }
        if "default_er_target" in meta:
            team_meta["default_er_target"] = float(meta["default_er_target"])
        if "notes" in meta:
            team_meta["notes"] = str(meta["notes"])

        talent = c.get("talent", {})
        compiled.append(
            {
                "key": key,
                "name": ref["name"],
                "element": ref["element"],
                "weapon_type": ref["weapon_type"],
                "rarity": int(ref["rarity"]),
                "icon_url": ref.get("icon_url"),
                "level": level,
                "ascension": int(c["ascension"]),
                "constellation": int(c["constellation"]),
                "talents": {
                    "auto": int(talent.get("auto", 1)),
                    "skill": int(talent.get("skill", 1)),
                    "burst": int(talent.get("burst", 1)),
                },
                "build_status": meta.get("build_status", default_status),
                "equipped_weapon_id": wpn_ids[0] if wpn_ids else None,
                "talent_upgrade": ref.get("talent_upgrade"),
                "team_meta": team_meta,
            }
        )

    return compiled


def compile_recipes(
    raw_recipes_export: dict[str, Any],
    foods_ref: dict[str, dict[str, Any]],
    errors: list[str],
) -> list[dict[str, Any]]:
    """Compile all canonical cooking recipes merged with scanned unlock and proficiency state."""
    scanned_by_key: dict[str, dict[str, Any]] = {}
    for entry in raw_recipes_export.get("recipes", []):
        key = entry.get("key")
        if not key:
            errors.append("Scanned recipe entry is missing 'key'.")
            continue
        if key not in foods_ref:
            errors.append(f"Unknown scanned recipe key '{key}' missing from foods.ref.json.")
            continue
        scanned_by_key[key] = entry

    compiled: list[dict[str, Any]] = []
    for key, ref in sorted(foods_ref.items(), key=lambda item: item[1]["name"]):
        scanned = scanned_by_key.get(key)
        unlocked = scanned is not None
        proficiency = scanned.get("proficiency") if scanned else None
        max_proficiency = scanned.get("max_proficiency") if scanned else None
        if proficiency is not None and max_proficiency is not None and proficiency > max_proficiency:
            errors.append(
                f"Recipe '{key}' has proficiency {proficiency} exceeding max_proficiency {max_proficiency}."
            )
        mastered = bool(
            scanned
            and (
                scanned.get("mastered") is True
                or (
                    proficiency is not None
                    and max_proficiency is not None
                    and proficiency >= max_proficiency
                )
            )
        )
        compiled.append(
            {
                "key": key,
                "id": int(ref["id"]),
                "name": ref["name"],
                "rarity": int(ref["rarity"]),
                "filter_type": ref.get("filter_type"),
                "filter_text": ref.get("filter_text"),
                "buff_tags": list(ref.get("buff_tags") or []),
                "effect": ref.get("effect"),
                "description": ref.get("description"),
                "ingredients": list(ref.get("ingredients") or []),
                "icon_url": ref.get("icon_url"),
                "version": ref.get("version"),
                "specialties": list(ref.get("specialties") or []),
                "unlocked": unlocked,
                "proficiency": proficiency,
                "max_proficiency": max_proficiency,
                "mastered": mastered,
            }
        )
    return compiled


def compile_materials(
    raw_materials: dict[str, int],
    materials_ref: dict[str, dict[str, Any]],
    errors: list[str],
) -> list[dict[str, Any]]:
    """Compile material catalog merged with scanned GOOD bag counts."""
    counts_by_key: dict[str, int] = {}
    for k, v in (raw_materials or {}).items():
        if not isinstance(k, str) or not k:
            continue
        try:
            count_val = max(0, int(v))
        except (TypeError, ValueError):
            errors.append(f"Invalid material count '{v}' for '{k}'.")
            continue
        counts_by_key[k] = count_val

    compiled: list[dict[str, Any]] = []
    seen: set[str] = set()
    for key, ref in materials_ref.items():
        seen.add(key)
        compiled.append(
            {
                "key": key,
                "id": int(ref.get("id", 0)),
                "name": ref["name"],
                "category": ref.get("category"),
                "type_text": ref.get("type_text"),
                "rarity": max(1, min(5, int(ref.get("rarity", 1)))),
                "icon_url": ref.get("icon_url"),
                "days_of_week": list(ref.get("days_of_week") or []),
                "domain_name": ref.get("domain_name"),
                "count": counts_by_key.get(key, 0),
            }
        )

    for key, count_val in counts_by_key.items():
        if key in seen:
            continue
        compiled.append(
            {
                "key": key,
                "id": 0,
                "name": key,
                "category": None,
                "type_text": "Scanned Material",
                "rarity": 1,
                "icon_url": None,
                "days_of_week": [],
                "domain_name": None,
                "count": count_val,
            }
        )

    compiled.sort(key=lambda m: (-m["count"], -m["rarity"], m["name"]))
    return compiled


def single_pull_five_star_rate(banner: str, current_pity: int) -> float:
    """Return the 5-star probability (0..1) for the next pull at `current_pity`."""
    next_pull = current_pity + 1
    if banner == "weapon":
        if next_pull >= 80:
            return 1.0
        if next_pull < 63:
            return 0.007
        return min(1.0, round(0.007 + (next_pull - 62) * 0.07, 4))

    if next_pull >= 90:
        return 1.0
    if next_pull < 74:
        return 0.006
    return min(1.0, round(0.006 + (next_pull - 73) * 0.06, 4))


def compile_pity(
    raw_pity: dict[str, Any],
    chars_ref: dict[str, dict[str, Any]],
    weapons_ref: dict[str, dict[str, Any]],
    errors: list[str],
) -> dict[str, Any]:
    """Compile wish pity state, resource totals, and enriched pull history."""
    banners_in = raw_pity.get("banners") or {}
    char_in = banners_in.get("character") or {}
    wpn_in = banners_in.get("weapon") or {}
    chron_in = banners_in.get("chronicled") or {}
    std_in = banners_in.get("standard") or {}

    def clamp_int(val: Any, lo: int, hi: int, label: str) -> int:
        try:
            num = int(val)
        except (TypeError, ValueError):
            errors.append(f"Invalid integer for {label}: {val!r}")
            return lo
        if num < lo or num > hi:
            errors.append(f"{label} value {num} out of range [{lo}, {hi}].")
            return max(lo, min(hi, num))
        return num

    char_pity_5 = clamp_int(char_in.get("pity_5", 0), 0, 89, "banners.character.pity_5")
    char_pity_4 = clamp_int(char_in.get("pity_4", 0), 0, 9, "banners.character.pity_4")
    char_guar_5 = bool(char_in.get("guaranteed_featured_5", False))
    char_guar_4 = bool(char_in.get("guaranteed_featured_4", False))
    radiance = clamp_int(
        char_in.get("radiance_counter", 0), 0, 3, "banners.character.radiance_counter"
    )
    if char_guar_5:
        char_status = "Guaranteed Featured"
    elif radiance >= 3:
        char_status = "Capturing Radiance Guaranteed"
    else:
        char_status = "50/50"

    wpn_pity_5 = clamp_int(wpn_in.get("pity_5", 0), 0, 79, "banners.weapon.pity_5")
    wpn_pity_4 = clamp_int(wpn_in.get("pity_4", 0), 0, 9, "banners.weapon.pity_4")
    wpn_guar_5 = bool(wpn_in.get("guaranteed_featured_5", False))
    wpn_guar_4 = bool(wpn_in.get("guaranteed_featured_4", False))
    wpn_fate = clamp_int(wpn_in.get("fate_points", 0), 0, 1, "banners.weapon.fate_points")
    wpn_target = wpn_in.get("fate_target_key") or None
    if wpn_fate >= 1:
        wpn_status = "Fate Point Guaranteed"
    elif wpn_guar_5:
        wpn_status = "Guaranteed Featured (50/50)"
    else:
        wpn_status = "75/25 Featured"

    chron_pity_5 = clamp_int(chron_in.get("pity_5", 0), 0, 89, "banners.chronicled.pity_5")
    chron_pity_4 = clamp_int(chron_in.get("pity_4", 0), 0, 9, "banners.chronicled.pity_4")
    chron_fate = clamp_int(
        chron_in.get("fate_points", 0), 0, 1, "banners.chronicled.fate_points"
    )
    chron_target = chron_in.get("fate_target_key") or None
    chron_status = "Fate Point Guaranteed" if chron_fate >= 1 else "50/50 Path Target"

    std_pity_5 = clamp_int(std_in.get("pity_5", 0), 0, 89, "banners.standard.pity_5")
    std_pity_4 = clamp_int(std_in.get("pity_4", 0), 0, 9, "banners.standard.pity_4")

    res_in = raw_pity.get("resources") or {}
    primogems = clamp_int(res_in.get("primogems", 0), 0, 10_000_000, "resources.primogems")
    intertwined = clamp_int(res_in.get("intertwined_fate", 0), 0, 100_000, "resources.intertwined_fate")
    acquaint = clamp_int(res_in.get("acquaint_fate", 0), 0, 100_000, "resources.acquaint_fate")
    starglitter = clamp_int(res_in.get("starglitter", 0), 0, 1_000_000, "resources.starglitter")

    history_out: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for idx, entry in enumerate(raw_pity.get("history") or []):
        eid = str(entry.get("id") or f"wish_{idx + 1}")
        if eid in seen_ids:
            errors.append(f"Duplicate wish history id '{eid}'.")
            continue
        seen_ids.add(eid)

        banner = entry.get("banner", "character")
        item_key = str(entry.get("item_key") or "").strip()
        item_name = str(entry.get("item_name") or item_key or "Unknown").strip()
        item_type = entry.get("item_type", "character")
        rarity = clamp_int(entry.get("rarity", 5), 3, 5, f"history[{eid}].rarity")
        pity_val = clamp_int(entry.get("pity", 1), 1, 90, f"history[{eid}].pity")
        outcome = str(entry.get("outcome") or "featured")

        icon_url = None
        if item_type == "character" and item_key in chars_ref:
            icon_url = resolve_local_icon(chars_ref[item_key].get("icon_url"))
            item_name = entry.get("item_name") or chars_ref[item_key]["name"]
        elif item_type == "weapon" and item_key in weapons_ref:
            icon_url = resolve_local_icon(weapons_ref[item_key].get("icon_url"))
            item_name = entry.get("item_name") or weapons_ref[item_key]["name"]

        row: dict[str, Any] = {
            "id": eid,
            "banner": banner,
            "item_key": item_key or item_name,
            "item_name": item_name,
            "item_type": item_type,
            "rarity": rarity,
            "pity": pity_val,
            "outcome": outcome,
            "icon_url": icon_url,
            "date": entry.get("date") or None,
        }
        if entry.get("notes"):
            row["notes"] = str(entry["notes"])
        history_out.append(row)

    five_stars = [h for h in history_out if h["rarity"] == 5]
    four_stars = [h for h in history_out if h["rarity"] == 4]
    char_5s = [h for h in five_stars if h["banner"] == "character"]
    wins = sum(1 for h in char_5s if h["outcome"] in {"won_50_50", "capturing_radiance"})
    losses = sum(1 for h in char_5s if h["outcome"] == "lost_50_50")
    win_rate = round((wins / (wins + losses)) * 100.0, 1) if (wins + losses) > 0 else None
    avg_5 = (
        round(sum(h["pity"] for h in five_stars) / len(five_stars), 1) if five_stars else None
    )

    return {
        "banners": {
            "character": {
                "pity_5": char_pity_5,
                "pity_4": char_pity_4,
                "hard_pity_5": 90,
                "soft_pity_5": 74,
                "guaranteed_featured_5": char_guar_5,
                "guaranteed_featured_4": char_guar_4,
                "radiance_counter": radiance,
                "next_5_rate": single_pull_five_star_rate("character", char_pity_5),
                "next_5_status": char_status,
            },
            "weapon": {
                "pity_5": wpn_pity_5,
                "pity_4": wpn_pity_4,
                "hard_pity_5": 80,
                "soft_pity_5": 63,
                "guaranteed_featured_5": wpn_guar_5,
                "guaranteed_featured_4": wpn_guar_4,
                "fate_points": wpn_fate,
                "fate_target_key": wpn_target,
                "next_5_rate": single_pull_five_star_rate("weapon", wpn_pity_5),
                "next_5_status": wpn_status,
            },
            "chronicled": {
                "pity_5": chron_pity_5,
                "pity_4": chron_pity_4,
                "hard_pity_5": 90,
                "soft_pity_5": 74,
                "fate_points": chron_fate,
                "fate_target_key": chron_target,
                "next_5_rate": single_pull_five_star_rate("chronicled", chron_pity_5),
                "next_5_status": chron_status,
            },
            "standard": {
                "pity_5": std_pity_5,
                "pity_4": std_pity_4,
                "hard_pity_5": 90,
                "soft_pity_5": 74,
                "next_5_rate": single_pull_five_star_rate("standard", std_pity_5),
                "next_5_status": "Standard Pool",
            },
        },
        "resources": {
            "primogems": primogems,
            "intertwined_fate": intertwined,
            "acquaint_fate": acquaint,
            "starglitter": starglitter,
        },
        "history": history_out,
        "summary": {
            "total_intertwined_pulls": intertwined + (primogems // 160),
            "total_starglitter_pulls": starglitter // 5,
            "total_acquaint_pulls": acquaint,
            "total_logged": len(history_out),
            "five_star_count": len(five_stars),
            "four_star_count": len(four_stars),
            "avg_5_pity": avg_5,
            "fifty_fifty_wins": wins,
            "fifty_fifty_losses": losses,
            "fifty_fifty_win_rate": win_rate,
        },
    }


def compute_resonances(
    slots: list[dict[str, Any]],
    chars_by_key: dict[str, dict[str, Any]],
) -> list[str]:
    """Compute Genshin Impact elemental resonances for a 4-member party."""
    if len(slots) < 4:
        return []

    elements: list[str] = []
    for slot in slots:
        char = chars_by_key.get(slot["char_key"])
        if char and char["element"] != "Adaptive":
            elements.append(char["element"])

    counts = Counter(elements)
    resonances = [
        RESONANCE_LABELS[el]
        for el, count in sorted(counts.items())
        if count >= 2 and el in RESONANCE_LABELS
    ]

    if not resonances and len(counts) == 4 and len(elements) == 4:
        resonances.append("Protective Canopy (All Elemental RES)")

    return resonances


def estimate_slot_er(
    slot: dict[str, Any],
    chars_by_key: dict[str, dict[str, Any]],
    chars_ref: dict[str, dict[str, Any]],
    weapons_by_id: dict[str, dict[str, Any]],
    weapons_ref: dict[str, dict[str, Any]],
    artifacts_by_id: dict[str, dict[str, Any]],
) -> float:
    """Estimate a team slot's total Energy Recharge (%) from character, weapon, and artifacts."""
    er = 100.0
    char_key = slot["char_key"]
    char = chars_by_key.get(char_key)
    c_ref = chars_ref.get(char_key, {})

    if char and c_ref.get("ascension_er_max", 0) > 0:
        er += float(c_ref["ascension_er_max"]) * (min(char["ascension"], 6) / 6.0)

    wpn_id = slot.get("assigned_weapon_id")
    if wpn_id and wpn_id in weapons_by_id:
        wpn = weapons_by_id[wpn_id]
        w_ref = weapons_ref.get(wpn["key"], {})
        if wpn.get("substat_key") == "enerRech_" and w_ref.get("er_value_max", 0) > 0:
            max_lv = 70.0 if wpn["rarity"] <= 2 else 90.0
            er += float(w_ref["er_value_max"]) * min(wpn["level"] / max_lv, 1.0)

    set_counts: Counter[str] = Counter()
    for art_id in slot.get("assigned_artifact_ids", []):
        art = artifacts_by_id.get(art_id)
        if not art:
            continue
        set_counts[art["set_key"]] += 1
        if art["main_stat_key"] == "enerRech_":
            if art["rarity"] >= 5:
                er += 51.8 * (min(art["level"], 20) / 20.0)
            else:
                er += 38.7 * (min(art["level"], 16) / 16.0)
        for sub in art.get("substats", []):
            if not sub.get("unactivated", False) and sub["key"] == "enerRech_":
                er += float(sub["value"])

    for set_key in ER_2PC_SETS:
        if set_counts[set_key] >= 2:
            er += 20.0

    return round(er, 1)


def compile_teams(
    raw_teams: list[dict[str, Any]],
    chars_by_key: dict[str, dict[str, Any]],
    chars_ref: dict[str, dict[str, Any]],
    weapons_by_id: dict[str, dict[str, Any]],
    weapons_ref: dict[str, dict[str, Any]],
    artifacts_by_id: dict[str, dict[str, Any]],
    errors: list[str],
) -> list[dict[str, Any]]:
    """Compile teams, validate intra-team integrity, compute resonances, and populate warnings."""
    compiled: list[dict[str, Any]] = []
    seen_team_ids: set[str] = set()

    for team in raw_teams:
        team_id = team["id"]
        if team_id in seen_team_ids:
            errors.append(f"Duplicate team id '{team_id}'.")
            continue
        seen_team_ids.add(team_id)
        slots = team.get("slots", [])

        seen_chars: set[str] = set()
        seen_wpns: set[str] = set()
        seen_arts: set[str] = set()
        seen_slot_indices: set[int] = set()

        for slot in slots:
            slot_index = slot["slot_index"]
            if slot_index in seen_slot_indices:
                errors.append(f"Team '{team_id}': duplicate slot_index {slot_index}.")
            seen_slot_indices.add(slot_index)

        for slot in slots:
            char_key = slot["char_key"]
            if char_key not in chars_by_key:
                errors.append(f"Team '{team_id}' slot {slot['slot_index']}: unknown char_key '{char_key}'.")
            elif char_key in seen_chars:
                errors.append(f"Team '{team_id}': duplicate char_key '{char_key}' within same team.")
            seen_chars.add(char_key)

            wpn_id = slot.get("assigned_weapon_id")
            if wpn_id is not None:
                if wpn_id not in weapons_by_id:
                    errors.append(f"Team '{team_id}' slot {slot['slot_index']}: unknown weapon_id '{wpn_id}'.")
                elif wpn_id in seen_wpns:
                    errors.append(f"Team '{team_id}': duplicate weapon_id '{wpn_id}' within same team.")
                elif char_key in chars_by_key:
                    wpn_type = weapons_by_id[wpn_id]["weapon_type"]
                    char_wpn_type = chars_by_key[char_key]["weapon_type"]
                    if wpn_type != char_wpn_type:
                        errors.append(
                            f"Team '{team_id}' slot {slot['slot_index']}: weapon '{wpn_id}' ({wpn_type}) "
                            f"is incompatible with '{char_key}' ({char_wpn_type})."
                        )
                seen_wpns.add(wpn_id)

            slot_artifact_slots: set[str] = set()
            for art_id in slot.get("assigned_artifact_ids", []):
                if art_id not in artifacts_by_id:
                    errors.append(
                        f"Team '{team_id}' slot {slot['slot_index']}: unknown artifact_id '{art_id}'."
                    )
                    continue
                if art_id in seen_arts:
                    errors.append(f"Team '{team_id}': duplicate artifact_id '{art_id}' within same team.")
                seen_arts.add(art_id)

                art_slot = artifacts_by_id[art_id]["slot_key"]
                if art_slot in slot_artifact_slots:
                    errors.append(
                        f"Team '{team_id}' slot {slot['slot_index']}: multiple '{art_slot}' artifacts assigned."
                    )
                slot_artifact_slots.add(art_slot)

        warnings: list[str] = []

        # 1. Duplicate non-stacking 4pc support sets.
        support_set_users: dict[str, list[str]] = defaultdict(list)
        for slot in slots:
            set_counts: Counter[str] = Counter()
            for art_id in slot.get("assigned_artifact_ids", []):
                if art_id in artifacts_by_id:
                    set_counts[artifacts_by_id[art_id]["set_key"]] += 1
            active_4pc = next((s for s, cnt in set_counts.items() if cnt >= 4), None)
            if active_4pc in NON_STACKING_4PC_SETS:
                support_set_users[active_4pc].append(slot["char_key"])
            elif len(slot.get("assigned_artifact_ids", [])) < 4:
                goal_sets = slot.get("artifact_set_goal", [])
                if len(goal_sets) == 1 and goal_sets[0] in NON_STACKING_4PC_SETS:
                    support_set_users[goal_sets[0]].append(slot["char_key"])

        for set_key, users in sorted(support_set_users.items()):
            if len(users) > 1:
                warnings.append(
                    f"Duplicate non-stacking 4pc support set '{set_key}' on {', '.join(users)}."
                )

        # 2. Multiple on_field_dps slots.
        on_field_chars = [s["char_key"] for s in slots if s.get("role") == "on_field_dps"]
        if len(on_field_chars) > 1:
            warnings.append(
                f"Multiple slots tagged 'on_field_dps': {', '.join(on_field_chars)}."
            )

        # 3. ER shortfall when weapon or artifacts are assigned.
        for slot in slots:
            target_er = slot.get("target_er")
            has_gear = bool(slot.get("assigned_weapon_id")) or bool(slot.get("assigned_artifact_ids"))
            if target_er is not None and has_gear:
                est_er = estimate_slot_er(
                    slot,
                    chars_by_key,
                    chars_ref,
                    weapons_by_id,
                    weapons_ref,
                    artifacts_by_id,
                )
                if est_er < float(target_er):
                    warnings.append(
                        f"Slot {slot['slot_index']} ({slot['char_key']}): estimated ER {est_er:.1f}% "
                        f"is below target {float(target_er):.1f}%."
                    )

        compiled_team: dict[str, Any] = {
            "id": team_id,
            "name": team["name"],
            "mode": team["mode"],
            "abyss_pair_id": team.get("abyss_pair_id"),
            "archetype": team["archetype"],
            "resonances": compute_resonances(slots, chars_by_key),
            "slots": slots,
            "rotation": list(team.get("rotation", [])),
            "notes": team.get("notes", ""),
            "warnings": warnings,
        }
        compiled.append(compiled_team)

    # 4. Cross-team conflicts between paired Spiral Abyss halves.
    abyss_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in compiled:
        pair_id = t.get("abyss_pair_id")
        if pair_id:
            abyss_groups[pair_id].append(t)

    for pair_id, group in abyss_groups.items():
        if len(group) < 2:
            continue
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                t1, t2 = group[i], group[j]
                c1 = {s["char_key"] for s in t1["slots"]}
                c2 = {s["char_key"] for s in t2["slots"]}
                w1 = {s["assigned_weapon_id"] for s in t1["slots"] if s.get("assigned_weapon_id")}
                w2 = {s["assigned_weapon_id"] for s in t2["slots"] if s.get("assigned_weapon_id")}
                a1 = {aid for s in t1["slots"] for aid in s.get("assigned_artifact_ids", [])}
                a2 = {aid for s in t2["slots"] for aid in s.get("assigned_artifact_ids", [])}

                shared_c = sorted(c1 & c2)
                shared_w = sorted(w1 & w2)
                shared_a = sorted(a1 & a2)

                if shared_c:
                    msg_1 = f"Abyss pair '{pair_id}' conflict with '{t2['name']}': shared character(s) {', '.join(shared_c)}."
                    msg_2 = f"Abyss pair '{pair_id}' conflict with '{t1['name']}': shared character(s) {', '.join(shared_c)}."
                    t1["warnings"].append(msg_1)
                    t2["warnings"].append(msg_2)
                if shared_w:
                    msg_1 = f"Abyss pair '{pair_id}' conflict with '{t2['name']}': shared weapon(s) {', '.join(shared_w)}."
                    msg_2 = f"Abyss pair '{pair_id}' conflict with '{t1['name']}': shared weapon(s) {', '.join(shared_w)}."
                    t1["warnings"].append(msg_1)
                    t2["warnings"].append(msg_2)
                if shared_a:
                    msg_1 = f"Abyss pair '{pair_id}' conflict with '{t2['name']}': shared artifact(s) {', '.join(shared_a)}."
                    msg_2 = f"Abyss pair '{pair_id}' conflict with '{t1['name']}': shared artifact(s) {', '.join(shared_a)}."
                    t1["warnings"].append(msg_1)
                    t2["warnings"].append(msg_2)

    return compiled


def check_global_integrity(
    characters: list[dict[str, Any]],
    weapons: list[dict[str, Any]],
    artifacts: list[dict[str, Any]],
    errors: list[str],
) -> None:
    """Enforce foreign keys and equip exclusivity across characters, weapons, and artifacts."""
    char_keys = {c["key"] for c in characters}

    wpn_counts: Counter[str] = Counter()
    for w in weapons:
        owner = w["equipped_char_key"]
        if owner is not None:
            if owner not in char_keys:
                errors.append(f"Weapon '{w['id']}' ({w['key']}) equipped on unknown character '{owner}'.")
            wpn_counts[owner] += 1

    for owner, cnt in wpn_counts.items():
        if cnt > 1:
            errors.append(f"Character '{owner}' has {cnt} equipped weapons (max 1 allowed).")

    art_slots_by_char: dict[str, set[str]] = defaultdict(set)
    for a in artifacts:
        owner = a["equipped_char_key"]
        if owner is not None:
            if owner not in char_keys:
                errors.append(f"Artifact '{a['id']}' equipped on unknown character '{owner}'.")
            if a["slot_key"] in art_slots_by_char[owner]:
                errors.append(
                    f"Equip exclusivity violation: character '{owner}' has multiple '{a['slot_key']}' artifacts equipped."
                )
            art_slots_by_char[owner].add(a["slot_key"])


def resolve_local_icon(url: str | None) -> str | None:
    """Resolve an upstream icon URL to a cached ./assets/icons/<file>.png path if present."""
    if not url or not isinstance(url, str):
        return None
    fname = url.split("?")[0].rstrip("/").rsplit("/", 1)[-1]
    if fname and (ICONS_DIR / fname).is_file():
        return f"./assets/icons/{fname}"
    return None


def localize_dataset_icons(*datasets: list[dict[str, Any]]) -> None:
    """Rewrite all compiled icon_url fields to local ./assets/icons/ paths (or None if uncached)."""
    for rows in datasets:
        for row in rows:
            row["icon_url"] = resolve_local_icon(row.get("icon_url"))
            if "specialties" in row and isinstance(row["specialties"], list):
                localized_specs = []
                for sp in row["specialties"]:
                    sp_copy = dict(sp)
                    sp_copy["icon_url"] = resolve_local_icon(sp_copy.get("icon_url"))
                    localized_specs.append(sp_copy)
                row["specialties"] = localized_specs


def validate_against_schema(name: str, data: Any, errors: list[str]) -> None:
    """Validate compiled dataset against its Draft 2020-12 JSON Schema."""
    schema_path = SCHEMAS_DIR / f"{name}.schema.json"
    schema = load_json(schema_path)
    validator = Draft202012Validator(schema)
    for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
        path_str = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"Schema validation error in {name}.json at '{path_str}': {err.message}")


def build_constants(
    chars_ref: dict[str, dict[str, Any]],
    weapons_ref: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Assemble shared domain constants consumed by the static frontend."""
    weapon_er_max: dict[str, float] = {
        key: float(ref["er_value_max"])
        for key, ref in sorted(weapons_ref.items())
        if float(ref.get("er_value_max") or 0) > 0
    }
    weapon_er_max.setdefault("SacrificialFragments", 22.1)

    char_er_ascension_max: dict[str, float] = {
        key: float(ref["ascension_er_max"])
        for key, ref in sorted(chars_ref.items())
        if float(ref.get("ascension_er_max") or 0) > 0
    }

    wish_catalog: list[dict[str, Any]] = []
    for key, ref in sorted(chars_ref.items()):
        if isinstance(ref, dict) and ref.get("name"):
            wish_catalog.append(
                {
                    "key": key,
                    "name": ref["name"],
                    "type": "character",
                    "rarity": int(ref.get("rarity", 5)),
                    "icon_url": resolve_local_icon(ref.get("icon_url")),
                }
            )
    for key, ref in sorted(weapons_ref.items()):
        if isinstance(ref, dict) and ref.get("name") and int(ref.get("rarity", 3)) >= 4:
            wish_catalog.append(
                {
                    "key": key,
                    "name": ref["name"],
                    "type": "weapon",
                    "rarity": int(ref.get("rarity", 4)),
                    "icon_url": resolve_local_icon(ref.get("icon_url")),
                }
            )

    return {
        "NON_STACKING_4PC_SETS": sorted(NON_STACKING_4PC_SETS),
        "ER_2PC_SETS": sorted(ER_2PC_SETS),
        "RESONANCE_LABELS": dict(RESONANCE_LABELS),
        "WEAPON_ER_MAX": weapon_er_max,
        "CHAR_ER_ASCENSION_MAX": char_er_ascension_max,
        "STAT_LABELS": dict(STAT_LABELS),
        "ROLE_LABELS": dict(ROLE_LABELS),
        "WISH_CATALOG": wish_catalog,
    }


def load_and_validate_accounts(errors: list[str]) -> tuple[dict[str, Any] | None, str | None]:
    """Load and validate data/accounts/accounts.json against schema and uniqueness invariants."""
    if not ACCOUNTS_REGISTRY_PATH.exists():
        errors.append(f"Missing account registry at {ACCOUNTS_REGISTRY_PATH}.")
        return None, None

    registry = load_json(ACCOUNTS_REGISTRY_PATH)
    validate_against_schema("accounts", registry, errors)
    if not isinstance(registry, dict):
        return None, None

    accounts = registry.get("accounts")
    if not isinstance(accounts, list) or not accounts:
        return None, None

    seen_slugs: set[str] = set()
    default_slugs: list[str] = []
    for acc in accounts:
        if not isinstance(acc, dict):
            continue
        slug = str(acc.get("slug") or "")
        if slug in seen_slugs:
            errors.append(f"Duplicate account slug '{slug}' in data/accounts/accounts.json.")
        seen_slugs.add(slug)
        if acc.get("default") is True:
            default_slugs.append(slug)

    if len(default_slugs) != 1:
        errors.append(
            f"data/accounts/accounts.json must have exactly 1 account with default=true (found {len(default_slugs)})."
        )
        return registry, None

    default_slug = default_slugs[0]
    if registry.get("default_account") != default_slug:
        errors.append(
            f"data/accounts/accounts.json default_account '{registry.get('default_account')}' "
            f"does not match the default=true account '{default_slug}'."
        )
        return registry, None

    return registry, default_slug


def compute_has_scan(manifest: dict[str, Any]) -> bool:
    """Return True when an account has non-empty scan data."""
    counts = manifest.get("counts") or {}
    return bool(
        int(counts.get("characters", 0)) > 0
        or int(counts.get("weapons", 0)) > 0
        or int(counts.get("artifacts", 0)) > 0
        or int(counts.get("unlocked_recipes", 0)) > 0
        or int(counts.get("materials_owned_types", 0)) > 0
        or bool(manifest.get("materials_scanned"))
        or bool(manifest.get("recipes_scanned_at"))
    )


def compile_account(
    slug: str,
    chars_ref: dict[str, dict[str, Any]],
    weapons_ref: dict[str, dict[str, Any]],
    sets_ref: dict[str, dict[str, Any]],
    foods_ref: dict[str, dict[str, Any]],
    materials_ref: dict[str, dict[str, Any]],
    char_meta: dict[str, dict[str, Any]],
    errors: list[str],
) -> dict[str, Any] | None:
    """Compile and validate all datasets for a single account `<slug>`."""
    acc_errors: list[str] = []
    acc_dir = ACCOUNTS_DIR / slug
    good_path = acc_dir / "raw" / "good-export.json"
    recipes_path = acc_dir / "raw" / "recipes-export.json"
    teams_path = acc_dir / "overrides" / "teams.source.json"
    pity_path = acc_dir / "overrides" / "pity.source.json"

    if not good_path.exists():
        errors.append(f"[account:{slug}] Missing required GOOD export at {good_path}.")
        return None

    raw_export = load_json(good_path)
    if raw_export.get("format") != "GOOD" or int(raw_export.get("version", 0)) < 3:
        acc_errors.append("raw/good-export.json must have format='GOOD' and version >= 3.")

    raw_recipes_export = (
        load_json(recipes_path)
        if recipes_path.exists()
        else {"source": "GenshinScanner", "scanned_at": None, "recipes": []}
    )
    raw_teams = load_json(teams_path) if teams_path.exists() else []
    raw_pity = (
        load_json(pity_path)
        if pity_path.exists()
        else {"banners": {}, "resources": {}, "history": []}
    )

    weapons = compile_weapons(raw_export.get("weapons", []), weapons_ref, acc_errors)
    artifacts = compile_artifacts(raw_export.get("artifacts", []), sets_ref, acc_errors)
    characters = compile_characters(
        raw_export.get("characters", []),
        chars_ref,
        char_meta,
        weapons,
        acc_errors,
    )
    recipes = compile_recipes(raw_recipes_export, foods_ref, acc_errors)
    raw_materials = raw_export.get("materials") or {}
    materials = compile_materials(raw_materials, materials_ref, acc_errors)
    localize_dataset_icons(characters, weapons, artifacts, recipes, materials)

    check_global_integrity(characters, weapons, artifacts, acc_errors)

    chars_by_key = {c["key"]: c for c in characters}
    weapons_by_id = {w["id"]: w for w in weapons}
    artifacts_by_id = {a["id"]: a for a in artifacts}

    teams = compile_teams(
        raw_teams,
        chars_by_key,
        chars_ref,
        weapons_by_id,
        weapons_ref,
        artifacts_by_id,
        acc_errors,
    )
    pity = compile_pity(raw_pity, chars_ref, weapons_ref, acc_errors)

    manifest = {
        "schema_version": SCHEMA_VERSION,
        "account": slug,
        "good_format": raw_export.get("format"),
        "good_version": raw_export.get("version"),
        "good_source": raw_export.get("source"),
        "recipes_scanned_at": raw_recipes_export.get("scanned_at"),
        "materials_scanned": bool(raw_materials),
        "built_at": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "characters": len(characters),
            "weapons": len(weapons),
            "artifacts": len(artifacts),
            "teams": len(teams),
            "recipes": len(recipes),
            "unlocked_recipes": sum(1 for r in recipes if r["unlocked"]),
            "materials": len(materials),
            "materials_owned_types": sum(1 for m in materials if m["count"] > 0),
            "pity_history": len(pity["history"]),
        },
    }

    validate_against_schema("characters", characters, acc_errors)
    validate_against_schema("weapons", weapons, acc_errors)
    validate_against_schema("artifacts", artifacts, acc_errors)
    validate_against_schema("teams", teams, acc_errors)
    validate_against_schema("recipes", recipes, acc_errors)
    validate_against_schema("materials", materials, acc_errors)
    validate_against_schema("pity", pity, acc_errors)
    validate_against_schema("manifest", manifest, acc_errors)

    if acc_errors:
        for err in acc_errors:
            errors.append(f"[account:{slug}] {err}")
        return None

    return {
        "characters": characters,
        "weapons": weapons,
        "artifacts": artifacts,
        "teams": teams,
        "recipes": recipes,
        "materials": materials,
        "pity": pity,
        "manifest": manifest,
    }


def write_account_outputs(target_dir: Path, bundle: dict[str, Any]) -> None:
    """Write all compiled JSON artifacts for an account into `target_dir`."""
    for dataset in ACCOUNT_DATASETS:
        write_json(target_dir / f"{dataset}.json", bundle[dataset])


def build(
    validate_only: bool = False,
    target_accounts: list[str] | None = None,
    build_all: bool = False,
) -> int:
    """Run compilation, integrity verification, schema validation, and optional disk write."""
    errors: list[str] = []

    registry, default_slug = load_and_validate_accounts(errors)
    if errors or registry is None or default_slug is None:
        print("Build validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    registered_accounts: list[dict[str, Any]] = registry["accounts"]
    registered_by_slug = {acc["slug"]: acc for acc in registered_accounts}
    all_slugs = [acc["slug"] for acc in registered_accounts]

    if build_all or not target_accounts:
        selected_slugs = all_slugs
    else:
        selected_slugs = []
        for slug in target_accounts:
            if slug not in registered_by_slug:
                errors.append(
                    f"Unknown account slug '{slug}' (available: {', '.join(all_slugs)})."
                )
            elif slug not in selected_slugs:
                selected_slugs.append(slug)

    if errors:
        print("Build validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    chars_ref = load_json(REF_DIR / "characters.ref.json")
    weapons_ref = load_json(REF_DIR / "weapons.ref.json")
    sets_ref = load_json(REF_DIR / "artifact-sets.ref.json")
    foods_ref_path = REF_DIR / "foods.ref.json"
    foods_ref = load_json(foods_ref_path) if foods_ref_path.exists() else {}
    materials_ref_path = REF_DIR / "materials.ref.json"
    materials_ref = load_json(materials_ref_path) if materials_ref_path.exists() else {}
    weapons_meta_path = REF_DIR / "weapons-meta.json"
    weapons_meta = load_json(weapons_meta_path) if weapons_meta_path.exists() else None
    char_meta = load_json(OVERRIDES_DIR / "character-meta.json")

    compiled_bundles: dict[str, dict[str, Any]] = {}
    for slug in selected_slugs:
        bundle = compile_account(
            slug=slug,
            chars_ref=chars_ref,
            weapons_ref=weapons_ref,
            sets_ref=sets_ref,
            foods_ref=foods_ref,
            materials_ref=materials_ref,
            char_meta=char_meta,
            errors=errors,
        )
        if bundle is not None:
            compiled_bundles[slug] = bundle

    # Ensure manifest metadata is available for every registered account when building docs/data/accounts.json.
    manifests_by_slug: dict[str, dict[str, Any]] = {
        slug: bundle["manifest"] for slug, bundle in compiled_bundles.items()
    }
    for slug in all_slugs:
        if slug in manifests_by_slug:
            continue
        existing_manifest_path = OUT_DIR / slug / "manifest.json"
        if existing_manifest_path.exists():
            existing_manifest = load_json(existing_manifest_path)
            manifest_errors: list[str] = []
            validate_against_schema("manifest", existing_manifest, manifest_errors)
            if not manifest_errors:
                manifests_by_slug[slug] = existing_manifest
                continue
        fallback_bundle = compile_account(
            slug=slug,
            chars_ref=chars_ref,
            weapons_ref=weapons_ref,
            sets_ref=sets_ref,
            foods_ref=foods_ref,
            materials_ref=materials_ref,
            char_meta=char_meta,
            errors=errors,
        )
        if fallback_bundle is not None:
            manifests_by_slug[slug] = fallback_bundle["manifest"]

    public_accounts_list: list[dict[str, Any]] = []
    for acc in registered_accounts:
        slug = acc["slug"]
        acc_manifest = manifests_by_slug.get(slug)
        if acc_manifest is None:
            continue
        uid_public = bool(acc.get("uid_public", False))
        public_accounts_list.append(
            {
                "slug": slug,
                "label": acc["label"],
                "server": acc["server"],
                "uid": acc.get("uid") if uid_public else None,
                "uid_public": uid_public,
                "default": bool(acc["default"]),
                "has_scan": compute_has_scan(acc_manifest),
                "built_at": acc_manifest["built_at"],
                "counts": dict(acc_manifest["counts"]),
            }
        )

    public_accounts_doc: dict[str, Any] = {
        "version": int(registry["version"]),
        "default_account": default_slug,
        "built_at": datetime.now(timezone.utc).isoformat(),
        "accounts": public_accounts_list,
    }
    validate_against_schema("accounts", public_accounts_doc, errors)

    if errors:
        print("Build validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    constants_doc = build_constants(chars_ref, weapons_ref)

    if not validate_only:
        for slug, bundle in compiled_bundles.items():
            write_account_outputs(OUT_DIR / slug, bundle)
        if default_slug in compiled_bundles:
            write_account_outputs(OUT_DIR, compiled_bundles[default_slug])
        write_json(OUT_DIR / "accounts.json", public_accounts_doc)
        write_json(OUT_DIR / "constants.json", constants_doc)
        if weapons_meta is not None:
            write_json(OUT_DIR / "weapons-meta.json", weapons_meta)

    mode_label = "Validation" if validate_only else "Build"
    for slug in selected_slugs:
        bundle = compiled_bundles[slug]
        manifest = bundle["manifest"]
        counts = manifest["counts"]
        teams = bundle["teams"]
        print(
            f"{mode_label} SUCCEEDED [account:{slug}]: {counts['characters']} characters, "
            f"{counts['weapons']} weapons, {counts['artifacts']} artifacts, {counts['teams']} teams, "
            f"{counts['unlocked_recipes']}/{counts['recipes']} unlocked recipes, "
            f"{counts['materials_owned_types']}/{counts['materials']} owned materials."
        )
        for t in teams:
            if t["warnings"]:
                print(f"  Advisory warnings for '{t['name']}':")
                for w in t["warnings"]:
                    print(f"    * {w}")

    return 0


def main() -> int:
    """Parse CLI arguments and run build."""
    parser = argparse.ArgumentParser(
        description="Validate and compile multi-account Genshin roster data into docs/data/."
    )
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Validate inputs and compiled output in memory without writing docs/data/.",
    )
    parser.add_argument(
        "--account",
        action="append",
        default=None,
        metavar="SLUG",
        help="Account slug to build/validate (repeatable; defaults to all accounts).",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Build/validate all registered accounts (default when --account is omitted).",
    )
    args = parser.parse_args()
    requested: list[str] | None = None
    if args.account:
        requested = [s.strip() for item in args.account for s in item.split(",") if s.strip()]
    return build(validate_only=args.validate_only, target_accounts=requested, build_all=args.all)


if __name__ == "__main__":
    raise SystemExit(main())

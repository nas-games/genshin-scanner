#!/usr/bin/env python3
"""Validate and compile raw GOOD v3, reference, and override JSON data into docs/data/."""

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
RAW_EXPORT_PATH = ROOT_DIR / "data" / "raw" / "good-export.json"
REF_DIR = ROOT_DIR / "data" / "ref"
OVERRIDES_DIR = ROOT_DIR / "data" / "overrides"
SCHEMAS_DIR = ROOT_DIR / "schemas"
OUT_DIR = ROOT_DIR / "docs" / "data"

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
    # Sort stably by immutable/priority attributes before collision numbering.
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

        compiled.append(
            {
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
        )

    return compiled


def compute_artifact_cv(
    level: int,
    main_stat_key: str,
    substats: list[dict[str, Any]],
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
        main_cv = 62.2 * (min(max(level, 0), 20) / 20.0)

    total_cv = round(substat_cv + main_cv, 2)
    return substat_cv, total_cv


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

        base_sig = (
            f"art:{set_key}:{a['slotKey']}:{int(a['rarity'])}:"
            f"{a['mainStatKey']}:{substat_sig(norm_subs)}"
        )
        occ = occurrences[base_sig]
        occurrences[base_sig] += 1
        sig = base_sig if occ == 0 else f"{base_sig}:{occ}"
        art_id = f"art_{short_hash(sig)}"

        level = int(a["level"])
        substat_cv, total_cv = compute_artifact_cv(level, a["mainStatKey"], norm_subs)
        location = a.get("location") or None

        compiled.append(
            {
                "id": art_id,
                "set_key": set_key,
                "set_name": ref["name"],
                "slot_key": a["slotKey"],
                "rarity": int(a["rarity"]),
                "level": level,
                "main_stat_key": a["mainStatKey"],
                "locked": bool(a.get("lock", False)),
                "astral_mark": bool(a.get("astralMark", False)),
                "elixir_crafted": bool(a.get("elixirCrafted", False)),
                "equipped_char_key": location,
                "substats": norm_subs,
                "substat_cv": substat_cv,
                "total_cv": total_cv,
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
                "team_meta": team_meta,
            }
        )

    return compiled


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

    if any(set_counts[s] >= 2 for s in ER_2PC_SETS):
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

    for team in raw_teams:
        team_id = team["id"]
        slots = team.get("slots", [])

        seen_chars: set[str] = set()
        seen_wpns: set[str] = set()
        seen_arts: set[str] = set()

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


def validate_against_schema(name: str, data: Any, errors: list[str]) -> None:
    """Validate compiled dataset against its Draft 2020-12 JSON Schema."""
    schema_path = SCHEMAS_DIR / f"{name}.schema.json"
    schema = load_json(schema_path)
    validator = Draft202012Validator(schema)
    for err in sorted(validator.iter_errors(data), key=lambda e: list(e.path)):
        path_str = ".".join(str(p) for p in err.path) or "<root>"
        errors.append(f"Schema validation error in {name}.json at '{path_str}': {err.message}")


def build(validate_only: bool = False) -> int:
    """Run compilation, integrity verification, schema validation, and optional disk write."""
    errors: list[str] = []

    raw_export = load_json(RAW_EXPORT_PATH)
    if raw_export.get("format") != "GOOD" or int(raw_export.get("version", 0)) < 3:
        errors.append("data/raw/good-export.json must have format='GOOD' and version >= 3.")

    chars_ref = load_json(REF_DIR / "characters.ref.json")
    weapons_ref = load_json(REF_DIR / "weapons.ref.json")
    sets_ref = load_json(REF_DIR / "artifact-sets.ref.json")
    char_meta = load_json(OVERRIDES_DIR / "character-meta.json")
    raw_teams = load_json(OVERRIDES_DIR / "teams.source.json")

    weapons = compile_weapons(raw_export.get("weapons", []), weapons_ref, errors)
    artifacts = compile_artifacts(raw_export.get("artifacts", []), sets_ref, errors)
    characters = compile_characters(
        raw_export.get("characters", []),
        chars_ref,
        char_meta,
        weapons,
        errors,
    )

    check_global_integrity(characters, weapons, artifacts, errors)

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
        errors,
    )

    validate_against_schema("characters", characters, errors)
    validate_against_schema("weapons", weapons, errors)
    validate_against_schema("artifacts", artifacts, errors)
    validate_against_schema("teams", teams, errors)

    if errors:
        print("Build validation FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    manifest = {
        "schema_version": SCHEMA_VERSION,
        "good_format": raw_export.get("format"),
        "good_version": raw_export.get("version"),
        "good_source": raw_export.get("source"),
        "built_at": datetime.now(timezone.utc).isoformat(),
        "counts": {
            "characters": len(characters),
            "weapons": len(weapons),
            "artifacts": len(artifacts),
            "teams": len(teams),
        },
    }

    if not validate_only:
        write_json(OUT_DIR / "characters.json", characters)
        write_json(OUT_DIR / "weapons.json", weapons)
        write_json(OUT_DIR / "artifacts.json", artifacts)
        write_json(OUT_DIR / "teams.json", teams)
        write_json(OUT_DIR / "manifest.json", manifest)

    mode_label = "Validation" if validate_only else "Build"
    print(
        f"{mode_label} SUCCEEDED: {len(characters)} characters, {len(weapons)} weapons, "
        f"{len(artifacts)} artifacts, {len(teams)} teams."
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
        description="Validate and compile Genshin roster data into docs/data/."
    )
    parser.add_argument(
        "--validate-only",
        action="store_true",
        help="Validate inputs and compiled output in memory without writing docs/data/.",
    )
    args = parser.parse_args()
    return build(validate_only=args.validate_only)


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Offline regression tests for GenshinScanner wrapper, lookup tables, GOOD data, and DB build."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import sys
import unittest

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import genshin_scanner  # noqa: E402


class TestWrapperToggles(unittest.TestCase):
    """Verify CLI toggle resolution prevents accidental full-bag scans."""

    def setUp(self) -> None:
        self.parser = genshin_scanner.build_parser()

    def test_party_sync_db_defaults_gear_off(self) -> None:
        args = self.parser.parse_args(["scan", "--party", "--sync-db"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["characters"], True)
        self.assertIs(toggles["weapons"], False)
        self.assertIs(toggles["artifacts"], False)
        self.assertIs(toggles["merge_output"], True)

    def test_only_characters_with_gear_enables_gear(self) -> None:
        args = self.parser.parse_args(["scan", "--only-characters", "Varesa", "--with-gear", "--sync-db"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["characters"], True)
        self.assertIs(toggles["weapons"], True)
        self.assertIs(toggles["artifacts"], True)
        self.assertIs(toggles["merge_output"], True)

    def test_only_characters_explicit_weapons_override(self) -> None:
        args = self.parser.parse_args(["scan", "--only-characters", "Varesa", "--weapons", "--sync-db"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["characters"], True)
        self.assertIs(toggles["weapons"], True)
        self.assertIs(toggles["artifacts"], False)

    def test_full_sync_db_enables_all_three(self) -> None:
        args = self.parser.parse_args(["scan", "--sync-db"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["characters"], True)
        self.assertIs(toggles["weapons"], True)
        self.assertIs(toggles["artifacts"], True)
        self.assertIs(toggles["merge_output"], False)

    def test_recipes_sync_db_defaults_good_sections_off(self) -> None:
        args = self.parser.parse_args(["scan", "--recipes", "--sync-db"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["recipes"], True)
        self.assertIs(toggles["characters"], False)
        self.assertIs(toggles["weapons"], False)
        self.assertIs(toggles["artifacts"], False)

    def test_materials_sync_db_defaults_gear_off_and_merges(self) -> None:
        args = self.parser.parse_args(["scan", "--materials", "--dev-items", "--sync-db"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["characters"], False)
        self.assertIs(toggles["weapons"], False)
        self.assertIs(toggles["artifacts"], False)
        self.assertIs(toggles["has_good_scan"], True)
        self.assertIs(toggles["merge_output"], True)


class TestInventoryListsAndGoodData(unittest.TestCase):
    """Verify scanner lookup tables, GOOD v3 export invariants, and build_db validation."""

    def test_inventory_lists_integrity(self) -> None:
        inv_dir = REPO_ROOT / "tools" / "GenshinScanner" / "inventorylists"
        chars = json.loads((inv_dir / "characters.json").read_text(encoding="utf-8"))
        weapons = json.loads((inv_dir / "weapons.json").read_text(encoding="utf-8"))
        artifacts = json.loads((inv_dir / "artifacts.json").read_text(encoding="utf-8"))

        self.assertGreater(len(chars), 100)
        self.assertGreater(len(weapons), 200)
        self.assertGreater(len(artifacts), 50)

        traveler = chars.get("traveler")
        self.assertIsNotNone(traveler)
        self.assertIn("cryo", traveler.get("Element", []))
        self.assertIn("cryo", traveler.get("ConstellationOrder", {}))

        for auto_c3_key in ("sethos", "neuvillette", "arlecchino"):
            if auto_c3_key in chars:
                self.assertEqual(chars[auto_c3_key]["ConstellationOrder"][0], "auto")

    def test_good_export_invariants(self) -> None:
        export_path = REPO_ROOT / "data" / "raw" / "good-export.json"
        data = json.loads(export_path.read_text(encoding="utf-8"))
        self.assertEqual(data.get("format"), "GOOD")
        self.assertEqual(data.get("version"), 3)

        for weapon in data.get("weapons", []):
            self.assertTrue(weapon.get("key"))
            self.assertGreaterEqual(weapon.get("refinement", 0), 1)
            self.assertLessEqual(weapon.get("refinement", 0), 5)

        for art in data.get("artifacts", []):
            self.assertTrue(art.get("setKey"))
            self.assertIn(art.get("slotKey"), {"flower", "plume", "sands", "goblet", "circlet"})
            self.assertTrue(art.get("mainStatKey"))
            for sub in art.get("substats", []):
                self.assertTrue(sub.get("key"))
                self.assertGreater(sub.get("value", 0), 0)

    def test_exe_staleness_check_runs(self) -> None:
        up_to_date, reason = genshin_scanner._is_exe_up_to_date()
        self.assertIsInstance(up_to_date, bool)
        if not up_to_date:
            self.assertTrue(reason)

    def test_build_db_validate_only(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "scripts" / "build_db.py"), "--validate-only"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stdout + "\n" + proc.stderr)

    def test_pity_compilation_and_rates(self) -> None:
        import build_db  # noqa: E402

        self.assertAlmostEqual(build_db.single_pull_five_star_rate("character", 0), 0.006)
        self.assertAlmostEqual(build_db.single_pull_five_star_rate("character", 73), 0.066)
        self.assertEqual(build_db.single_pull_five_star_rate("character", 89), 1.0)
        self.assertAlmostEqual(build_db.single_pull_five_star_rate("weapon", 0), 0.007)
        self.assertAlmostEqual(build_db.single_pull_five_star_rate("weapon", 62), 0.077)
        self.assertEqual(build_db.single_pull_five_star_rate("weapon", 79), 1.0)

        chars_ref = json.loads((REPO_ROOT / "data" / "ref" / "characters.ref.json").read_text(encoding="utf-8"))
        weapons_ref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8"))
        errors: list[str] = []
        compiled = build_db.compile_pity(
            {
                "banners": {
                    "character": {"pity_5": 75, "pity_4": 4, "guaranteed_featured_5": True, "radiance_counter": 2},
                    "weapon": {"pity_5": 12, "pity_4": 1, "fate_points": 1, "fate_target_key": "AmosBow"},
                    "chronicled": {"pity_5": 5, "pity_4": 2, "fate_points": 0},
                    "standard": {"pity_5": 30, "pity_4": 7},
                },
                "resources": {"primogems": 3200, "intertwined_fate": 5, "acquaint_fate": 2, "starglitter": 15},
                "history": [
                    {
                        "id": "wish_test_1",
                        "banner": "character",
                        "item_key": "Varesa",
                        "item_name": "Varesa",
                        "item_type": "character",
                        "rarity": 5,
                        "pity": 77,
                        "outcome": "won_50_50",
                        "date": "2026-12-17",
                    }
                ],
            },
            chars_ref,
            weapons_ref,
            errors,
        )
        build_db.validate_against_schema("pity", compiled, errors)
        self.assertEqual(errors, [])
        self.assertEqual(compiled["summary"]["total_intertwined_pulls"], 25)
        self.assertEqual(compiled["summary"]["total_starglitter_pulls"], 3)
        self.assertEqual(compiled["summary"]["fifty_fifty_win_rate"], 100.0)
        self.assertEqual(compiled["banners"]["character"]["next_5_status"], "Guaranteed Featured")
        self.assertEqual(compiled["banners"]["weapon"]["next_5_status"], "Fate Point Guaranteed")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run offline GenshinScanner regression tests.")
    parser.add_argument("--include-exe", action="store_true", help="Also invoke GenshinScanner.exe --self-test (may trigger UAC)")
    args, remaining = parser.parse_known_args()

    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if not result.wasSuccessful():
        return 1

    if args.include_exe:
        code, payload = genshin_scanner._run_scanner_cli(["--self-test"])
        print(json.dumps(payload, indent=2))
        return code
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

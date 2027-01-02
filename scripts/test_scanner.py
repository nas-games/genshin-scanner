#!/usr/bin/env python3
"""Offline regression tests for GenshinScanner wrapper, lookup tables, GOOD data, and multi-account DB build."""

from __future__ import annotations

import argparse
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build_db  # noqa: E402
import equip_diff  # noqa: E402
import genshin_scanner  # noqa: E402
import pity_add  # noqa: E402
import relink_teams  # noqa: E402
import roster_diff  # noqa: E402
import sync_icons  # noqa: E402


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

    def test_single_section_sync_db_does_not_pull_other_sections(self) -> None:
        for flag, expected_true in (
            ("--weapons", "weapons"),
            ("--artifacts", "artifacts"),
            ("--characters", "characters"),
        ):
            args = self.parser.parse_args(["scan", flag, "--sync-db"])
            toggles = genshin_scanner.resolve_scan_toggles(args)
            for key in ("weapons", "artifacts", "characters"):
                self.assertIs(toggles[key], key == expected_true, msg=f"{flag} -> {key}")
            self.assertIs(toggles["merge_output"], True)

    def test_partial_scan_without_sync_db_still_merges(self) -> None:
        args = self.parser.parse_args(["scan", "--materials", "--out-file", "good.json"])
        toggles = genshin_scanner.resolve_scan_toggles(args)
        self.assertIs(toggles["characters"], False)
        self.assertIs(toggles["weapons"], False)
        self.assertIs(toggles["artifacts"], False)
        self.assertIs(toggles["merge_output"], True)

    def test_preserve_unscanned_sections_and_zero_char_backup(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "good.json"
            prev_obj = {
                "format": "GOOD",
                "version": 3,
                "characters": [],
                "weapons": [{"key": "FavoniusSword", "level": 90, "ascension": 6, "refinement": 5, "location": ""}],
                "artifacts": [],
                "materials": {"Mora": 12345},
            }
            p.write_text(json.dumps(prev_obj), encoding="utf-8")
            parsed, raw = genshin_scanner._backup_good_file(p)
            self.assertIsNotNone(parsed)
            self.assertIsNotNone(raw)

            cand = {"format": "GOOD", "version": 3, "characters": [{"key": "Diluc"}], "weapons": [], "artifacts": []}
            preserved = genshin_scanner.preserve_unscanned_sections(
                parsed,
                cand,
                scanned_materials=False,
                scanned_characters=True,
                scanned_weapons=False,
                scanned_artifacts=True,
            )
            self.assertEqual(preserved, {"materials": 1, "weapons": 1})
            self.assertEqual(cand["materials"], {"Mora": 12345})
            self.assertEqual(len(cand["weapons"]), 1)


class TestInventoryListsAndGoodData(unittest.TestCase):
    """Verify scanner lookup tables, per-account GOOD v3 exports, and build_db validation."""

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
        for slug, expect_non_empty in (("main", True), ("alt", False)):
            export_path = REPO_ROOT / "data" / "accounts" / slug / "raw" / "good-export.json"
            self.assertTrue(export_path.exists(), msg=f"Missing GOOD export for account '{slug}': {export_path}")
            data = json.loads(export_path.read_text(encoding="utf-8"))
            self.assertEqual(data.get("format"), "GOOD")
            self.assertEqual(data.get("version"), 3)

            if expect_non_empty:
                self.assertGreater(len(data.get("characters", [])), 0)
                self.assertGreater(len(data.get("weapons", [])), 0)
                self.assertGreater(len(data.get("artifacts", [])), 0)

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


class TestMultiAccountRegistryAndSchemas(unittest.TestCase):
    """Verify multi-account registry, public-safe outputs, schemas, and CLI account flags."""

    def test_accounts_registry_and_public_output_schemas(self) -> None:
        reg_path = REPO_ROOT / "data" / "accounts" / "accounts.json"
        pub_path = REPO_ROOT / "docs" / "data" / "accounts.json"
        self.assertTrue(reg_path.exists())
        self.assertTrue(pub_path.exists())

        registry = json.loads(reg_path.read_text(encoding="utf-8"))
        public_doc = json.loads(pub_path.read_text(encoding="utf-8"))

        errors: list[str] = []
        build_db.validate_against_schema("accounts", registry, errors)
        build_db.validate_against_schema("accounts", public_doc, errors)
        self.assertEqual(errors, [])

        reg_accounts = registry["accounts"]
        defaults = [a for a in reg_accounts if a.get("default") is True]
        self.assertEqual(len(defaults), 1)
        self.assertEqual(defaults[0]["slug"], registry["default_account"])

        forbidden_private_keys = {
            "traveler_name",
            "wanderer_name",
            "uid_hash",
            "email",
            "password",
            "phone",
            "hoyoverse_id",
            "username",
        }
        pub_by_slug = {a["slug"]: a for a in public_doc["accounts"]}
        self.assertEqual(set(pub_by_slug.keys()), {a["slug"] for a in reg_accounts})

        for slug, pub_acc in pub_by_slug.items():
            self.assertEqual(set(pub_acc.keys()) & forbidden_private_keys, set())
            self.assertIsInstance(pub_acc["has_scan"], bool)
            if not pub_acc["uid_public"]:
                self.assertIsNone(pub_acc["uid"])

        self.assertIs(pub_by_slug["main"]["has_scan"], True)
        alt_counts = pub_by_slug["alt"]["counts"]
        expected_alt_has_scan = (
            alt_counts["characters"] > 0
            or alt_counts["weapons"] > 0
            or alt_counts["artifacts"] > 0
            or alt_counts["unlocked_recipes"] > 0
            or alt_counts["materials_owned_types"] > 0
        )
        self.assertIs(pub_by_slug["alt"]["has_scan"], expected_alt_has_scan)

    def test_per_account_manifests_and_root_mirror_schemas(self) -> None:
        registry = json.loads((REPO_ROOT / "data" / "accounts" / "accounts.json").read_text(encoding="utf-8"))
        default_slug = registry["default_account"]
        out_dir = REPO_ROOT / "docs" / "data"

        constants_doc = json.loads((out_dir / "constants.json").read_text(encoding="utf-8"))
        for req_key in (
            "NON_STACKING_4PC_SETS",
            "ER_2PC_SETS",
            "RESONANCE_LABELS",
            "WEAPON_ER_MAX",
            "CHAR_ER_ASCENSION_MAX",
            "STAT_LABELS",
            "ROLE_LABELS",
        ):
            self.assertIn(req_key, constants_doc)

        errors: list[str] = []
        for acc in registry["accounts"]:
            slug = acc["slug"]
            acc_out = out_dir / slug
            manifest_path = acc_out / "manifest.json"
            self.assertTrue(manifest_path.exists(), msg=f"Missing manifest for '{slug}'")
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["account"], slug)
            build_db.validate_against_schema("manifest", manifest, errors)

            for dataset in ("characters", "weapons", "artifacts", "teams", "recipes", "materials", "pity"):
                ds_path = acc_out / f"{dataset}.json"
                self.assertTrue(ds_path.exists(), msg=f"Missing {dataset}.json for '{slug}'")
                ds_payload = json.loads(ds_path.read_text(encoding="utf-8"))
                build_db.validate_against_schema(dataset, ds_payload, errors)

        root_manifest = json.loads((out_dir / "manifest.json").read_text(encoding="utf-8"))
        default_manifest = json.loads((out_dir / default_slug / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(root_manifest["account"], default_slug)
        self.assertEqual(root_manifest["counts"], default_manifest["counts"])
        self.assertEqual(errors, [])

    def test_per_account_cli_flags_and_error_prefix(self) -> None:
        for cli_args, expected_token in (
            (["--validate-only", "--account", "alt"], "[account:alt]"),
            (["--validate-only", "--account", "main"], "[account:main]"),
            (["--validate-only", "--all"], "[account:alt]"),
        ):
            proc = subprocess.run(
                [sys.executable, str(REPO_ROOT / "scripts" / "build_db.py"), *cli_args],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
            )
            self.assertEqual(proc.returncode, 0, msg=proc.stdout + "\n" + proc.stderr)
            self.assertIn(expected_token, proc.stdout)

        bad_proc = subprocess.run(
            [sys.executable, str(REPO_ROOT / "scripts" / "build_db.py"), "--validate-only", "--account", "unknown_acct"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(bad_proc.returncode, 0)
        self.assertIn("Unknown account slug 'unknown_acct'", bad_proc.stderr)

        chars_ref = json.loads((REPO_ROOT / "data" / "ref" / "characters.ref.json").read_text(encoding="utf-8"))
        weapons_ref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8"))
        sets_ref = json.loads((REPO_ROOT / "data" / "ref" / "artifact-sets.ref.json").read_text(encoding="utf-8"))
        foods_ref = json.loads((REPO_ROOT / "data" / "ref" / "foods.ref.json").read_text(encoding="utf-8"))
        materials_ref = json.loads((REPO_ROOT / "data" / "ref" / "materials.ref.json").read_text(encoding="utf-8"))
        char_meta = json.loads((REPO_ROOT / "data" / "overrides" / "character-meta.json").read_text(encoding="utf-8"))

        with tempfile.TemporaryDirectory() as tmp:
            tmp_accounts = Path(tmp)
            # acct_a: valid empty GOOD v3 export
            acct_a_raw = tmp_accounts / "acct_a" / "raw"
            acct_a_raw.mkdir(parents=True)
            (acct_a_raw / "good-export.json").write_text(
                json.dumps(
                    {
                        "format": "GOOD",
                        "version": 3,
                        "source": "GenshinScanner",
                        "characters": [],
                        "weapons": [],
                        "artifacts": [],
                        "materials": {},
                    }
                ),
                encoding="utf-8",
            )
            # acct_b: invalid character key -> must fail with [account:acct_b] prefix
            acct_b_raw = tmp_accounts / "acct_b" / "raw"
            acct_b_raw.mkdir(parents=True)
            (acct_b_raw / "good-export.json").write_text(
                json.dumps(
                    {
                        "format": "GOOD",
                        "version": 3,
                        "source": "GenshinScanner",
                        "characters": [
                            {
                                "key": "NotARealCharacterKey",
                                "level": 90,
                                "constellation": 0,
                                "ascension": 6,
                                "talent": {"auto": 8, "skill": 8, "burst": 8},
                            }
                        ],
                        "weapons": [],
                        "artifacts": [],
                        "materials": {},
                    }
                ),
                encoding="utf-8",
            )

            with mock.patch.object(build_db, "ACCOUNTS_DIR", tmp_accounts):
                ok_errors: list[str] = []
                bundle_a = build_db.compile_account(
                    slug="acct_a",
                    chars_ref=chars_ref,
                    weapons_ref=weapons_ref,
                    sets_ref=sets_ref,
                    foods_ref=foods_ref,
                    materials_ref=materials_ref,
                    char_meta=char_meta,
                    errors=ok_errors,
                )
                self.assertEqual(ok_errors, [])
                self.assertIsNotNone(bundle_a)
                self.assertEqual(bundle_a["manifest"]["counts"]["characters"], 0)
                self.assertFalse(build_db.compute_has_scan(bundle_a["manifest"]))

                bad_errors: list[str] = []
                bundle_b = build_db.compile_account(
                    slug="acct_b",
                    chars_ref=chars_ref,
                    weapons_ref=weapons_ref,
                    sets_ref=sets_ref,
                    foods_ref=foods_ref,
                    materials_ref=materials_ref,
                    char_meta=char_meta,
                    errors=bad_errors,
                )
                self.assertIsNone(bundle_b)
                self.assertTrue(any(err.startswith("[account:acct_b]") for err in bad_errors), msg=str(bad_errors))


class TestCrossAccountIsolationAndMetrics(unittest.TestCase):
    """Verify cross-account reference isolation, artifact CV math, and storage scoping rules."""

    def test_cross_account_isolation_in_teams_and_integrity(self) -> None:
        chars_ref = json.loads((REPO_ROOT / "data" / "ref" / "characters.ref.json").read_text(encoding="utf-8"))
        weapons_ref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8"))
        sets_ref = json.loads((REPO_ROOT / "data" / "ref" / "artifact-sets.ref.json").read_text(encoding="utf-8"))
        char_meta = json.loads((REPO_ROOT / "data" / "overrides" / "character-meta.json").read_text(encoding="utf-8"))

        # Account A: owns Varesa + LostPrayerToTheSacredWinds + LongNightsOath flower
        err_a: list[str] = []
        wpns_a = build_db.compile_weapons(
            [
                {
                    "key": "LostPrayerToTheSacredWinds",
                    "level": 90,
                    "ascension": 6,
                    "refinement": 1,
                    "location": "Varesa",
                    "lock": True,
                }
            ],
            weapons_ref,
            err_a,
        )
        arts_a = build_db.compile_artifacts(
            [
                {
                    "setKey": "LongNightsOath",
                    "slotKey": "flower",
                    "level": 20,
                    "rarity": 5,
                    "mainStatKey": "hp",
                    "location": "Varesa",
                    "lock": True,
                    "substats": [
                        {"key": "critRate_", "value": 10.5},
                        {"key": "critDMG_", "value": 21.0},
                    ],
                }
            ],
            sets_ref,
            err_a,
        )
        chars_a = build_db.compile_characters(
            [
                {
                    "key": "Varesa",
                    "level": 90,
                    "constellation": 0,
                    "ascension": 6,
                    "talent": {"auto": 9, "skill": 9, "burst": 9},
                }
            ],
            chars_ref,
            char_meta,
            wpns_a,
            err_a,
        )
        build_db.check_global_integrity(chars_a, wpns_a, arts_a, err_a)
        self.assertEqual(err_a, [])

        # Account B: owns Mavuika + WolfsGravestone + ObsidianCodex flower
        err_b: list[str] = []
        wpns_b = build_db.compile_weapons(
            [
                {
                    "key": "WolfsGravestone",
                    "level": 90,
                    "ascension": 6,
                    "refinement": 1,
                    "location": "Mavuika",
                    "lock": True,
                }
            ],
            weapons_ref,
            err_b,
        )
        arts_b = build_db.compile_artifacts(
            [
                {
                    "setKey": "ObsidianCodex",
                    "slotKey": "flower",
                    "level": 20,
                    "rarity": 5,
                    "mainStatKey": "hp",
                    "location": "Mavuika",
                    "lock": True,
                    "substats": [
                        {"key": "critRate_", "value": 7.0},
                        {"key": "critDMG_", "value": 14.0},
                    ],
                }
            ],
            sets_ref,
            err_b,
        )
        chars_b = build_db.compile_characters(
            [
                {
                    "key": "Mavuika",
                    "level": 90,
                    "constellation": 0,
                    "ascension": 6,
                    "talent": {"auto": 6, "skill": 10, "burst": 10},
                }
            ],
            chars_ref,
            char_meta,
            wpns_b,
            err_b,
        )
        build_db.check_global_integrity(chars_b, wpns_b, arts_b, err_b)
        self.assertEqual(err_b, [])

        # 1. Equipping an item in Account B onto Account A's character must fail integrity in Account B.
        leaked_wpns_b = [dict(wpns_b[0], equipped_char_key="Varesa")]
        leak_errors: list[str] = []
        build_db.check_global_integrity(chars_b, leaked_wpns_b, arts_b, leak_errors)
        self.assertTrue(any("unknown character 'Varesa'" in e for e in leak_errors), msg=str(leak_errors))

        # 2. Referencing Account A's character, weapon ID, or artifact ID inside Account B's team must fail.
        team_errors: list[str] = []
        build_db.compile_teams(
            raw_teams=[
                {
                    "id": "team_cross_leak",
                    "name": "Cross Leak Test",
                    "mode": "abyss",
                    "archetype": "Plunge Carry",
                    "slots": [
                        {
                            "slot_index": 0,
                            "char_key": "Varesa",
                            "role": "on_field_dps",
                            "assigned_weapon_id": wpns_a[0]["id"],
                            "assigned_artifact_ids": [arts_a[0]["id"]],
                        }
                    ],
                }
            ],
            chars_by_key={c["key"]: c for c in chars_b},
            chars_ref=chars_ref,
            weapons_by_id={w["id"]: w for w in wpns_b},
            weapons_ref=weapons_ref,
            artifacts_by_id={a["id"]: a for a in arts_b},
            errors=team_errors,
        )
        self.assertTrue(any("unknown char_key 'Varesa'" in e for e in team_errors), msg=str(team_errors))
        self.assertTrue(any(f"unknown weapon_id '{wpns_a[0]['id']}'" in e for e in team_errors), msg=str(team_errors))
        self.assertTrue(any(f"unknown artifact_id '{arts_a[0]['id']}'" in e for e in team_errors), msg=str(team_errors))

    def test_compute_artifact_cv_rarity_and_unactivated(self) -> None:
        # Unactivated 4th substat must be ignored in both substat_cv and total_cv
        subs = [
            {"key": "critRate_", "value": 10.0, "unactivated": False},
            {"key": "critDMG_", "value": 20.0, "unactivated": False},
            {"key": "critDMG_", "value": 7.8, "unactivated": True},
        ]
        sub_cv, tot_cv = build_db.compute_artifact_cv(level=20, main_stat_key="atk_", substats=subs, rarity=5)
        self.assertEqual(sub_cv, 40.0)
        self.assertEqual(tot_cv, 40.0)

        # 5-star Crit circlet scaling (62.2 max at Lv.20)
        _, tot_5_20 = build_db.compute_artifact_cv(level=20, main_stat_key="critRate_", substats=subs, rarity=5)
        _, tot_5_10 = build_db.compute_artifact_cv(level=10, main_stat_key="critRate_", substats=subs, rarity=5)
        _, tot_5_0 = build_db.compute_artifact_cv(level=0, main_stat_key="critDMG_", substats=subs, rarity=5)
        self.assertEqual(tot_5_20, 102.2)
        self.assertEqual(tot_5_10, 71.1)
        self.assertEqual(tot_5_0, 40.0)

        # 4-star Crit circlet scaling (46.4 max at Lv.16)
        _, tot_4_16 = build_db.compute_artifact_cv(level=16, main_stat_key="critDMG_", substats=[], rarity=4)
        _, tot_4_8 = build_db.compute_artifact_cv(level=8, main_stat_key="critRate_", substats=[], rarity=4)
        self.assertEqual(tot_4_16, 46.4)
        self.assertEqual(tot_4_8, 23.2)

        # 3-star Crit circlet scaling (30.8 max at Lv.12)
        _, tot_3_12 = build_db.compute_artifact_cv(level=12, main_stat_key="critRate_", substats=[], rarity=3)
        _, tot_3_6 = build_db.compute_artifact_cv(level=6, main_stat_key="critDMG_", substats=[], rarity=3)
        self.assertEqual(tot_3_12, 30.8)
        self.assertEqual(tot_3_6, 15.4)

    def test_localstorage_account_scoping_migration_spec(self) -> None:
        base_keys = ("genshin_roster_teams_draft_v1", "genshin_pity_draft_v1")

        def scoped_key(base_key: str, slug: str) -> str:
            return f"{base_key}:{slug}"

        def migrate_legacy_storage(storage: dict[str, str], default_slug: str = "main") -> None:
            for base_key in base_keys:
                if base_key in storage:
                    target_key = scoped_key(base_key, default_slug)
                    if target_key not in storage:
                        storage[target_key] = storage[base_key]
                    del storage[base_key]

        store = {
            "genshin_roster_teams_draft_v1": '[{"id":"t1"}]',
            "genshin_pity_draft_v1": '{"banners":{}}',
            "teyvat_archive_theme_v1": "dark",
        }
        migrate_legacy_storage(store)

        self.assertNotIn("genshin_roster_teams_draft_v1", store)
        self.assertNotIn("genshin_pity_draft_v1", store)
        self.assertEqual(store["genshin_roster_teams_draft_v1:main"], '[{"id":"t1"}]')
        self.assertEqual(store["genshin_pity_draft_v1:main"], '{"banners":{}}')
        self.assertNotIn("genshin_roster_teams_draft_v1:alt", store)
        self.assertEqual(store["teyvat_archive_theme_v1"], "dark")


class TestScannerMultiAccountAndSyncIcons(unittest.TestCase):
    """Verify multi-account scanner CLI routing, .env filtering, guard, and sync_icons."""

    def test_parse_env_file_filters_sensitive_credentials(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            env_path = Path(tmp) / ".env.local"
            env_path.write_text(
                "\n".join(
                    [
                        "# Sample fixture only",
                        "GENSHIN_DEFAULT_ACCOUNT=alt",
                        "ACCOUNT_ALT_GENSHIN_SERVER=Asia",
                        'ACCOUNT_ALT_GENSHIN_NICKNAME="TravelerTwo"',
                        "ACCOUNT_ALT_GENSHIN_UID=800000002",
                        "ACCOUNT_ALT_HOYOVERSE_EMAIL=user@example.com",
                        "ACCOUNT_ALT_HOYOVERSE_PASSWORD=example-secret",
                        "ACCOUNT_ALT_HOYOVERSE_MOBILE=+15550100",
                        "ACCOUNT_ALT_HOYOVERSE_ACCOUNT_ID=999999",
                        "ACCOUNT_ALT_HOYOVERSE_USERNAME=exampleuser",
                        "ACCOUNT_ALT_HOYOVERSE_TWITTER=exampletw",
                        "ACCOUNT_ALT_HOYOVERSE_FACEBOOK=examplefb",
                    ]
                ),
                encoding="utf-8",
            )
            parsed = genshin_scanner._parse_env_file(env_path)
        self.assertEqual(parsed.get("GENSHIN_DEFAULT_ACCOUNT"), "alt")
        self.assertEqual(parsed.get("ACCOUNT_ALT_GENSHIN_SERVER"), "Asia")
        self.assertEqual(parsed.get("ACCOUNT_ALT_GENSHIN_NICKNAME"), "TravelerTwo")
        self.assertEqual(parsed.get("ACCOUNT_ALT_GENSHIN_UID"), "800000002")
        for key in parsed:
            self.assertNotIn("EMAIL", key)
            self.assertNotIn("PASSWORD", key)
            self.assertNotIn("MOBILE", key)
            self.assertNotIn("ACCOUNT_ID", key)
            self.assertNotIn("USERNAME", key)
            self.assertNotIn("TWITTER", key)
            self.assertNotIn("FACEBOOK", key)

    def test_resolve_account_precedence_and_paths(self) -> None:
        parser = genshin_scanner.build_parser()
        reg = {
            "version": 1,
            "default_account": "main",
            "accounts": [
                {"slug": "main", "label": "Main", "default": True},
                {"slug": "alt", "label": "Alt", "default": False},
            ],
        }
        # 1. Explicit subcommand --account wins over .env.local and registry default
        args = parser.parse_args(["scan", "--account", "main"])
        slug, _, _, _ = genshin_scanner.resolve_account(
            args,
            env_vars={"GENSHIN_DEFAULT_ACCOUNT": "alt"},
            registry=reg,
        )
        self.assertEqual(slug, "main")

        # 2. .env.local GENSHIN_DEFAULT_ACCOUNT wins over registry default
        args_none = parser.parse_args(["check"])
        slug2, _, _, _ = genshin_scanner.resolve_account(
            args_none,
            env_vars={"GENSHIN_DEFAULT_ACCOUNT": "alt"},
            registry=reg,
        )
        self.assertEqual(slug2, "alt")

        # 3. Path mapping points inside data/accounts/<slug> and docs/data/<slug>
        paths = genshin_scanner.resolve_account_paths("alt")
        self.assertTrue(str(paths["good_export_path"]).endswith(str(Path("data") / "accounts" / "alt" / "raw" / "good-export.json")))
        self.assertTrue(str(paths["recipes_export_path"]).endswith(str(Path("data") / "accounts" / "alt" / "raw" / "recipes-export.json")))
        self.assertTrue(str(paths["teams_source_path"]).endswith(str(Path("data") / "accounts" / "alt" / "overrides" / "teams.source.json")))
        self.assertTrue(str(paths["pity_source_path"]).endswith(str(Path("data") / "accounts" / "alt" / "overrides" / "pity.source.json")))
        self.assertTrue(str(paths["docs_data_dir"]).endswith(str(Path("docs") / "data" / "alt")))

    def test_accounts_cli_lifecycle_in_temp_dir(self) -> None:
        parser = genshin_scanner.build_parser()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            acc_dir = root / "data" / "accounts"
            reg_path = acc_dir / "accounts.json"
            reg_path.parent.mkdir(parents=True, exist_ok=True)
            reg_path.write_text(
                json.dumps(
                    {
                        "version": 1,
                        "default_account": "main",
                        "accounts": [
                            {"slug": "main", "label": "Main", "server": "Asia", "default": True}
                        ],
                    }
                ),
                encoding="utf-8",
            )
            with (
                mock.patch.object(genshin_scanner, "REPO_ROOT", root),
                mock.patch.object(genshin_scanner, "ACCOUNTS_DIR", acc_dir),
                mock.patch.object(genshin_scanner, "ACCOUNTS_REGISTRY_PATH", reg_path),
                mock.patch.object(genshin_scanner, "ENV_LOCAL_PATH", root / ".env.local"),
                mock.patch("sys.stdout", new_callable=io.StringIO),
            ):
                rc_add = genshin_scanner.cmd_accounts_add(
                    parser.parse_args(["accounts", "add", "alt2", "--label", "Alt Two", "--server", "Europe"])
                )
                self.assertEqual(rc_add, 0)
                self.assertTrue((acc_dir / "alt2" / "raw" / "good-export.json").exists())
                self.assertTrue((acc_dir / "alt2" / "raw" / "recipes-export.json").exists())
                self.assertTrue((acc_dir / "alt2" / "overrides" / "teams.source.json").exists())
                self.assertTrue((acc_dir / "alt2" / "overrides" / "pity.source.json").exists())

                rc_list = genshin_scanner.cmd_accounts_list(parser.parse_args(["accounts", "list"]))
                self.assertEqual(rc_list, 0)

                rc_def = genshin_scanner.cmd_accounts_set_default(parser.parse_args(["accounts", "set-default", "alt2"]))
                self.assertEqual(rc_def, 0)
                reg_after_def = json.loads(reg_path.read_text(encoding="utf-8"))
                self.assertEqual(reg_after_def["default_account"], "alt2")

                # Cannot remove current default account
                rc_rm_def = genshin_scanner.cmd_accounts_remove(parser.parse_args(["accounts", "remove", "alt2"]))
                self.assertEqual(rc_rm_def, 1)

                # Switch default back and remove + purge alt2
                self.assertEqual(
                    genshin_scanner.cmd_accounts_set_default(parser.parse_args(["accounts", "set-default", "main"])),
                    0,
                )
                rc_rm = genshin_scanner.cmd_accounts_remove(
                    parser.parse_args(["accounts", "remove", "alt2", "--purge"])
                )
                self.assertEqual(rc_rm, 0)
                self.assertFalse((acc_dir / "alt2").exists())

    def test_detect_account_contamination_guard(self) -> None:
        prev = {
            "characters": [{"key": k} for k in ["Amber", "Kaeya", "Lisa", "Varesa", "Mavuika", "Xilonen", "Iansan"]]
        }
        same_acc = {
            "characters": [{"key": k} for k in ["Amber", "Kaeya", "Lisa", "Varesa", "Mavuika", "Xilonen", "Furina"]]
        }
        diff_acc = {
            "characters": [{"key": k} for k in ["Jean", "Diluc", "Venti", "Klee", "Mona", "Qiqi", "TravelerPyro"]]
        }
        blocked_same, _ = genshin_scanner.detect_account_contamination(prev, same_acc, force=False)
        self.assertFalse(blocked_same)

        blocked_diff, reason = genshin_scanner.detect_account_contamination(prev, diff_acc, force=False)
        self.assertTrue(blocked_diff)
        self.assertIn("--force-account", reason or "")

        forced_diff, _ = genshin_scanner.detect_account_contamination(prev, diff_acc, force=True)
        self.assertFalse(forced_diff)

    def test_sync_icons_multi_account_and_anastasya_asset(self) -> None:
        targets = sync_icons.collect_target_urls(include_all_ref=False, account="main")
        self.assertGreater(len(targets), 100)
        anastasya_icon = REPO_ROOT / "docs" / "assets" / "icons" / "UI_AvatarIcon_Anastasya.png"
        self.assertTrue(anastasya_icon.exists(), msg="Missing custom Anastasya icon asset")
        targets_all = sync_icons.collect_target_urls(include_all_ref=False, account=None)
        self.assertGreaterEqual(len(targets_all), len(targets))

    def test_sync_icons_hardening_and_error_handling(self) -> None:
        import tempfile
        from unittest import mock

        self.assertIsNone(sync_icons.extract_filename(".png"))
        self.assertIsNone(sync_icons.extract_filename("https://example.com/.png"))
        self.assertEqual(sync_icons.extract_filename("https://example.com/UI_Test.PNG?v=1"), "UI_Test.PNG")

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            bad_manifest = tmp_path / "accounts.json"
            bad_manifest.write_text("{corrupt json", encoding="utf-8")
            with mock.patch.object(sync_icons, "ACCOUNTS_MANIFEST_PATH", bad_manifest):
                with self.assertRaises(json.JSONDecodeError):
                    sync_icons.discover_target_data_dirs()

            ref_dir = tmp_path / "ref"
            ref_dir.mkdir()
            (ref_dir / "characters.ref.json").write_text(
                json.dumps(
                    {
                        "BadEntry": "not-a-dict",
                        "GoodEntry": {
                            "icon_url": "https://enka.network/ui/UI_AvatarIcon_Good.png",
                            "specialties": ["bad-specialty", {"icon_url": "https://enka.network/ui/UI_ItemIcon_Spec.png"}],
                        },
                    }
                ),
                encoding="utf-8",
            )
            with mock.patch.object(sync_icons, "REF_DIR", ref_dir):
                targets = sync_icons.collect_target_urls(include_all_ref=True)
                self.assertIn("UI_AvatarIcon_Good.png", targets)
                self.assertIn("UI_ItemIcon_Spec.png", targets)

    def test_live_map_is_allowed_origin_ipv6(self) -> None:
        from live_map.http_api import _is_allowed_origin  # noqa: E402

        self.assertTrue(_is_allowed_origin("http://[::1]:8000"))
        self.assertFalse(_is_allowed_origin("http://[::1]:8000.evil.com"))

    def test_rescan_id_stability_and_duplicate_swap(self) -> None:
        wref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8"))
        aref = json.loads((REPO_ROOT / "data" / "ref" / "artifact-sets.ref.json").read_text(encoding="utf-8"))

        # Single copy weapon ID survives leveling; 2 copies swap occ when lower-leveled copy overtakes higher-leveled one.
        errs: list[str] = []
        w_before = build_db.compile_weapons(
            [
                {"key": "FavoniusSword", "level": 90, "ascension": 6, "refinement": 5, "location": "Bennett"},
                {"key": "FavoniusSword", "level": 70, "ascension": 4, "refinement": 5, "location": "Xilonen"},
            ],
            wref,
            errs,
        )
        w_after = build_db.compile_weapons(
            [
                {"key": "FavoniusSword", "level": 80, "ascension": 5, "refinement": 5, "location": "Bennett"},
                {"key": "FavoniusSword", "level": 90, "ascension": 6, "refinement": 5, "location": "Xilonen"},
            ],
            wref,
            errs,
        )
        self.assertEqual(errs, [])
        bennett_before = next(w["id"] for w in w_before if w["equipped_char_key"] == "Bennett")
        bennett_after = next(w["id"] for w in w_after if w["equipped_char_key"] == "Bennett")
        self.assertNotEqual(bennett_before, bennett_after)

        # Artifact ID stays identical on equip move, changes when substat upgrades.
        art_base = {
            "setKey": "NoblesseOblige",
            "slotKey": "flower",
            "rarity": 5,
            "mainStatKey": "hp",
            "level": 4,
            "substats": [{"key": "critRate_", "value": 3.5, "unactivated": False}],
            "location": "",
        }
        art_moved = {**art_base, "location": "Bennett"}
        art_upgraded = {
            **art_base,
            "level": 8,
            "substats": [{"key": "critRate_", "value": 7.0, "unactivated": False}],
        }
        id_base = build_db.compile_artifacts([art_base], aref, errs)[0]["id"]
        id_moved = build_db.compile_artifacts([art_moved], aref, errs)[0]["id"]
        id_up = build_db.compile_artifacts([art_upgraded], aref, errs)[0]["id"]
        self.assertEqual(id_base, id_moved)
        self.assertNotEqual(id_base, id_up)

    def test_compile_teams_2pc_er_and_duplicate_id_check(self) -> None:
        chars_ref = json.loads((REPO_ROOT / "data" / "ref" / "characters.ref.json").read_text(encoding="utf-8"))
        wref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8"))
        chars_by_key = {
            "Bennett": {"key": "Bennett", "name": "Bennett", "element": "Pyro", "weapon_type": "Sword", "ascension": 6},
            "Fischl": {"key": "Fischl", "name": "Fischl", "element": "Electro", "weapon_type": "Bow", "ascension": 6},
        }
        arts_by_id = {
            "art_1": {"id": "art_1", "set_key": "EmblemOfSeveredFate", "slot_key": "flower", "rarity": 5, "level": 20, "main_stat_key": "hp", "substats": []},
            "art_2": {"id": "art_2", "set_key": "EmblemOfSeveredFate", "slot_key": "plume", "rarity": 5, "level": 20, "main_stat_key": "atk", "substats": []},
            "art_3": {"id": "art_3", "set_key": "SilkenMoonsSerenade", "slot_key": "sands", "rarity": 5, "level": 20, "main_stat_key": "hp_", "substats": []},
            "art_4": {"id": "art_4", "set_key": "SilkenMoonsSerenade", "slot_key": "goblet", "rarity": 5, "level": 20, "main_stat_key": "pyro_dmg_", "substats": []},
        }
        er = build_db.estimate_slot_er(
            {"char_key": "Bennett", "assigned_weapon_id": None, "assigned_artifact_ids": ["art_1", "art_2", "art_3", "art_4"]},
            chars_by_key,
            chars_ref,
            {},
            wref,
            arts_by_id,
        )
        # 100 base + 26.7 Bennett A6 + 20 Emblem 2pc + 20 Silken Moon 2pc = 166.7
        self.assertAlmostEqual(er, 166.7, places=1)

        errs: list[str] = []
        dup_teams = [
            {"id": "team_dup", "name": "T1", "mode": "boss", "archetype": "Test", "slots": [{"slot_index": 1, "char_key": "Bennett", "role": "buffer"}]},
            {"id": "team_dup", "name": "T2", "mode": "boss", "archetype": "Test", "slots": [{"slot_index": 1, "char_key": "Fischl", "role": "off_field_dps"}]},
        ]
        build_db.compile_teams(dup_teams, chars_by_key, chars_ref, {}, wref, arts_by_id, errs)
        self.assertTrue(any("Duplicate team id" in e for e in errs))

    def test_roster_diff_character_delta(self) -> None:
        res = roster_diff._diff_characters(
            [{"key": "Diluc", "level": 80, "ascension": 5, "constellation": 0, "talent": {"auto": 6, "skill": 6, "burst": 6}}],
            [
                {"key": "Diluc", "level": 90, "ascension": 6, "constellation": 0, "talent": {"auto": 8, "skill": 6, "burst": 6}},
                {"key": "Varesa", "level": 90, "ascension": 6, "constellation": 2, "talent": {"auto": 9, "skill": 9, "burst": 9}},
            ],
        )
        self.assertEqual(res["added"], ["Varesa"])
        self.assertEqual(res["removed"], [])
        self.assertEqual(res["changed"], [{"key": "Diluc", "level": "80->90", "ascension": "5->6", "talent": {"auto": "6->8"}}])

    def test_relink_teams_matches_upgraded_artifact(self) -> None:
        aref = json.loads((REPO_ROOT / "data" / "ref" / "artifact-sets.ref.json").read_text(encoding="utf-8"))
        errs: list[str] = []
        old_raw = {
            "setKey": "NoblesseOblige",
            "slotKey": "flower",
            "rarity": 5,
            "mainStatKey": "hp",
            "level": 4,
            "substats": [
                {"key": "critRate_", "value": 3.5, "unactivated": False},
                {"key": "critDMG_", "value": 7.0, "unactivated": False},
                {"key": "enerRech_", "value": 5.8, "unactivated": False},
                {"key": "atk_", "value": 4.7, "unactivated": False},
            ],
            "location": "Bennett",
        }
        new_raw = {
            **old_raw,
            "level": 20,
            "substats": [
                {"key": "critRate_", "value": 10.5, "unactivated": False},
                {"key": "critDMG_", "value": 14.0, "unactivated": False},
                {"key": "enerRech_", "value": 5.8, "unactivated": False},
                {"key": "atk_", "value": 4.7, "unactivated": False},
            ],
        }
        old_art = build_db.compile_artifacts([old_raw], aref, errs)[0]
        new_art = build_db.compile_artifacts([new_raw], aref, errs)[0]
        teams = [
            {
                "id": "team_test",
                "name": "Test",
                "mode": "boss",
                "archetype": "Test",
                "slots": [{"slot_index": 1, "char_key": "Bennett", "role": "buffer", "assigned_artifact_ids": [old_art["id"]]}],
            }
        ]
        suggestions = relink_teams.suggest_relinks(teams, [new_art], [], prev_arts_by_id={old_art["id"]: old_art})
        self.assertEqual(len(suggestions["orphaned_artifacts"]), 1)
        self.assertEqual(suggestions["orphaned_artifacts"][0]["candidates"][0]["id"], new_art["id"])
        applied = relink_teams.apply_artifact_relinks(teams, suggestions)
        self.assertEqual(len(applied), 1)
        self.assertEqual(teams[0]["slots"][0]["assigned_artifact_ids"], [new_art["id"]])

    def test_equip_diff_and_pity_add(self) -> None:
        teams = [
            {
                "id": "team_t1",
                "name": "T1",
                "mode": "boss",
                "archetype": "Test",
                "slots": [
                    {
                        "slot_index": 1,
                        "char_key": "Bennett",
                        "assigned_weapon_id": "wpn_1",
                        "assigned_artifact_ids": ["art_1", "art_2"],
                    }
                ],
            }
        ]
        wpns = [{"id": "wpn_1", "name": "Skyward Blade", "level": 90, "refinement": 1, "equipped_char_key": "Bennett"}]
        arts = [
            {"id": "art_1", "set_name": "Noblesse", "slot_key": "flower", "main_stat_key": "hp", "level": 20, "equipped_char_key": "Bennett"},
            {"id": "art_2", "set_name": "Noblesse", "slot_key": "plume", "main_stat_key": "atk", "level": 20, "equipped_char_key": "Xingqiu"},
        ]
        diff = equip_diff.compute_equip_diff(teams, wpns, arts)
        self.assertEqual(diff[0]["already_equipped"], 2)
        self.assertEqual(diff[0]["swaps_needed_count"], 1)
        self.assertEqual(diff[0]["swaps_needed"][0]["currently_on"], "Xingqiu")

        chars_ref = json.loads((REPO_ROOT / "data" / "ref" / "characters.ref.json").read_text(encoding="utf-8"))
        weapons_ref = json.loads((REPO_ROOT / "data" / "ref" / "weapons.ref.json").read_text(encoding="utf-8"))
        pity_doc = {"banners": {"character": {"pity_5": 76, "pity_4": 5, "guaranteed_featured_5": True, "radiance_counter": 2}}, "resources": {}, "history": []}
        res = pity_add.apply_pity_update(
            pity_doc,
            banner="character",
            item_key="Varesa",
            rarity=5,
            pity_val=77,
            outcome="guaranteed",
            wish_date="2026-12-24",
            primogems=9000,
            chars_ref=chars_ref,
        )
        self.assertEqual(res["added_wish"]["item_name"], "Varesa")
        self.assertEqual(pity_doc["banners"]["character"]["pity_5"], 0)
        self.assertFalse(pity_doc["banners"]["character"]["guaranteed_featured_5"])
        self.assertEqual(pity_doc["banners"]["character"]["radiance_counter"], 2)
        self.assertEqual(pity_doc["resources"]["primogems"], 9000)

        # Verify UIGF import calculates exact pity and prepends newest-first
        uigf_sample = {
            "hk4e": [
                {
                    "uid": "123",
                    "list": [
                        {"id": "10", "gacha_type": "301", "rank_type": "3", "name": "Slingshot", "item_type": "Weapon", "time": "2026-12-01 00:00:00"},
                        {"id": "11", "gacha_type": "301", "rank_type": "4", "name": "Sucrose", "item_type": "Character", "time": "2026-12-01 00:00:01"},
                        {"id": "12", "gacha_type": "301", "rank_type": "5", "name": "Varesa", "item_type": "Character", "time": "2026-12-01 00:00:02"},
                        {"id": "13", "gacha_type": "301", "rank_type": "3", "name": "Cool Steel", "item_type": "Weapon", "time": "2026-12-01 00:00:03"},
                    ],
                }
            ]
        }
        u_doc = {"banners": {"character": {}}, "resources": {}, "history": []}
        u_res = pity_add.import_uigf_history(u_doc, uigf_sample, chars_ref=chars_ref, weapons_ref=weapons_ref)
        self.assertEqual(u_res["imported_count"], 2)
        self.assertEqual(u_res["computed_pity_5"]["character"], 1)
        self.assertEqual(u_res["computed_pity_4"]["character"], 2)
        self.assertEqual(u_doc["history"][0]["item_key"], "Varesa")
        self.assertEqual(u_doc["history"][0]["pity"], 3)


try:
    from PIL import Image as _PIL_IMAGE  # noqa: F401

    HAS_PIL = True
except ImportError:
    HAS_PIL = False

try:
    import cv2 as _CV2  # noqa: F401
    import mss as _MSS  # noqa: F401
    import numpy as _NP  # noqa: F401

    HAS_CV = HAS_PIL
except ImportError:
    HAS_CV = False

CV_CACHE_READY = (REPO_ROOT / ".tmp" / "map_cv_cache" / "teyvat_N2.png").exists()


class TestMapSystemAndOverlay(unittest.TestCase):
    """Verify lean map metadata, Chrome MV3 live bridge, HTTP API, and passive CV trackers."""

    def test_slim_maps_ref_metadata(self) -> None:
        maps_ref_path = REPO_ROOT / "data" / "ref" / "maps.ref.json"
        self.assertTrue(maps_ref_path.exists())
        self.assertLess(maps_ref_path.stat().st_size, 100 * 1024)
        maps_doc = json.loads(maps_ref_path.read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(maps_doc.get("maps", {})), 7)
        for m in maps_doc["maps"].values():
            for key in ("id", "slug", "name", "total_size", "origin", "min_zoom", "max_zoom", "map_version"):
                self.assertIn(key, m)

    def test_cache_meta_status(self) -> None:
        from live_map.reference import cache_meta_status  # noqa: E402

        self.assertEqual(cache_meta_status({"min_tx": 0, "min_ty": 0}, "v1"), "legacy")
        self.assertEqual(cache_meta_status({"map_version": ""}, "v1"), "legacy")
        self.assertEqual(cache_meta_status({"map_version": "v1"}, "v1"), "ok")
        self.assertEqual(cache_meta_status({"map_version": b"v1"}, "v1"), "ok")
        self.assertEqual(cache_meta_status({"map_version": "v1"}, "v2"), "stale")

    @unittest.skipUnless(HAS_PIL, "Pillow not installed")
    def test_chrome_mv3_bridge_files_and_manifest(self) -> None:
        from PIL import Image  # noqa: E402

        ext_dir = REPO_ROOT / "tools" / "hoyolab_live_bridge"
        required_files = (
            "manifest.json",
            "background.js",
            "bridge.js",
            "detector.js",
            "page_hook.js",
            "popup.html",
            "popup.css",
            "popup.js",
            "icons/logo.svg",
            "icons/icon16.png",
            "icons/icon32.png",
            "icons/icon48.png",
            "icons/icon128.png",
        )
        for fname in required_files:
            self.assertTrue((ext_dir / fname).is_file(), msg=f"Missing extension file: {fname}")
        manifest = json.loads((ext_dir / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest.get("manifest_version"), 3)
        self.assertEqual(manifest.get("version"), "1.1.3.7")
        self.assertEqual(manifest.get("minimum_chrome_version"), "111")
        self.assertEqual(manifest.get("action", {}).get("default_popup"), "popup.html")
        self.assertEqual(manifest.get("background", {}).get("service_worker"), "background.js")
        self.assertGreaterEqual(len(manifest.get("content_scripts") or []), 3)
        icons = manifest.get("icons") or {}
        for sz in ("16", "32", "48", "128"):
            self.assertIn(sz, icons)
            icon_path = ext_dir / icons[sz]
            with Image.open(icon_path) as im:
                self.assertEqual(im.mode, "RGBA", msg=f"{icon_path} must be RGBA")
                self.assertEqual(im.size, (int(sz), int(sz)), msg=f"{icon_path} size mismatch")

    @unittest.skipUnless(HAS_CV and CV_CACHE_READY, "CV deps or cached teyvat_N2 reference missing")
    def test_map_overlay_self_test(self) -> None:
        import map_overlay  # noqa: E402

        self.assertEqual(map_overlay.run_self_test(), 0)

    @unittest.skipUnless(HAS_CV and CV_CACHE_READY, "CV deps or cached teyvat_N2 reference missing")
    def test_live_minimap_tracker_self_test(self) -> None:
        import live_map_server  # noqa: E402

        self.assertEqual(live_map_server.run_self_test(), 0)

    def test_live_map_http_api_security_and_routes(self) -> None:
        import http.client  # noqa: E402
        import threading  # noqa: E402

        from live_map.http_api import LiveMapHTTPServer, make_handler  # noqa: E402

        class _FakeController:
            def get_snapshot(self) -> dict[str, object]:
                return {"available": True, "locked": False, "status": "initializing"}

            def configure(self, body: dict[str, object]) -> dict[str, object]:
                return {"ok": True, "received": body}

            def health(self) -> dict[str, object]:
                return {"service": "teyvat-live-map-sync", "fps": 5.0}

        server = LiveMapHTTPServer(("127.0.0.1", 0), make_handler(_FakeController()))
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            def req(method: str, path: str, body: bytes | None = None, headers: dict[str, str] | None = None):
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                try:
                    conn.request(method, path, body=body, headers=headers or {})
                    resp = conn.getresponse()
                    raw = resp.read()
                    return resp.status, dict(resp.getheaders()), raw
                finally:
                    conn.close()

            st, _hdrs, raw = req("GET", "/api/live-pos")
            self.assertEqual(st, 200)
            self.assertTrue(json.loads(raw.decode("utf-8"))["available"])

            st, hdrs, raw = req("GET", "/api/live-health")
            self.assertEqual(st, 200)
            health_doc = json.loads(raw.decode("utf-8"))
            self.assertEqual(health_doc["service"], "teyvat-live-map-sync")
            self.assertFalse(health_doc["extension"]["connected"])

            st, hdrs, _raw = req("OPTIONS", "/api/live-pos", headers={"Origin": "chrome-extension://abc"})
            self.assertEqual(st, 204)
            self.assertIn("X-LMS-Extension-Version", hdrs.get("Access-Control-Allow-Headers", ""))

            st, _hdrs, _raw = req("GET", "/api/live-pos", headers={"X-LMS-Extension-Version": "1.1.3.5"})
            self.assertEqual(st, 200)
            st, _hdrs, _raw = req("GET", "/api/live-pos", headers={"X-LMS-Extension-Version": "bad header!"})
            self.assertEqual(st, 200)
            st, _hdrs, raw = req("GET", "/api/live-health")
            self.assertEqual(st, 200)
            ext_info = json.loads(raw.decode("utf-8"))["extension"]
            self.assertTrue(ext_info["connected"])
            self.assertEqual(ext_info["version"], "1.1.3.5")
            self.assertTrue(str(ext_info.get("install_path") or "").endswith("hoyolab_live_bridge"))

            st, _hdrs, _raw = req(
                "POST",
                "/api/open-extension-folder",
                headers={"Origin": "https://evil.example"},
            )
            self.assertEqual(st, 403)

            st, _hdrs, raw = req("GET", "/api/scan-status")
            self.assertEqual(st, 200)
            self.assertFalse(json.loads(raw.decode("utf-8"))["running"])

            st, _hdrs, _raw = req(
                "POST",
                "/api/scan",
                body=json.dumps({"action": "weapons"}).encode("utf-8"),
                headers={"Content-Type": "application/json", "Origin": "https://evil.example"},
            )
            self.assertEqual(st, 403)

            st, _hdrs, _raw = req(
                "POST",
                "/api/scan",
                body=json.dumps({"action": "invalid_action"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(st, 400)

            st, _hdrs, _raw = req(
                "POST",
                "/api/scan",
                body=json.dumps({"action": "weapons", "account": "does_not_exist"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(st, 400)

            st, hdrs, _raw = req("GET", "/api/live-pos", headers={"Origin": "chrome-extension://abc"})
            self.assertEqual(st, 200)
            self.assertEqual(hdrs.get("Access-Control-Allow-Origin"), "chrome-extension://abc")

            st, hdrs, _raw = req("GET", "/api/live-pos", headers={"Origin": "https://evil.example"})
            self.assertEqual(st, 200)
            self.assertIsNone(hdrs.get("Access-Control-Allow-Origin"))

            st, _hdrs, _raw = req(
                "POST",
                "/api/live-config",
                body=b"{}",
                headers={"Origin": "https://evil.example", "Content-Type": "application/json"},
            )
            self.assertEqual(st, 403)

            st, _hdrs, _raw = req("GET", "/api/live-pos", headers={"Host": "evil.example"})
            self.assertEqual(st, 403)

            st, _hdrs, _raw = req(
                "POST",
                "/api/live-config",
                body=b"{not-json",
                headers={"Content-Type": "application/json"},
            )
            self.assertEqual(st, 400)

            st, _hdrs, _raw = req(
                "POST",
                "/api/live-config",
                body=b" " * 70000,
                headers={"Content-Type": "application/json", "Content-Length": "70000"},
            )
            self.assertEqual(st, 413)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2.0)

    @unittest.skipUnless(sys.platform == "win32", "Windows-only ctypes locator")
    def test_game_window_locator_fast(self) -> None:
        import time  # noqa: E402

        from live_map.window import GameWindowLocator  # noqa: E402

        locator = GameWindowLocator()
        first = locator.locate()
        self.assertIn("running", first)
        t0 = time.perf_counter()
        second = locator.locate()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        self.assertIn("running", second)
        self.assertLess(elapsed_ms, 50.0, msg=f"Second locate() took {elapsed_ms:.2f}ms")

    def test_live_map_sync_logging_and_memory_handler(self) -> None:
        import logging  # noqa: E402
        from logging.handlers import RotatingFileHandler  # noqa: E402
        import tempfile  # noqa: E402
        from live_map import logging_setup  # noqa: E402

        lms_logger = logging.getLogger("live_map_sync")
        with tempfile.TemporaryDirectory() as td:
            log_dir = Path(td)
            log_file = logging_setup.normal_log_path(log_dir)
            err_file = logging_setup.daily_log_path(log_dir, suffix=".errors.log")
            try:
                mem_handler = logging_setup.setup_logging(debug=False, log_dir=log_dir)
                rot_handlers = [h for h in lms_logger.handlers if isinstance(h, RotatingFileHandler)]
                self.assertEqual(len(rot_handlers), 1)
                self.assertEqual(rot_handlers[0].maxBytes, 2 * 1024 * 1024)
                self.assertEqual(rot_handlers[0].backupCount, 3)

                lms_logger.info("unit-test-info-line")
                for h in lms_logger.handlers:
                    h.flush()
                self.assertTrue(log_file.exists())
                # Errors log must be created lazily (only when WARNING/ERROR happens)
                self.assertFalse(err_file.exists())

                lms_logger.warning("unit-test-warning-line")
                for h in lms_logger.handlers:
                    h.flush()
                self.assertTrue(err_file.exists())

                # Re-init must append cleanly to both files (no truncation, no .errors.log.1)
                logging_setup.setup_logging(debug=False, log_dir=log_dir)
                lms_logger.info("unit-test-append-line")
                lms_logger.error("unit-test-error-line")
                for h in lms_logger.handlers:
                    h.flush()

                text = log_file.read_text(encoding="utf-8")
                self.assertIn("unit-test-info-line", text)
                self.assertIn("unit-test-warning-line", text)
                self.assertIn("unit-test-append-line", text)
                self.assertIn("unit-test-error-line", text)

                err_text = err_file.read_text(encoding="utf-8")
                self.assertNotIn("unit-test-info-line", err_text)
                self.assertNotIn("unit-test-append-line", err_text)
                self.assertIn("unit-test-warning-line", err_text)
                self.assertIn("unit-test-error-line", err_text)
                self.assertFalse(Path(f"{err_file}.1").exists())

                warn_entries = mem_handler.get_entries(min_level="WARNING")
                self.assertEqual(len(warn_entries), 1)
                self.assertEqual(warn_entries[0]["level"], "WARNING")
                self.assertIn("unit-test-warning-line", warn_entries[0]["message"])
            finally:
                for h in list(lms_logger.handlers):
                    lms_logger.removeHandler(h)
                    h.close()
                logging_setup._MEM_LOG_HANDLER = None
                logging_setup._DAILY_LOG_DIR = logging_setup.LOG_DIR

    @unittest.skipUnless(HAS_CV, "OpenCV not installed")
    def test_custom_layered_map_overrides_manifest(self) -> None:
        import tempfile  # noqa: E402
        import numpy as np  # noqa: E402
        from PIL import Image  # noqa: E402
        import live_map.layers as layers_mod  # noqa: E402

        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            img_dir = td_path / "map-layers"
            img_dir.mkdir(parents=True, exist_ok=True)
            img_path = img_dir / "test_cavern.png"
            arr = np.full((64, 64, 4), (40, 80, 120, 255), dtype=np.uint8)
            Image.fromarray(arr, mode="RGBA").save(img_path)

            manifest_path = td_path / "map-layers.json"
            manifest_path.write_text(
                json.dumps(
                    {
                        "version": 1,
                        "layers": [
                            {
                                "map_id": 2,
                                "floor_id": 900001,
                                "group_id": 9000,
                                "floor_name": "Test Cavern",
                                "floor_short": "B2",
                                "image": "map-layers/test_cavern.png",
                                "l_x": -4600.0,
                                "l_y": -6600.0,
                                "r_x": -4344.0,
                                "r_y": -6344.0,
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            orig_path = layers_mod.CUSTOM_LAYERS_PATH
            try:
                layers_mod.CUSTOM_LAYERS_PATH = manifest_path
                sig, entries = layers_mod._custom_layers_for_map(2)
                self.assertTrue(sig)
                self.assertEqual(len(entries), 1)
                loaded = layers_mod._load_custom_layer_tuples(entries, set(), 0.25)
                self.assertEqual(len(loaded), 1)
                self.assertEqual(loaded[0][2], "Test Cavern")
                # Official floor with same name supersedes custom entry
                superseded = layers_mod._load_custom_layer_tuples(entries, {"test cavern"}, 0.25)
                self.assertEqual(len(superseded), 0)
            finally:
                layers_mod.CUSTOM_LAYERS_PATH = orig_path


    def test_account_detect_and_bind_uid(self) -> None:
        import os
        from live_map import account_detect

        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            acc_dir = tmp_root / "data" / "accounts"
            acc_dir.mkdir(parents=True)
            reg_path = acc_dir / "accounts.json"
            reg_path.write_text(
                json.dumps(
                    {
                        "version": 1,
                        "default_account": "main",
                        "accounts": [
                            {"slug": "main", "label": "Mororon", "server": "Asia", "uid": None, "uid_public": False, "default": True},
                            {"slug": "alt", "label": "Lumine", "server": "Asia", "uid": None, "uid_public": False, "default": False},
                        ],
                    }
                ),
                encoding="utf-8",
            )
            uid_file = tmp_root / "UidInfo.txt"
            # Missing UidInfo.txt
            det_missing = account_detect.detect_active_account(tmp_root, uid_file)
            self.assertFalse(det_missing["detected"])
            self.assertFalse(det_missing["uid_present"])

            # Valid but unbound UID
            fake_uid_1 = "800123456"
            uid_file.write_text(fake_uid_1 + "\n", encoding="utf-8")
            det_unbound = account_detect.detect_active_account(tmp_root, uid_file)
            self.assertFalse(det_unbound["detected"])
            self.assertTrue(det_unbound["uid_present"])
            self.assertFalse(det_unbound["bound"])
            self.assertNotIn(fake_uid_1, json.dumps(det_unbound))

            # Bind to main (never leaks raw UID)
            bind_res = account_detect.bind_current_uid_to_account("main", tmp_root, uid_file)
            self.assertTrue(bind_res["ok"])
            self.assertNotIn(fake_uid_1, json.dumps(bind_res))
            self.assertNotIn(fake_uid_1, reg_path.read_text(encoding="utf-8"))

            det_main = account_detect.detect_active_account(tmp_root, uid_file)
            self.assertTrue(det_main["detected"])
            self.assertEqual(det_main["slug"], "main")
            self.assertEqual(det_main["label"], "Mororon")
            self.assertNotIn(fake_uid_1, json.dumps(det_main))

            # Switch to second account UID -> unbound until bound to alt
            fake_uid_2 = "800987654"
            uid_file.write_text(fake_uid_2 + "\n", encoding="utf-8")
            os.utime(uid_file, (uid_file.stat().st_atime + 2, uid_file.stat().st_mtime + 2))
            det_alt_unbound = account_detect.detect_active_account(tmp_root, uid_file)
            self.assertFalse(det_alt_unbound["detected"])
            self.assertTrue(det_alt_unbound["uid_present"])

            bind_alt = account_detect.bind_current_uid_to_account("alt", tmp_root, uid_file)
            self.assertTrue(bind_alt["ok"])
            det_alt = account_detect.detect_active_account(tmp_root, uid_file)
            self.assertTrue(det_alt["detected"])
            self.assertEqual(det_alt["slug"], "alt")
            self.assertEqual(det_alt["label"], "Lumine")

            # Re-binding same UID to main clears it from alt (unique mapping)
            account_detect.bind_current_uid_to_account("main", tmp_root, uid_file)
            reg_after = json.loads(reg_path.read_text(encoding="utf-8"))
            self.assertEqual(reg_after["accounts"][0]["uid_hash"], account_detect.hash_uid(fake_uid_2))
            self.assertIsNone(reg_after["accounts"][1]["uid_hash"])


class TestAutoBuilderAndBosses(unittest.TestCase):
    def test_bosses_catalog_parity_and_weekly_drop_coverage(self) -> None:
        ref_path = REPO_ROOT / "data" / "ref" / "bosses.json"
        docs_path = REPO_ROOT / "docs" / "data" / "bosses.json"
        self.assertTrue(ref_path.exists())
        self.assertTrue(docs_path.exists())
        ref_data = json.loads(ref_path.read_text(encoding="utf-8"))
        docs_data = json.loads(docs_path.read_text(encoding="utf-8"))
        self.assertEqual(ref_data, docs_data)

        slugs = [b["slug"] for b in ref_data]
        self.assertEqual(len(slugs), len(set(slugs)), "Duplicate boss slug detected")

        # Consolidated 3 category pages + hub exist; zero legacy boss-*.html files remain
        for fname in ("auto-bosses.html", "bosses-weekly.html", "bosses-world.html", "bosses-local-legends.html"):
            self.assertTrue((REPO_ROOT / "docs" / fname).exists(), f"Missing {fname}")
        self.assertEqual(list((REPO_ROOT / "docs").glob("boss-*.html")), [], "Legacy boss-*.html files remain")

        # Every weekly boss drop referenced by main/alt characters is covered
        covered_drops = {d for b in ref_data if b["category"] == "weekly" for d in b.get("drops", [])}
        for acct in ("main", "alt"):
            chars = json.loads((REPO_ROOT / "docs" / "data" / acct / "characters.json").read_text(encoding="utf-8"))
            needed = {
                (c.get("talent_upgrade") or {}).get("boss_drop", {}).get("key")
                for c in chars
                if (c.get("talent_upgrade") or {}).get("boss_drop", {}).get("key")
            }
            self.assertEqual(needed - covered_drops, set(), f"Unmapped weekly drops on {acct}")

    def test_auto_builder_pages_and_import_script(self) -> None:
        expected_pages = [
            "auto-teams.html",
            "auto-strongest-character.html",
            "auto-dynamic-team.html",
            "auto-multi-team.html",
            "auto-compare.html",
            "auto-upgrades.html",
            "auto-specialties.html",
            "auto-bosses.html",
        ]
        for fname in expected_pages:
            self.assertTrue((REPO_ROOT / "docs" / fname).exists(), f"Missing {fname}")

        import import_auto_team
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            src_team = {
                "id": "team_auto_test_import",
                "name": "Auto Import Test",
                "mode": "boss",
                "abyss_pair_id": None,
                "archetype": "Vaporize",
                "slots": [{"slot_index": 1, "char_key": "Bennett", "role": "buffer"}],
            }
            in_file = td_path / "incoming.json"
            in_file.write_text(json.dumps(src_team), encoding="utf-8")
            target_file = td_path / "teams.source.json"

            added, updated = import_auto_team.import_team_file("main", in_file, teams_path_override=target_file)
            self.assertEqual((added, updated), (1, 0))
            added2, updated2 = import_auto_team.import_team_file("main", in_file, teams_path_override=target_file)
            self.assertEqual((added2, updated2), (0, 1))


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

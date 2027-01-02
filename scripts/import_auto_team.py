"""Import a downloaded Auto Builder team JSON (single object or list) into an account's
authoritative `data/accounts/<slug>/overrides/teams.source.json`, validate strictly against
`schemas/teams.schema.json`, and optionally recompile `docs/data/`.

Usage:
  .venv\\Scripts\\python.exe scripts/import_auto_team.py --account main path/to/team.json --sync-db
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "schemas" / "teams.schema.json"


def import_team_file(
    account_slug: str,
    input_path: Path,
    *,
    teams_path_override: Path | None = None,
    schema_path: Path = SCHEMA_PATH,
) -> tuple[int, int]:
    """Validate and upsert team(s) from `input_path` into `teams.source.json`.

    Returns `(added_count, updated_count)`.
    """
    raw = json.loads(input_path.read_text(encoding="utf-8"))
    incoming = raw if isinstance(raw, list) else [raw]

    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema)
    errs = list(validator.iter_errors(incoming))
    if errs:
        raise ValueError(f"Schema validation failed for {input_path}: {errs[0].message}")

    target_path = teams_path_override or (
        ROOT / "data" / "accounts" / account_slug / "overrides" / "teams.source.json"
    )
    existing: list[dict] = []
    if target_path.exists():
        loaded = json.loads(target_path.read_text(encoding="utf-8"))
        if not isinstance(loaded, list):
            raise ValueError(f"Expected JSON array in {target_path}")
        existing = loaded

    idx_by_id = {t.get("id"): i for i, t in enumerate(existing) if isinstance(t, dict)}
    added = 0
    updated = 0
    for team in incoming:
        tid = team["id"]
        if tid in idx_by_id:
            existing[idx_by_id[tid]] = team
            updated += 1
        else:
            existing.append(team)
            idx_by_id[tid] = len(existing) - 1
            added += 1

    # Final full-file schema check before writing
    full_errs = list(validator.iter_errors(existing))
    if full_errs:
        raise ValueError(f"Merged teams.source.json failed validation: {full_errs[0].message}")

    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_text(json.dumps(existing, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return added, updated


def main() -> int:
    parser = argparse.ArgumentParser(description="Import Auto Builder team JSON into teams.source.json")
    parser.add_argument("input", type=Path, help="Path to team JSON file (single team object or array)")
    parser.add_argument("--account", default="main", help="Account slug (default: main)")
    parser.add_argument("--sync-db", action="store_true", help="Run scripts/build_db.py --account <slug> after import")
    args = parser.parse_args()

    added, updated = import_team_file(args.account, args.input)
    print(f"Imported into [account:{args.account}] teams.source.json: +{added} added, {updated} updated.")

    if args.sync_db:
        cmd = [sys.executable, str(ROOT / "scripts" / "build_db.py"), "--account", args.account]
        res = subprocess.run(cmd, check=False)
        return res.returncode
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

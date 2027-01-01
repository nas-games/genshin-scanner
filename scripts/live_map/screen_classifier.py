"""Genshin Impact in-game UI screen classifier using fast frame caching and Windows WinRT OCR."""

from __future__ import annotations

import atexit
import base64
import logging
import re
import subprocess
import sys
import threading
import time
from typing import Any, Callable

logger = logging.getLogger("live_map_sync")

_CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0

_WINRT_OCR_PS = r"""
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await($op, $t) { $asTask.MakeGenericMethod($t).Invoke($null, @($op)).GetAwaiter().GetResult() }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) {
    $lang = New-Object Windows.Globalization.Language('en-US')
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
}
if ($null -eq $engine) {
    Write-Output 'ERR'
    [Console]::Out.Flush()
    exit 1
}
Write-Output ('READY ' + $engine.RecognizerLanguage.LanguageTag)
[Console]::Out.Flush()
while ($line = [Console]::In.ReadLine()) {
    if ($line -eq 'QUIT') { break }
    $parts = $line.Split('|', 2)
    if ($parts.Length -ne 2) {
        Write-Output ''
        [Console]::Out.Flush()
        continue
    }
    $boundStr = $parts[0]
    try {
        $bytes = [Convert]::FromBase64String($parts[1])
        $ms = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        $os = $ms.GetOutputStreamAt(0)
        $dw = New-Object Windows.Storage.Streams.DataWriter($os)
        $dw.WriteBytes($bytes)
        $null = Await ($dw.StoreAsync()) ([uint32])
        $null = Await ($os.FlushAsync()) ([bool])
        $ms.Seek(0)
        $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ms)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $res = Await ($engine.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
        $outLines = New-Object System.Collections.Generic.List[string]
        $bounds = $boundStr.Split(',')
        foreach ($ln in $res.Lines) {
            $y = 0.0
            foreach ($wd in $ln.Words) { $y = [double]$wd.BoundingRect.Y; break }
            $tag = 'NAV:'
            if ($bounds.Length -ge 3) {
                $b0 = [double]$bounds[0]; $b1 = [double]$bounds[1]; $b2 = [double]$bounds[2]
                if ($y -lt $b0) { $tag = 'TOP:' }
                elseif ($y -lt $b1) { $tag = 'NAV:' }
                elseif ($y -lt $b2) { $tag = 'CTR:' }
                else { $tag = 'PARTY:' }
            } elseif ($y -lt [double]$boundStr) {
                $tag = 'TOP:'
            }
            $outLines.Add($tag + $ln.Text)
        }
        $joined = ($outLines -join "`n")
        Write-Output ([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($joined)))
        [Console]::Out.Flush()
        $sb.Dispose()
        $ms.Dispose()
    } catch {
        Write-Output ''
        [Console]::Out.Flush()
    }
}
"""

_CHARACTER_NAV_WORDS = (
    "attributes",
    "weapons",
    "artifacts",
    "constellation",
    "talents",
    "profile",
)

_PAIMON_DRAWER_WORDS = (
    "shop",
    "notices",
    "mail",
    "time",
    "settings",
    "achievements",
    "friends",
    "archive",
    "party setup",
)

_SETTINGS_NAV_WORDS = (
    "controls",
    "graphics",
    "audio",
    "language",
    "key bindings",
    "account",
    "other",
)

_HANDBOOK_NAV_WORDS = (
    "experience",
    "commissions",
    "domains",
    "enemies",
    "guide",
    "embattle",
)

# Multi-word headers unambiguous anywhere in top-left header or sidebar
_MULTIWORD_SCREEN_RULES: tuple[tuple[tuple[str, ...], str, str], ...] = (
    (("party setup", "arty setup", "rty setup", "ty setup", "team bonus"), "party_setup", "Party Setup"),
    (
        ("adventurer handbook", "tour guide", "reward collection record"),
        "adventurer_handbook",
        "Adventurer Handbook",
    ),
    (("training guide",), "training_guide", "Training Guide"),
    (("character archive",), "archive", "Archive"),
    (("miliastra",), "miliastra", "Miliastra Wonderland"),
    (
        (
            "character event wish",
            "epitome invocation",
            "wanderlust invocation",
            "beginners' wish",
            "probability increased",
            "turns probability",
            "5-star event",
            "5—star event",
            "4-star or higher",
        ),
        "wish",
        "Wish",
    ),
    (("events overview",), "events", "Events"),
    (("battle pass", "gnostic hymn", "gnostic chorus"), "battle_pass", "Battle Pass"),
    (("co-op mode",), "coop", "Co-Op Mode"),
    (("spiral abyss",), "spiral_abyss", "Spiral Abyss"),
    (("imaginarium theater",), "imaginarium_theater", "Imaginarium Theater"),
    (("stygian onslaught",), "stygian_onslaught", "Stygian Onslaught"),
    (("edge of survival", "frontrunners' edge"), "edge_of_survival", "Edge of Survival"),
    (("genius invokation",), "tcg", "Genius Invokation TCG"),
    (
        (
            "serenitea pot",
            "realm depot",
            "realm treasures",
            "trust rank",
            "current realm",
            "highest ade",
            "adeptal energy",
            "realm currency",
            "creation / convert",
            "floating abode",
            "floating abo",
            "furnishing blueprints",
            "realm music",
            "current tune",
            "switched tune",
            "tubby",
            "convert wood",
            "creation i convert",
            "head to teyvat",
        ),
        "serenitea_pot",
        "Serenitea Pot",
    ),
    (
        (
            "crafting bench",
            "crafting materials",
            "crafting perform",
            "probability of bonus production",
            "mystic offering",
            "craftable amo",
            "calculate: unselected",
        ),
        "crafting",
        "Crafting Bench",
    ),
    (("forge queue", "forging materials", "forging time"), "forging", "Forging"),
    (("start game", "click to begin"), "login_screen", "Login Screen"),
    (("dressing room",), "dressing_room", "Dressing Room"),
    (("artifact enhancement", "weapon enhancement"), "enhance", "Enhance"),
    (
        (
            "fast equip",
            "artifact loadouts",
            "talent info",
            "skill attributes",
            "constellation lv",
            "artifact details",
            "set type",
            "plan 1",
            "plan 2",
        ),
        "character",
        "Character",
    ),
    (("take photo",), "camera", "Camera"),
    (("paimon's bargains", "character outfits", "crystal top-up"), "shop", "Shop"),
    (
        (
            "archon quests",
            "story quests",
            "world quests",
            "commission quests",
            "quest overview",
        ),
        "quests",
        "Quests",
    ),
    (("living beings", "travel log"), "archive", "Archive"),
    (
        (
            "domain of blessing",
            "domain of mastery",
            "domain of forgery",
            "domain details",
            "ley line disorder",
            "single player challenge",
            "challenge in progress",
            "challenge completed",
            "challenge failed",
            "time remaining",
            "remaining opponents",
            "opponents remaining",
            "opponents defeated",
            "rewards obtained",
            "continue challenge",
            "leave domain",
            "petrified tree",
            "condensed resin",
            "original resin",
            "fragile resin",
            "transient resin",
        ),
        "domain",
        "Domain",
    ),
    (("in progress",), "quests", "Quests"),
    (("start challenge", "claim rewards"), "domain", "Domain"),
)

# Single/header-only keywords checked strictly in top-left header band (avoiding Paimon drawer)
_TOP_HEADER_RULES: tuple[tuple[str, str, str], ...] = (
    (r"\bwish(?:es)?\b", "wish", "Wish"),
    (r"\bquests?\b", "quests", "Quests"),
    (r"\bachievements?\b", "achievements", "Achievements"),
    (r"\bmail\b", "mail", "Mail"),
    (r"\b(?:archive|tutorials)\b", "archive", "Archive"),
    (r"\bshop\b", "shop", "Shop"),
    (r"\bfriends\b", "friends", "Friends"),
    (r"\bnotices\b", "notices", "Notices"),
    (r"\bcraft(?:ing)?\b", "crafting", "Crafting Bench"),
    (r"\bforg(?:e|ing)\b", "forging", "Forging"),
    (r"\bcook(?:ing)?\b", "cooking", "Cooking"),
    (r"\breputation\b", "reputation", "Reputation"),
    (r"\bhandbook\b", "adventurer_handbook", "Adventurer Handbook"),
    (r"\bevents\b", "events", "Events"),
    (r"\bfeedback\b", "feedback", "Feedback"),
    (r"\benhance\b", "enhance", "Enhance"),
    (r"\bdomain\b", "domain", "Domain"),
)

_BROWSER_NOISE_RE = re.compile(
    r"(https?://|\.com\b|\.org\b|\.io\b|localhost|hoyolab|extensions|devtools)",
    re.IGNORECASE,
)

_INVENTORY_TOP_RE = re.compile(
    r"\b(?:in\s*ventory|weapons|artifacts|character\s+development(?:\s+items?)?|"
    r"food|materials|gadgets?|precious\s+items?|furnishings?)\b"
)


def _word_hits(text: str, words: tuple[str, ...]) -> int:
    hits = 0
    for w in words:
        if re.search(rf"\b{re.escape(w)}\b", text):
            hits += 1
    return hits


def classify_ocr_regions(
    top_text: str,
    nav_text: str,
    ctr_text: str = "",
    party_text: str = "",
) -> tuple[str, str] | None:
    """Classify Genshin Impact screen `(screen_id, screen_label)` from stacked OCR zones."""
    top_l = re.sub(r"\s+", " ", (top_text or "").strip().lower())
    nav_l = re.sub(r"\s+", " ", (nav_text or "").strip().lower())
    ctr_l = re.sub(r"\s+", " ", (ctr_text or "").strip().lower())
    party_l = re.sub(r"\s+", " ", (party_text or "").strip().lower())
    both = f"{top_l} {nav_l} {ctr_l}".strip()
    if not (both or (party_text or "").strip()):
        return None
    if _BROWSER_NOISE_RE.search(top_l):
        return None

    # 1. Paimon Menu (Esc) before single-word icon labels in the left drawer
    if (
        "adventure rank" in both
        or "world level" in both
        or (bool(re.search(r"\buid\b", both)) and _word_hits(nav_l or both, _PAIMON_DRAWER_WORDS) >= 2)
    ):
        return "paimon_menu", "Paimon Menu"

    # 2. Settings (Esc -> Gear)
    if (bool(re.search(r"\bsettings\b", top_l)) and _word_hits(nav_l, _SETTINGS_NAV_WORDS) >= 1) or (
        _word_hits(nav_l, _SETTINGS_NAV_WORDS) >= 3
    ):
        return "settings", "Settings"

    # 3. Character Screen (C): left vertical nav + optional top-left screen/element title + Compare
    char_hits = _word_hits(nav_l, _CHARACTER_NAV_WORDS)
    if (
        char_hits >= 2
        or (
            bool(re.search(r"\bcharacter\b", top_l))
            and (char_hits >= 1 or not re.search(r"\badventurer\b", top_l))
            and not re.search(r"\bdevelopment\b", top_l)
        )
        or (
            bool(re.search(r"\bcompare\b", top_l))
            and bool(
                re.search(
                    r"(?:piece|dmg|crit|artifact|elemental|energy|swirl|venerer|mastery|atk|def|hp|equip|charge|oath)",
                    f"{both} {party_l}",
                )
            )
        )
        or bool(re.search(r"\b[234]-hit\s+dmg\b", both))
        or (
            bool(re.search(r"\brequired\s+materials\b", ctr_l))
            and bool(re.search(r"\bdmg\b", ctr_l))
        )
    ):
        return "character", "Character"

    # 3.5 Cooking (Pot): 'Cook'/'Cooking' header or 'Qty. X/2600' / 'Proficiency:' before Inventory capacity
    if (
        re.search(r"\b(?:cook|cooking)\b", top_l)
        or re.search(r"\bqty\.?\s*\d+/\d{3,4}\b", top_l)
        or "proficiency:" in both
    ):
        return "cooking", "Cooking"

    # 4. Inventory (B): 'Inventory' or top tab title ('Weapons', 'Artifacts', 'Food', ...) + capacity
    if (
        _INVENTORY_TOP_RE.search(top_l)
        or (
            bool(re.search(r"\bquest\b", top_l))
            and bool(re.search(r"(?:\b\d+/\d{3,4}\b|\blv\.?\s*\d+)", both))
        )
        or (bool(re.search(r"\b\d+/(?:1\d{3}|2\d{3})\b", top_l)) and not re.search(r"\bqty\.?", top_l))
    ):
        return "inventory", "Inventory"

    # 4.5 Adventurer Handbook (F1): book tabs Experience / Commissions / Domains / Enemies / Guide / Embattle
    if _word_hits(nav_l, _HANDBOOK_NAV_WORDS) >= 2:
        return "adventurer_handbook", "Adventurer Handbook"

    # 4.7 Shooting Range (map + aiming/hip-fire gameplay overlay; exclude M-map & bow skill text)
    if re.search(
        r"(?:(?:switch\s+to\s+|exit\s+)aiming\s+(?:r?node|[mr]?[o0]de)|switch\s+to\s+aim|hip-?fire)",
        f"{both} {party_l}",
    ) or (
        bool(re.search(r"\bshooting\s+range\b", f"{both} {party_l}"))
        and not re.search(r"\b(?:teleport|navigate|pins?)\b", f"{both} {party_l}")
    ):
        return "shooting_range", "Shooting Range"

    # 5. Unambiguous multi-word headers (prefer TOP, fall back to combined)
    skip_domain = (
        "stellar reunion" in both
        or "homeward path" in both
        or "abandon challenge" in both
        or bool(re.search(r"\btime\s+remain\w*\s*:\s*\d+\s*(?:day|s\b)", both))
    )
    for phrases, screen_id, label in _MULTIWORD_SCREEN_RULES:
        if screen_id == "tcg" and (
            "cat's tail" in both
            or "cat\u2019s tail" in both
            or bool(re.search(r"\bcat['\u2019\s]*s\s+tail\b", both))
            or bool(re.search(r"\b(?:floor|act)\s+\d+", top_l))
        ):
            continue
        if screen_id == "domain" and skip_domain:
            continue
        hay = f"{both} {party_l}" if screen_id in ("serenitea_pot", "character") else both
        for phrase in phrases:
            if phrase in top_l or phrase in hay:
                return screen_id, label

    # 5.5 Fuzzy in-Domain HUD fallback when burst VFX corrupts nav/top OCR or hides badges
    if not skip_domain and (
        re.search(
            r"(?:(?:o\s*)?p+o?n?e?n?t?s?|opgnerits)\s*[dp]efeated|[dp]efeated\s*[:.]?\s*\d+\s*/\s*\d+",
            both,
        )
        or (
            bool(re.search(r"\b\d{2}:\d{2}\b", top_l))
            and bool(re.search(r"\b(?:defeated|pefeated|opponents?|challenge)\b", both))
        )
    ):
        return "domain", "Domain"

    if re.search(r"\bcraf\s*t\b", top_l) or (
        bool(re.search(r"\bcharacter\s+selection\b", f"{both} {party_l}"))
        and bool(re.search(r"\bcraft(?:able)?\b", f"{both} {party_l}"))
    ):
        return "crafting", "Crafting Bench"

    if re.search(r"\belemental\s+res(?:on\w*|'\b|\b)", top_l) and re.search(
        r"\blv\.?\s*\d+", nav_l
    ):
        return "party_setup", "Party Setup"

    # 6. Top-left header single-word titles
    for pattern, screen_id, label in _TOP_HEADER_RULES:
        if re.search(pattern, top_l):
            return screen_id, label

    if top_l == "time" or (bool(re.search(r"\btime\b", top_l)) and len(top_l) <= 18):
        return "time", "Time"

    # 7. Dialogue controls (Auto / Playing / Review / Hide / NPC farewell & Adventurers' Guild)
    if (
        re.search(r"\b(?:auto|playing)\b", top_l)
        and (bool(re.search(r"\b(?:review|hide)\b", top_l)) or len(nav_l) < 12)
    ) or re.search(
        r"\b(?:goodbye|ad\s+astra|adventurers['\u2019]?\s*guild)\b",
        ctr_l or both,
    ):
        return "dialogue", "Dialogue"

    # 8. Login / Title Screen fallback (e.g. 'Asia User' or OCR-garbled 'TART GAME ... TO BEGIN')
    if (
        (
            re.search(r"\b(?:asia|america|europe|tw,?\s*hk)\b", ctr_l)
            and re.search(r"\b(?:user|tart\s+game|to\s+begin|click\s+to)\b", ctr_l)
        )
        or (
            re.search(r"\btart\s+game\b", ctr_l)
            and re.search(r"\b(?:to\s+begin|click\s+to|cuck\s+to)\b", ctr_l)
        )
    ):
        return "login_screen", "Login Screen"

    return None


class _WinRTOcrWorker:
    """Persistent background PowerShell WinRT OCR bridge (~5 ms per call after warmup)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[str] | None = None
        self._disabled = sys.platform != "win32"
        atexit.register(self.close)

    def _ensure_started(self) -> subprocess.Popen[str] | None:
        if self._disabled:
            return None
        if self._proc is not None and self._proc.poll() is None:
            return self._proc
        try:
            enc = base64.b64encode(_WINRT_OCR_PS.encode("utf-16-le")).decode("ascii")
            proc = subprocess.Popen(
                ["powershell", "-NoProfile", "-NonInteractive", "-EncodedCommand", enc],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                creationflags=_CREATE_NO_WINDOW,
            )
            ready = proc.stdout.readline().strip() if proc.stdout is not None else ""
            if not ready.startswith("READY"):
                proc.kill()
                self._disabled = True
                return None
            self._proc = proc
            return proc
        except Exception as exc:
            logger.debug("WinRT OCR worker unavailable: %s", exc)
            self._disabled = True
            return None

    def recognize(self, composite_bgr: Any, top_boundary: str | int) -> tuple[str, str, str, str]:
        """Run WinRT OCR on stacked BGR image; returns `(top, nav, ctr, party)`."""
        import cv2

        ok, buf = cv2.imencode(".png", composite_bgr)
        if not ok:
            return "", "", "", ""
        b64_img = base64.b64encode(buf.tobytes()).decode("ascii")
        payload = f"{top_boundary}|{b64_img}\n"

        with self._lock:
            proc = self._ensure_started()
            if proc is None or proc.stdin is None or proc.stdout is None:
                return "", "", "", ""
            try:
                proc.stdin.write(payload)
                proc.stdin.flush()
                raw = proc.stdout.readline().strip()
            except Exception:
                self.close()
                return "", "", "", ""

        if not raw:
            return "", "", "", ""
        try:
            decoded = base64.b64decode(raw).decode("utf-8", errors="ignore")
        except Exception:
            return "", "", "", ""

        top_lines: list[str] = []
        nav_lines: list[str] = []
        ctr_lines: list[str] = []
        party_lines: list[str] = []
        for line in decoded.splitlines():
            if line.startswith("TOP:"):
                top_lines.append(line[4:].strip())
            elif line.startswith("NAV:"):
                nav_lines.append(line[4:].strip())
            elif line.startswith("CTR:"):
                ctr_lines.append(line[4:].strip())
            elif line.startswith("PARTY:"):
                party_lines.append(line[6:].strip())
            elif line.strip():
                nav_lines.append(line.strip())
        return (
            "\n".join(top_lines),
            "\n".join(nav_lines),
            "\n".join(ctr_lines),
            "\n".join(party_lines),
        )

    def close(self) -> None:
        proc = self._proc
        self._proc = None
        if proc is None:
            return
        try:
            if proc.poll() is None and proc.stdin is not None:
                proc.stdin.write("QUIT\n")
                proc.stdin.flush()
            proc.wait(timeout=1.5)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass


class ScreenClassifier:
    """Recognizes Genshin Impact non-openworld UI screens cleanly and lazily."""

    MIN_OCR_INTERVAL_S = 0.25
    THUMB_DIFF_THRESHOLD = 1.4

    def __init__(
        self,
        ocr_fn: Callable[[Any, str | int], tuple[str, ...]] | None = None,
    ) -> None:
        self._worker = _WinRTOcrWorker() if ocr_fn is None else None
        self._ocr_fn = ocr_fn
        self._prev_thumb: Any = None
        self._cached_result: tuple[str, str] = ("unlabeled", "Unlabeled")
        self._last_ocr_at: float = 0.0
        self.last_ocr_summary: str = ""

    def reset_cache(self) -> None:
        """Clear static thumbnail cache so the next frame is re-evaluated."""
        self._prev_thumb = None
        self._cached_result = ("unlabeled", "Unlabeled")
        self._last_ocr_at = 0.0
        self.last_ocr_summary = ""

    def close(self) -> None:
        """Release any background WinRT OCR worker process."""
        if self._worker is not None:
            self._worker.close()

    @staticmethod
    def build_ocr_composite(frame_bgr: Any) -> tuple[Any, str] | None:
        """Stack Header, Left-Nav, Center-Modal, and Right-Party ROIs for single-shot OCR."""
        import cv2
        import numpy as np

        if frame_bgr is None or frame_bgr.size == 0:
            return None
        fh, fw = frame_bgr.shape[:2]
        if fw < 200 or fh < 120:
            return None

        top_roi = frame_bgr[
            int(round(fh * 0.008)) : int(round(fh * 0.110)),
            int(round(fw * 0.025)) : int(round(fw * 0.945)),
        ]
        nav_roi = frame_bgr[
            int(round(fh * 0.110)) : int(round(fh * 0.620)),
            int(round(fw * 0.008)) : int(round(fw * 0.280)),
        ]
        ctr_roi = frame_bgr[
            int(round(fh * 0.340)) : int(round(fh * 0.920)),
            int(round(fw * 0.240)) : int(round(fw * 0.760)),
        ]
        party_roi = frame_bgr[
            int(round(fh * 0.220)) : int(round(fh * 0.965)),
            int(round(fw * 0.770)) : int(round(fw * 0.985)),
        ]
        if top_roi.size == 0 or nav_roi.size == 0 or ctr_roi.size == 0 or party_roi.size == 0:
            return None

        def _fit_roi(roi: Any, target_scale: float, max_w: int = 560) -> Any:
            rw, rh = roi.shape[1], roi.shape[0]
            sc = target_scale
            if rw * sc > max_w:
                sc = float(max_w) / float(rw)
            if abs(sc - 1.0) < 0.05:
                return roi
            interp = cv2.INTER_CUBIC if sc > 1.0 else cv2.INTER_AREA
            return cv2.resize(
                roi,
                (max(16, int(round(rw * sc))), max(16, int(round(rh * sc)))),
                interpolation=interp,
            )

        up_scale = 2.0 if fw <= 1280 else 1.0
        top_up = _fit_roi(top_roi, up_scale, max_w=920)
        nav_up = _fit_roi(nav_roi, up_scale, max_w=480)
        ctr_up = _fit_roi(ctr_roi, 0.9 if fw <= 1280 else 0.55, max_w=520)
        party_up = _fit_roi(party_roi, 2.0 if fw <= 1280 else 1.2, max_w=340)

        strips = (top_up, nav_up, ctr_up, party_up)
        out_w = max(s.shape[1] for s in strips)
        div_h = 16
        total_h = sum(s.shape[0] for s in strips) + div_h * (len(strips) - 1)
        canvas = np.zeros((total_h, out_w, 3), dtype=np.uint8)
        y_cur = 0
        bounds: list[int] = []
        for idx, st in enumerate(strips):
            sh, sw = st.shape[:2]
            canvas[y_cur : y_cur + sh, :sw] = st
            y_cur += sh
            if idx < len(strips) - 1:
                bounds.append(y_cur + (div_h // 2))
                y_cur += div_h
        return canvas, ",".join(str(b) for b in bounds)

    @staticmethod
    def _is_letterbox_dialogue(frame_bgr: Any) -> bool:
        import cv2
        import numpy as np

        fh, fw = frame_bgr.shape[:2]
        if fh < 120 or fw < 200:
            return False
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        top_bar = gray[: max(6, int(fh * 0.07)), int(fw * 0.10) : int(fw * 0.90)]
        bot_bar = gray[int(fh * 0.93) :, int(fw * 0.10) : int(fw * 0.90)]
        center = gray[int(fh * 0.25) : int(fh * 0.75), int(fw * 0.15) : int(fw * 0.85)]
        return (
            float(top_bar.mean()) < 22.0
            and float(top_bar.std()) < 10.0
            and float(bot_bar.mean()) < 22.0
            and float(bot_bar.std()) < 10.0
            and float(np.std(center)) >= 14.0
        )

    @staticmethod
    def _is_dialogue_subtitle(frame_bgr: Any) -> bool:
        """Detect centered gold NPC speaker nameplate + white subtitle over dark footer."""
        import cv2

        fh, fw = frame_bgr.shape[:2]
        if fh < 120 or fw < 200:
            return False
        hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
        np_band = hsv[int(fh * 0.78) : int(fh * 0.86), int(fw * 0.35) : int(fw * 0.65)]
        gold = float(
            (
                (np_band[:, :, 0] >= 14)
                & (np_band[:, :, 0] <= 32)
                & (np_band[:, :, 1] > 110)
                & (np_band[:, :, 2] > 150)
            ).mean()
        )
        if gold < 0.012:
            return False
        sb_band = hsv[int(fh * 0.85) : int(fh * 0.94), int(fw * 0.22) : int(fw * 0.78)]
        sub_w = float(((sb_band[:, :, 1] < 35) & (sb_band[:, :, 2] > 220)).mean())
        sub_d = float((sb_band[:, :, 2] < 90).mean())
        return sub_w >= 0.008 and sub_d >= 0.30

    @staticmethod
    def _is_serenitea_pot_hud(frame_bgr: Any) -> bool:
        """Detect the unique Serenitea Pot top-right teapot HUD badge (white outline + charcoal + cyan motif)."""
        import cv2

        fh, fw = frame_bgr.shape[:2]
        if fh < 120 or fw < 200:
            return False
        roi = frame_bgr[int(fh * 0.078) : int(fh * 0.132), int(fw * 0.885) : int(fw * 0.938)]
        if roi.size == 0:
            return False
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        rh, rw = roi.shape[:2]
        cyan = (
            (hsv[:, :, 0] >= 84)
            & (hsv[:, :, 0] <= 116)
            & (hsv[:, :, 1] >= 75)
            & (hsv[:, :, 2] >= 170)
        )
        dark = (hsv[:, :, 1] < 60) & (hsv[:, :, 2] >= 25) & (hsv[:, :, 2] <= 85)
        white = (hsv[:, :, 1] < 35) & (hsv[:, :, 2] >= 225)
        c_cyan = float(cyan[int(rh * 0.25) : int(rh * 0.82), int(rw * 0.25) : int(rw * 0.75)].mean())
        c_dark = float(dark[int(rh * 0.20) : int(rh * 0.85), int(rw * 0.18) : int(rw * 0.82)].mean())
        w_tot = float(white.mean())
        return (c_cyan >= 0.08) and (c_dark >= 0.35) and (w_tot >= 0.06)

    @staticmethod
    def _is_login_screen(frame_bgr: Any) -> bool:
        """Detect the Genshin title/login screen via bottom-left/bottom-right white icons and server bar."""
        import cv2

        fh, fw = frame_bgr.shape[:2]
        if fh < 120 or fw < 200:
            return False

        def _white_frac(x0f: float, x1f: float, y0f: float, y1f: float) -> float:
            roi = frame_bgr[int(fh * y0f) : int(fh * y1f), int(fw * x0f) : int(fw * x1f)]
            if roi.size == 0:
                return 0.0
            hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
            return float(((hsv[:, :, 1] < 35) & (hsv[:, :, 2] > 230)).mean())

        bl = _white_frac(0.03, 0.07, 0.89, 0.95)
        br = _white_frac(0.93, 0.97, 0.89, 0.95)
        br_top = _white_frac(0.93, 0.97, 0.825, 0.885)
        if not ((bl >= 0.22) and (br >= 0.22) and (br_top >= 0.22)):
            return False
        # Require dark-slate translucent server bar / bottom strip in center to reject bright menus
        bar = frame_bgr[int(fh * 0.88) : int(fh * 0.94), int(fw * 0.39) : int(fw * 0.61)]
        if bar.size == 0:
            return False
        bar_hsv = cv2.cvtColor(bar, cv2.COLOR_BGR2HSV)
        bar_dark = float((bar_hsv[:, :, 2] <= 135).mean())
        bar_white = float(((bar_hsv[:, :, 1] < 35) & (bar_hsv[:, :, 2] > 220)).mean())
        return (bar_dark >= 0.55) and (bar_white <= 0.12)

    def classify(self, frame_bgr: Any) -> tuple[str, str]:
        """Return `(screen_id, screen_label)` for a non-openworld, non-M-map game frame."""
        import cv2
        import numpy as np

        if frame_bgr is None or frame_bgr.size == 0:
            return "unlabeled", "Unlabeled"

        thumb = cv2.resize(
            cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY),
            (80, 50),
            interpolation=cv2.INTER_AREA,
        )
        if self._prev_thumb is not None:
            diff = float(np.abs(thumb.astype(np.float32) - self._prev_thumb.astype(np.float32)).mean())
            if diff < self.THUMB_DIFF_THRESHOLD:
                return self._cached_result

        now = time.monotonic()
        if (now - self._last_ocr_at) < self.MIN_OCR_INTERVAL_S and self._prev_thumb is not None:
            return self._cached_result
        self._last_ocr_at = now
        self._prev_thumb = thumb

        if self._is_serenitea_pot_hud(frame_bgr):
            self._cached_result = ("serenitea_pot", "Serenitea Pot")
            self.last_ocr_summary = ""
            return self._cached_result

        if self._is_login_screen(frame_bgr):
            self._cached_result = ("login_screen", "Login Screen")
            self.last_ocr_summary = ""
            return self._cached_result

        comp = self.build_ocr_composite(frame_bgr)
        if comp is not None:
            canvas, top_bound = comp
            if self._ocr_fn is not None:
                ocr_out = self._ocr_fn(canvas, top_bound)
                top_txt = ocr_out[0] if len(ocr_out) > 0 else ""
                nav_txt = ocr_out[1] if len(ocr_out) > 1 else ""
                ctr_txt = ocr_out[2] if len(ocr_out) > 2 else ""
                party_txt = ocr_out[3] if len(ocr_out) > 3 else ""
            elif self._worker is not None:
                top_txt, nav_txt, ctr_txt, party_txt = self._worker.recognize(canvas, top_bound)
            else:
                top_txt, nav_txt, ctr_txt, party_txt = "", "", "", ""
            hit = classify_ocr_regions(top_txt, nav_txt, ctr_txt, party_txt)
            self.last_ocr_summary = self._summarize_ocr(top_txt, nav_txt, ctr_txt, party_txt)
            if hit is not None:
                self._cached_result = hit
                return hit

        if self._is_letterbox_dialogue(frame_bgr) or self._is_dialogue_subtitle(frame_bgr):
            self._cached_result = ("dialogue", "Dialogue")
            return self._cached_result

        self._cached_result = ("unlabeled", "Unlabeled")
        return self._cached_result

    def read_uid_digits(self, uid_bgr: Any) -> str | None:
        """Read the bottom-right UID watermark (8-10 digits) via the existing WinRT OCR worker.

        Callers must hash the returned string immediately and never log raw digits.
        """
        if uid_bgr is None or uid_bgr.size == 0:
            return None
        try:
            top_bound = int(uid_bgr.shape[0]) + 10
            if self._ocr_fn is not None:
                ocr_out = self._ocr_fn(uid_bgr, top_bound)
                raw = " ".join(str(x) for x in ocr_out if x)
            elif self._worker is not None:
                ocr_out = self._worker.recognize(uid_bgr, top_bound)
                raw = " ".join(str(x) for x in ocr_out if x)
            else:
                return None
            compact = re.sub(r"\s+", "", raw)
            # Require the "UID" label so overlapping browser/terminal digits cannot trigger false switches.
            match = re.search(r"uid[:\s]*(\d{8,10})", compact, re.IGNORECASE)
            return match.group(1) if match else None
        except Exception:
            return None

    @staticmethod
    def _summarize_ocr(top_txt: str, nav_txt: str, ctr_txt: str, party_txt: str) -> str:
        parts: list[str] = []
        for k, v in (("top", top_txt), ("nav", nav_txt), ("ctr", ctr_txt), ("party", party_txt)):
            cleaned = re.sub(r"\buid\s*:?\s*\d+", "UID:***", v or "", flags=re.I)
            cleaned = re.sub(r"\s+", " ", cleaned).strip()
            if cleaned:
                parts.append(f"{k}={cleaned[:60]!r}")
        return " ".join(parts)

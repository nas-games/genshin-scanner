#!/usr/bin/env python3
"""Generate Teyvat Archive brand SVGs: site logo, site banner, README hero."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PATHS = json.loads((ROOT / "data" / "ref" / "element-emblems.json").read_text(encoding="utf-8"))
ELEMENT_COLORS = {
    "Pyro": "#ef5350",
    "Hydro": "#3d9cf0",
    "Anemo": "#3dd9c4",
    "Electro": "#b57cf2",
    "Dendro": "#7cc43a",
    "Cryo": "#8fc0f0",
    "Geo": "#e6a850",
}
ELEMENT_ORDER = ["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"]

STAR = "M50 6 L59 41 L94 50 L59 59 L50 94 L41 59 L6 50 L41 41 Z"

DEFS = """
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#070b14"/><stop offset="1" stop-color="#12203a"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f7db94"/><stop offset="1" stop-color="#b58938"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#e6be6a" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#e6be6a" stop-opacity="0"/>
    </radialGradient>
  </defs>"""


def astrolabe(cx: float, cy: float, r: float, star: bool = True) -> str:
    """Concentric rings + tick marks + primogem star centred at (cx, cy)."""
    ticks = []
    import math

    for i in range(48):
        a = math.radians(i * 7.5)
        r1 = r * (0.93 if i % 4 else 0.88)
        r2 = r
        ticks.append(
            f'<line x1="{cx + r1 * math.cos(a):.1f}" y1="{cy + r1 * math.sin(a):.1f}" '
            f'x2="{cx + r2 * math.cos(a):.1f}" y2="{cy + r2 * math.sin(a):.1f}"/>'
        )
    s = r * 0.42 / 50
    star_svg = (
        f'<g transform="translate({cx - 50 * s:.1f} {cy - 50 * s:.1f}) scale({s:.4f})"><path d="{STAR}" fill="url(#gold)"/></g>'
        if star
        else ""
    )
    return f"""
  <g fill="none" stroke="#e6be6a" stroke-width="1.4" opacity="0.85">
    <circle cx="{cx}" cy="{cy}" r="{r}"/>
    <circle cx="{cx}" cy="{cy}" r="{r * 0.78:.1f}" stroke="#00b7c3" opacity="0.8"/>
    <circle cx="{cx}" cy="{cy}" r="{r * 0.58:.1f}" stroke-dasharray="3 6"/>
    <g stroke-width="1.2">{''.join(ticks)}</g>
  </g>
  {star_svg}"""


def logo() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="Teyvat Archive logo">{DEFS}
  <rect width="128" height="128" rx="14" fill="url(#bg)"/>
  <rect x="3" y="3" width="122" height="122" rx="12" fill="none" stroke="#e6be6a" stroke-opacity="0.55" stroke-width="1.5"/>
  <circle cx="64" cy="64" r="52" fill="url(#glow)"/>
  {astrolabe(64, 64, 46)}
  <path d="M14 14h16M14 14v16M114 114H98M114 114V98" stroke="#00b7c3" stroke-width="2" fill="none"/>
</svg>
"""


def banner() -> str:
    w, h = 1600, 200
    icons = []
    for i, name in enumerate(ELEMENT_ORDER):
        x = 800 + i * 84
        icons.append(
            f'<g transform="translate({x} 132) scale(0.55)" fill="{ELEMENT_COLORS[name]}" opacity="0.92">'
            f'<path fill-rule="evenodd" d="{PATHS[name]}"/></g>'
        )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="Teyvat Archive banner">{DEFS}
  <rect width="{w}" height="{h}" fill="url(#bg)"/>
  <g stroke="#ffffff" stroke-opacity="0.04">
    {''.join(f'<line x1="{x}" y1="0" x2="{x}" y2="{h}"/>' for x in range(0, w, 80))}
    {''.join(f'<line x1="0" y1="{y}" x2="{w}" y2="{y}"/>' for y in range(0, h, 80))}
  </g>
  <circle cx="1440" cy="100" r="190" fill="url(#glow)"/>
  {astrolabe(1440, 100, 84)}
  <g transform="translate(48 36)"><g transform="scale(1.28)">
    <rect width="100" height="100" rx="10" fill="#0a101e" stroke="#e6be6a" stroke-opacity="0.6" stroke-width="2"/>
    <g transform="translate(14 14) scale(0.72)"><path d="{STAR}" fill="url(#gold)"/></g>
  </g></g>
  <text x="212" y="96" font-family="'Palatino Linotype','Book Antiqua',Georgia,serif" font-size="56" font-weight="700" letter-spacing="4" fill="url(#gold)">TEYVAT ARCHIVE</text>
  <text x="214" y="132" font-family="'Segoe UI',system-ui,sans-serif" font-size="19" letter-spacing="5" fill="#8b9bb4">ROSTER · WEAPONS · ARTIFACTS · TEAM BUILDER</text>
  <rect x="214" y="146" width="120" height="3" fill="#00b7c3"/>
  <rect x="334" y="146" width="40" height="3" fill="#e6be6a"/>
  {''.join(icons)}
</svg>
"""


def hero() -> str:
    w, h = 1600, 640
    icons = []
    for i, name in enumerate(ELEMENT_ORDER):
        x = 800 - 3 * 120 + i * 120 - 36
        icons.append(
            f'<g transform="translate({x} 500) scale(0.72)" fill="{ELEMENT_COLORS[name]}">'
            f'<path fill-rule="evenodd" d="{PATHS[name]}"/></g>'
        )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="Teyvat Archive hero banner">{DEFS}
  <rect width="{w}" height="{h}" fill="url(#bg)"/>
  <g stroke="#ffffff" stroke-opacity="0.04">
    {''.join(f'<line x1="{x}" y1="0" x2="{x}" y2="{h}"/>' for x in range(0, w, 80))}
    {''.join(f'<line x1="0" y1="{y}" x2="{w}" y2="{y}"/>' for y in range(0, h, 80))}
  </g>
  <circle cx="800" cy="250" r="420" fill="url(#glow)"/>
  <g opacity="0.55">{astrolabe(800, 250, 230, star=False)}</g>
  <rect x="24" y="24" width="{w - 48}" height="{h - 48}" fill="none" stroke="#e6be6a" stroke-opacity="0.4" stroke-width="2"/>
  <path d="M24 70V24h46M{w - 24} {h - 70}V{h - 24}h-46" stroke="#00b7c3" stroke-width="4" fill="none"/>
  <text x="800" y="262" text-anchor="middle" font-family="'Palatino Linotype','Book Antiqua',Georgia,serif" font-size="108" font-weight="700" letter-spacing="10" fill="url(#gold)">TEYVAT ARCHIVE</text>
  <text x="800" y="326" text-anchor="middle" font-family="'Segoe UI',system-ui,sans-serif" font-size="28" letter-spacing="8" fill="#cbd5e1">GENSHIN IMPACT ROSTER · INVENTORY · TEAM BUILDER</text>
  <rect x="660" y="352" width="190" height="4" fill="#00b7c3"/><rect x="850" y="352" width="90" height="4" fill="#e6be6a"/>
  <text x="800" y="420" text-anchor="middle" font-family="'Segoe UI',system-ui,sans-serif" font-size="20" letter-spacing="3" fill="#8b9bb4">GOOD v3 SCANNER  ·  SCHEMA-VALIDATED JSON  ·  GITHUB PAGES</text>
  {''.join(icons)}
</svg>
"""


def main() -> None:
    out = ROOT / "docs" / "assets" / "brand"
    out.mkdir(parents=True, exist_ok=True)
    (out / "logo.svg").write_text(logo(), encoding="utf-8")
    (out / "banner.svg").write_text(banner(), encoding="utf-8")
    (out / "hero.svg").write_text(hero(), encoding="utf-8")
    print("Wrote", out)


if __name__ == "__main__":
    main()


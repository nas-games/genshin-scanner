"""Authoritative generator for Weekly Bosses, World Bosses, and Local Legends.

Writes:
  - data/ref/bosses.json (authoritative source catalog)
  - docs/data/bosses.json (public static copy loaded by browser)
  - docs/auto-bosses.html (Boss Counter Hub + Top 3 Weekly Resin Priority)
  - docs/boss-<slug>.html (dedicated page per boss)
"""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def slugify(name: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "-", name.lower()).strip("-")
    return s


def b(
    name: str,
    category: str,
    region: str,
    *,
    subtitle: str = "",
    immunities: list[str] | None = None,
    high_res: list[str] | None = None,
    break_elements: list[str] | None = None,
    needs_bow: bool = False,
    needs_healer: bool = False,
    needs_shielder: bool = False,
    needs_geo_or_claymore: bool = False,
    free_aura: str | None = None,
    preferred_reactions: list[str] | None = None,
    anti_reactions: list[str] | None = None,
    drops: list[str] | None = None,
    tip: str = "",
) -> dict:
    slug = slugify(name)
    cat_page = {
        "weekly": "./bosses-weekly.html",
        "world": "./bosses-world.html",
        "local_legend": "./bosses-local-legends.html",
    }[category]
    return {
        "slug": slug,
        "name": name,
        "page": f"{cat_page}?boss={slug}",
        "category": category,  # "weekly" | "world" | "local_legend"
        "region": region,
        "subtitle": subtitle,
        "immunities": immunities or [],
        "high_res": high_res or [],
        "break_elements": break_elements or [],
        "needs_bow": needs_bow,
        "needs_healer": needs_healer,
        "needs_shielder": needs_shielder,
        "needs_geo_or_claymore": needs_geo_or_claymore,
        "free_aura": free_aura,
        "preferred_reactions": preferred_reactions or [],
        "anti_reactions": anti_reactions or [],
        "drops": drops or [],
        "tip": tip,
    }


BOSSES: list[dict] = [
    # ==================== WEEKLY BOSSES (14) ====================
    b("Stormterror (Dvalin)", "weekly", "Mondstadt",
      subtitle="Confront Stormterror · Trounce Domain",
      needs_bow=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "hypercarry"],
      drops=["DvalinsPlume", "DvalinsClaw", "DvalinsSigh"],
      tip="Break Dvalin's shield quickly during claw/breath windows and climb his neck to burst the weak spot (Bow helps in flight)."),
    b("Lupus Boreas (Andrius)", "weekly", "Mondstadt",
      subtitle="Wolvendom · Dominator of Wolves",
      immunities=["Cryo", "Anemo"],
      needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "hyperbloom", "aggravate", "lunar-charged"],
      anti_reactions=["freeze", "stellar-swirl", "stellar-conduct", "swirl"],
      drops=["TailOfBoreas", "RingOfBoreas", "SpiritLocketOfBoreas"],
      tip="Completely immune to Cryo and Anemo — avoid Stellar Swirl, Freeze, and Anemo carries; bring Pyro/Electro/Hydro/Dendro instead."),
    b("Childe (Tartaglia)", "weekly", "Liyue",
      subtitle="Enter the Golden House · Trounce Domain",
      high_res=["Hydro", "Electro"],
      preferred_reactions=["vaporize", "melt", "overload", "hypercarry", "spread"],
      drops=["TuskOfMonocerosCaeli", "ShardOfAFoulLegacy", "ShadowOfTheWarrior"],
      tip="High Hydro RES in Phase 1 and Electro RES in Phase 2; avoid matching-element reactions into his counter-slash mark."),
    b("Azhdaha", "weekly", "Liyue",
      subtitle="Beneath the Dragon-Queller · Trounce Domain",
      high_res=["Geo"],
      needs_shielder=True,
      needs_healer=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "hyperbloom"],
      anti_reactions=["mono-geo"],
      drops=["DragonLordsCrown", "BloodjadeBranch", "GildedScale"],
      tip="High Geo RES plus weekly elemental infusions. A sturdy shielder stops his lethal DoT marks on contact."),
    b("La Signora", "weekly", "Inazuma",
      subtitle="Narukami Island: Tenshukaku · Trounce Domain",
      high_res=["Cryo", "Pyro"],
      break_elements=["Pyro", "Hydro"],
      needs_healer=True,
      preferred_reactions=["electro-charged", "hyperbloom", "aggravate", "lunar-charged", "stellar-conduct"],
      drops=["MoltenMoment", "HellfireButterfly", "AshenHeart"],
      tip="High Cryo RES in Phase 1 and Pyro RES in Phase 2; break Sheer Cold/Blazing Heat crystals near corners to reset gauges."),
    b("Raiden Shogun", "weekly", "Inazuma",
      subtitle="End of the Oneiric Euthymia · Trounce Domain",
      break_elements=["Electro"],
      needs_shielder=True,
      preferred_reactions=["overload", "aggravate", "hyperbloom", "quickbloom", "lunar-charged"],
      drops=["MudraOfTheMaleficGeneral", "TearsOfTheCalamitousGod", "TheMeaningOfAeons"],
      tip="Bring Electro to instantly charge the Flowers of Remembrance shield during the one-shot Musou no Hitotachi phase."),
    b("Shouki no Kami (Scaramouche)", "weekly", "Sumeru",
      subtitle="Joururi Workshop · Trounce Domain",
      high_res=["Electro"],
      break_elements=["Cryo", "Pyro", "Dendro"],
      needs_bow=True,
      preferred_reactions=["vaporize", "melt", "stellar-swirl", "spread", "bloom"],
      drops=["PuppetStrings", "MirrorOfMushin", "DakasBell"],
      tip="Use Cryo/Pyro/Dendro (ideally ranged/Bow) to quickly destroy his floating Nirvana Engine turrets during Phase 2."),
    b("Guardian of Apep's Oasis", "weekly", "Sumeru",
      subtitle="The Realm of Beginnings · Trounce Domain",
      high_res=["Dendro"],
      needs_shielder=True,
      needs_healer=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "electro-charged"],
      anti_reactions=["spread", "bloom"],
      drops=["WorldspanFern", "PrimordialGreenbloom", "Everamber"],
      tip="High Dendro RES; defeat elemental minions quickly in Phase 2 to fill the Heart of Oasis bar and shield against Apocalyptic Shockwave."),
    b("All-Devouring Narwhal", "weekly", "Fontaine",
      subtitle="Shadow of Another World · Trounce Domain",
      high_res=["Hydro"],
      needs_healer=True,
      needs_bow=True,
      preferred_reactions=["overload", "stellar-swirl", "stellar-conduct", "aggravate", "melt"],
      drops=["LightlessSilkString", "LightlessEyeOfTheMaelstrom", "LightlessMass"],
      tip="High Hydro RES; keep anger bar high via ranged attacks and burst down the Shadow inside its belly with fast elemental hits."),
    b("The Knave (Arlecchino)", "weekly", "Fontaine",
      subtitle="Scattered Ruins · Trounce Domain",
      high_res=["Pyro"],
      needs_healer=True,
      preferred_reactions=["stellar-swirl", "freeze", "lunar-bloom", "lunar-charged", "electro-charged"],
      anti_reactions=["mono-pyro"],
      drops=["FadingCandle", "SilkenFeather", "DenialAndJudgment"],
      tip="High Pyro RES; bring a strong healer to immediately clear Bond of Life and trigger buffed Charged Attacks against her."),
    b("Lord of Eroded Primal Fire", "weekly", "Natlan",
      subtitle="Stone Stele Records · Trounce Domain",
      high_res=["Pyro"],
      break_elements=["Electro", "Hydro", "Cryo"],
      needs_healer=True,
      preferred_reactions=["vaporize", "overload", "lunar-charged", "stellar-swirl", "melt"],
      drops=["ErodedHorn", "ErodedSunfire", "ErodedScaleFeather"],
      tip="Destroy Void Wards rapidly with fast elemental hits / Nightsoul attacks and heal through the arena's corrosive flames."),
    b("The Game Before the Gate", "weekly", "Mondstadt",
      subtitle="Unresolved Chess Game · Trounce Domain",
      break_elements=["Hydro", "Cryo", "Electro"],
      preferred_reactions=["freeze", "lunar-charged", "electro-charged", "stellar-swirl", "stellar-conduct"],
      drops=["AscendedSampleKnight", "AscendedSampleRook", "AscendedSampleQueen"],
      tip="Freeze or Electro-Charged disrupts the chess pieces cleanly during Ascended phase shifts; watch for the King/Queen charge."),
    b("The Doctor", "weekly", "Nod-Krai",
      subtitle="Heretic of the False Moon · Trounce Domain",
      needs_healer=True,
      preferred_reactions=["lunar-bloom", "lunar-charged", "stellar-swirl", "overload", "vaporize"],
      drops=["MaskOfTheVirtuousDoctor", "ElixirOfTheHeretic", "MadmansRestraint"],
      tip="Bring strong team healing and Lunar/high-burst teams to punch through his False Moon phase shifts and heresy stacks."),
    b("Il Dottore", "weekly", "Snezhnaya",
      subtitle="Exalted Master of the Heretical Path · Trounce Domain",
      needs_healer=True,
      needs_shielder=True,
      preferred_reactions=["stellar-swirl", "stellar-conduct", "lunar-bloom", "overload", "vaporize"],
      drops=["CounterfeitResin", "ProfanedSprout", "TwistedWitheredBranch"],
      tip="Heavy multi-phase pressure; pair a strong healer/shielder with your highest single-target Stellar or Lunar reaction burst."),

    # ==================== WORLD BOSSES — MONDSTADT (4) ====================
    b("Anemo Hypostasis", "world", "Mondstadt",
      subtitle="Normal Boss · Stormbearer Mountains",
      immunities=["Anemo"],
      preferred_reactions=["vaporize", "melt", "overload", "hyperbloom", "aggravate"],
      anti_reactions=["swirl", "stellar-swirl"],
      tip="Immune to Anemo. Collect the 3 Anemo orbs during revival to prevent it from healing."),
    b("Cryo Hypostasis", "world", "Mondstadt",
      subtitle="Normal Boss · Dragonspine",
      immunities=["Cryo"],
      break_elements=["Pyro"],
      preferred_reactions=["vaporize", "melt", "overload", "mono-pyro"],
      anti_reactions=["freeze", "stellar-swirl", "stellar-conduct"],
      tip="Immune to Cryo. Bring Pyro to break its shield and Charged Attack Frostfruits straight back into it during revival."),
    b("Electro Hypostasis", "world", "Mondstadt",
      subtitle="Normal Boss · Cape Oath",
      immunities=["Electro"],
      break_elements=["Pyro", "Cryo", "Dendro"],
      preferred_reactions=["vaporize", "melt", "stellar-swirl", "mono-pyro", "burnvape"],
      anti_reactions=["overload", "aggravate", "electro-charged", "lunar-charged", "stellar-conduct"],
      tip="Immune to Electro. Pyro, Cryo, or Dendro effortlessly shatter the 3 revival prisms."),
    b("Cryo Regisvine", "world", "Mondstadt",
      subtitle="Normal Boss · Thousand Winds Temple",
      high_res=["Cryo"],
      break_elements=["Pyro"],
      preferred_reactions=["vaporize", "melt", "overload", "mono-pyro"],
      tip="Break the Cryo corolla at its root (or crown) with Pyro for an immediate extended DPS window."),

    # ==================== WORLD BOSSES — LIYUE (6) ====================
    b("Pyro Regisvine", "world", "Liyue",
      subtitle="Normal Boss · Cuijue Slope",
      high_res=["Pyro"],
      break_elements=["Hydro", "Electro", "Cryo"],
      preferred_reactions=["vaporize", "freeze", "electro-charged", "lunar-charged", "stellar-swirl"],
      tip="Hydro shreds its Pyro corolla fastest for a long stun window."),
    b("Geo Hypostasis", "world", "Liyue",
      subtitle="Normal Boss · Guyun Stone Forest",
      immunities=["Geo"],
      needs_geo_or_claymore=True,
      preferred_reactions=["vaporize", "melt", "overload", "hyperbloom", "stellar-swirl"],
      anti_reactions=["mono-geo", "lunar-crystallize"],
      tip="Immune to Geo DMG, yet Geo/Claymore/Plunge attacks break its basalt pillars fastest."),
    b("Oceanid", "world", "Liyue",
      subtitle="Normal Boss · Bishui Plain",
      immunities=["Hydro"],
      free_aura="Hydro",
      needs_bow=True,
      preferred_reactions=["freeze", "electro-charged", "overload", "aggravate", "hyperbloom"],
      anti_reactions=["bloom", "lunar-bloom"],
      tip="Immune to Hydro. Permanently wet mimics make Electro, Cryo, and Bow/catalyst anti-air units shine (for Raptors!)."),
    b("Primo Geovishap", "world", "Liyue",
      subtitle="Normal Boss · Tianqiu Valley",
      high_res=["Geo"],
      needs_shielder=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "hyperbloom"],
      tip="Bring any shielder — reflecting its Primordial Shower deals massive burst damage and stuns it."),
    b("Ruin Serpent", "world", "Liyue",
      subtitle="Normal Boss · The Chasm: Underground Mines",
      high_res=["Physical"],
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "lunar-bloom"],
      tip="Use Lumenstone Adjuvant on Oozing Concretions to drain its energy and topple it immediately."),
    b("Solitary Suanni", "world", "Liyue",
      subtitle="Normal Boss · Chenyu Vale",
      high_res=["Anemo", "Hydro"],
      break_elements=["Cryo", "Pyro", "Electro"],
      preferred_reactions=["melt", "overload", "stellar-conduct", "vaporize", "aggravate"],
      tip="High Hydro and Anemo RES. Freeze it during its Hydro gathering state then shatter with Melt/Claymore/Geo to stun."),

    # ==================== WORLD BOSSES — INAZUMA (7) ====================
    b("Maguu Kenki", "world", "Inazuma",
      subtitle="Normal Boss · Yashiori Island",
      needs_shielder=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "hyperbloom"],
      tip="Parries ranged hits from far away — stay close and bring a shielder to shrug off its sudden phantom slashes."),
    b("Perpetual Mechanical Array", "world", "Inazuma",
      subtitle="Normal Boss · Narukami Island",
      high_res=["Physical"],
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "lunar-bloom"],
      tip="Focus the glowing Ruin Sentinel during the split phase to collapse the boss with lowered RES."),
    b("Pyro Hypostasis", "world", "Inazuma",
      subtitle="Normal Boss · Kannazuka",
      immunities=["Pyro"],
      break_elements=["Hydro"],
      preferred_reactions=["freeze", "electro-charged", "lunar-charged", "stellar-swirl", "lunar-bloom"],
      anti_reactions=["vaporize", "melt", "overload", "mono-pyro", "burnvape"],
      tip="Immune to Pyro. Fast Hydro application extinguishes both its shield and revival Fire Seeds."),
    b("Hydro Hypostasis", "world", "Inazuma",
      subtitle="Normal Boss · Watatsumi Island",
      immunities=["Hydro"],
      free_aura="Hydro",
      break_elements=["Cryo", "Dendro", "Electro"],
      preferred_reactions=["freeze", "hyperbloom", "aggravate", "overload", "stellar-conduct"],
      anti_reactions=["bloom", "lunar-bloom", "vaporize"],
      tip="Immune to Hydro. Destroy its healing Water Droplets in 1-2 Cryo/Dendro hits during revival."),
    b("Thunder Manifestation", "world", "Inazuma",
      subtitle="Normal Boss · Seirai Island",
      immunities=["Electro"],
      free_aura="Electro",
      needs_bow=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl", "burnvape"],
      anti_reactions=["electro-charged", "aggravate", "lunar-charged", "stellar-conduct"],
      tip="Immune to Electro and very mobile — ranged Pyro/Cryo/Hydro carries chase it effortlessly."),
    b("Bathysmal Vishap Herd", "world", "Inazuma",
      subtitle="Normal Boss · Enkanomiya",
      high_res=["Electro", "Cryo"],
      needs_shielder=True,
      preferred_reactions=["vaporize", "melt", "overload", "mono-pyro", "lunar-bloom"],
      tip="Knock both Rimebiter and Bolteater down together so one doesn't revive; Cleansing Shower drains Energy."),
    b("Golden Wolflord", "world", "Inazuma",
      subtitle="Normal Boss · Tsurumi Island",
      break_elements=["Geo"],
      needs_healer=True,
      needs_bow=True,
      preferred_reactions=["lunar-crystallize", "mono-geo", "vaporize", "hypercarry", "overload"],
      tip="Geo attacks destroy its 3 Rifthound Skulls fastest, and a partywide healer counters heavy Corrosion."),

    # ==================== WORLD BOSSES — SUMERU (7) ====================
    b("Jadeplume Terrorshroom", "world", "Sumeru",
      subtitle="Normal Boss · Vissudha Field",
      high_res=["Dendro"],
      break_elements=["Electro"],
      preferred_reactions=["aggravate", "overload", "lunar-charged", "quickbloom", "stellar-conduct"],
      anti_reactions=["spread", "bloom"],
      tip="High Dendro RES. Electro fills its Activation bar so it exhausts and collapses after a short rampage."),
    b("Electro Regisvine", "world", "Sumeru",
      subtitle="Normal Boss · Devantaka Mountain",
      high_res=["Electro"],
      break_elements=["Pyro", "Cryo", "Dendro"],
      preferred_reactions=["vaporize", "melt", "stellar-swirl", "spread", "burnvape"],
      tip="Pyro, Cryo, and Dendro break its shifting Electro corolla cleanly."),
    b("Algorithm of Semi-Intransient Matrix", "world", "Sumeru",
      subtitle="Normal Boss · Hypostyle Desert (ASIMON)",
      break_elements=["Electro", "Dendro"],
      preferred_reactions=["aggravate", "spread", "quickbloom", "hyperbloom", "lunar-bloom"],
      tip="Trigger Quicken (Dendro + Electro) on the invisible core to immediately stun it and drop all RES."),
    b("Dendro Hypostasis", "world", "Sumeru",
      subtitle="Normal Boss · Dar al-Shifa",
      immunities=["Dendro"],
      break_elements=["Dendro", "Electro"],
      preferred_reactions=["aggravate", "hyperbloom", "quickbloom", "overload", "vaporize"],
      anti_reactions=["spread"],
      tip="Immune to Dendro DMG, yet you MUST bring Dendro (+ Electro to speed it up) to purify the 3 revival piths."),
    b("Aeonblight Drake", "world", "Sumeru",
      subtitle="Normal Boss · Ardravi Valley",
      needs_bow=True,
      preferred_reactions=["stellar-swirl", "vaporize", "overload", "aggravate", "freeze"],
      tip="Shoot its glowing wing cores (or face core) with a Bow character to ground it before it absorbs your element."),
    b("Iniquitous Baptist", "world", "Sumeru",
      subtitle="Normal Boss · Realm of Farakhkert",
      break_elements=["Hydro", "Dendro", "Pyro", "Cryo", "Electro"],
      preferred_reactions=["hyperbloom", "quickbloom", "vaporize", "overload", "stellar-swirl"],
      tip="Rotates through 3 elemental shields; mixed-element reaction teams break every ward smoothly."),
    b("Setekh Wenut", "world", "Sumeru",
      subtitle="Normal Boss · Desert of Hadramaveth",
      high_res=["Anemo"],
      needs_bow=True,
      preferred_reactions=["vaporize", "melt", "overload", "aggravate", "lunar-charged"],
      anti_reactions=["swirl", "stellar-swirl"],
      tip="High Anemo RES. Swirl its Windbite Bullets using PECH elements (bow/AoE) during flight to stun it for huge DMG."),

    # ==================== WORLD BOSSES — FONTAINE (7) ====================
    b("Icewind Suite (Coppelia)", "world", "Fontaine",
      subtitle="Normal Boss · Court of Fontaine",
      high_res=["Anemo", "Cryo"],
      needs_healer=True,
      needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "hyperbloom", "aggravate", "lunar-charged"],
      anti_reactions=["swirl", "stellar-swirl", "freeze"],
      tip="High Anemo & Cryo RES; bring Pyro/Electro/Hydro/Dendro and stay healed through the vortex sweeps."),
    b("Icewind Suite (Coppelius)", "world", "Fontaine",
      subtitle="Normal Boss · Court of Fontaine",
      high_res=["Anemo", "Cryo"],
      break_elements=["Pyro"],
      needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "mono-pyro", "burnvape", "melt"],
      anti_reactions=["freeze", "swirl", "stellar-swirl"],
      tip="High Anemo & Cryo RES with Cryo shields — Pyro / Ousia attacks shatter his climax shield fast."),
    b("Emperor of Fire and Iron", "world", "Fontaine",
      subtitle="Normal Boss · Beryl Region",
      high_res=["Pyro"],
      break_elements=["Hydro"],
      preferred_reactions=["freeze", "electro-charged", "lunar-charged", "stellar-swirl", "vaporize"],
      anti_reactions=["mono-pyro"],
      tip="High Pyro RES and Pyro horns shield — Hydro quickly breaks its horns to stagger and expose its core."),
    b("Experimental Field Generator", "world", "Fontaine",
      subtitle="Normal Boss · Liffey Region",
      high_res=["Geo"],
      needs_geo_or_claymore=True,
      preferred_reactions=["overload", "vaporize", "stellar-swirl", "melt", "hypercarry"],
      tip="High Geo RES; its low-gravity field lets ANY character do Plunge Attacks (Varesa/Diluc shine!)."),
    b("Millennial Pearl Seahorse", "world", "Fontaine",
      subtitle="Normal Boss · Liffey Region",
      high_res=["Electro"],
      break_elements=["Pyro", "Cryo", "Dendro"],
      preferred_reactions=["vaporize", "melt", "stellar-swirl", "burnvape", "bloom"],
      anti_reactions=["electro-charged", "aggravate", "lunar-charged"],
      tip="High Electro RES. Destroy its chest Xenomare Pearl (and flight Resonant Orbs) with Pyro/Cryo/Dendro."),
    b("Hydro Tulpa", "world", "Fontaine",
      subtitle="Normal Boss · Beryl Region",
      immunities=["Hydro"],
      free_aura="Hydro",
      needs_shielder=True,
      preferred_reactions=["vaporize", "hyperbloom", "overload", "stellar-conduct", "melt"],
      anti_reactions=["bloom", "lunar-bloom", "freeze"],
      tip="Immune to Hydro with permanent Hydro aura — Pyro carries land free 2× Vaporize without bringing Hydro! Destroy Half-Tulpas with Cryo/Dendro."),
    b("Statue of Marble and Brass", "world", "Fontaine",
      subtitle="Normal Boss · Nostoi Region (Legatus Golem)",
      needs_geo_or_claymore=True,
      preferred_reactions=["overload", "lunar-crystallize", "mono-geo", "vaporize", "hypercarry"],
      tip="Use Geo, Claymore, or Overload explosions to shatter its Geo shield and drop its huge RES."),

    # ==================== WORLD BOSSES — NATLAN (6) ====================
    b("Gluttonous Yumkasaur Mountain King", "world", "Natlan",
      subtitle="Normal Boss · Tepeacac Rise",
      high_res=["Dendro"],
      break_elements=["Pyro"],
      preferred_reactions=["vaporize", "melt", "overload", "mono-pyro", "burnvape"],
      anti_reactions=["spread", "bloom"],
      tip="High Dendro RES. Ignite its 3 Flamegranates with Pyro so the boss swallows them and explodes for huge DMG."),
    b("Goldflame Qucusaur Tyrant", "world", "Natlan",
      subtitle="Normal Boss · Basin of Unnumbered Flames",
      high_res=["Pyro"],
      break_elements=["Hydro"],
      needs_bow=True,
      preferred_reactions=["freeze", "electro-charged", "lunar-charged", "stellar-swirl", "vaporize"],
      anti_reactions=["mono-pyro"],
      tip="High Pyro RES. Extinguish its soaring Pyro shield/feathers with Hydro to crash it down."),
    b("Secret Source Automaton: Configuration Device", "world", "Natlan",
      subtitle="Normal Boss · Toyac Springs",
      needs_shielder=True,
      preferred_reactions=["vaporize", "overload", "lunar-charged", "hypercarry", "stellar-swirl"],
      tip="Climb its 2 Phlogiston Pillars (Xilonen/Kachina/Mavuika/Varesa/Iansan jump right up) to smash its Accretion Mechanisms."),
    b("Tenebrous Papilla", "world", "Natlan",
      subtitle="Normal Boss · Ochkanatlan",
      break_elements=["Pyro", "Electro", "Hydro", "Cryo"],
      preferred_reactions=["overload", "vaporize", "lunar-charged", "aggravate", "hyperbloom"],
      tip="High hit-count elemental attacks and Nightsoul hits break its Abyssal Void Ward before the arena nuke."),
    b("Lava Dragon Statue", "world", "Natlan",
      subtitle="Normal Boss · Atocpan",
      high_res=["Pyro"],
      break_elements=["Pyro"],
      preferred_reactions=["burnvape", "vaporize", "overload", "mono-pyro"],
      tip="Counterintuitively wants Pyro hits to fill its Fury gauge twice into Molten Overheat, dropping all RES and exposing it!"),
    b("Secret Source Automaton: Overseer Device", "world", "Natlan",
      subtitle="Normal Boss · Atocpan",
      break_elements=["Cryo"],
      preferred_reactions=["freeze", "stellar-swirl", "stellar-conduct", "melt"],
      tip="Bring steady off-field Cryo hits to drain its Momentum gauge during Sweeper Mode and stop its huge RES buff."),

    # ==================== WORLD BOSSES — NOD-KRAI (7) ====================
    b("Radiant Moonfly", "world", "Nod-Krai",
      subtitle="Normal Boss · Nothing Passage",
      high_res=["Dendro", "Pyro"],
      needs_healer=True,
      preferred_reactions=["lunar-charged", "stellar-swirl", "stellar-conduct", "freeze", "electro-charged"],
      tip="High Dendro & Pyro RES. Its cocoon debuff cuts stats until your party heals back to 100% HP — bring a strong healer!"),
    b("Knuckle Duckle", "world", "Nod-Krai",
      subtitle="Normal Boss · Clink-Clank Workshop",
      break_elements=["Electro", "Hydro"],
      preferred_reactions=["lunar-charged", "electro-charged", "quickbloom", "overload"],
      tip="Extremely weak to Electro-Charged and Lunar-Charged — shred its ducklings to crash its barrier."),
    b("Super-Heavy Landrover: Mechanized Fortress", "world", "Nod-Krai",
      subtitle="Normal Boss · Nod-Krai",
      break_elements=["Pyro", "Cryo"],
      needs_shielder=True,
      preferred_reactions=["melt", "vaporize", "stellar-swirl", "overload", "stellar-conduct"],
      tip="Apply Pyro or Cryo to force thermal overheat phases and open its armor plating."),
    b("Frostnight Herra", "world", "Nod-Krai",
      subtitle="Normal Boss · Nod-Krai",
      break_elements=["Electro", "Pyro", "Hydro"],
      preferred_reactions=["lunar-bloom", "lunar-charged", "vaporize", "overload", "stellar-conduct"],
      tip="Watch its elemental shift and break its Frostnight shell cleanly with sustained reaction hits."),
    b("Lord of the Hidden Depths: Whisperer of Nightmares", "world", "Nod-Krai",
      subtitle="Normal Boss · Nod-Krai",
      needs_healer=True,
      preferred_reactions=["lunar-bloom", "lunar-charged", "stellar-swirl", "hyperbloom", "overload"],
      tip="Clears best with high-uptime Lunar reactions and steady healing through abyssal nightmare bursts."),
    b("Radiant Moongecko", "world", "Nod-Krai",
      subtitle="Normal Boss · Nod-Krai",
      break_elements=["Geo", "Hydro"],
      needs_geo_or_claymore=True,
      preferred_reactions=["lunar-crystallize", "lunar-bloom", "vaporize", "overload"],
      tip="Shatter its radiant shell with Geo/Lunar-Crystallize or heavy Claymore/Plunge hits."),
    b("Heretic of the False Moon", "world", "Nod-Krai",
      subtitle="Normal Boss · Nod-Krai",
      needs_healer=True,
      preferred_reactions=["lunar-bloom", "lunar-charged", "stellar-swirl", "overload", "vaporize"],
      tip="Sustained Lunar reaction hits disrupt the False Moon aura quickly; bring healing for chip pressure."),

    # ==================== WORLD BOSSES — SNEZHNAYA (5) ====================
    b("Immortal Construct", "world", "Snezhnaya",
      subtitle="Normal Boss · Everfrozen Earth",
      needs_healer=True,
      preferred_reactions=["stellar-swirl", "stellar-conduct", "vaporize", "overload", "lunar-bloom"],
      tip="Enters Lifeflare and stacks shields while draining/healing on hits — burst through cleanly with Stellar/Vape DPS."),
    b("Chimeric Winged Lion", "world", "Snezhnaya",
      subtitle="Normal Boss · Volkodlak Tundra",
      break_elements=["Anemo", "Electro", "Cryo"],
      needs_bow=True,
      preferred_reactions=["stellar-swirl", "stellar-conduct", "overload", "aggravate"],
      tip="Switches between Thundercall and Galeforce states; break its elemental/Anemo wards fast (Bow helps!)."),
    b("Chimeric Shellspinner", "world", "Snezhnaya",
      subtitle="Normal Boss · Snezhnaya",
      needs_geo_or_claymore=True,
      needs_shielder=True,
      preferred_reactions=["overload", "lunar-crystallize", "stellar-swirl", "vaporize"],
      tip="Break its armored shell with heavy hits, Geo, or Overload reactions before it spins across the arena."),
    b("Wavebinder", "world", "Snezhnaya",
      subtitle="Normal Boss · Snezhnaya",
      high_res=["Hydro"],
      break_elements=["Cryo", "Electro", "Dendro"],
      preferred_reactions=["stellar-conduct", "stellar-swirl", "lunar-bloom", "hyperbloom", "aggravate"],
      tip="High Hydro RES; Freeze or Electro/Dendro reactions rapidly stabilize its tidal anchor waves."),
    b("Guardian Blade of Drifting Snow", "world", "Snezhnaya",
      subtitle="Normal Boss · Snezhnaya",
      high_res=["Cryo"],
      break_elements=["Pyro", "Anemo"],
      preferred_reactions=["stellar-swirl", "vaporize", "melt", "overload", "mono-pyro"],
      tip="High Cryo RES; Anemo/Pyro Stellar Swirl or Melt/Vaporize melts its drifting blade stances."),

    # ==================== LOCAL LEGENDS — FONTAINE (9) ====================
    b("Ninianne of the Lake", "local_legend", "Fontaine", subtitle="Local Legend · Hydro Eidolon",
      immunities=["Hydro"], free_aura="Hydro", needs_shielder=True,
      preferred_reactions=["vaporize", "hyperbloom", "overload", "stellar-conduct", "melt"],
      anti_reactions=["bloom", "lunar-bloom"], tip="Immune to Hydro with permanent aura — free 2× Vaporize/Hyperbloom, hits very hard so shield up!"),
    b("Vivianne of the Lake", "local_legend", "Fontaine", subtitle="Local Legend · Hydro Eidolon",
      immunities=["Hydro"], free_aura="Hydro", needs_shielder=True,
      preferred_reactions=["vaporize", "hyperbloom", "overload", "stellar-conduct", "melt"],
      anti_reactions=["bloom", "lunar-bloom"], tip="Immune to Hydro. Pair Pyro/Dendro/Electro off-fielders with strong sustain against its high damage."),
    b("Iron Viscount", "local_legend", "Fontaine", subtitle="Local Legend · Armored Crab",
      needs_geo_or_claymore=True, needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "lunar-crystallize", "hypercarry"], tip="Underwater/overworld bruiser — shatter its armored guard with heavy hits or counter-waves."),
    b("Fading Veteran", "local_legend", "Fontaine", subtitle="Local Legend · Armored Crab",
      needs_healer=True, needs_shielder=True,
      preferred_reactions=["vaporize", "overload", "stellar-swirl", "hyperbloom"], tip="Survive its heavy charge barrages with steady shields and healing."),
    b("Dobharcu, Lord of the Hidden", "local_legend", "Fontaine", subtitle="Local Legend · Blubberbeast",
      high_res=["Hydro"], needs_healer=True,
      preferred_reactions=["overload", "stellar-swirl", "vaporize", "aggravate"], tip="Watch for sonar shockwaves and burst during recovery windows."),
    b("Ocean Circuit Judge", "local_legend", "Fontaine", subtitle="Local Legend · Clockwork Mek",
      needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "lunar-charged", "stellar-swirl"], tip="High physical/beam pressure; maintain shield uptime."),
    b("The Fairy Knight Twins", "local_legend", "Fontaine", subtitle="Local Legend · Angelica & Medoro",
      high_res=["Hydro"], needs_healer=True,
      preferred_reactions=["overload", "hyperbloom", "stellar-conduct", "aggravate"], tip="Twin foes — AoE reactions and sustain keep both under control."),
    b("Swords of the Gorge", "local_legend", "Fontaine", subtitle="Local Legend · Cortana & Murgleis",
      high_res=["Hydro"], needs_healer=True,
      preferred_reactions=["overload", "hyperbloom", "stellar-swirl", "lunar-charged"], tip="Synchronized twin blades — cleave both down together."),
    b("Chassanion & Magealle", "local_legend", "Fontaine", subtitle="Local Legend · Duo",
      needs_healer=True, needs_shielder=True,
      preferred_reactions=["stellar-swirl", "overload", "vaporize", "hyperbloom"], tip="Dual pressure fight — favor comfortable healing and shield uptime."),

    # ==================== LOCAL LEGENDS — NATLAN (21) ====================
    b("Polychrome Tri-Stars", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      break_elements=["Hydro", "Pyro", "Cryo"], needs_healer=True, needs_shielder=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl"], tip="Defeat the Hydro/Cryo Fatui first and break elemental shields cleanly to prevent lethal combos."),
    b("Cocijo", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      high_res=["Electro"], break_elements=["Pyro", "Cryo"], needs_shielder=True,
      preferred_reactions=["melt", "vaporize", "stellar-swirl", "burnvape"], tip="Reflects damage when its Electro Thunder shield is up — use ranged Pyro/Cryo to break it safely!"),
    b("Sappho Amidst the Waves", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      high_res=["Cryo"], break_elements=["Pyro"], needs_healer=True,
      preferred_reactions=["vaporize", "overload", "mono-pyro", "stellar-swirl"], tip="Interrupt her Cryo spray casts and shatter ice cages with Pyro."),
    b("Balachko", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      high_res=["Pyro"], break_elements=["Hydro"],
      preferred_reactions=["freeze", "electro-charged", "lunar-charged", "stellar-swirl"], tip="Extinguish his real decoy clone with Hydro during shadow splits."),
    b("Cihuacoatl of Chimeric Bone", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      needs_bow=True, needs_healer=True,
      preferred_reactions=["vaporize", "overload", "stellar-swirl", "aggravate"], tip="Bring ranged/Bow attacks to snipe her suspended Dendro anchors and drop her down."),
    b("He Never Dies", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      needs_geo_or_claymore=True, needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "hypercarry", "stellar-swirl"], tip="Interrupt his charged stomp with heavy stagger (Overload/Claymore/Geo)."),
    b("Tlatzacuilot", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      needs_shielder=True,
      preferred_reactions=["vaporize", "overload", "stellar-swirl", "hypercarry"], tip="Dodge just before strikes for stacking DMG% buffs — shields keep mistakes safe."),
    b("Ichcahuipilli's Aegis", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      needs_healer=True,
      preferred_reactions=["vaporize", "overload", "stellar-swirl", "lunar-bloom"], tip="Defeat waves inside the realm while healing through the HP drain to stack huge DMG%."),
    b("Chimalli's Shade", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      high_res=["Hydro"], break_elements=["Cryo"],
      preferred_reactions=["freeze", "stellar-swirl", "stellar-conduct", "melt"], tip="Freeze its Hydro Flow Constructs and knock them straight back at the boss."),
    b("Atlatl's Blessing", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series I",
      needs_healer=True,
      preferred_reactions=["vaporize", "overload", "stellar-swirl", "hypercarry"], tip="Parry duel — sustains and high burst windows make quick work of it."),
    b("Bronzelock", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series II",
      break_elements=["Pyro", "Hydro", "Cryo", "Electro"],
      preferred_reactions=["overload", "vaporize", "lunar-charged", "stellar-swirl"], tip="Break its spinning cores with matching elements before it builds permanent RES."),
    b("Rilai", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series II",
      high_res=["Cryo"], break_elements=["Pyro"], needs_healer=True,
      preferred_reactions=["vaporize", "overload", "mono-pyro", "stellar-swirl"], tip="High Cryo output — melt her frost shield with Pyro and keep healing ready."),
    b("Spirit of the Fallen Dawnstar", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series II",
      high_res=["Cryo"], break_elements=["Pyro"], needs_healer=True,
      preferred_reactions=["vaporize", "overload", "mono-pyro", "burnvape"], tip="Melt its Cryo shield fast with Pyro to prevent Obsidian Storm."),
    b("Potapo's Solidarity", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series II",
      needs_healer=True,
      preferred_reactions=["stellar-swirl", "lunar-bloom", "vaporize", "overload"], tip="Pure healing check — heal the friendly Protection Spirit to trigger massive counter-nukes!"),
    b("Tupayo's Aid", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series II",
      high_res=["Electro"], needs_bow=True, needs_healer=True,
      preferred_reactions=["vaporize", "melt", "stellar-swirl", "burnvape"], tip="Ride wind currents or use ranged attacks to interrupt his Electro hovering barrage."),
    b("Ironbeard", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series II",
      needs_geo_or_claymore=True, needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "stellar-swirl", "lunar-crystallize"], tip="Smash the Molten Thorns quickly with Geo/Claymore/Plunge attacks."),
    b("The Peak", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series III",
      needs_geo_or_claymore=True, needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "lunar-crystallize", "hypercarry"], tip="Heavy-hitting bruiser; interrupt leaps with Geo/Claymore/Plunge."),
    b("Battlegoat and Ironclaw", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series III",
      needs_shielder=True,
      preferred_reactions=["overload", "vaporize", "stellar-swirl", "lunar-charged"], tip="Keep them lined up so they collide during charge dashes!"),
    b("Infinitesimal", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series III",
      needs_shielder=True, needs_healer=True,
      preferred_reactions=["vaporize", "overload", "stellar-swirl", "hyperbloom"], tip="High-burst single-target fight — maintain defensive uptime."),
    b("Reji", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series III",
      break_elements=["Pyro", "Cryo"], needs_shielder=True,
      preferred_reactions=["vaporize", "melt", "overload", "stellar-swirl"], tip="Stay shielded against his crisp multi-hit combo chains."),
    b("Tupu's Lushness", "local_legend", "Natlan", subtitle="Local Legend · Duelist Series III",
      high_res=["Electro"], break_elements=["Pyro", "Cryo", "Dendro"], needs_healer=True,
      preferred_reactions=["vaporize", "melt", "stellar-swirl", "spread"], tip="Shatter Electro-charged barriers rapidly with Pyro/Cryo/Dendro."),

    # ==================== LOCAL LEGENDS — NOD-KRAI (7) ====================
    b("Sigurd", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      needs_healer=True, needs_shielder=True,
      preferred_reactions=["lunar-bloom", "lunar-charged", "stellar-swirl", "overload"], tip="Relentless melee pressure — Lunar teams with strong sustain excel."),
    b("Crab Tsar", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      high_res=["Hydro"], needs_geo_or_claymore=True,
      preferred_reactions=["lunar-bloom", "hyperbloom", "stellar-conduct", "overload"], tip="Crack its heavy shell with Lunar-Bloom/Hyperbloom/heavy hits."),
    b("Raskolnikov", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      break_elements=["Electro", "Hydro"], needs_shielder=True,
      preferred_reactions=["lunar-charged", "electro-charged", "overload", "vaporize"], tip="Break shields swiftly with Electro/Hydro Lunar-Charged ticks."),
    b("Hiljetta", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      needs_healer=True,
      preferred_reactions=["lunar-bloom", "lunar-charged", "stellar-swirl", "vaporize"], tip="Keep healing active through sustained AoE barrages."),
    b("Hexadecatonic Mandragora", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      high_res=["Dendro"], break_elements=["Pyro", "Electro"], needs_healer=True,
      preferred_reactions=["overload", "vaporize", "lunar-charged", "aggravate"], tip="High Dendro RES — Pyro/Electro shreds it fastest."),
    b("The Homesick Lone Wolf", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      needs_shielder=True, needs_healer=True,
      preferred_reactions=["stellar-swirl", "stellar-conduct", "overload", "vaporize"], tip="Fast lunges and bleed pressure — pair shields or strong healing with single-target DPS."),
    b("Mushteshir", "local_legend", "Nod-Krai", subtitle="Local Legend · Nod-Krai",
      needs_healer=True,
      preferred_reactions=["lunar-bloom", "lunar-charged", "vaporize", "overload"], tip="Bring balanced sustain and high sustained reaction damage."),

    # ==================== LOCAL LEGENDS — SNEZHNAYA (6) ====================
    b("Churin", "local_legend", "Snezhnaya", subtitle="Local Legend · Valiant Chronicles (v7.0)",
      needs_shielder=True, needs_healer=True,
      preferred_reactions=["stellar-swirl", "stellar-conduct", "overload", "vaporize"], tip="Valiant Chronicles duel — bring your peak single-target team with solid sustain."),
    b("Bandersnatch", "local_legend", "Snezhnaya", subtitle="Local Legend · Valiant Chronicles (v7.0)",
      needs_healer=True,
      preferred_reactions=["stellar-swirl", "stellar-conduct", "lunar-bloom", "overload"], tip="Fast aggressive strikes; dodge/heal cleanly and burst during staggers."),
    b("Furiosa", "local_legend", "Snezhnaya", subtitle="Local Legend · Valiant Chronicles (v7.0)",
      needs_shielder=True, needs_healer=True,
      preferred_reactions=["stellar-swirl", "vaporize", "overload", "lunar-charged"], tip="High fury damage output — sturdy shields and healers are essential."),
    b("Elder Blighttree", "local_legend", "Snezhnaya", subtitle="Local Legend · Valiant Chronicles (v7.2)",
      high_res=["Dendro"], break_elements=["Pyro"], needs_healer=True,
      preferred_reactions=["overload", "vaporize", "mono-pyro", "stellar-swirl"], tip="High Dendro RES — Pyro reactions cut through its blight shields rapidly."),
    b("Ancient Ironquill", "local_legend", "Snezhnaya", subtitle="Local Legend · Valiant Chronicles (v7.2)",
      needs_geo_or_claymore=True, needs_shielder=True,
      preferred_reactions=["overload", "lunar-crystallize", "stellar-swirl", "vaporize"], tip="Shatter hardened ironquills with heavy hits, Geo, or Overload."),
    b("Rowdy Beast Host", "local_legend", "Snezhnaya", subtitle="Local Legend · Valiant Chronicles (v7.2)",
      needs_healer=True, needs_shielder=True,
      preferred_reactions=["stellar-swirl", "overload", "lunar-charged", "vaporize"], tip="Pack encounter — AoE reaction uptime plus comfortable sustain."),
]


def render_html(title: str, breadcrumb: str, description: str, page_category: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="description" content="{html.escape(description)}" />
  <title>{html.escape(title)} — In-Game Archive</title>
  <link rel="icon" type="image/svg+xml" href="./assets/brand/logo.svg" />
  <link rel="stylesheet" href="./ingame.css?v=4" />
  <link rel="stylesheet" href="./auto-builder.css?v=5" />
</head>
<body class="auto-body" data-screen="teams">
  <div class="sky-backdrop" aria-hidden="true">
    <div class="sky-glow"></div>
    <div class="stars-layer stars-sm"></div>
    <div class="stars-layer stars-lg"></div>
    <div class="element-aura"></div>
  </div>

  <header class="hud-top">
    <div class="hud-left">
      <div class="hud-crest hud-crest-auto" aria-hidden="true">
        <img src="./assets/brand/logo.svg" alt="" width="24" height="24" />
      </div>
      <div class="hud-title-wrap">
        <span class="hud-breadcrumb">{html.escape(breadcrumb)}</span>
        <span class="hud-sub" id="hud-sub">Loading archive…</span>
      </div>
    </div>

    <nav class="hud-center hud-inv-tabs" aria-label="Archive Navigation">
      <a class="inv-tab-btn" data-screen-link="characters" href="./index.html?screen=characters">Characters</a>
      <a class="inv-tab-btn" data-screen-link="weapons" href="./index.html?screen=weapons">Weapons</a>
      <a class="inv-tab-btn" data-screen-link="artifacts" href="./index.html?screen=artifacts">Artifacts</a>
      <a class="inv-tab-btn" data-screen-link="devitems" href="./index.html?screen=devitems">Dev Items</a>
      <a class="inv-tab-btn" data-screen-link="materials" href="./index.html?screen=materials">Materials</a>
      <a class="inv-tab-btn" data-screen-link="recipes" href="./index.html?screen=recipes">Food</a>
      <a class="inv-tab-btn" data-screen-link="teams" href="./index.html?screen=teams">Teams</a>
      <a class="inv-tab-btn" data-screen-link="wishes" href="./index.html?screen=wishes">Wishes</a>
      <a class="inv-tab-btn is-active" data-auto-hub="1" href="./auto-teams.html">Auto Builder</a>
    </nav>

    <div class="hud-right">
      <select id="boss-switcher" class="hud-select" aria-label="Switch boss" title="Jump to a boss"></select>
      <select id="account-switcher" class="hud-select" aria-label="Switch account"></select>
    </div>
  </header>

  <main id="boss-page-main" class="stage auto-stage" data-boss-category="{html.escape(page_category)}">
    <div class="auto-wrap"><div class="auto-empty-card">Computing boss counter teams…</div></div>
  </main>

  <script type="module" src="./auto-boss-page.js"></script>
</body>
</html>
"""


def main() -> None:
    # Ensure unique slugs
    seen = set()
    for boss in BOSSES:
        if boss["slug"] in seen:
            raise ValueError(f"Duplicate boss slug: {boss['slug']}")
        seen.add(boss["slug"])

    payload = json.dumps(BOSSES, indent=2, ensure_ascii=False) + "\n"
    for out_path in [ROOT / "data" / "ref" / "bosses.json", ROOT / "docs" / "data" / "bosses.json"]:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(payload, encoding="utf-8")

    docs = ROOT / "docs"
    # Clean up old per-boss HTML files (boss-*.html)
    removed = 0
    for old_file in docs.glob("boss-*.html"):
        old_file.unlink()
        removed += 1

    # Generate hub + 3 separated category HTML files
    pages = [
        ("auto-bosses.html", "All Boss Counter Teams", "Auto Builder / All Bosses", "all",
         "Automatically pick the #1 best counter team for every Weekly Boss, World Boss, and Local Legend."),
        ("bosses-weekly.html", "Weekly Boss Counter Teams", "Boss Counters / Weekly Bosses", "weekly",
         "Optimal counter teams and weekly 30-resin drop priority for all Genshin Impact Weekly Bosses."),
        ("bosses-world.html", "World Boss Counter Teams", "Boss Counters / World Bosses", "world",
         "Optimal counter teams for every Genshin Impact World Boss across all regions."),
        ("bosses-local-legends.html", "Local Legends Counter Teams", "Boss Counters / Local Legends", "local_legend",
         "Optimal counter teams for every Genshin Impact Local Legend across Fontaine, Natlan, Nod-Krai, and Snezhnaya."),
    ]
    for fname, title, crumb, cat, desc in pages:
        (docs / fname).write_text(render_html(title, crumb, desc, cat), encoding="utf-8")

    counts = {c: sum(1 for x in BOSSES if x["category"] == c) for c in ("weekly", "world", "local_legend")}
    print(f"Removed {removed} old boss-*.html files. Wrote bosses.json + 4 pages ({counts}).")


if __name__ == "__main__":
    main()

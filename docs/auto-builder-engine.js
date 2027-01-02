/**
 * Auto Team Builder Engine — Pure ES Module (Zero DOM dependencies)
 *
 * 3-stage heuristic optimizer that generates the #1 best team for each reaction
 * using the active account's characters, weapons, and artifacts.
 *
 * Stage 1: Score owned characters & enumerate valid 4-character compositions.
 * Stage 2: Exclusively assign best matching weapons per slot.
 * Stage 3: Exclusively assign best artifact 4pc / 2pc+2pc / rainbow loadouts per slot.
 */

export const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];

const VALID_SCHEMA_ROLES = new Set([
  'on_field_dps',
  'off_field_dps',
  'driver',
  'buffer',
  'healer',
  'shielder',
  'flex',
]);

const DEFAULT_NON_STACKING_4PC = new Set([
  'DeepwoodMemories',
  'Instructor',
  'NoblesseOblige',
  'ScrollOfTheHeroOfCinderCity',
  'TenacityOfTheMillelith',
  'HeartOfTheFurnace',
  'SilkenMoonsSerenade',
]);

const DEFAULT_ER_2PC_SETS = new Set([
  'EmblemOfSeveredFate',
  'EmpyreanSojourn',
  'CelestialGift',
  'Scholar',
  'SilkenMoonsSerenade',
  'TheExile',
]);

const EM_2PC_SETS = new Set([
  'AubadeOfMorningstarAndMoon',
  'FlowerOfParadiseLost',
  'GildedDreams',
  'NightOfTheSkysUnveiling',
  'WanderersTroupe',
]);

const ATK_2PC_SETS = new Set([
  'ADayCarvedFromRisingWinds',
  'BraveHeart',
  'DisenchantmentInDeepShadow',
  'EpochalAdvent',
  'FragmentOfHarmonicWhimsy',
  'GladiatorsFinale',
  'HeartOfTheFurnace',
  'NighttimeWhispersInTheEchoingWoods',
  'ScarletProof',
  'ShimenawasReminiscence',
]);

const HEAL_2PC_SETS = new Set(['MaidenBeloved', 'OceanHuedClam']);
const HP_2PC_SETS = new Set(['TenacityOfTheMillelith', 'VourukashasGlow']);
const DEF_2PC_SETS = new Set(['HuskOfOpulentDreams', 'DefenderWill']);

const ELEM_DMG_2PC_SET = {
  Pyro: 'CrimsonWitchOfFlames',
  Hydro: 'HeartOfDepth',
  Cryo: 'BlizzardStrayer',
  Electro: 'ThunderingFury',
  Anemo: 'ViridescentVenerer',
  Geo: 'ArchaicPetra',
  Dendro: 'DeepwoodMemories',
};

const ELEM_TO_DMG_STAT = {
  Pyro: 'pyro_dmg_',
  Hydro: 'hydro_dmg_',
  Cryo: 'cryo_dmg_',
  Electro: 'electro_dmg_',
  Anemo: 'anemo_dmg_',
  Geo: 'geo_dmg_',
  Dendro: 'dendro_dmg_',
};

const MAX_5STAR_ROLL = {
  critRate_: 3.89,
  critDMG_: 7.77,
  atk_: 5.83,
  hp_: 5.83,
  def_: 7.29,
  enerRech_: 6.48,
  eleMas: 23.31,
};

const MAX_MAIN_STAT_5STAR = {
  hp: 4780,
  atk: 311,
  hp_: 46.6,
  atk_: 46.6,
  def_: 58.3,
  eleMas: 186.5,
  enerRech_: 51.8,
  heal_: 35.9,
  critRate_: 31.1,
  critDMG_: 62.2,
  pyro_dmg_: 46.6,
  hydro_dmg_: 46.6,
  cryo_dmg_: 46.6,
  electro_dmg_: 46.6,
  anemo_dmg_: 46.6,
  geo_dmg_: 46.6,
  dendro_dmg_: 46.6,
  physical_dmg_: 58.3,
};

const SCALING_TO_SUB = {
  ATK: 'atk_',
  HP: 'hp_',
  DEF: 'def_',
  EM: 'eleMas',
  ER: 'enerRech_',
};

export const RESONANCE_DESC = {
  Pyro: 'ATK +25% (Fervent Flames)',
  Hydro: 'Max HP +25% (Soothing Water)',
  Cryo: 'CRIT Rate +15% vs Cryo/Frozen (Shattering Ice)',
  Electro: 'Extra Electro particles (High Voltage)',
  Anemo: 'CD -5%, Stamina -15%, SPD +10% (Impetuous Winds)',
  Geo: 'Shield +15%, DMG +15% while shielded (Enduring Rock)',
  Dendro: 'EM +50 to +100 on reactions (Sprawling Greenery)',
  ProtectiveCanopy: 'All Elemental RES +15% (Protective Canopy)',
};

/**
 * Curated fallback kit metadata for well-known characters not yet in
 * `data/overrides/character-meta.json`. Values in `char.team_meta` always take precedence.
 */
export const BUILTIN_CHAR_FALLBACKS = {
  Chevreuse: { primary_role: 'buffer', roles: ['buffer', 'healer'], scaling_stats: ['HP', 'ER'], burst_cost: 60, off_field_app: false, default_er_target: 140, archetypes: ['Overload'] },
  Xingqiu: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'battery'], scaling_stats: ['ATK', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 195, archetypes: ['Vaporize', 'Hyperbloom', 'Bloom', 'Electro-Charged', 'Quickbloom', 'Freeze'] },
  Sucrose: { primary_role: 'driver', roles: ['driver', 'buffer', 'grouping'], scaling_stats: ['EM', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 140, archetypes: ['Swirl', 'Vaporize', 'Melt', 'Aggravate', 'Electro-Charged', 'Taser', 'Hyperbloom'] },
  KukiShinobu: { primary_role: 'healer', roles: ['healer', 'off_field_dps'], scaling_stats: ['EM', 'HP'], burst_cost: 60, off_field_app: true, default_er_target: 110, archetypes: ['Hyperbloom', 'Quickbloom', 'Aggravate', 'Overload'] },
  Beidou: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'shielder'], scaling_stats: ['ATK', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 185, archetypes: ['Electro-Charged', 'Taser', 'Aggravate', 'Overload'] },
  Faruzan: { primary_role: 'buffer', roles: ['buffer', 'grouping'], scaling_stats: ['ER', 'ATK'], burst_cost: 80, off_field_app: true, default_er_target: 220, archetypes: ['Hypercarry', 'Swirl', 'Stellar Swirl'] },
  Rosaria: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'battery'], scaling_stats: ['ATK', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 155, archetypes: ['Freeze', 'Melt'] },
  Kaeya: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'battery'], scaling_stats: ['ATK', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 160, archetypes: ['Freeze', 'Melt'] },
  Layla: { primary_role: 'shielder', roles: ['shielder', 'off_field_dps'], scaling_stats: ['HP', 'ER'], burst_cost: 40, off_field_app: true, default_er_target: 130, archetypes: ['Freeze', 'Melt', 'Hypercarry'] },
  Charlotte: { primary_role: 'healer', roles: ['healer'], scaling_stats: ['ATK', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 195, archetypes: ['Freeze', 'Melt', 'Stellar Swirl'] },
  Mika: { primary_role: 'healer', roles: ['healer', 'buffer'], scaling_stats: ['HP', 'ER'], burst_cost: 70, off_field_app: false, default_er_target: 185, archetypes: ['Freeze', 'Hypercarry'] },
  Chongyun: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['ATK', 'ER'], burst_cost: 40, off_field_app: false, default_er_target: 130, archetypes: ['Melt', 'Freeze'] },
  Freminet: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['ATK'], burst_cost: 60, off_field_app: false, default_er_target: 120, archetypes: ['Freeze', 'Stellar-Conduct'] },
  Yaoyao: { primary_role: 'healer', roles: ['healer', 'off_field_dps'], scaling_stats: ['HP', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 155, archetypes: ['Aggravate', 'Spread', 'Bloom', 'Hyperbloom', 'Quickbloom'] },
  Collei: { primary_role: 'off_field_dps', roles: ['off_field_dps'], scaling_stats: ['ATK', 'EM', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 175, archetypes: ['Bloom', 'Hyperbloom', 'Aggravate', 'Spread', 'Quickbloom'] },
  Kirara: { primary_role: 'shielder', roles: ['shielder'], scaling_stats: ['HP', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 140, archetypes: ['Aggravate', 'Spread', 'Bloom', 'Quickbloom'] },
  Kaveh: { primary_role: 'driver', roles: ['driver', 'on_field_dps'], scaling_stats: ['EM', 'ER'], burst_cost: 80, off_field_app: false, default_er_target: 170, archetypes: ['Bloom', 'Hyperbloom'] },
  Nahida: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['EM', 'ER'], burst_cost: 50, off_field_app: true, default_er_target: 130, archetypes: ['Hyperbloom', 'Bloom', 'Quickbloom', 'Aggravate', 'Spread', 'Burnvape', 'Lunar-Bloom'] },
  KujouSara: { primary_role: 'buffer', roles: ['buffer'], scaling_stats: ['ATK', 'ER'], burst_cost: 80, off_field_app: false, default_er_target: 195, archetypes: ['Hypercarry', 'Overload', 'Aggravate'] },
  Dori: { primary_role: 'healer', roles: ['healer', 'battery'], scaling_stats: ['HP', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 190, archetypes: ['Aggravate', 'Electro-Charged', 'Quickbloom', 'Hyperbloom'] },
  Keqing: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['ATK', 'EM'], burst_cost: 40, off_field_app: false, default_er_target: 110, archetypes: ['Aggravate', 'Quickbloom'] },
  Sethos: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['EM', 'ER'], burst_cost: 60, off_field_app: false, default_er_target: 145, archetypes: ['Aggravate', 'Overload'] },
  Lisa: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['EM', 'ER', 'ATK'], burst_cost: 80, off_field_app: true, default_er_target: 190, archetypes: ['Aggravate', 'Hyperbloom', 'Overload', 'Electro-Charged'] },
  Razor: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['ATK', 'EM'], burst_cost: 80, off_field_app: false, default_er_target: 135, archetypes: ['Overload', 'Hyperbloom', 'Stellar-Conduct'] },
  Gorou: { primary_role: 'buffer', roles: ['buffer', 'healer'], scaling_stats: ['DEF', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 195, archetypes: ['Mono Geo', 'Lunar-Crystallize'] },
  YunJin: { primary_role: 'buffer', roles: ['buffer'], scaling_stats: ['DEF', 'ER'], burst_cost: 60, off_field_app: false, default_er_target: 190, archetypes: ['Hypercarry', 'Mono Geo', 'Vaporize'] },
  Illuga: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['DEF', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 150, archetypes: ['Mono Geo', 'Lunar-Crystallize'] },
  LanYan: { primary_role: 'shielder', roles: ['shielder', 'driver'], scaling_stats: ['ATK', 'EM'], burst_cost: 60, off_field_app: false, default_er_target: 145, archetypes: ['Swirl', 'Vaporize', 'Melt', 'Aggravate', 'Electro-Charged'] },
  Lynette: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['ATK', 'ER'], burst_cost: 70, off_field_app: true, default_er_target: 175, archetypes: ['Swirl', 'Freeze', 'Vaporize', 'Melt'] },
  Sayu: { primary_role: 'healer', roles: ['healer', 'driver'], scaling_stats: ['EM', 'ATK', 'ER'], burst_cost: 80, off_field_app: true, default_er_target: 175, archetypes: ['Swirl', 'Electro-Charged', 'Aggravate', 'Freeze'] },
  ShikanoinHeizou: { primary_role: 'driver', roles: ['driver', 'on_field_dps'], scaling_stats: ['ATK', 'EM'], burst_cost: 40, off_field_app: false, default_er_target: 120, archetypes: ['Swirl', 'Electro-Charged', 'Taser'] },
  Gaming: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['ATK', 'EM'], burst_cost: 60, off_field_app: false, default_er_target: 125, archetypes: ['Vaporize', 'Melt', 'Overload'] },
  Yanfei: { primary_role: 'on_field_dps', roles: ['on_field_dps', 'shielder'], scaling_stats: ['ATK', 'EM'], burst_cost: 80, off_field_app: false, default_er_target: 140, archetypes: ['Vaporize', 'Melt', 'Overload', 'Mono Pyro'] },
  Amber: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['ATK', 'ER'], burst_cost: 40, off_field_app: false, default_er_target: 140, archetypes: ['Melt', 'Vaporize', 'Mono Pyro'] },
  HuTao: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['HP', 'EM'], burst_cost: 60, off_field_app: false, default_er_target: 110, archetypes: ['Vaporize', 'Melt', 'Burnvape'] },
  Candace: { primary_role: 'buffer', roles: ['buffer', 'off_field_dps'], scaling_stats: ['HP', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 185, archetypes: ['Bloom', 'Hyperbloom', 'Vaporize'] },
  Dahlia: { primary_role: 'shielder', roles: ['shielder', 'buffer'], scaling_stats: ['HP', 'ER'], burst_cost: 60, off_field_app: true, default_er_target: 165, archetypes: ['Freeze', 'Vaporize', 'Electro-Charged'] },
  Valeriy: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['ATK'], burst_cost: 60, off_field_app: false, default_er_target: 125, archetypes: ['Overload', 'Electro-Charged', 'Aggravate'] },
  Aloy: { primary_role: 'on_field_dps', roles: ['on_field_dps'], scaling_stats: ['ATK'], burst_cost: 40, off_field_app: false, default_er_target: 120, archetypes: ['Melt', 'Freeze'] },
  TravelerDendro: { primary_role: 'off_field_dps', roles: ['off_field_dps', 'buffer'], scaling_stats: ['ER', 'EM'], burst_cost: 80, off_field_app: true, default_er_target: 200, archetypes: ['Hyperbloom', 'Bloom', 'Aggravate', 'Spread', 'Quickbloom'] },
};

/**
 * Full catalog of 20 reaction archetypes — each has its own dedicated page.
 */
export const REACTIONS = [
  // Amplifying
  {
    id: 'vaporize',
    name: 'Vaporize',
    slug: 'vaporize',
    page: './auto-vaporize.html',
    category: 'Amplifying',
    elements: ['Hydro', 'Pyro'],
    accent: '#4f9cff',
    shortDesc: 'Pyro × Hydro multiplicative 1.5× / 2× hits.',
    howItWorks: 'Pairs a Hydro or Pyro carry with reliable off-field aura application so every heavy hit triggers Vaporize, amplified by RES shred and ATK/EM buffs.',
    requiredElements: ['Hydro', 'Pyro'],
    preferredArchetypes: ['Vaporize', 'Burnvape', 'Nuke'],
    emWeighted: false,
    preferredCarrySets: ['ObsidianCodex', 'CrimsonWitchOfFlames', 'HeartOfDepth', 'MarechausseeHunter', 'ShimenawasReminiscence'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'ViridescentVenerer', 'TenacityOfTheMillelith', 'Instructor'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'ObsidianCodex', 'CrimsonWitchOfFlames'],
  },
  {
    id: 'melt',
    name: 'Melt',
    slug: 'melt',
    page: './auto-melt.html',
    category: 'Amplifying',
    elements: ['Cryo', 'Pyro'],
    accent: '#ff6b6b',
    shortDesc: 'Pyro × Cryo 1.5× / 2× burst & charge melts.',
    howItWorks: 'Stacks Cryo and Pyro aura uptime for high-multiplier Melt reactions, backed by Cryo Resonance, Noblesse/Scroll buffs, and EM substats.',
    requiredElements: ['Cryo', 'Pyro'],
    preferredArchetypes: ['Melt', 'Nuke'],
    emWeighted: false,
    preferredCarrySets: ['ObsidianCodex', 'CrimsonWitchOfFlames', 'BlizzardStrayer', 'MarechausseeHunter', 'WanderersTroupe'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'ViridescentVenerer', 'TenacityOfTheMillelith'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'CrimsonWitchOfFlames'],
  },
  {
    id: 'burnvape',
    name: 'Burnvape',
    slug: 'burnvape',
    page: './auto-burnvape.html',
    category: 'Amplifying',
    elements: ['Hydro', 'Pyro', 'Dendro'],
    accent: '#f59e0b',
    shortDesc: 'Burning maintains a sticky Pyro aura for Hydro carries.',
    howItWorks: 'Uses Dendro + Pyro to sustain Burning so a Hydro carry (like Mualani) consistently lands 2× Forward-Vaporize hits without aura loss.',
    requiredElements: ['Hydro', 'Pyro', 'Dendro'],
    preferredArchetypes: ['Burnvape', 'Vaporize'],
    emWeighted: true,
    preferredCarrySets: ['ObsidianCodex', 'HeartOfDepth', 'MarechausseeHunter'],
    preferredSupportSets: ['DeepwoodMemories', 'ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'Instructor'],
    preferredSubDpsSets: ['ObsidianCodex', 'DeepwoodMemories', 'GoldenTroupe', 'EmblemOfSeveredFate'],
  },
  // Transformative
  {
    id: 'overload',
    name: 'Overload',
    slug: 'overload',
    page: './auto-overload.html',
    category: 'Transformative',
    elements: ['Pyro', 'Electro'],
    accent: '#d946ef',
    shortDesc: 'Explosive Pyro + Electro AoE with Chevreuse/Iansan shred.',
    howItWorks: 'Combines sustained Pyro and Electro hits for explosive AoE damage, strongly rewarding Pyro/Electro buffers like Chevreuse, Iansan, Bennett, and Mavuika.',
    requiredElements: ['Pyro', 'Electro'],
    preferredArchetypes: ['Overload'],
    emWeighted: false,
    specialRule: 'chevreuse_overload',
    preferredCarrySets: ['LongNightsOath', 'FragmentOfHarmonicWhimsy', 'ObsidianCodex', 'CrimsonWitchOfFlames', 'ThunderingFury'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'TenacityOfTheMillelith', 'SongOfDaysPast'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'ObsidianCodex'],
  },
  {
    id: 'electro-charged',
    name: 'Electro-Charged',
    slug: 'electro-charged',
    page: './auto-electro-charged.html',
    category: 'Transformative',
    elements: ['Electro', 'Hydro'],
    accent: '#818cf8',
    shortDesc: 'Dual-aura Taser chains with Anemo Swirl driving.',
    howItWorks: 'Keeps both Electro and Hydro auras active simultaneously so off-field arcs and Anemo drivers trigger constant multi-target reactions and VV shred.',
    requiredElements: ['Electro', 'Hydro'],
    preferredArchetypes: ['Electro-Charged', 'Taser', 'Taser Driver', 'Lunar-Charged'],
    emWeighted: true,
    preferredCarrySets: ['ViridescentVenerer', 'ThunderingFury', 'LongNightsOath', 'FragmentOfHarmonicWhimsy'],
    preferredSupportSets: ['ViridescentVenerer', 'ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'TenacityOfTheMillelith'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'AubadeOfMorningstarAndMoon', 'ThunderingFury'],
  },
  {
    id: 'freeze',
    name: 'Freeze',
    slug: 'freeze',
    page: './auto-freeze.html',
    category: 'Transformative',
    elements: ['Cryo', 'Hydro'],
    accent: '#67d4f6',
    shortDesc: 'Perma-Freeze crowd control with Cryo CRIT stacking.',
    howItWorks: 'Freezes enemies using Hydro + Cryo for safe rotations, Cryo Resonance (+15% CR), and Hydro/Cryo shred from Escoffier, Xilonen, or VV Anemo.',
    requiredElements: ['Cryo', 'Hydro'],
    preferredArchetypes: ['Freeze'],
    emWeighted: false,
    preferredCarrySets: ['BlizzardStrayer', 'FinaleOfTheDeepGalleries', 'MarechausseeHunter', 'ScarletProof'],
    preferredSupportSets: ['ViridescentVenerer', 'ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'TenacityOfTheMillelith', 'HeartOfTheFurnace'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'BlizzardStrayer'],
  },
  {
    id: 'swirl',
    name: 'Swirl',
    slug: 'swirl',
    page: './auto-swirl.html',
    category: 'Transformative',
    elements: ['Anemo', 'Pyro'],
    accent: '#3dd9c4',
    shortDesc: 'EM-scaled Anemo spreads with 4pc Viridescent Venerer shred.',
    howItWorks: 'Drives high-EM Anemo swirls over PECH elements (Pyro/Hydro/Cryo/Electro) to shred enemy RES by 40% and chain multi-target AoE swirls.',
    requiredElements: ['Anemo'],
    anyOfElements: ['Pyro', 'Hydro', 'Cryo', 'Electro'],
    preferredArchetypes: ['Swirl', 'Taser', 'Hexerei'],
    emWeighted: true,
    preferredCarrySets: ['ViridescentVenerer', 'ScarletProof', 'DesertPavilionChronicle'],
    preferredSupportSets: ['ViridescentVenerer', 'NoblesseOblige', 'ScrollOfTheHeroOfCinderCity', 'HeartOfTheFurnace'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'AubadeOfMorningstarAndMoon'],
  },
  // Dendro
  {
    id: 'aggravate',
    name: 'Aggravate',
    slug: 'aggravate',
    page: './auto-aggravate.html',
    category: 'Dendro',
    elements: ['Electro', 'Dendro'],
    accent: '#c084fc',
    shortDesc: 'Quicken + Electro flat-DMG spikes amplified by CRIT & DMG%.',
    howItWorks: 'Maintains Quicken aura via Dendro + Electro so fast Electro hits trigger Aggravate, scaling with character level, EM, DMG%, and CRIT.',
    requiredElements: ['Electro', 'Dendro'],
    preferredArchetypes: ['Aggravate', 'Quickbloom'],
    emWeighted: true,
    preferredCarrySets: ['FragmentOfHarmonicWhimsy', 'ThunderingFury', 'LongNightsOath', 'GildedDreams'],
    preferredSupportSets: ['DeepwoodMemories', 'ViridescentVenerer', 'ScrollOfTheHeroOfCinderCity', 'NoblesseOblige'],
    preferredSubDpsSets: ['GoldenTroupe', 'ThunderingFury', 'DeepwoodMemories'],
  },
  {
    id: 'spread',
    name: 'Spread',
    slug: 'spread',
    page: './auto-spread.html',
    category: 'Dendro',
    elements: ['Dendro', 'Electro'],
    accent: '#4ade80',
    shortDesc: 'Quicken + Dendro flat-DMG carries boosted by Deepwood.',
    howItWorks: 'Uses off-field Electro to hold Quicken aura while a Dendro carry (e.g., Tighnari) triggers Spread with 4pc Deepwood RES shred and EM buffs.',
    requiredElements: ['Dendro', 'Electro'],
    preferredArchetypes: ['Spread', 'Quickswap'],
    emWeighted: true,
    preferredCarrySets: ['WanderersTroupe', 'GildedDreams', 'DeepwoodMemories'],
    preferredSupportSets: ['DeepwoodMemories', 'ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'Instructor', 'TenacityOfTheMillelith'],
    preferredSubDpsSets: ['GoldenTroupe', 'DeepwoodMemories', 'GildedDreams'],
  },
  {
    id: 'hyperbloom',
    name: 'Hyperbloom',
    slug: 'hyperbloom',
    page: './auto-hyperbloom.html',
    category: 'Dendro',
    elements: ['Dendro', 'Hydro', 'Electro'],
    accent: '#22c55e',
    shortDesc: 'Dendro Cores detonated by full-EM Electro homing missiles.',
    howItWorks: 'Generates Dendro Cores via Dendro + Hydro, then detonates them with an Electro trigger stacking pure Elemental Mastery and level 90 scaling.',
    requiredElements: ['Dendro', 'Hydro', 'Electro'],
    preferredArchetypes: ['Hyperbloom', 'Quickbloom', 'Bloom'],
    emWeighted: true,
    preferredCarrySets: ['FlowerOfParadiseLost', 'GildedDreams', 'DeepwoodMemories'],
    preferredSupportSets: ['DeepwoodMemories', 'SilkenMoonsSerenade', 'Instructor', 'NoblesseOblige'],
    preferredSubDpsSets: ['DeepwoodMemories', 'EmblemOfSeveredFate', 'AubadeOfMorningstarAndMoon', 'GoldenTroupe'],
  },
  {
    id: 'bloom',
    name: 'Bloom',
    slug: 'bloom',
    page: './auto-bloom.html',
    category: 'Dendro',
    elements: ['Dendro', 'Hydro'],
    accent: '#10b981',
    shortDesc: 'Rapid Dendro + Hydro Core generation with high EM.',
    howItWorks: 'Maximizes Hydro and Dendro aura application to flood the field with Dendro Cores, backed by Deepwood shred, EM buffs, and healing against self-damage.',
    requiredElements: ['Dendro', 'Hydro'],
    preferredArchetypes: ['Bloom', 'Lunar-Bloom'],
    emWeighted: true,
    preferredCarrySets: ['FlowerOfParadiseLost', 'GildedDreams', 'AubadeOfMorningstarAndMoon', 'NightOfTheSkysUnveiling'],
    preferredSupportSets: ['DeepwoodMemories', 'SilkenMoonsSerenade', 'MaidenBeloved', 'OceanHuedClam'],
    preferredSubDpsSets: ['AubadeOfMorningstarAndMoon', 'DeepwoodMemories', 'EmblemOfSeveredFate'],
  },
  {
    id: 'quickbloom',
    name: 'Quickbloom',
    slug: 'quickbloom',
    page: './auto-quickbloom.html',
    category: 'Dendro',
    elements: ['Dendro', 'Hydro', 'Electro'],
    accent: '#a3e635',
    shortDesc: 'Hybrid Quicken + controlled Hyperbloom core triggers.',
    howItWorks: 'Balances slow/controlled Hydro with steady Dendro and Electro so carries keep Aggravate/Spread uptime while picking up bonus Hyperbloom cores.',
    requiredElements: ['Dendro', 'Hydro', 'Electro'],
    preferredArchetypes: ['Quickbloom', 'Aggravate', 'Hyperbloom'],
    emWeighted: true,
    preferredCarrySets: ['FragmentOfHarmonicWhimsy', 'GildedDreams', 'ThunderingFury', 'WanderersTroupe'],
    preferredSupportSets: ['DeepwoodMemories', 'SilkenMoonsSerenade', 'ScrollOfTheHeroOfCinderCity', 'NoblesseOblige'],
    preferredSubDpsSets: ['GoldenTroupe', 'DeepwoodMemories', 'AubadeOfMorningstarAndMoon'],
  },
  // Lunar / Stellar
  {
    id: 'lunar-bloom',
    name: 'Lunar-Bloom',
    slug: 'lunar-bloom',
    page: './auto-lunar-bloom.html',
    category: 'Lunar / Stellar',
    elements: ['Hydro', 'Dendro'],
    accent: '#2dd4bf',
    shortDesc: 'Moon-blessed Bloom scaling with EM, HP & Serenade/Aubade sets.',
    howItWorks: 'Builds around Lunar-Bloom enablers (Columbina, Lauma, Aino) with high EM and HP, stacking Aubade of Morningstar and Moon + Silken Moon\'s Serenade.',
    requiredElements: ['Hydro', 'Dendro'],
    preferredArchetypes: ['Lunar-Bloom', 'Bloom'],
    emWeighted: true,
    preferredCarrySets: ['AubadeOfMorningstarAndMoon', 'NightOfTheSkysUnveiling', 'FlowerOfParadiseLost'],
    preferredSupportSets: ['SilkenMoonsSerenade', 'DeepwoodMemories', 'ViridescentVenerer'],
    preferredSubDpsSets: ['AubadeOfMorningstarAndMoon', 'SilkenMoonsSerenade', 'DeepwoodMemories'],
  },
  {
    id: 'lunar-charged',
    name: 'Lunar-Charged',
    slug: 'lunar-charged',
    page: './auto-lunar-charged.html',
    category: 'Lunar / Stellar',
    elements: ['Electro', 'Hydro'],
    accent: '#60a5fa',
    shortDesc: 'Moonsign Electro-Charged powered by Columbina & Electro carries.',
    howItWorks: 'Combines Lunar-Charged Hydro enablers (Columbina/Aino) with strong Electro carries and Anemo/Electro buffers to amplify thundercloud ticks.',
    requiredElements: ['Electro', 'Hydro'],
    preferredArchetypes: ['Lunar-Charged', 'Electro-Charged', 'Taser'],
    emWeighted: true,
    preferredCarrySets: ['LongNightsOath', 'AubadeOfMorningstarAndMoon', 'FragmentOfHarmonicWhimsy', 'NightOfTheSkysUnveiling'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'ViridescentVenerer', 'SilkenMoonsSerenade', 'NoblesseOblige'],
    preferredSubDpsSets: ['AubadeOfMorningstarAndMoon', 'GoldenTroupe', 'SilkenMoonsSerenade'],
  },
  {
    id: 'lunar-crystallize',
    name: 'Lunar-Crystallize',
    slug: 'lunar-crystallize',
    page: './auto-lunar-crystallize.html',
    category: 'Lunar / Stellar',
    elements: ['Geo', 'Hydro'],
    accent: '#f0c056',
    shortDesc: 'DEF/EM Geo Lunar-Crystallize with Linnea, Kachina & Hydro.',
    howItWorks: 'Pairs Lunar-Crystallize Geo specialists (Linnea, Kachina) with Hydro/PECH off-field application to generate empowered Lunar-Crystallize wards and burst DMG.',
    requiredElements: ['Geo'],
    anyOfElements: ['Hydro', 'Pyro', 'Cryo', 'Electro'],
    preferredArchetypes: ['Lunar-Crystallize', 'Geo', 'Mono Geo'],
    emWeighted: false,
    preferredCarrySets: ['AubadeOfMorningstarAndMoon', 'HuskOfOpulentDreams', 'NightOfTheSkysUnveiling'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'SilkenMoonsSerenade', 'NoblesseOblige', 'TenacityOfTheMillelith'],
    preferredSubDpsSets: ['AubadeOfMorningstarAndMoon', 'GoldenTroupe', 'HuskOfOpulentDreams'],
  },
  {
    id: 'stellar-swirl',
    name: 'Stellar Swirl',
    slug: 'stellar-swirl',
    page: './auto-stellar-swirl.html',
    category: 'Lunar / Stellar',
    elements: ['Anemo', 'Cryo'],
    accent: '#5eead4',
    shortDesc: 'Stellar Glimmer Anemo + Cryo hypercarry with Scarlet Proof.',
    howItWorks: 'Unites Anemo Stellar carries (Vesna) with Cryo Stellar enablers (Odette, Anastasya, TravelerCryo) and VV sustain, stacking 4pc Scarlet Proof + 4pc Heart of the Furnace.',
    requiredElements: ['Anemo', 'Cryo'],
    preferredArchetypes: ['Stellar Swirl'],
    emWeighted: false,
    preferredCarrySets: ['ScarletProof', 'ViridescentVenerer'],
    preferredSupportSets: ['HeartOfTheFurnace', 'ViridescentVenerer', 'TenacityOfTheMillelith', 'NoblesseOblige'],
    preferredSubDpsSets: ['HeartOfTheFurnace', 'GoldenTroupe', 'ScarletProof'],
  },
  {
    id: 'stellar-conduct',
    name: 'Stellar-Conduct',
    slug: 'stellar-conduct',
    page: './auto-stellar-conduct.html',
    category: 'Lunar / Stellar',
    elements: ['Electro', 'Cryo'],
    accent: '#a78bfa',
    shortDesc: 'Stellar Glimmer Electro + Cryo team led by Mitya & Odette.',
    howItWorks: 'Replaces classic Superconduct with Stellar-Conduct scaling using Electro carries (Mitya) plus Cryo Stellar Glimmer buffers (Odette, Anastasya, TravelerCryo) and sustain.',
    requiredElements: ['Electro', 'Cryo'],
    preferredArchetypes: ['Stellar-Conduct'],
    emWeighted: false,
    preferredCarrySets: ['ScarletProof', 'DisenchantmentInDeepShadow', 'EpochalAdvent', 'ThunderingFury'],
    preferredSupportSets: ['HeartOfTheFurnace', 'TenacityOfTheMillelith', 'NoblesseOblige', 'ScrollOfTheHeroOfCinderCity'],
    preferredSubDpsSets: ['HeartOfTheFurnace', 'GoldenTroupe', 'AubadeOfMorningstarAndMoon'],
  },
  // Mono & Hypercarry
  {
    id: 'mono-pyro',
    name: 'Mono Pyro',
    slug: 'mono-pyro',
    page: './auto-mono-pyro.html',
    category: 'Mono & Hypercarry',
    elements: ['Pyro'],
    accent: '#fb7185',
    shortDesc: '3+ Pyro battery loop + Xilonen/Anemo RES shred.',
    howItWorks: 'Stacks Pyro characters for effortless energy funnelling and Pyro Resonance (+25% ATK), paired with a universal shredder (Xilonen or VV Anemo).',
    requiredElements: ['Pyro'],
    minElementCount: { Pyro: 3 },
    preferredArchetypes: ['Mono Pyro', 'Vaporize', 'Overload'],
    emWeighted: false,
    preferredCarrySets: ['ObsidianCodex', 'ShimenawasReminiscence', 'CrimsonWitchOfFlames', 'MarechausseeHunter'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'ViridescentVenerer'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate', 'ObsidianCodex'],
  },
  {
    id: 'mono-geo',
    name: 'Mono Geo',
    slug: 'mono-geo',
    page: './auto-mono-geo.html',
    category: 'Mono & Hypercarry',
    elements: ['Geo'],
    accent: '#eab308',
    shortDesc: 'Geo Resonance DEF-scaling squad with strong shields.',
    howItWorks: 'Stacks 3+ Geo characters to maximize Geo Resonance, Gorou/Xilonen/Kachina buffs, and self-sustaining particle generation.',
    requiredElements: ['Geo'],
    minElementCount: { Geo: 3 },
    preferredArchetypes: ['Mono Geo', 'Geo', 'Lunar-Crystallize'],
    emWeighted: false,
    preferredCarrySets: ['HuskOfOpulentDreams', 'MarechausseeHunter', 'RetracingBolide', 'GladiatorsFinale'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'TenacityOfTheMillelith', 'HuskOfOpulentDreams'],
    preferredSubDpsSets: ['HuskOfOpulentDreams', 'GoldenTroupe', 'AubadeOfMorningstarAndMoon'],
  },
  {
    id: 'hypercarry',
    name: 'Hypercarry',
    slug: 'hypercarry',
    page: './auto-hypercarry.html',
    category: 'Mono & Hypercarry',
    elements: ['Adaptive'],
    accent: '#e6be6a',
    shortDesc: 'Single strongest carry funnelled by 3 dedicated buffers/sustain.',
    howItWorks: 'Finds your highest-ceiling on-field DPS regardless of element and surrounds them with the strongest available buffers, shredders, and sustain.',
    requiredElements: [],
    preferredArchetypes: ['Hypercarry', 'Nuke', 'Plunge'],
    emWeighted: false,
    preferredCarrySets: ['ObsidianCodex', 'LongNightsOath', 'ScarletProof', 'FragmentOfHarmonicWhimsy', 'MarechausseeHunter'],
    preferredSupportSets: ['ScrollOfTheHeroOfCinderCity', 'NoblesseOblige', 'TenacityOfTheMillelith', 'HeartOfTheFurnace', 'ViridescentVenerer'],
    preferredSubDpsSets: ['GoldenTroupe', 'EmblemOfSeveredFate'],
  },
];

export const REACTION_CATEGORIES = [
  'Amplifying',
  'Transformative',
  'Dendro',
  'Lunar / Stellar',
  'Mono & Hypercarry',
];

export function getReactionById(id) {
  return REACTIONS.find((r) => r.id === id) || null;
}

/**
 * Normalize character team metadata combining `char.team_meta`, built-in fallbacks,
 * and safe generic defaults.
 */
export function resolveCharMeta(ch) {
  const raw = ch?.team_meta || {};
  const fb = BUILTIN_CHAR_FALLBACKS[ch?.key] || null;
  const hasCurated = Array.isArray(raw.archetypes) && raw.archetypes.length > 0;

  const primaryRole = hasCurated
    ? (raw.primary_role || 'hybrid')
    : (fb?.primary_role || raw.primary_role || 'hybrid');

  const roles = hasCurated
    ? (raw.roles && raw.roles.length ? raw.roles : [primaryRole])
    : (fb?.roles || [primaryRole]);

  const scalingStats = hasCurated
    ? (raw.scaling_stats && raw.scaling_stats.length ? raw.scaling_stats : ['ATK'])
    : (fb?.scaling_stats || ['ATK']);

  const burstCost = hasCurated
    ? (Number.isFinite(raw.burst_cost) ? raw.burst_cost : 60)
    : (fb?.burst_cost ?? 60);

  const offFieldApp = hasCurated
    ? Boolean(raw.off_field_app)
    : (fb ? Boolean(fb.off_field_app) : false);

  const defaultErTarget = hasCurated
    ? Number(raw.default_er_target || 130)
    : Number(fb?.default_er_target || (burstCost >= 80 ? 175 : burstCost >= 60 ? 140 : 120));

  const archetypes = hasCurated ? raw.archetypes : (fb?.archetypes || []);

  return {
    primary_role: primaryRole,
    roles,
    scaling_stats: scalingStats,
    burst_cost: burstCost,
    off_field_app: offFieldApp,
    default_er_target: defaultErTarget,
    archetypes,
    notes: raw.notes || '',
    meta_source: hasCurated ? 'curated' : (fb ? 'inferred' : 'generic'),
  };
}

function toSchemaRole(primaryRole) {
  if (VALID_SCHEMA_ROLES.has(primaryRole)) return primaryRole;
  if (primaryRole === 'battery' || primaryRole === 'grouping') return 'buffer';
  if (primaryRole === 'hybrid') return 'off_field_dps';
  return 'flex';
}

function isSustainChar(meta) {
  return (
    meta.primary_role === 'healer' ||
    meta.primary_role === 'shielder' ||
    meta.roles.includes('healer') ||
    meta.roles.includes('shielder')
  );
}

function isOnFieldCarry(meta) {
  return meta.primary_role === 'on_field_dps' || meta.primary_role === 'driver';
}

function isPureOnFieldDps(meta) {
  return meta.primary_role === 'on_field_dps' && !meta.off_field_app;
}

function rolePriorityIndex(role) {
  switch (role) {
    case 'on_field_dps': return 0;
    case 'driver': return 1;
    case 'hybrid': return 2;
    case 'off_field_dps': return 3;
    case 'buffer': return 4;
    case 'battery': return 5;
    case 'grouping': return 5;
    case 'healer': return 6;
    case 'shielder': return 7;
    default: return 8;
  }
}

function getWeaponEr(wpn, constants) {
  if (!wpn || wpn.substat_key !== 'enerRech_') return 0;
  const maxEr = constants?.WEAPON_ER_MAX?.[wpn.key];
  if (!maxEr) return 0;
  const maxLv = (wpn.rarity || 4) <= 2 ? 70 : 90;
  const ratio = Math.max(0.25, Math.min(1, Number(wpn.level || 1) / maxLv));
  return +(maxEr * (0.217 + 0.783 * ratio)).toFixed(1);
}

function getWeaponMaxStatValue(wpn, weaponsMeta) {
  const wm = weaponsMeta?.[wpn.key];
  if (!wm?.statsByLv) return null;
  const lvKeys = Object.keys(wm.statsByLv).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!lvKeys.length) return null;
  let bestLv = lvKeys[0];
  for (const k of lvKeys) {
    if (k <= (wpn.level || 1)) bestLv = k;
  }
  return wm.statsByLv[String(bestLv)] || null;
}

function getArtMainStatValue(art) {
  const max5 = MAX_MAIN_STAT_5STAR[art.main_stat_key];
  if (!max5) return 0;
  const r = art.rarity || 5;
  const maxLv = r === 5 ? 20 : r === 4 ? 16 : r === 3 ? 12 : 8;
  const rarityScale = r === 5 ? 1 : r === 4 ? 0.75 : r === 3 ? 0.55 : 0.4;
  const lvScale = 0.15 + 0.85 * Math.min(1, Number(art.level || 0) / maxLv);
  return max5 * rarityScale * lvScale;
}

function getActiveSubstatValue(art, statKey) {
  let sum = 0;
  for (const s of (art.substats || [])) {
    if (!s.unactivated && s.key === statKey) sum += Number(s.value || 0);
  }
  return sum;
}

function computeCharInvestmentScore(ch) {
  const lv = Number(ch.level || 1);
  const asc = Number(ch.ascension || 0);
  const c = Number(ch.constellation || 0);
  const t = ch.talents || {};
  const avgTal = ((t.auto || 1) + (t.skill || 1) + (t.burst || 1)) / 3;

  let score = (lv / 90) * 28;
  score += (asc / 6) * 6;
  score += (Math.min(10, avgTal) / 10) * 10;
  score += Math.min(6, c) * 1.4;
  if (ch.build_status === 'built') score += 10;
  else if (ch.build_status === 'in_progress') score += 4;
  if (ch.rarity === 5) score += 2.2;
  return score;
}

function computeCharReactionScore(ch, meta, reaction) {
  let score = computeCharInvestmentScore(ch);
  const archs = new Set(meta.archetypes || []);

  // Exact reaction archetype match
  if (archs.has(reaction.name) || archs.has(reaction.id)) {
    score += 38;
  } else {
    let matchedPref = false;
    for (const p of (reaction.preferredArchetypes || [])) {
      if (archs.has(p)) {
        score += 20;
        matchedPref = true;
        break;
      }
    }
    if (!matchedPref && reaction.id === 'electro-charged' && archs.has('Taser')) score += 18;
  }

  // Element fit & off-element carry penalty
  if ((reaction.requiredElements || []).includes(ch.element)) {
    score += 12;
  } else if ((reaction.anyOfElements || []).includes(ch.element)) {
    score += 8;
  } else if (
    reaction.id !== 'hypercarry' &&
    isPureOnFieldDps(meta) &&
    !archs.has(reaction.name)
  ) {
    // Avoid picking an unrelated on-field DPS (e.g., Pyro carry in Spread or Geo carry in Bloom)
    score -= 26;
  }

  // Special kit bonuses
  if (reaction.id === 'overload' && ch.key === 'Chevreuse') score += 28;
  if (reaction.id === 'overload' && (ch.key === 'Iansan' || ch.key === 'Varesa' || ch.key === 'Mavuika')) score += 10;
  if (reaction.id === 'freeze' && ch.key === 'Escoffier') score += 24;
  if (reaction.id === 'lunar-bloom' && (ch.key === 'Columbina' || ch.key === 'Lauma' || ch.key === 'Aino')) score += 28;
  if (reaction.id === 'lunar-charged' && (ch.key === 'Columbina' || ch.key === 'Aino')) score += 24;
  if (reaction.id === 'lunar-crystallize' && (ch.key === 'Linnea' || ch.key === 'Kachina')) score += 28;
  if (reaction.id === 'stellar-swirl' && ['Vesna', 'Odette', 'Anastasya', 'TravelerCryo', 'Jahoda'].includes(ch.key)) score += 26;
  if (reaction.id === 'stellar-conduct' && ['Mitya', 'Odette', 'Anastasya', 'TravelerCryo', 'Alyosha'].includes(ch.key)) score += 26;
  if (reaction.id === 'burnvape' && ch.key === 'Mualani') score += 16;
  if (reaction.id === 'vaporize' && ['Mualani', 'Mavuika', 'Bennett', 'Xilonen', 'Xingqiu', 'HuTao', 'Columbina'].includes(ch.key)) score += 12;
  if (reaction.id === 'hyperbloom' && ['KukiShinobu', 'Nahida', 'Lauma', 'Xingqiu', 'Columbina'].includes(ch.key)) score += 18;
  if (reaction.id === 'mono-geo' && ['Gorou', 'Noelle', 'Linnea', 'Kachina', 'Xilonen', 'Illuga'].includes(ch.key)) score += 14;
  if (reaction.id === 'swirl' && ch.element === 'Anemo') score += 12;
  if (reaction.id === 'hypercarry' && ['Mavuika', 'Varesa', 'Mualani', 'Vesna', 'Clorinde', 'Mitya', 'Xilonen', 'Bennett', 'Iansan'].includes(ch.key)) score += 14;
  if (ch.key === 'Xilonen' && ['vaporize', 'melt', 'freeze', 'aggravate', 'mono-pyro', 'hypercarry', 'mono-geo'].includes(reaction.id)) score += 14;
  if (reaction.id === 'stellar-swirl' && ch.key === 'TravelerCryo') score += 8;
  if (reaction.id === 'aggravate' && ['Clorinde', 'Varesa', 'Fischl', 'Keqing'].includes(ch.key)) score += 10;
  if (reaction.id === 'spread' && ['Tighnari', 'Nahida', 'Lauma'].includes(ch.key)) score += 14;

  // Universal support value
  if (meta.off_field_app && (reaction.requiredElements || []).includes(ch.element)) score += 7;
  if (meta.roles.includes('buffer')) score += 6;
  if (isSustainChar(meta)) score += 5;

  // Mild penalty if character has zero known synergy and is non-element
  const elAllowed =
    reaction.id === 'hypercarry' ||
    (reaction.requiredElements || []).includes(ch.element) ||
    (reaction.anyOfElements || []).includes(ch.element) ||
    ch.element === 'Anemo' ||
    ch.element === 'Geo';
  if (!elAllowed && !archs.has(reaction.name)) {
    score -= 14;
  }

  // Slight penalty if uncurated generic fallback
  if (meta.meta_source === 'generic') score -= 4;

  return score;
}

/**
 * Filter weapons & artifacts according to the selected pool mode.
 */
export function buildGearPool(data, poolMode = 'all', savedTeamsOverride = null) {
  const allWeapons = data.weapons || [];
  const allArtifacts = data.artifacts || [];
  const savedTeams = savedTeamsOverride || data.teams || [];

  const savedWeaponIds = new Set();
  const savedArtifactIds = new Set();
  for (const t of savedTeams) {
    for (const s of (t.slots || [])) {
      if (s.assigned_weapon_id) savedWeaponIds.add(s.assigned_weapon_id);
      for (const aid of (s.assigned_artifact_ids || [])) savedArtifactIds.add(aid);
    }
  }

  let weapons = allWeapons;
  let artifacts = allArtifacts;

  if (poolMode === 'unequipped') {
    weapons = allWeapons.filter((w) => !w.equipped_char_key);
    artifacts = allArtifacts.filter((a) => !a.equipped_char_key);
  } else if (poolMode === 'free_from_saved') {
    weapons = allWeapons.filter((w) => !savedWeaponIds.has(w.id));
    artifacts = allArtifacts.filter((a) => !savedArtifactIds.has(a.id));
  }

  return { weapons, artifacts, poolMode, savedWeaponIds, savedArtifactIds };
}

function getResonances(chars) {
  const counts = {};
  for (const ch of chars) {
    if (ch?.element && ch.element !== 'Adaptive') {
      counts[ch.element] = (counts[ch.element] || 0) + 1;
    }
  }
  const active = [];
  for (const [el, cnt] of Object.entries(counts)) {
    if (cnt >= 2) active.push(el);
  }
  return active;
}

function formatResonanceLabels(resList, constants) {
  if (!resList.length) return ['Protective Canopy'];
  return resList.map((el) => constants?.RESONANCE_LABELS?.[el] || `${el} Resonance`);
}

function isTeamElementValid(chars, reaction) {
  const elCounts = {};
  for (const ch of chars) elCounts[ch.element] = (elCounts[ch.element] || 0) + 1;

  for (const req of (reaction.requiredElements || [])) {
    if (!elCounts[req]) return false;
  }
  if (reaction.anyOfElements && reaction.anyOfElements.length) {
    if (!reaction.anyOfElements.some((el) => elCounts[el])) return false;
  }
  if (reaction.minElementCount) {
    for (const [el, minCnt] of Object.entries(reaction.minElementCount)) {
      if ((elCounts[el] || 0) < minCnt) return false;
    }
  }
  return true;
}

function scoreTeamComposition(combo, charScores, metaMap, reaction) {
  let base = 0;
  let sustainCount = 0;
  let carryCount = 0;
  let bufferCount = 0;
  let offFieldEnablers = 0;
  const elCounts = {};
  const archMatchCount = { exact: 0 };

  for (const ch of combo) {
    base += charScores.get(ch.key) || 0;
    const meta = metaMap.get(ch.key);
    elCounts[ch.element] = (elCounts[ch.element] || 0) + 1;
    if (isSustainChar(meta)) sustainCount++;
    if (isPureOnFieldDps(meta)) carryCount++;
    if (meta.roles.includes('buffer') || meta.primary_role === 'buffer') bufferCount++;
    if (meta.off_field_app && (reaction.requiredElements.includes(ch.element) || reaction.anyOfElements?.includes(ch.element))) {
      offFieldEnablers++;
    }
    if ((meta.archetypes || []).includes(reaction.name)) archMatchCount.exact++;
  }

  // Role structure bonuses / penalties
  let structure = 0;
  if (sustainCount >= 1) structure += 22;
  else structure -= 28;

  if (carryCount === 1) structure += 18;
  else if (carryCount === 0) structure += combo.some((c) => metaMap.get(c.key).primary_role === 'driver') ? 14 : -10;
  else structure -= (carryCount - 1) * 20;

  if (bufferCount >= 1) structure += 10;
  if (bufferCount >= 2) structure += 6;

  if (reaction.requiredElements.length >= 2) {
    structure += Math.min(2, offFieldEnablers) * 10;
    if (offFieldEnablers === 0) structure -= 16;
  }

  // Chevreuse strict Pyro+Electro Overload passive
  const hasChev = combo.some((c) => c.key === 'Chevreuse');
  if (hasChev && reaction.id === 'overload') {
    const strictlyPE = combo.every((c) => c.element === 'Pyro' || c.element === 'Electro');
    structure += strictlyPE ? 28 : -16;
  }

  // Escoffier Freeze synergy (Hydro + Cryo)
  if (combo.some((c) => c.key === 'Escoffier') && reaction.id === 'freeze') {
    const hcCount = (elCounts.Hydro || 0) + (elCounts.Cryo || 0);
    structure += hcCount === 4 ? 22 : hcCount * 4;
  }

  // Stellar / Lunar pairing bonuses
  if (reaction.id === 'stellar-swirl') {
    if (combo.some((c) => c.key === 'Vesna') && combo.some((c) => c.key === 'Odette')) structure += 22;
  }
  if (reaction.id === 'stellar-conduct') {
    if (combo.some((c) => c.key === 'Mitya') && combo.some((c) => c.key === 'Odette')) structure += 22;
  }
  if (reaction.id === 'lunar-bloom') {
    if (combo.some((c) => c.key === 'Columbina') && combo.some((c) => c.key === 'Lauma')) structure += 24;
  }
  if (reaction.id === 'lunar-charged') {
    if (combo.some((c) => c.key === 'Columbina')) structure += 14;
  }
  if (reaction.id === 'lunar-crystallize') {
    if (combo.some((c) => c.key === 'Linnea')) structure += 18;
  }

  // Resonance bonus
  const res = getResonances(combo);
  if (res.includes('Pyro')) structure += reaction.id === 'mono-pyro' ? 14 : 6;
  if (res.includes('Hydro')) structure += 6;
  if (res.includes('Cryo')) structure += (reaction.id === 'freeze' || reaction.id === 'stellar-swirl' || reaction.id === 'melt') ? 10 : 4;
  if (res.includes('Dendro')) structure += 8;
  if (res.includes('Geo')) structure += (reaction.id === 'mono-geo' || reaction.id === 'lunar-crystallize') ? 14 : 5;
  if (res.includes('Anemo')) structure += (reaction.id === 'swirl' || reaction.id === 'stellar-swirl') ? 10 : 4;
  if (res.includes('Electro')) structure += 4;

  // Prefer not having 3+ of an unrelated element unless Mono
  if (!reaction.minElementCount) {
    for (const [el, cnt] of Object.entries(elCounts)) {
      if (cnt >= 3 && !reaction.requiredElements.includes(el)) structure -= 10;
    }
  }

  // Mild penalty for off-element pure on-field DPS hijacking another reaction
  if (reaction.id !== 'hypercarry' && reaction.id !== 'swirl') {
    const allowed = new Set([...(reaction.requiredElements || []), ...(reaction.anyOfElements || [])]);
    for (const ch of combo) {
      const meta = metaMap.get(ch.key);
      if (isPureOnFieldDps(meta) && !allowed.has(ch.element) && !(meta.archetypes || []).includes(reaction.name)) {
        structure -= 22;
      }
    }
  }

  // Ensure VV / Xilonen bonus for PECH damage teams
  const hasShredder = combo.some((c) => c.key === 'Xilonen' || c.element === 'Anemo');
  if (hasShredder && ['vaporize', 'melt', 'freeze', 'swirl', 'electro-charged', 'mono-pyro', 'hypercarry', 'aggravate'].includes(reaction.id)) {
    structure += 8;
  }

  // Hypercarry wants 1 ultra-invested carry + 3 distinct supports
  if (reaction.id === 'hypercarry') {
    const investedCarries = combo.filter((c) => isOnFieldCarry(metaMap.get(c.key))).length;
    if (investedCarries === 1 && bufferCount >= 2) structure += 18;
  }

  // Small extra synergy bonus for curated multi-member reaction matches
  structure += Math.min(3, archMatchCount.exact) * 5;

  return {
    total: base + structure,
    synergy: structure,
    sustainCount,
    carryCount,
    offFieldEnablers,
    resonances: res,
  };
}

function generateCandidateTeams(characters, metaMap, reaction) {
  const charScores = new Map();
  for (const ch of characters) {
    charScores.set(ch.key, computeCharReactionScore(ch, metaMap.get(ch.key), reaction));
  }

  const sortedAll = [...characters].sort((a, b) => (charScores.get(b.key) || 0) - (charScores.get(a.key) || 0));

  // Build balanced candidate pool so required elements & sustain are never pruned out
  const poolSet = new Set();
  const addTop = (list, n) => {
    for (const c of list.slice(0, n)) poolSet.add(c);
  };

  addTop(sortedAll, 8);
  for (const req of (reaction.requiredElements || [])) {
    addTop(sortedAll.filter((c) => c.element === req), 4);
  }
  for (const anyEl of (reaction.anyOfElements || [])) {
    addTop(sortedAll.filter((c) => c.element === anyEl), 3);
  }
  addTop(sortedAll.filter((c) => isSustainChar(metaMap.get(c.key))), 3);
  addTop(sortedAll.filter((c) => isOnFieldCarry(metaMap.get(c.key))), 3);

  // Cap at 14 chars to keep C(n,4) <= 1001 (~2-5ms)
  const pool = [...poolSet]
    .sort((a, b) => (charScores.get(b.key) || 0) - (charScores.get(a.key) || 0))
    .slice(0, 14);

  // Ensure at least 2 chars per required element remain if pool capped them out
  const poolKeys = new Set(pool.map((c) => c.key));
  for (const req of (reaction.requiredElements || [])) {
    const reqInPool = pool.filter((c) => c.element === req).length;
    if (reqInPool === 0) {
      const best = sortedAll.find((c) => c.element === req);
      if (best && !poolKeys.has(best.key)) {
        pool.push(best);
        poolKeys.add(best.key);
      }
    }
  }
  if (reaction.minElementCount) {
    for (const [el, minCnt] of Object.entries(reaction.minElementCount)) {
      const extras = sortedAll.filter((c) => c.element === el && !poolKeys.has(c.key)).slice(0, minCnt);
      for (const e of extras) {
        pool.push(e);
        poolKeys.add(e.key);
      }
    }
  }

  const candidates = [];
  let evaluated = 0;
  const n = pool.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        for (let m = k + 1; m < n; m++) {
          const combo = [pool[i], pool[j], pool[k], pool[m]];
          evaluated++;
          if (!isTeamElementValid(combo, reaction)) continue;
          const compScore = scoreTeamComposition(combo, charScores, metaMap, reaction);
          candidates.push({ combo, compScore });
        }
      }
    }
  }

  candidates.sort((a, b) => b.compScore.total - a.compScore.total);
  return {
    topCandidates: candidates.slice(0, 8),
    evaluated,
    charScores,
  };
}

function scoreWeaponForChar(wpn, ch, meta, reaction, constants, weaponsMeta) {
  if (!wpn || wpn.weapon_type !== ch.weapon_type) return -Infinity;
  const maxLv = (wpn.rarity || 4) <= 2 ? 70 : 90;
  const lvRatio = Math.min(1, Number(wpn.level || 1) / maxLv);
  let score = 0;

  // Level, rarity, refinement baseline
  score += lvRatio * 28;
  score += (wpn.rarity || 4) * 4.5;
  score += ((wpn.refinement || 1) - 1) * 2.5;

  // Base ATK scaling (important for ATK scalers & Bennett/Iansan/Sara)
  const lvStats = getWeaponMaxStatValue(wpn, weaponsMeta);
  const baseAtk = lvStats?.atk || (wpn.base_atk_max || 454) * (0.3 + 0.7 * lvRatio);
  const isAtkBuffer = ['Bennett', 'Iansan', 'KujouSara'].includes(ch.key);
  if (isAtkBuffer) {
    score += (baseAtk / 674) * 22;
  } else if (meta.scaling_stats.includes('ATK')) {
    score += (baseAtk / 674) * 10;
  }

  const isCarry = isOnFieldCarry(meta) || meta.primary_role === 'off_field_dps' || meta.primary_role === 'hybrid';
  const isSupport = !isCarry;
  const needsEr = meta.default_er_target >= 145;
  const wantsEm = meta.scaling_stats.includes('EM') || reaction.emWeighted;
  const tags = new Set(wpn.passive_tags || []);

  // Substat fit
  const sub = wpn.substat_key;
  if (sub === 'critRate_' || sub === 'critDMG_') {
    score += isCarry ? 22 : 5;
  } else if (sub === 'enerRech_') {
    if (needsEr) score += 20;
    else if (isSupport) score += 13;
    else score += 4;
  } else if (sub === 'eleMas') {
    if (wantsEm) score += 18;
    else if (meta.scaling_stats.includes('EM')) score += 14;
    else score += 4;
  } else if (sub === 'hp_') {
    score += meta.scaling_stats.includes('HP') ? 16 : 2;
  } else if (sub === 'def_') {
    score += meta.scaling_stats.includes('DEF') ? 16 : 2;
  } else if (sub === 'atk_') {
    score += meta.scaling_stats.includes('ATK') ? (isCarry ? 12 : 7) : 2;
  }

  // Passive tags synergy
  if (tags.has('favonius_particles') && (isSupport || meta.roles.includes('battery'))) score += 12;
  if (tags.has('energy_support') && needsEr) score += 8;
  if (tags.has('team_buff') && isSupport) score += 10;
  if (tags.has('em_buff') && wantsEm) score += 9;
  if (tags.has('crit_buff') && isCarry) score += 9;
  if (tags.has('healing_synergy') && meta.roles.includes('healer')) score += 8;
  if (tags.has('hp_synergy') && meta.scaling_stats.includes('HP')) score += 7;
  if (tags.has('shield_synergy') && meta.roles.includes('shielder')) score += 7;
  if (tags.has('na_ca_dmg') && isOnFieldCarry(meta)) score += 7;
  if (tags.has('skill_dmg') && meta.primary_role === 'off_field_dps') score += 7;
  if (tags.has('burst_dmg') && meta.burst_cost >= 60) score += 6;
  if (tags.has('skill_reset') && isSupport) score += 6;

  // Mild tie-breaker for weapon already worn by this character
  if (wpn.equipped_char_key === ch.key) score += 3;

  // Slight bonus for high ER on high-ER targets
  if (needsEr) {
    score += Math.min(12, getWeaponEr(wpn, constants) * 0.16);
  }

  return score;
}

function getPreferredMainStats(ch, meta, reaction, slotKey, erDeficit) {
  if (slotKey === 'flower') return new Set(['hp']);
  if (slotKey === 'plume') return new Set(['atk']);

  const isCarry = meta.primary_role === 'on_field_dps' || meta.primary_role === 'off_field_dps' || meta.primary_role === 'hybrid';
  const isAnemoDriver = ch.element === 'Anemo' && (meta.primary_role === 'driver' || reaction.id === 'swirl');
  const isPureEmTrigger = (reaction.id === 'hyperbloom' || reaction.id === 'bloom') && (ch.key === 'KukiShinobu' || ch.key === 'Lauma' || ch.key === 'Kaveh' || meta.scaling_stats[0] === 'EM');
  const isHealer = meta.primary_role === 'healer';
  const isShielder = meta.primary_role === 'shielder';
  const primaryScaling = meta.scaling_stats[0] || 'ATK';
  const elemDmg = ELEM_TO_DMG_STAT[ch.element];

  if (slotKey === 'sands') {
    if (isAnemoDriver || isPureEmTrigger) {
      return erDeficit > 35 ? new Set(['enerRech_', 'eleMas']) : new Set(['eleMas', 'enerRech_']);
    }
    if (erDeficit > 25 && !isCarry) return new Set(['enerRech_']);
    if (erDeficit > 40) return new Set(['enerRech_']);
    if (primaryScaling === 'HP') return new Set(['hp_', 'eleMas', 'enerRech_']);
    if (primaryScaling === 'DEF') return new Set(['def_', 'enerRech_']);
    if (primaryScaling === 'EM') return new Set(['eleMas', 'atk_', 'enerRech_']);
    return reaction.emWeighted ? new Set(['atk_', 'eleMas', 'enerRech_']) : new Set(['atk_', 'enerRech_']);
  }

  if (slotKey === 'goblet') {
    if (isAnemoDriver || isPureEmTrigger) return new Set(['eleMas']);
    if (isHealer && !isCarry) {
      if (primaryScaling === 'DEF') return new Set(['def_', elemDmg]);
      if (primaryScaling === 'ATK') return new Set(['atk_', elemDmg]);
      return new Set(['hp_', elemDmg]);
    }
    if (isShielder && !isCarry) return new Set([primaryScaling === 'DEF' ? 'def_' : primaryScaling === 'ATK' ? 'atk_' : 'hp_']);
    if (elemDmg) return new Set([elemDmg, primaryScaling === 'HP' ? 'hp_' : primaryScaling === 'DEF' ? 'def_' : primaryScaling === 'EM' ? 'eleMas' : 'atk_']);
    return new Set(['atk_']);
  }

  // circlet
  if (isAnemoDriver || isPureEmTrigger) return new Set(['eleMas']);
  if (isHealer && !isCarry) return new Set(['heal_', 'critRate_', primaryScaling === 'DEF' ? 'def_' : primaryScaling === 'ATK' ? 'atk_' : 'hp_']);
  if (isShielder && !isCarry) return new Set([primaryScaling === 'DEF' ? 'def_' : primaryScaling === 'ATK' ? 'atk_' : 'hp_', 'critRate_']);
  return new Set(['critRate_', 'critDMG_']);
}

function scoreArtifactPieceForChar(art, ch, meta, reaction, erDeficit) {
  const r = art.rarity || 5;
  const maxLv = r === 5 ? 20 : r === 4 ? 16 : r === 3 ? 12 : 8;
  const lvRatio = Math.min(1, Number(art.level || 0) / maxLv);
  const isCarry = meta.primary_role === 'on_field_dps' || meta.primary_role === 'off_field_dps' || meta.primary_role === 'hybrid';
  const isAnemoDriver = ch.element === 'Anemo' && (meta.primary_role === 'driver' || reaction.id === 'swirl');
  const isPureEm = isAnemoDriver || ((reaction.id === 'hyperbloom' || reaction.id === 'bloom') && meta.scaling_stats[0] === 'EM');

  let score = lvRatio * 14 + r * 2.2;

  // Main stat quality
  if (art.slot_key !== 'flower' && art.slot_key !== 'plume') {
    const prefs = [...getPreferredMainStats(ch, meta, reaction, art.slot_key, erDeficit)];
    const idx = prefs.indexOf(art.main_stat_key);
    if (idx === 0) score += 20;
    else if (idx === 1) score += 13;
    else if (idx >= 2) score += 8;
    else if (art.main_stat_key === 'enerRech_' && erDeficit > 10) score += 14;
    else if (art.main_stat_key === 'eleMas' && (reaction.emWeighted || meta.scaling_stats.includes('EM'))) score += 10;
    else score -= 4;
  }

  // Active substats (Roll Value + CV + ER deficit)
  const usefulSubs = new Set();
  if (!isPureEm) {
    usefulSubs.add('critRate_');
    usefulSubs.add('critDMG_');
  }
  for (const sc of (meta.scaling_stats || [])) {
    if (SCALING_TO_SUB[sc]) usefulSubs.add(SCALING_TO_SUB[sc]);
  }
  if (reaction.emWeighted || meta.scaling_stats.includes('EM') || isPureEm) usefulSubs.add('eleMas');
  if (meta.default_er_target >= 120 || erDeficit > 0) usefulSubs.add('enerRech_');

  let weightedRv = 0;
  for (const sub of (art.substats || [])) {
    if (sub.unactivated) continue;
    const maxRoll = MAX_5STAR_ROLL[sub.key];
    if (!maxRoll) {
      if (sub.key === 'atk' && meta.scaling_stats.includes('ATK')) weightedRv += (sub.value / 19.45) * 0.25;
      if (sub.key === 'hp' && meta.scaling_stats.includes('HP')) weightedRv += (sub.value / 298.75) * 0.25;
      if (sub.key === 'def' && meta.scaling_stats.includes('DEF')) weightedRv += (sub.value / 23.15) * 0.25;
      continue;
    }
    const rollCount = Number(sub.value || 0) / maxRoll;
    if (sub.key === 'critRate_' || sub.key === 'critDMG_') {
      weightedRv += rollCount * (isCarry ? 1.55 : isPureEm ? 0.2 : 0.7);
    } else if (sub.key === 'eleMas') {
      weightedRv += rollCount * (isPureEm ? 1.9 : reaction.emWeighted ? 1.25 : meta.scaling_stats.includes('EM') ? 1.0 : 0.2);
    } else if (sub.key === 'enerRech_') {
      weightedRv += rollCount * (erDeficit > 20 ? 1.7 : meta.default_er_target >= 140 ? 1.15 : 0.35);
    } else if (usefulSubs.has(sub.key)) {
      weightedRv += rollCount * 0.85;
    }
  }

  score += weightedRv * 4.2;

  // Mild tie-breaker for already equipped on this char
  if (art.equipped_char_key === ch.key) score += 1.5;

  return score;
}

function get2pcBonusScore(setKey, ch, meta, reaction, erDeficit, constants) {
  const erSets = constants?.ER_2PC_SETS ? new Set(constants.ER_2PC_SETS) : DEFAULT_ER_2PC_SETS;
  if ((erSets.has(setKey) || DEFAULT_ER_2PC_SETS.has(setKey)) && (erDeficit > 10 || meta.default_er_target >= 145)) {
    return 14;
  }
  if (EM_2PC_SETS.has(setKey) && (reaction.emWeighted || meta.scaling_stats.includes('EM') || ch.element === 'Anemo')) {
    return 13;
  }
  if (ELEM_DMG_2PC_SET[ch.element] === setKey && (isOnFieldCarry(meta) || meta.primary_role === 'off_field_dps' || meta.primary_role === 'hybrid')) {
    return 14;
  }
  if (ATK_2PC_SETS.has(setKey) && meta.scaling_stats.includes('ATK')) return 10;
  if (HP_2PC_SETS.has(setKey) && meta.scaling_stats.includes('HP')) return 11;
  if (DEF_2PC_SETS.has(setKey) && meta.scaling_stats.includes('DEF')) return 12;
  if (HEAL_2PC_SETS.has(setKey) && meta.roles.includes('healer')) return 11;
  if (setKey === 'GoldenTroupe' && meta.primary_role === 'off_field_dps') return 12;
  if (setKey === 'NoblesseOblige' && meta.burst_cost >= 60) return 9;
  if (setKey === 'LongNightsOath' && ch.key === 'Varesa') return 12;
  return 4;
}

function get4pcBonusScore(setKey, ch, meta, reaction, usedNonStack4pc, nonStackSet) {
  const isCarry = meta.primary_role === 'on_field_dps';
  const isSub = meta.primary_role === 'off_field_dps' || meta.primary_role === 'hybrid';
  const isSup = !isCarry && !isSub;
  const isHealer = meta.roles.includes('healer');

  if (nonStackSet.has(setKey) && usedNonStack4pc.has(setKey)) {
    // Strongly discourage duplicate non-stacking 4pc support sets
    return -24;
  }

  let bonus = 12; // Base 4pc synergy value

  if (isCarry && reaction.preferredCarrySets?.includes(setKey)) bonus += 32;
  if (isSub && reaction.preferredSubDpsSets?.includes(setKey)) bonus += 28;
  if (isSup && reaction.preferredSupportSets?.includes(setKey)) bonus += 28;

  // Specific iconic character/set matches
  if (setKey === 'ViridescentVenerer' && ch.element === 'Anemo') bonus += 26;
  if (setKey === 'ScrollOfTheHeroOfCinderCity' && ['Xilonen', 'Iansan', 'Kachina', 'Mavuika', 'Ororon', 'Mualani', 'Varesa', 'Ifa'].includes(ch.key)) bonus += 24;
  if (setKey === 'ObsidianCodex' && ['Mualani', 'Mavuika', 'Varesa', 'Kinich', 'Chasca'].includes(ch.key)) bonus += 22;
  if (setKey === 'ScarletProof' && reaction.id === 'stellar-swirl' && isCarry) bonus += 24;
  if (setKey === 'HeartOfTheFurnace' && (reaction.id === 'stellar-swirl' || reaction.id === 'stellar-conduct')) bonus += 24;
  if (setKey === 'AubadeOfMorningstarAndMoon' && (reaction.id.startsWith('lunar-') || ['Columbina', 'Linnea'].includes(ch.key))) bonus += 22;
  if (setKey === 'SilkenMoonsSerenade' && (reaction.id.startsWith('lunar-') || ['Lauma', 'Aino', 'Columbina'].includes(ch.key))) bonus += 22;
  if (setKey === 'LongNightsOath' && ch.key === 'Varesa') bonus += 26;
  if (setKey === 'FragmentOfHarmonicWhimsy' && ch.key === 'Clorinde') bonus += 26;
  if (setKey === 'GoldenTroupe' && (isSub || ['Fischl', 'Escoffier', 'Furina'].includes(ch.key))) bonus += 16;
  if (setKey === 'NoblesseOblige' && isSup) bonus += 16;
  if (setKey === 'DeepwoodMemories' && ['vaporize', 'melt', 'freeze', 'overload'].indexOf(reaction.id) === -1 && reaction.category === 'Dendro') bonus += 20;
  if (setKey === 'TenacityOfTheMillelith' && (isSup || meta.off_field_app)) bonus += 12;
  if (HEAL_2PC_SETS.has(setKey) && isHealer) bonus += 10;
  if (setKey === 'HuskOfOpulentDreams' && meta.scaling_stats.includes('DEF')) bonus += 16;
  if (setKey === 'CrimsonWitchOfFlames' && ch.element === 'Pyro' && isCarry) bonus += 18;
  if (setKey === 'WanderersTroupe' && ch.key === 'Tighnari') bonus += 22;
  if (setKey === 'ShimenawasReminiscence' && ch.key === 'Yoimiya') bonus += 20;

  // Cross-match fallback if carry/sub/sup uses a decent general set
  if (bonus === 12) {
    if (isCarry && reaction.preferredSubDpsSets?.includes(setKey)) bonus += 12;
    if (isSub && reaction.preferredSupportSets?.includes(setKey)) bonus += 10;
  }

  return bonus;
}

function selectBestArtifactsForChar(ch, meta, reaction, availArts, weaponEr, usedNonStack4pc, constants) {
  const nonStackSet = constants?.NON_STACKING_4PC_SETS
    ? new Set([...constants.NON_STACKING_4PC_SETS, ...DEFAULT_NON_STACKING_4PC])
    : DEFAULT_NON_STACKING_4PC;
  const erSets = constants?.ER_2PC_SETS
    ? new Set([...constants.ER_2PC_SETS, ...DEFAULT_ER_2PC_SETS])
    : DEFAULT_ER_2PC_SETS;

  const charAscEr = Number(constants?.CHAR_ER_ASCENSION_MAX?.[ch.key] || 0);
  const baseEr = 100 + charAscEr + weaponEr;
  const targetEr = meta.default_er_target || 130;
  const erDeficit = Math.max(0, targetEr - baseEr);

  // Score every available artifact by slot
  const bySlot = {};
  const bySetAndSlot = {};
  const pieceScore = new Map();
  for (const s of SLOT_ORDER) bySlot[s] = [];

  for (const art of availArts) {
    const sc = scoreArtifactPieceForChar(art, ch, meta, reaction, erDeficit);
    pieceScore.set(art.id, sc);
    if (bySlot[art.slot_key]) bySlot[art.slot_key].push(art);
    if (!bySetAndSlot[art.set_key]) bySetAndSlot[art.set_key] = {};
    if (!bySetAndSlot[art.set_key][art.slot_key]) bySetAndSlot[art.set_key][art.slot_key] = [];
    bySetAndSlot[art.set_key][art.slot_key].push(art);
  }

  for (const s of SLOT_ORDER) {
    bySlot[s].sort((a, b) => pieceScore.get(b.id) - pieceScore.get(a.id));
  }
  for (const sk of Object.keys(bySetAndSlot)) {
    for (const s of Object.keys(bySetAndSlot[sk])) {
      bySetAndSlot[sk][s].sort((a, b) => pieceScore.get(b.id) - pieceScore.get(a.id));
    }
  }

  const pickBestRainbow = () => {
    const picked = {};
    let total = 0;
    for (const s of SLOT_ORDER) {
      if (bySlot[s][0]) {
        picked[s] = bySlot[s][0];
        total += pieceScore.get(picked[s].id);
      }
    }
    return { picked, total, goal: [] };
  };

  let best = pickBestRainbow();

  // Option A: Best 4pc set + 1 off-piece
  for (const [setKey, slotsMap] of Object.entries(bySetAndSlot)) {
    const availableSlots = SLOT_ORDER.filter((s) => slotsMap[s] && slotsMap[s].length > 0);
    if (availableSlots.length < 4) continue;

    const bonus = get4pcBonusScore(setKey, ch, meta, reaction, usedNonStack4pc, nonStackSet);
    if (bonus < 0) continue; // skip conflicting non-stacking 4pc

    // Try every slot as the off-piece (to keep best goblet/circlet/sands off-piece!)
    for (const offSlot of SLOT_ORDER) {
      const neededSlots = SLOT_ORDER.filter((s) => s !== offSlot);
      if (!neededSlots.every((s) => slotsMap[s] && slotsMap[s].length > 0)) continue;

      const picked = {};
      let sum = bonus;
      for (const s of neededSlots) {
        picked[s] = slotsMap[s][0];
        sum += pieceScore.get(picked[s].id);
      }
      if (bySlot[offSlot][0]) {
        picked[offSlot] = bySlot[offSlot][0];
        sum += pieceScore.get(picked[offSlot].id);
      }
      if (sum > best.total) {
        best = { picked, total: sum, goal: [setKey] };
      }
    }
  }

  // Option B: Best 2pc + 2pc (evaluate top 8 sets by best 2pc score to stay super fast)
  const twoPcCandidates = [];
  for (const [setKey, slotsMap] of Object.entries(bySetAndSlot)) {
    const slots = SLOT_ORDER.filter((s) => slotsMap[s] && slotsMap[s].length > 0);
    if (slots.length < 2) continue;
    const b2 = get2pcBonusScore(setKey, ch, meta, reaction, erDeficit, constants);
    twoPcCandidates.push({ setKey, slotsMap, b2, bestPieceSum: b2 + slots.slice(0, 2).reduce((a, s) => a + pieceScore.get(slotsMap[s][0].id), 0) });
  }
  twoPcCandidates.sort((a, b) => b.bestPieceSum - a.bestPieceSum);
  const top2pc = twoPcCandidates.slice(0, 8);

  for (let i = 0; i < top2pc.length; i++) {
    for (let j = i + 1; j < top2pc.length; j++) {
      const A = top2pc[i];
      const B = top2pc[j];
      const bonus = A.b2 + B.b2;

      // Pick 2 best slots for A and 2 disjoint slots for B (simple greedy check over slot pairs)
      const aSlots = SLOT_ORDER.filter((s) => A.slotsMap[s]?.[0]);
      const bSlots = SLOT_ORDER.filter((s) => B.slotsMap[s]?.[0]);
      for (let a1 = 0; a1 < aSlots.length; a1++) {
        for (let a2 = a1 + 1; a2 < aSlots.length; a2++) {
          const sa1 = aSlots[a1];
          const sa2 = aSlots[a2];
          const bAvail = bSlots.filter((s) => s !== sa1 && s !== sa2);
          if (bAvail.length < 2) continue;
          // Choose the two slots for B that give max gain vs rainbow
          const bScored = bAvail
            .map((s) => ({
              s,
              gain: pieceScore.get(B.slotsMap[s][0].id) - (bySlot[s][0] ? pieceScore.get(bySlot[s][0].id) : 0),
            }))
            .sort((x, y) => y.gain - x.gain);
          const sb1 = bScored[0].s;
          const sb2 = bScored[1].s;
          const picked = {
            [sa1]: A.slotsMap[sa1][0],
            [sa2]: A.slotsMap[sa2][0],
            [sb1]: B.slotsMap[sb1][0],
            [sb2]: B.slotsMap[sb2][0],
          };
          const fifth = SLOT_ORDER.find((s) => !picked[s]);
          if (fifth && bySlot[fifth][0]) picked[fifth] = bySlot[fifth][0];

          let sum = bonus;
          for (const art of Object.values(picked)) sum += pieceScore.get(art.id);
          if (sum > best.total) {
            best = { picked, total: sum, goal: [A.setKey, B.setKey] };
          }
        }
      }
    }
  }

  // Compute actual set summary, ER estimate, CV, and RV
  const artifacts = SLOT_ORDER.map((s) => best.picked[s]).filter(Boolean);
  const setCounts = {};
  let artMainEr = 0;
  let artSubEr = 0;
  let totalCv = 0;
  let substatCv = 0;
  let rvRolls = 0;
  const usefulRv = new Set(['critRate_', 'critDMG_']);
  for (const sc of (meta.scaling_stats || [])) if (SCALING_TO_SUB[sc]) usefulRv.add(SCALING_TO_SUB[sc]);
  if (targetEr >= 120) usefulRv.add('enerRech_');

  for (const art of artifacts) {
    setCounts[art.set_key] = (setCounts[art.set_key] || 0) + 1;
    if (art.main_stat_key === 'enerRech_') artMainEr += getArtMainStatValue(art);
    artSubEr += getActiveSubstatValue(art, 'enerRech_');
    totalCv += Number(art.total_cv || 0);
    substatCv += Number(art.substat_cv || 0);
    for (const sub of (art.substats || [])) {
      if (sub.unactivated || !usefulRv.has(sub.key)) continue;
      if (MAX_5STAR_ROLL[sub.key]) rvRolls += Number(sub.value || 0) / MAX_5STAR_ROLL[sub.key];
    }
  }

  let er2pcBonus = 0;
  const activeSets = [];
  let hasNonStack4pc = null;
  for (const [setKey, cnt] of Object.entries(setCounts)) {
    if (cnt >= 4) {
      activeSets.push({ set_key: setKey, pieces: 4 });
      if (nonStackSet.has(setKey)) hasNonStack4pc = setKey;
      if (erSets.has(setKey)) er2pcBonus += 20;
    } else if (cnt >= 2) {
      activeSets.push({ set_key: setKey, pieces: 2 });
      if (erSets.has(setKey)) er2pcBonus += 20;
    }
  }
  activeSets.sort((a, b) => b.pieces - a.pieces || a.set_key.localeCompare(b.set_key));

  const estimatedEr = +(baseEr + er2pcBonus + artMainEr + artSubEr).toFixed(1);
  const erCoveragePenalty = estimatedEr < targetEr ? Math.min(18, (targetEr - estimatedEr) * 0.25) : 0;

  return {
    artifacts,
    score: best.total - erCoveragePenalty,
    rawScore: best.total,
    goal: best.goal,
    activeSets,
    hasNonStack4pc,
    estimatedEr,
    targetEr,
    erBreakdown: {
      base: 100,
      ascension: charAscEr,
      weapon: weaponEr,
      set2pc: er2pcBonus,
      artMain: +artMainEr.toFixed(1),
      artSub: +artSubEr.toFixed(1),
    },
    totalCv: +totalCv.toFixed(1),
    substatCv: +substatCv.toFixed(1),
    rv: Math.round(rvRolls * 100),
  };
}

function assignGearToTeam(combo, metaMap, reaction, pool, constants, weaponsMeta) {
  // Order slots by priority so main carry gets first pick of weapons & artifacts
  const ordered = [...combo].sort((a, b) => {
    const ma = metaMap.get(a.key);
    const mb = metaMap.get(b.key);
    return rolePriorityIndex(ma.primary_role) - rolePriorityIndex(mb.primary_role);
  });

  const usedWeapons = new Set();
  const usedArtifacts = new Set();
  const usedNonStack4pc = new Set();

  let totalWeaponScore = 0;
  let totalArtifactScore = 0;
  let erMetCount = 0;
  const slotDetails = [];

  for (let i = 0; i < ordered.length; i++) {
    const ch = ordered[i];
    const meta = metaMap.get(ch.key);

    // Stage 2: best available weapon
    const matchingWeapons = pool.weapons.filter((w) => w.weapon_type === ch.weapon_type && !usedWeapons.has(w.id));
    let bestWpn = null;
    let bestWpnScore = -Infinity;
    for (const w of matchingWeapons) {
      const sc = scoreWeaponForChar(w, ch, meta, reaction, constants, weaponsMeta);
      if (sc > bestWpnScore) {
        bestWpnScore = sc;
        bestWpn = w;
      }
    }
    if (bestWpn) {
      usedWeapons.add(bestWpn.id);
      totalWeaponScore += bestWpnScore;
    }

    const weaponEr = bestWpn ? getWeaponEr(bestWpn, constants) : 0;

    // Stage 3: best available artifacts
    const availArts = pool.artifacts.filter((a) => !usedArtifacts.has(a.id));
    const artResult = selectBestArtifactsForChar(ch, meta, reaction, availArts, weaponEr, usedNonStack4pc, constants);
    for (const a of artResult.artifacts) usedArtifacts.add(a.id);
    if (artResult.hasNonStack4pc) usedNonStack4pc.add(artResult.hasNonStack4pc);
    totalArtifactScore += artResult.score;
    if (artResult.estimatedEr >= artResult.targetEr) erMetCount++;

    slotDetails.push({
      slot_index: i + 1,
      character: ch,
      meta,
      schemaRole: toSchemaRole(meta.primary_role),
      weapon: bestWpn,
      weaponScore: bestWpn ? +bestWpnScore.toFixed(1) : 0,
      weaponAlternativesCount: matchingWeapons.length,
      weaponSwappedFrom: bestWpn && bestWpn.equipped_char_key && bestWpn.equipped_char_key !== ch.key ? bestWpn.equipped_char_key : null,
      artifacts: artResult.artifacts,
      artifactScore: +artResult.score.toFixed(1),
      activeSets: artResult.activeSets,
      goal: artResult.goal,
      estimatedEr: artResult.estimatedEr,
      targetEr: artResult.targetEr,
      erBreakdown: artResult.erBreakdown,
      totalCv: artResult.totalCv,
      substatCv: artResult.substatCv,
      rv: artResult.rv,
    });
  }

  return {
    slotDetails,
    totalWeaponScore,
    totalArtifactScore,
    erMetCount,
  };
}

function buildRotationLines(slotDetails, reaction) {
  const buffers = slotDetails.filter((s) => s.meta.primary_role === 'buffer' || s.meta.primary_role === 'grouping');
  const offField = slotDetails.filter((s) => s.meta.primary_role === 'off_field_dps' || s.meta.primary_role === 'hybrid');
  const sustain = slotDetails.filter((s) => s.meta.primary_role === 'healer' || s.meta.primary_role === 'shielder');
  const carry = slotDetails.find((s) => s.meta.primary_role === 'on_field_dps' || s.meta.primary_role === 'driver') || slotDetails[0];

  const lines = [];
  if (sustain.length) {
    lines.push(`${sustain.map((s) => s.character.name).join(' / ')} — apply shield or opening sustain / aura.`);
  }
  if (offField.length) {
    lines.push(`${offField.map((s) => s.character.name).join(' → ')} — drop off-field Skill/Burst to seed ${reaction.name} aura.`);
  }
  if (buffers.length) {
    lines.push(`${buffers.map((s) => s.character.name).join(' → ')} — trigger RES shred and team DMG/ATK/EM buffs.`);
  }
  if (carry) {
    lines.push(`${carry.character.name} — take field window to drive ${reaction.name} damage and repeat.`);
  }
  return lines;
}

function buildSlotNote(sd, setNamesByKey) {
  const parts = [];
  if (sd.weapon) {
    parts.push(`R${sd.weapon.refinement} ${sd.weapon.name} (Lv.${sd.weapon.level})`);
  } else {
    parts.push('No available weapon in current pool');
  }
  if (sd.activeSets.length) {
    parts.push(sd.activeSets.map((s) => `${s.pieces}pc ${setNamesByKey[s.set_key] || s.set_key}`).join(' + '));
  } else if (sd.artifacts.length) {
    parts.push(`${sd.artifacts.length} rainbow pieces`);
  } else {
    parts.push('No available artifacts in current pool');
  }
  parts.push(`Est. ER ${sd.estimatedEr}% / ${sd.targetEr}%`);
  return parts.join(' · ');
}

/**
 * Filter characters according to exclude list, minimum level, and optional Theater elements.
 */
export function filterCharactersForOptions(characters, options = {}) {
  const excluded = options.excludeCharKeys instanceof Set
    ? options.excludeCharKeys
    : new Set(options.excludeCharKeys || []);
  const minLv = Number(options.minCharLevel || 0);
  const allowedEls = options.allowedElements && [...options.allowedElements].length
    ? new Set(options.allowedElements)
    : null;
  const keepKeys = options.keepCharKeys instanceof Set
    ? options.keepCharKeys
    : new Set(options.keepCharKeys || []);

  return (characters || []).filter((ch) => {
    if (keepKeys.has(ch.key)) return true;
    if (excluded.has(ch.key)) return false;
    if (minLv > 0 && Number(ch.level || 0) < minLv) return false;
    if (allowedEls && !allowedEls.has(ch.element)) return false;
    return true;
  });
}

/**
 * Build a crisp checklist of weapon & artifact moves needed to equip a generated team.
 */
export function buildSwapChecklist(slotDetails, data) {
  const charByKey = new Map((data.characters || []).map((c) => [c.key, c]));
  const swaps = [];
  for (const sd of (slotDetails || [])) {
    const toName = sd.character.name;
    const toKey = sd.character.key;
    if (sd.weapon && sd.weapon.equipped_char_key !== toKey) {
      const fromKey = sd.weapon.equipped_char_key || null;
      const fromName = fromKey ? (charByKey.get(fromKey)?.name || fromKey) : 'Bag (Unequipped)';
      swaps.push({
        type: 'weapon',
        id: sd.weapon.id,
        itemName: sd.weapon.name,
        detail: `Lv.${sd.weapon.level} R${sd.weapon.refinement}`,
        fromKey,
        fromName,
        toKey,
        toName,
        isFromBag: !fromKey,
      });
    }
    for (const art of (sd.artifacts || [])) {
      if (art.equipped_char_key !== toKey) {
        const fromKey = art.equipped_char_key || null;
        const fromName = fromKey ? (charByKey.get(fromKey)?.name || fromKey) : 'Bag (Unequipped)';
        swaps.push({
          type: 'artifact',
          id: art.id,
          slot: art.slot_key,
          itemName: `${art.set_name || art.set_key} (${art.slot_key})`,
          detail: `+${art.level} · ${Number(art.total_cv || 0).toFixed(1)} CV`,
          fromKey,
          fromName,
          toKey,
          toName,
          isFromBag: !fromKey,
        });
      }
    }
  }
  return swaps;
}

/**
 * Main entrypoint: optimize the #1 best team for a single reaction.
 */
export function optimizeReactionTeam(data, reactionId, options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const reaction = typeof reactionId === 'string' ? getReactionById(reactionId) : reactionId;
  if (!reaction) {
    throw new Error(`Unknown reaction ID: ${reactionId}`);
  }

  const poolMode = options.poolMode || 'all';
  const constants = data.constants || {};
  const allCharacters = data.characters || [];
  const characters = filterCharactersForOptions(allCharacters, options);
  const weaponsMeta = data.weaponsMeta || {};
  const setNamesByKey = {};
  for (const a of (data.artifacts || [])) {
    if (a.set_key && a.set_name) setNamesByKey[a.set_key] = a.set_name;
  }

  const metaMap = new Map();
  for (const ch of allCharacters) metaMap.set(ch.key, resolveCharMeta(ch));

  const excludeW = options.excludeWeaponIds instanceof Set ? options.excludeWeaponIds : new Set(options.excludeWeaponIds || []);
  const excludeA = options.excludeArtifactIds instanceof Set ? options.excludeArtifactIds : new Set(options.excludeArtifactIds || []);
  const rawPool = buildGearPool(data, poolMode, options.savedTeamsOverride);
  const pool = {
    ...rawPool,
    weapons: excludeW.size ? rawPool.weapons.filter((w) => !excludeW.has(w.id)) : rawPool.weapons,
    artifacts: excludeA.size ? rawPool.artifacts.filter((a) => !excludeA.has(a.id)) : rawPool.artifacts,
  };
  const { topCandidates, evaluated } = generateCandidateTeams(characters, metaMap, reaction);

  if (!topCandidates.length) {
    const missing = (reaction.requiredElements || []).filter(
      (el) => !characters.some((c) => c.element === el)
    );
    return {
      reaction,
      feasible: false,
      reason: missing.length
        ? `Account lacks required element(s): ${missing.join(', ')}.`
        : 'Not enough characters match the required element rules for this reaction.',
      team: null,
      score: { total: 0 },
      slotDetails: [],
      stats: {
        candidateTeamsEvaluated: evaluated,
        weaponsConsidered: pool.weapons.length,
        artifactsConsidered: pool.artifacts.length,
        poolMode,
        computeMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0),
        uncuratedCharsUsed: 0,
      },
    };
  }

  // Evaluate full weapon + artifact loadouts on the top 8 candidate compositions
  let bestRun = null;
  for (const cand of topCandidates) {
    const gear = assignGearToTeam(cand.combo, metaMap, reaction, pool, constants, weaponsMeta);
    const combinedScore = cand.compScore.total + gear.totalWeaponScore * 0.48 + gear.totalArtifactScore * 0.34;
    if (!bestRun || combinedScore > bestRun.combinedScore) {
      bestRun = { cand, gear, combinedScore };
    }
  }

  const { cand, gear } = bestRun;
  const slotDetails = gear.slotDetails;

  // Warnings matching build_db.py conventions
  const warnings = [];
  const seen4pc = new Map();
  const nonStackSet = constants?.NON_STACKING_4PC_SETS
    ? new Set([...constants.NON_STACKING_4PC_SETS, ...DEFAULT_NON_STACKING_4PC])
    : DEFAULT_NON_STACKING_4PC;

  for (const sd of slotDetails) {
    if (sd.estimatedEr < sd.targetEr) {
      warnings.push(`${sd.character.name} est. ER ${sd.estimatedEr}% is below target ${sd.targetEr}%.`);
    }
    if (!sd.weapon) {
      warnings.push(`${sd.character.name} has no free ${sd.character.weapon_type} in the current pool.`);
    }
    if (sd.artifacts.length < 5) {
      warnings.push(`${sd.character.name} only has ${sd.artifacts.length}/5 artifacts available in the current pool.`);
    }
    for (const st of sd.activeSets) {
      if (st.pieces === 4 && nonStackSet.has(st.set_key)) {
        const prev = seen4pc.get(st.set_key);
        if (prev) {
          warnings.push(`Duplicate non-stacking 4pc ${setNamesByKey[st.set_key] || st.set_key} on ${prev} and ${sd.character.name}.`);
        } else {
          seen4pc.set(st.set_key, sd.character.name);
        }
      }
    }
  }
  if (cand.compScore.sustainCount === 0) {
    warnings.push('No dedicated healer or shielder selected — consider defensive play or a flex sustain.');
  }
  if (cand.compScore.carryCount > 1) {
    warnings.push(`Multiple on-field DPS selected (${cand.compScore.carryCount}) — field time may overlap.`);
  }
  const uncuratedNames = slotDetails.filter((s) => s.meta.meta_source === 'generic').map((s) => s.character.name);
  if (uncuratedNames.length) {
    warnings.push(`Generic fallback metadata used for: ${uncuratedNames.join(', ')}.`);
  }

  const resonanceLabels = formatResonanceLabels(cand.compScore.resonances, constants);
  const teamId = `team_auto_${reaction.slug.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const teamName = `Auto ${reaction.name}: ${slotDetails.map((s) => s.character.name).join(' · ')}`;

  // Schema-valid teams.schema.json object
  const team = {
    id: teamId,
    name: teamName,
    mode: 'boss',
    abyss_pair_id: null,
    archetype: reaction.name,
    resonances: resonanceLabels,
    slots: slotDetails.map((sd, idx) => ({
      slot_index: idx + 1,
      char_key: sd.character.key,
      role: sd.schemaRole,
      target_er: Math.max(100, Math.min(350, Number(sd.targetEr || 120))),
      assigned_weapon_id: sd.weapon ? sd.weapon.id : null,
      artifact_set_goal: sd.goal.slice(0, 2),
      assigned_artifact_ids: sd.artifacts.map((a) => a.id),
      slot_notes: buildSlotNote(sd, setNamesByKey),
    })),
    rotation: buildRotationLines(slotDetails, reaction),
    notes: `Auto-generated for ${reaction.name} (pool: ${poolMode}, score: ${Math.round(bestRun.combinedScore)}).`,
    warnings,
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const invTotal = slotDetails.reduce((a, s) => a + computeCharInvestmentScore(s.character), 0);

  return {
    reaction,
    feasible: true,
    reason: null,
    team,
    score: {
      total: Math.round(bestRun.combinedScore),
      synergy: Math.round(cand.compScore.synergy),
      investment: Math.round(invTotal),
      weapons: Math.round(gear.totalWeaponScore * 0.48),
      artifacts: Math.round(gear.totalArtifactScore * 0.34),
      erCoverage: `${gear.erMetCount}/4`,
      sustain: cand.compScore.sustainCount > 0,
      breakdown: [
        { label: 'Investment', value: Math.round(invTotal) },
        { label: 'Synergy', value: Math.round(cand.compScore.synergy) },
        { label: 'Weapons', value: Math.round(gear.totalWeaponScore * 0.48) },
        { label: 'Artifacts', value: Math.round(gear.totalArtifactScore * 0.34) },
      ],
    },
    slotDetails,
    setNamesByKey,
    stats: {
      candidateTeamsEvaluated: evaluated,
      weaponsConsidered: pool.weapons.length,
      artifactsConsidered: pool.artifacts.length,
      poolMode,
      computeMs: Math.max(1, Math.round(t1 - t0)),
      uncuratedCharsUsed: uncuratedNames.length,
    },
  };
}

/**
 * Solve 2 (Spiral Abyss Pair) or 3 (Stygian Trio) non-overlapping teams with ZERO
 * shared characters, weapons, or artifacts.
 */
export function optimizeNonOverlappingTeams(data, count = 2, options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const teamCount = count === 3 ? 3 : 2;
  const modeLabel = teamCount === 3 ? 'stygian' : 'abyss';
  const pairId = teamCount === 2 ? 'abyss_auto_pair_1' : null;
  const poolMode = options.poolMode || 'all';
  const forcedReactionIds = (options.reactionIds || []).filter(Boolean);

  const pickBest = (exChars, exWpns, exArts, forcedRx) => {
    const rxList = forcedRx ? [getReactionById(forcedRx)].filter(Boolean) : REACTIONS;
    let best = null;
    for (const r of rxList) {
      const res = optimizeReactionTeam(data, r, {
        ...options,
        poolMode,
        excludeCharKeys: exChars,
        excludeWeaponIds: exWpns,
        excludeArtifactIds: exArts,
      });
      if (!res.feasible) continue;
      if (!best || res.score.total > best.score.total) best = res;
    }
    return best;
  };

  // Evaluate top few choices for Team 1 when unconstrained so we don't starve Team 2/3
  const baseExcluded = new Set(options.excludeCharKeys || []);
  const seedOptions = forcedReactionIds[0]
    ? [pickBest(baseExcluded, new Set(), new Set(), forcedReactionIds[0])].filter(Boolean)
    : (() => {
        const all = REACTIONS.map((r) => optimizeReactionTeam(data, r, { ...options, poolMode, excludeCharKeys: baseExcluded })).filter((r) => r.feasible);
        all.sort((a, b) => b.score.total - a.score.total);
        // Keep top 2 distinct reaction starters for snappy browser execution
        return all.slice(0, 2);
      })();

  let bestCombo = null;
  for (const t1 of seedOptions) {
    const teams = [t1];
    const exC = new Set(baseExcluded);
    const exW = new Set();
    const exA = new Set();
    const track = (res) => {
      for (const s of res.slotDetails) {
        exC.add(s.character.key);
        if (s.weapon) exW.add(s.weapon.id);
        for (const a of s.artifacts) exA.add(a.id);
      }
    };
    track(t1);

    let ok = true;
    for (let i = 1; i < teamCount; i++) {
      const next = pickBest(exC, exW, exA, forcedReactionIds[i] || null);
      if (!next) { ok = false; break; }
      teams.push(next);
      track(next);
    }
    if (!ok) continue;

    const totalScore = teams.reduce((sum, t) => sum + t.score.total, 0);
    if (!bestCombo || totalScore > bestCombo.totalScore) {
      bestCombo = { teams, totalScore };
    }
  }

  const t1Ms = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!bestCombo) {
    return {
      feasible: false,
      reason: `Not enough non-overlapping characters or gear to form ${teamCount} separate teams with the current filters.`,
      teams: [],
      totalScore: 0,
      overlapCheck: { chars: 0, weapons: 0, artifacts: 0, clean: true },
      computeMs: Math.max(1, Math.round(t1Ms - t0)),
    };
  }

  // Finalize schema-valid IDs, mode, abyss_pair_id, and swap checklists
  const seenC = new Set(); const seenW = new Set(); const seenA = new Set();
  let dupC = 0; let dupW = 0; let dupA = 0;
  const finalized = bestCombo.teams.map((res, idx) => {
    const label = teamCount === 2 ? `12-${idx + 1}` : `T${idx + 1}`;
    const team = {
      ...res.team,
      id: `team_auto_${modeLabel}_${idx + 1}_${res.reaction.slug.replace(/[^a-z0-9]/g, '_')}`,
      name: `${teamCount === 2 ? `Abyss Floor ${label}` : `Stygian Team ${idx + 1}`} — ${res.reaction.name}: ${res.slotDetails.map((s) => s.character.name).join(' · ')}`,
      mode: modeLabel,
      abyss_pair_id: pairId,
    };
    for (const s of res.slotDetails) {
      if (seenC.has(s.character.key)) dupC++; else seenC.add(s.character.key);
      if (s.weapon) { if (seenW.has(s.weapon.id)) dupW++; else seenW.add(s.weapon.id); }
      for (const a of s.artifacts) { if (seenA.has(a.id)) dupA++; else seenA.add(a.id); }
    }
    return { ...res, team, label, swaps: buildSwapChecklist(res.slotDetails, data) };
  });

  return {
    feasible: true,
    reason: null,
    teams: finalized,
    totalScore: Math.round(bestCombo.totalScore),
    overlapCheck: { chars: dupC, weapons: dupW, artifacts: dupA, clean: dupC === 0 && dupW === 0 && dupA === 0 },
    computeMs: Math.max(1, Math.round(t1Ms - t0)),
  };
}

/**
 * Evaluate a saved team's currently assigned gear and compare it side-by-side
 * against the auto-optimizer for the exact same 4 characters & reaction.
 */
export function compareSavedVsAuto(data, savedTeam, options = {}) {
  if (!savedTeam) return null;
  const constants = data.constants || {};
  const weaponsMeta = data.weaponsMeta || {};
  const charByKey = new Map((data.characters || []).map((c) => [c.key, c]));
  const wpnById = new Map((data.weapons || []).map((w) => [w.id, w]));
  const artById = new Map((data.artifacts || []).map((a) => [a.id, a]));
  const setNamesByKey = {};
  for (const a of (data.artifacts || [])) {
    if (a.set_key && a.set_name) setNamesByKey[a.set_key] = a.set_name;
  }

  const matchedRx =
    REACTIONS.find((r) => r.name.toLowerCase() === String(savedTeam.archetype || '').toLowerCase() || r.id === String(savedTeam.archetype || '').toLowerCase()) ||
    REACTIONS.find((r) => r.id === 'hypercarry');

  const metaMap = new Map((data.characters || []).map((c) => [c.key, resolveCharMeta(c)]));
  const combo = (savedTeam.slots || []).map((s) => charByKey.get(s.char_key)).filter(Boolean);
  const compScore = scoreTeamComposition(combo, new Map(combo.map((c) => [c.key, computeCharReactionScore(c, metaMap.get(c.key), matchedRx)])), metaMap, matchedRx);

  const nonStackSet = constants?.NON_STACKING_4PC_SETS ? new Set([...constants.NON_STACKING_4PC_SETS, ...DEFAULT_NON_STACKING_4PC]) : DEFAULT_NON_STACKING_4PC;
  const erSets = constants?.ER_2PC_SETS ? new Set([...constants.ER_2PC_SETS, ...DEFAULT_ER_2PC_SETS]) : DEFAULT_ER_2PC_SETS;

  // Score saved gear as-assigned
  let savedWpnScore = 0;
  let savedArtScore = 0;
  let savedCv = 0;
  let savedErMet = 0;
  const savedSlots = [];
  const usedNonStack = new Set();

  for (const sl of (savedTeam.slots || [])) {
    const ch = charByKey.get(sl.char_key);
    if (!ch) continue;
    const meta = metaMap.get(ch.key);
    const wpn = sl.assigned_weapon_id ? wpnById.get(sl.assigned_weapon_id) : null;
    const wScore = wpn ? scoreWeaponForChar(wpn, ch, meta, matchedRx, constants, weaponsMeta) : 0;
    savedWpnScore += wScore;
    const wEr = wpn ? getWeaponEr(wpn, constants) : 0;
    const targetEr = Number(sl.target_er || meta.default_er_target || 130);
    const baseEr = 100 + Number(constants?.CHAR_ER_ASCENSION_MAX?.[ch.key] || 0) + wEr;
    const erDeficit = Math.max(0, targetEr - baseEr);

    const arts = (sl.assigned_artifact_ids || []).map((id) => artById.get(id)).filter(Boolean);
    const setCounts = {};
    let artMainEr = 0; let artSubEr = 0; let pieceSum = 0; let slotCv = 0;
    for (const a of arts) {
      setCounts[a.set_key] = (setCounts[a.set_key] || 0) + 1;
      pieceSum += scoreArtifactPieceForChar(a, ch, meta, matchedRx, erDeficit);
      if (a.main_stat_key === 'enerRech_') artMainEr += getArtMainStatValue(a);
      artSubEr += getActiveSubstatValue(a, 'enerRech_');
      slotCv += Number(a.total_cv || 0);
    }
    savedCv += slotCv;
    const activeSets = [];
    let setBonus = 0;
    let er2pc = 0;
    for (const [sk, cnt] of Object.entries(setCounts)) {
      if (cnt >= 4) {
        activeSets.push({ set_key: sk, pieces: 4 });
        setBonus += get4pcBonusScore(sk, ch, meta, matchedRx, usedNonStack, nonStackSet);
        if (nonStackSet.has(sk)) usedNonStack.add(sk);
        if (erSets.has(sk)) er2pc += 20;
      } else if (cnt >= 2) {
        activeSets.push({ set_key: sk, pieces: 2 });
        setBonus += get2pcBonusScore(sk, ch, meta, matchedRx, erDeficit, constants);
        if (erSets.has(sk)) er2pc += 20;
      }
    }
    const estEr = +(baseEr + er2pc + artMainEr + artSubEr).toFixed(1);
    const erPen = estEr < targetEr ? Math.min(18, (targetEr - estEr) * 0.25) : 0;
    if (estEr >= targetEr) savedErMet++;
    savedArtScore += pieceSum + setBonus - erPen;

    savedSlots.push({
      character: ch,
      meta,
      weapon: wpn,
      artifacts: arts,
      activeSets,
      estimatedEr: estEr,
      targetEr,
      totalCv: +slotCv.toFixed(1),
    });
  }

  const savedTotal = Math.round(compScore.total + savedWpnScore * 0.48 + savedArtScore * 0.34);

  // Run auto optimizer on the exact same 4 characters & reaction
  const autoSame = optimizeTeamForSelectedChars(
    data,
    combo.map((c) => c.key),
    { poolMode: options.poolMode || 'all', reactionIdOverride: matchedRx.id, savedTeamsOverride: options.savedTeamsOverride }
  );

  // Also compute pure best team for that same reaction (can swap characters!)
  const autoBestRx = optimizeReactionTeam(data, matchedRx, {
    poolMode: options.poolMode || 'all',
    savedTeamsOverride: options.savedTeamsOverride,
  });

  const autoCv = autoSame.feasible ? autoSame.slotDetails.reduce((s, d) => s + d.totalCv, 0) : 0;
  const autoErMet = autoSame.feasible ? Number(String(autoSame.score.erCoverage || '0').split('/')[0]) : 0;

  return {
    savedTeam,
    reaction: matchedRx,
    saved: {
      total: savedTotal,
      weapons: Math.round(savedWpnScore * 0.48),
      artifacts: Math.round(savedArtScore * 0.34),
      totalCv: +savedCv.toFixed(1),
      erMet: savedErMet,
      slotDetails: savedSlots,
    },
    autoSame: autoSame.feasible ? {
      ...autoSame,
      totalCv: +autoCv.toFixed(1),
      erMet: autoErMet,
      swaps: buildSwapChecklist(autoSame.slotDetails, data),
      deltaScore: autoSame.score.total - savedTotal,
      deltaCv: +(autoCv - savedCv).toFixed(1),
      deltaErMet: autoErMet - savedErMet,
    } : null,
    autoBestRx: autoBestRx.feasible ? {
      ...autoBestRx,
      swaps: buildSwapChecklist(autoBestRx.slotDetails, data),
      deltaScore: autoBestRx.score.total - savedTotal,
    } : null,
    setNamesByKey,
  };
}

/**
 * Upgrade Priority Advisor: inspect account inventory to surface high-impact improvements
 * (almost-complete 4pc sets, ER deficits, strong unequipped weapons, under-leveled artifacts,
 * and today's farmable talent book domains).
 */
export function analyzeUpgradePriorities(data, options = {}) {
  const constants = data.constants || {};
  const characters = data.characters || [];
  const weapons = data.weapons || [];
  const artifacts = data.artifacts || [];
  const setNamesByKey = {};
  for (const a of artifacts) if (a.set_key && a.set_name) setNamesByKey[a.set_key] = a.set_name;

  const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const todayName = options.todayName || weekdayNames[new Date().getDay()];

  // 1. Almost-complete 4pc sets (have exactly 3 unique slots of a set!)
  const setSlots = {};
  for (const a of artifacts) {
    if (!setSlots[a.set_key]) setSlots[a.set_key] = new Set();
    setSlots[a.set_key].add(a.slot_key);
  }
  const missingOnePieceSets = [];
  for (const [sk, slots] of Object.entries(setSlots)) {
    if (slots.size === 3) {
      const missingSlots = SLOT_ORDER.filter((s) => !slots.has(s));
      missingOnePieceSets.push({
        setKey: sk,
        setName: setNamesByKey[sk] || sk,
        ownedSlots: [...slots],
        missingSlots,
      });
    }
  }

  // 2. Strong unequipped weapons (5★ or Lv >= 70)
  const unusedWeapons = weapons
    .filter((w) => !w.equipped_char_key && (w.rarity === 5 || w.level >= 70))
    .sort((a, b) => (b.rarity - a.rarity) || (b.level - a.level) || (b.refinement - a.refinement));

  // 3. Built characters (Lv >= 70) with under-leveled equipped artifacts or ER deficits
  const erDeficits = [];
  const lowLevelArts = [];
  const farmToday = [];

  for (const ch of characters) {
    const meta = resolveCharMeta(ch);
    const wpn = weapons.find((w) => w.equipped_char_key === ch.key) || null;
    const arts = artifacts.filter((a) => a.equipped_char_key === ch.key);

    if (ch.level >= 70 && arts.length > 0) {
      const wEr = wpn ? getWeaponEr(wpn, constants) : 0;
      const ascEr = Number(constants?.CHAR_ER_ASCENSION_MAX?.[ch.key] || 0);
      const setCounts = {};
      let mEr = 0; let sEr = 0;
      for (const a of arts) {
        setCounts[a.set_key] = (setCounts[a.set_key] || 0) + 1;
        if (a.main_stat_key === 'enerRech_') mEr += getArtMainStatValue(a);
        sEr += getActiveSubstatValue(a, 'enerRech_');
        const maxLv = a.rarity === 5 ? 20 : a.rarity === 4 ? 16 : 12;
        if (a.level < maxLv - 3) {
          lowLevelArts.push({
            character: ch,
            artifact: a,
            maxLv,
            missingLv: maxLv - a.level,
            priority: (ch.level >= 85 ? 2 : 1) * (maxLv - a.level) + (a.rarity === 5 ? 8 : 0),
          });
        }
      }
      const erSets = new Set(constants?.ER_2PC_SETS || DEFAULT_ER_2PC_SETS);
      let er2pc = 0;
      for (const [sk, cnt] of Object.entries(setCounts)) if (cnt >= 2 && erSets.has(sk)) er2pc += 20;
      const estEr = +(100 + ascEr + wEr + er2pc + mEr + sEr).toFixed(1);
      const targetEr = meta.default_er_target || 130;
      if (estEr < targetEr - 2) {
        erDeficits.push({
          character: ch,
          estimatedEr: estEr,
          targetEr,
          deficit: +(targetEr - estEr).toFixed(1),
          weapon: wpn,
        });
      }
    }

    // 4. Talent book domains open today for characters with non-crowned talents (<= 8) & Lv >= 70
    const tu = ch.talent_upgrade;
    if (ch.level >= 70 && tu && Array.isArray(tu.book_days) && tu.book_days.includes(todayName)) {
      const t = ch.talents || {};
      const minTal = Math.min(t.auto || 1, t.skill || 1, t.burst || 1);
      const maxTal = Math.max(t.auto || 1, t.skill || 1, t.burst || 1);
      if (maxTal < 10 || minTal < 8) {
        farmToday.push({
          character: ch,
          bookSeries: tu.book_series,
          domainName: tu.domain_name,
          days: tu.book_days,
          talents: t,
        });
      }
    }
  }

  erDeficits.sort((a, b) => b.deficit - a.deficit);
  lowLevelArts.sort((a, b) => b.priority - a.priority);
  farmToday.sort((a, b) => b.character.level - a.character.level || (b.character.rarity - a.character.rarity));

  // Unfinished characters close to Lv 90 (70..89)
  const almost90 = characters
    .filter((c) => c.level >= 70 && c.level < 90)
    .sort((a, b) => b.level - a.level);

  return {
    todayName,
    missingOnePieceSets,
    unusedWeapons,
    erDeficits,
    lowLevelArts: lowLevelArts.slice(0, 24),
    farmToday,
    almost90,
  };
}

/**
 * Character Specialty Cooking Tracker: match every owned character's signature dish
 * against base recipe unlock/mastery and live Bag ingredient stock.
 */
export function analyzeSpecialtyCooking(data) {
  const characters = data.characters || [];
  const recipes = data.recipes || [];
  const materials = data.materials || [];
  const matByKey = new Map(materials.map((m) => [m.key, m]));
  const matByName = new Map(materials.map((m) => [String(m.name || '').toLowerCase(), m]));
  const hasBag = Boolean(data.manifest?.materials_scanned);

  const byChar = new Map();
  for (const r of recipes) {
    for (const sp of (r.specialties || [])) {
      if (!sp.character_key) continue;
      const list = byChar.get(sp.character_key) || [];
      list.push({ recipe: r, specialty: sp });
      byChar.set(sp.character_key, list);
    }
  }

  const rows = [];
  for (const ch of characters) {
    const entries = byChar.get(ch.key) || [];
    for (const { recipe, specialty } of entries) {
      const ingredients = (recipe.ingredients || []).map((ing) => {
        const mat = matByKey.get(ing.key) || matByName.get(String(ing.name || '').toLowerCase()) || null;
        const owned = hasBag && mat ? Number(mat.count || 0) : null;
        const req = Number(ing.count || 0);
        const ok = owned !== null ? owned >= req : null;
        const maxCraft = owned !== null && req > 0 ? Math.floor(owned / req) : null;
        return { key: ing.key, name: ing.name, icon_url: mat?.icon_url || null, owned, req, ok, maxCraft };
      });
      const allKnown = hasBag && ingredients.length > 0 && ingredients.every((i) => i.maxCraft !== null);
      const maxCookable = allKnown ? Math.min(...ingredients.map((i) => i.maxCraft)) : null;
      const canCookNow = Boolean(recipe.unlocked && maxCookable !== null && maxCookable > 0);
      rows.push({
        character: ch,
        recipe,
        specialty,
        ingredients,
        maxCookable,
        canCookNow,
        hasBag,
        missingIngredients: ingredients.filter((i) => i.ok === false),
      });
    }
  }

  rows.sort((a, b) => {
    if (b.canCookNow !== a.canCookNow) return Number(b.canCookNow) - Number(a.canCookNow);
    if (b.recipe.unlocked !== a.recipe.unlocked) return Number(b.recipe.unlocked) - Number(a.recipe.unlocked);
    return a.character.name.localeCompare(b.character.name);
  });

  return {
    rows,
    hasBag,
    counts: {
      total: rows.length,
      unlocked: rows.filter((r) => r.recipe.unlocked).length,
      mastered: rows.filter((r) => r.recipe.mastered).length,
      canCookNow: rows.filter((r) => r.canCookNow).length,
      locked: rows.filter((r) => !r.recipe.unlocked).length,
    },
  };
}

/**
 * Run optimizer across every reaction in REACTIONS.
 */
export function optimizeAllReactions(data, options = {}) {
  return REACTIONS.map((r) => optimizeReactionTeam(data, r, options));
}

/**
 * Evaluate and rank every owned character on an account by individual peak power
 * (Investment + best matching weapon + best artifact loadout + reaction versatility).
 */
export function rankAccountCharacters(data, options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const poolMode = options.poolMode || 'all';
  const constants = data.constants || {};
  const characters = data.characters || [];
  const weaponsMeta = data.weaponsMeta || {};
  const pool = buildGearPool(data, poolMode, options.savedTeamsOverride);

  const setNamesByKey = {};
  for (const a of (data.artifacts || [])) {
    if (a.set_key && a.set_name) setNamesByKey[a.set_key] = a.set_name;
  }

  // Count how many of the 20 #1 reaction teams feature each character
  const reactionResults = options.reactionResults || optimizeAllReactions(data, {
    poolMode,
    savedTeamsOverride: options.savedTeamsOverride,
  });
  const appearanceMap = new Map();
  for (const rr of reactionResults) {
    if (!rr.feasible) continue;
    for (const sd of (rr.slotDetails || [])) {
      const list = appearanceMap.get(sd.character.key) || [];
      list.push({ id: rr.reaction.id, name: rr.reaction.name, page: rr.reaction.page, score: rr.score.total });
      appearanceMap.set(sd.character.key, list);
    }
  }

  const ranked = [];
  for (const ch of characters) {
    const meta = resolveCharMeta(ch);
    // Pick the best reaction context for this character to score weapons/artifacts fairly
    const archSet = new Set(meta.archetypes || []);
    const matchedReaction =
      REACTIONS.find((r) => archSet.has(r.name) || archSet.has(r.id)) ||
      REACTIONS.find((r) => r.id === 'hypercarry');

    const investment = computeCharInvestmentScore(ch);

    // Best weapon in current pool for this character
    const matchingWeapons = pool.weapons.filter((w) => w.weapon_type === ch.weapon_type);
    let bestWpn = null;
    let bestWpnScore = 0;
    for (const w of matchingWeapons) {
      const sc = scoreWeaponForChar(w, ch, meta, matchedReaction, constants, weaponsMeta);
      if (bestWpn === null || sc > bestWpnScore) {
        bestWpn = w;
        bestWpnScore = sc;
      }
    }
    const weaponEr = bestWpn ? getWeaponEr(bestWpn, constants) : 0;

    // Best independent artifact loadout for this character
    const artResult = selectBestArtifactsForChar(
      ch,
      meta,
      matchedReaction,
      pool.artifacts,
      weaponEr,
      new Set(),
      constants
    );

    const bestInReactions = (appearanceMap.get(ch.key) || []).sort((a, b) => b.score - a.score);
    const versatility = Math.min(20, bestInReactions.length * 2.5);
    const weaponWeighted = bestWpn ? bestWpnScore * 1.15 : 0;
    const artifactWeighted = artResult.score * 0.8;
    const total = investment * 2.1 + weaponWeighted + artifactWeighted + versatility;

    ranked.push({
      character: ch,
      meta,
      matchedReaction,
      weapon: bestWpn,
      weaponScore: +weaponWeighted.toFixed(1),
      weaponSwappedFrom: bestWpn && bestWpn.equipped_char_key && bestWpn.equipped_char_key !== ch.key ? bestWpn.equipped_char_key : null,
      artifacts: artResult.artifacts,
      artifactScore: +artifactWeighted.toFixed(1),
      activeSets: artResult.activeSets,
      estimatedEr: artResult.estimatedEr,
      targetEr: artResult.targetEr,
      erBreakdown: artResult.erBreakdown,
      totalCv: artResult.totalCv,
      substatCv: artResult.substatCv,
      rv: artResult.rv,
      bestInReactions,
      score: {
        total: Math.round(total),
        investment: Math.round(investment * 2.1),
        weapon: Math.round(weaponWeighted),
        artifacts: Math.round(artifactWeighted),
        versatility: Math.round(versatility),
        breakdown: [
          { label: 'Investment', value: Math.round(investment * 2.1) },
          { label: 'Weapon', value: Math.round(weaponWeighted) },
          { label: 'Artifacts', value: Math.round(artifactWeighted) },
          { label: 'Versatility', value: Math.round(versatility) },
        ],
      },
    });
  }

  ranked.sort((a, b) => {
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    if (b.totalCv !== a.totalCv) return b.totalCv - a.totalCv;
    return (b.character.level || 0) - (a.character.level || 0);
  });
  ranked.forEach((entry, idx) => { entry.rank = idx + 1; });

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    characters: ranked,
    champion: ranked[0] || null,
    setNamesByKey,
    stats: {
      totalCharacters: characters.length,
      weaponsConsidered: pool.weapons.length,
      artifactsConsidered: pool.artifacts.length,
      poolMode,
      computeMs: Math.max(1, Math.round(t1 - t0)),
    },
  };
}

/**
 * Check whether a partial set of locked characters can still validly form a
 * 4-character team for a given reaction.
 */
function canLockedFitReaction(lockedChars, reaction) {
  const remaining = 4 - lockedChars.length;
  const elCounts = {};
  for (const ch of lockedChars) {
    elCounts[ch.element] = (elCounts[ch.element] || 0) + 1;
  }
  let neededSlots = 0;
  for (const req of (reaction.requiredElements || [])) {
    if (!elCounts[req]) neededSlots++;
  }
  if (reaction.minElementCount) {
    for (const [el, minCnt] of Object.entries(reaction.minElementCount)) {
      const deficit = Math.max(0, minCnt - (elCounts[el] || 0));
      neededSlots = Math.max(neededSlots, deficit);
    }
  }
  if (reaction.anyOfElements && reaction.anyOfElements.length) {
    const hasAny = reaction.anyOfElements.some((el) => elCounts[el]);
    if (!hasAny) neededSlots += 1;
  }
  return neededSlots <= remaining;
}

/**
 * Dynamic Team Builder: given 1, 2, 3, or 4 locked characters, automatically
 * choose the best remaining characters, best-fitting reaction, and optimal
 * exclusive weapons & artifacts from the active account's gear pool.
 */
export function optimizeTeamForSelectedChars(data, lockedCharKeys = [], options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const poolMode = options.poolMode || 'all';
  const reactionIdOverride = options.reactionIdOverride && options.reactionIdOverride !== 'auto'
    ? options.reactionIdOverride
    : null;
  const constants = data.constants || {};
  const characters = data.characters || [];
  const weaponsMeta = data.weaponsMeta || {};
  const charByKey = new Map(characters.map((c) => [c.key, c]));

  const uniqueKeys = [];
  const seenKey = new Set();
  for (const k of lockedCharKeys) {
    if (charByKey.has(k) && !seenKey.has(k) && uniqueKeys.length < 4) {
      seenKey.add(k);
      uniqueKeys.push(k);
    }
  }
  const lockedChars = uniqueKeys.map((k) => charByKey.get(k));

  const setNamesByKey = {};
  for (const a of (data.artifacts || [])) {
    if (a.set_key && a.set_name) setNamesByKey[a.set_key] = a.set_name;
  }
  const metaMap = new Map();
  for (const ch of characters) metaMap.set(ch.key, resolveCharMeta(ch));
  const pool = buildGearPool(data, poolMode, options.savedTeamsOverride);

  if (!lockedChars.length) {
    return {
      feasible: false,
      reason: 'Pick 1 to 4 characters above to automatically build the best matching team, weapons, and artifacts.',
      lockedKeys: [],
      compatibleReactions: REACTIONS.map((r) => ({ id: r.id, name: r.name })),
      team: null,
      slotDetails: [],
      stats: { computeMs: 0, weaponsConsidered: pool.weapons.length, artifactsConsidered: pool.artifacts.length, candidateTeamsEvaluated: 0, poolMode },
    };
  }

  // Determine which reactions are compatible with the locked characters
  const compatibleReactions = REACTIONS.filter((r) => canLockedFitReaction(lockedChars, r));
  const candidateReactions = reactionIdOverride
    ? [getReactionById(reactionIdOverride)].filter((r) => r && canLockedFitReaction(lockedChars, r))
    : compatibleReactions;

  // Fallback to hypercarry if user forced 4 incompatible elements with an override
  const reactionsToTry = candidateReactions.length
    ? candidateReactions
    : [getReactionById('hypercarry')];

  const needed = 4 - lockedChars.length;
  const availableOthers = filterCharactersForOptions(
    characters.filter((c) => !seenKey.has(c.key)),
    { ...options, keepCharKeys: [] }
  );
  let totalEvaluated = 0;
  const perReactionBest = [];

  for (const reaction of reactionsToTry) {
    const charScores = new Map();
    for (const ch of characters) {
      charScores.set(ch.key, computeCharReactionScore(ch, metaMap.get(ch.key), reaction));
    }

    let combos = [];
    if (needed === 0) {
      totalEvaluated++;
      const validEl = reaction.id === 'hypercarry' || isTeamElementValid(lockedChars, reaction);
      if (validEl) {
        combos.push({ combo: [...lockedChars], compScore: scoreTeamComposition(lockedChars, charScores, metaMap, reaction) });
      }
    } else {
      const sortedOthers = [...availableOthers].sort((a, b) => (charScores.get(b.key) || 0) - (charScores.get(a.key) || 0));
      const poolSet = new Set();
      const addTop = (list, n) => { for (const c of list.slice(0, n)) poolSet.add(c); };
      addTop(sortedOthers, needed === 1 ? 24 : needed === 2 ? 12 : 9);
      for (const req of (reaction.requiredElements || [])) addTop(sortedOthers.filter((c) => c.element === req), 4);
      for (const anyEl of (reaction.anyOfElements || [])) addTop(sortedOthers.filter((c) => c.element === anyEl), 3);
      addTop(sortedOthers.filter((c) => isSustainChar(metaMap.get(c.key))), 3);
      addTop(sortedOthers.filter((c) => isOnFieldCarry(metaMap.get(c.key))), 3);
      const otherPool = [...poolSet];

      if (needed === 1) {
        for (let i = 0; i < otherPool.length; i++) {
          const combo = [...lockedChars, otherPool[i]];
          totalEvaluated++;
          if (!isTeamElementValid(combo, reaction)) continue;
          combos.push({ combo, compScore: scoreTeamComposition(combo, charScores, metaMap, reaction) });
        }
      } else if (needed === 2) {
        for (let i = 0; i < otherPool.length; i++) {
          for (let j = i + 1; j < otherPool.length; j++) {
            const combo = [...lockedChars, otherPool[i], otherPool[j]];
            totalEvaluated++;
            if (!isTeamElementValid(combo, reaction)) continue;
            combos.push({ combo, compScore: scoreTeamComposition(combo, charScores, metaMap, reaction) });
          }
        }
      } else {
        for (let i = 0; i < otherPool.length; i++) {
          for (let j = i + 1; j < otherPool.length; j++) {
            for (let k = j + 1; k < otherPool.length; k++) {
              const combo = [...lockedChars, otherPool[i], otherPool[j], otherPool[k]];
              totalEvaluated++;
              if (!isTeamElementValid(combo, reaction)) continue;
              combos.push({ combo, compScore: scoreTeamComposition(combo, charScores, metaMap, reaction) });
            }
          }
        }
      }
    }

    if (!combos.length) continue;
    combos.sort((a, b) => b.compScore.total - a.compScore.total);
    // Keep top 2 candidates per reaction (or top 6 if user forced one reaction)
    const cap = reactionIdOverride ? 6 : 2;
    for (const c of combos.slice(0, cap)) {
      perReactionBest.push({ reaction, ...c });
    }
  }

  if (!perReactionBest.length) {
    return {
      feasible: false,
      reason: 'Could not find a valid 4-character team matching the selected characters and reaction filter.',
      lockedKeys: uniqueKeys,
      compatibleReactions: compatibleReactions.map((r) => ({ id: r.id, name: r.name })),
      team: null,
      slotDetails: [],
      stats: { computeMs: Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)), weaponsConsidered: pool.weapons.length, artifactsConsidered: pool.artifacts.length, candidateTeamsEvaluated: totalEvaluated, poolMode },
    };
  }

  // Sort candidate (reaction + combo) pairs and run full gear assignment on the top 10
  perReactionBest.sort((a, b) => b.compScore.total - a.compScore.total);
  let bestRun = null;
  const bestByReaction = new Map();

  for (const cand of perReactionBest.slice(0, 10)) {
    const gear = assignGearToTeam(cand.combo, metaMap, cand.reaction, pool, constants, weaponsMeta);
    const combinedScore = cand.compScore.total + gear.totalWeaponScore * 0.48 + gear.totalArtifactScore * 0.34;
    if (!bestByReaction.has(cand.reaction.id) || combinedScore > bestByReaction.get(cand.reaction.id).score) {
      bestByReaction.set(cand.reaction.id, { id: cand.reaction.id, name: cand.reaction.name, score: Math.round(combinedScore), page: cand.reaction.page });
    }
    if (!bestRun || combinedScore > bestRun.combinedScore) {
      bestRun = { cand, gear, combinedScore };
    }
  }

  const { cand, gear } = bestRun;
  const reaction = cand.reaction;
  const slotDetails = gear.slotDetails.map((sd) => ({
    ...sd,
    isLocked: seenKey.has(sd.character.key),
  }));

  // Warnings matching build_db.py conventions
  const warnings = [];
  const seen4pc = new Map();
  const nonStackSet = constants?.NON_STACKING_4PC_SETS
    ? new Set([...constants.NON_STACKING_4PC_SETS, ...DEFAULT_NON_STACKING_4PC])
    : DEFAULT_NON_STACKING_4PC;

  for (const sd of slotDetails) {
    if (sd.estimatedEr < sd.targetEr) warnings.push(`${sd.character.name} est. ER ${sd.estimatedEr}% is below target ${sd.targetEr}%.`);
    if (!sd.weapon) warnings.push(`${sd.character.name} has no free ${sd.character.weapon_type} in the current pool.`);
    if (sd.artifacts.length < 5) warnings.push(`${sd.character.name} only has ${sd.artifacts.length}/5 artifacts available in the current pool.`);
    for (const st of sd.activeSets) {
      if (st.pieces === 4 && nonStackSet.has(st.set_key)) {
        const prev = seen4pc.get(st.set_key);
        if (prev) warnings.push(`Duplicate non-stacking 4pc ${setNamesByKey[st.set_key] || st.set_key} on ${prev} and ${sd.character.name}.`);
        else seen4pc.set(st.set_key, sd.character.name);
      }
    }
  }
  if (cand.compScore.sustainCount === 0) warnings.push('No dedicated healer or shielder selected — consider adding a sustain character.');
  if (cand.compScore.carryCount > 1) warnings.push(`Multiple on-field DPS selected (${cand.compScore.carryCount}) — field time may overlap.`);
  const uncuratedNames = slotDetails.filter((s) => s.meta.meta_source === 'generic').map((s) => s.character.name);
  if (uncuratedNames.length) warnings.push(`Generic fallback metadata used for: ${uncuratedNames.join(', ')}.`);

  const resonanceLabels = formatResonanceLabels(cand.compScore.resonances, constants);
  const idSlug = uniqueKeys.map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '')).join('_').slice(0, 48);
  const team = {
    id: `team_custom_${idSlug}`,
    name: `${reaction.name}: ${slotDetails.map((s) => s.character.name).join(' · ')}`,
    mode: 'boss',
    abyss_pair_id: null,
    archetype: reaction.name,
    resonances: resonanceLabels,
    slots: slotDetails.map((sd, idx) => ({
      slot_index: idx + 1,
      char_key: sd.character.key,
      role: sd.schemaRole,
      target_er: Math.max(100, Math.min(350, Number(sd.targetEr || 120))),
      assigned_weapon_id: sd.weapon ? sd.weapon.id : null,
      artifact_set_goal: sd.goal.slice(0, 2),
      assigned_artifact_ids: sd.artifacts.map((a) => a.id),
      slot_notes: buildSlotNote(sd, setNamesByKey),
    })),
    rotation: buildRotationLines(slotDetails, reaction),
    notes: `Dynamic custom team built around ${lockedChars.map((c) => c.name).join(', ')} (${reaction.name}, pool: ${poolMode}, score: ${Math.round(bestRun.combinedScore)}).`,
    warnings,
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const invTotal = slotDetails.reduce((a, s) => a + computeCharInvestmentScore(s.character), 0);
  const topReactions = [...bestByReaction.values()].sort((a, b) => b.score - a.score).slice(0, 5);

  return {
    feasible: true,
    reason: null,
    lockedKeys: uniqueKeys,
    reaction,
    compatibleReactions: compatibleReactions.map((r) => ({ id: r.id, name: r.name })),
    topReactions,
    team,
    score: {
      total: Math.round(bestRun.combinedScore),
      synergy: Math.round(cand.compScore.synergy),
      investment: Math.round(invTotal),
      weapons: Math.round(gear.totalWeaponScore * 0.48),
      artifacts: Math.round(gear.totalArtifactScore * 0.34),
      erCoverage: `${gear.erMetCount}/4`,
      sustain: cand.compScore.sustainCount > 0,
      breakdown: [
        { label: 'Investment', value: Math.round(invTotal) },
        { label: 'Synergy', value: Math.round(cand.compScore.synergy) },
        { label: 'Weapons', value: Math.round(gear.totalWeaponScore * 0.48) },
        { label: 'Artifacts', value: Math.round(gear.totalArtifactScore * 0.34) },
      ],
    },
    slotDetails,
    setNamesByKey,
    stats: {
      candidateTeamsEvaluated: totalEvaluated,
      weaponsConsidered: pool.weapons.length,
      artifactsConsidered: pool.artifacts.length,
      poolMode,
      computeMs: Math.max(1, Math.round(t1 - t0)),
      uncuratedCharsUsed: uncuratedNames.length,
    },
  };
}


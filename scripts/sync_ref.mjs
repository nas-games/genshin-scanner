import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import genshindb from 'genshin-db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REF_DIR = path.join(ROOT_DIR, 'data', 'ref');

const WEAPON_SUBSTAT_MAP = {
  FIGHT_PROP_CRITICAL_HURT: 'critDMG_',
  FIGHT_PROP_CRITICAL: 'critRate_',
  FIGHT_PROP_ATTACK_PERCENT: 'atk_',
  FIGHT_PROP_HP_PERCENT: 'hp_',
  FIGHT_PROP_DEFENSE_PERCENT: 'def_',
  FIGHT_PROP_ELEMENT_MASTERY: 'eleMas',
  FIGHT_PROP_CHARGE_EFFICIENCY: 'enerRech_',
  FIGHT_PROP_PHYSICAL_ADD_HURT: 'physical_dmg_',
};

const VALID_ELEMENTS = new Set([
  'Anemo',
  'Cryo',
  'Dendro',
  'Electro',
  'Geo',
  'Hydro',
  'Pyro',
  'Adaptive',
]);

/**
 * Convert an English display name into a GOOD v3 PascalCase key.
 */
function toGoodKey(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019"()[\],.!?:;]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
}

function getBurstCost(charName) {
  const talent = genshindb.talents(charName);
  const labels = talent?.combat3?.attributes?.labels;
  const params = talent?.combat3?.attributes?.parameters;
  if (!Array.isArray(labels) || !params) {
    return null;
  }
  for (const label of labels) {
    if (typeof label === 'string' && label.startsWith('Energy Cost|')) {
      const match = label.match(/\{(param\d+)/);
      if (match && Array.isArray(params[match[1]]) && params[match[1]].length > 0) {
        return Math.round(Number(params[match[1]][0]));
      }
    }
  }
  return null;
}

function deriveWeaponPassiveTags(weapon) {
  const tags = new Set();
  const name = (weapon.name || '').toLowerCase();
  const effectText = (weapon.effectTemplateRaw || '').toLowerCase();

  if (name.includes('favonius')) tags.add('favonius_particles');
  if (name.includes('sacrificial')) tags.add('skill_reset');
  if (name.includes('thrilling tales')) tags.add('team_atk_buff');
  if (effectText.includes('energy') || effectText.includes('elemental particles')) {
    tags.add('energy_support');
  }
  if (effectText.includes('all nearby party members') || effectText.includes('party members')) {
    tags.add('team_buff');
  }
  if (effectText.includes('elemental mastery')) tags.add('em_buff');
  if (effectText.includes('crit rate') || effectText.includes('crit dmg')) tags.add('crit_buff');
  if (effectText.includes('elemental burst')) tags.add('burst_dmg');
  if (effectText.includes('elemental skill')) tags.add('skill_dmg');
  if (effectText.includes('normal attack') || effectText.includes('charged attack')) {
    tags.add('na_ca_dmg');
  }
  if (effectText.includes('hp')) tags.add('hp_synergy');
  if (effectText.includes('shield')) tags.add('shield_synergy');
  if (effectText.includes('heal')) tags.add('healing_synergy');

  return [...tags].sort();
}

function syncCharacters() {
  const names = genshindb.characters('names', { matchCategories: true });
  const result = {};

  for (const name of names) {
    const c = genshindb.characters(name);
    if (!c) continue;
    const key = toGoodKey(c.name);
    const rawElement = c.elementText === 'None' ? 'Adaptive' : c.elementText;
    const element = VALID_ELEMENTS.has(rawElement) ? rawElement : 'Adaptive';
    const iconName = c.images?.filename_icon || null;
    const ascensionErMax =
      c.substatType === 'FIGHT_PROP_CHARGE_EFFICIENCY' && typeof c.stats === 'function'
        ? Math.round((c.stats(90)?.specialized || 0) * 1000) / 10
        : 0;

    result[key] = {
      key,
      name: c.name,
      element,
      weapon_type: c.weaponText,
      rarity: c.rarity,
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
      region: c.region || null,
      burst_cost: getBurstCost(c.name),
      ascension_er_max: ascensionErMax,
    };
  }

  // GOOD v3 exports Traveler variants by element (e.g. TravelerDendro).
  const baseTraveler = result.Aether || result.Lumine;
  if (baseTraveler) {
    for (const el of ['Anemo', 'Geo', 'Electro', 'Dendro', 'Hydro', 'Pyro', 'Cryo']) {
      const tKey = `Traveler${el}`;
      result[tKey] = {
        key: tKey,
        name: `Traveler (${el})`,
        element: el,
        weapon_type: 'Sword',
        rarity: 5,
        icon_url: baseTraveler.icon_url,
        region: null,
        burst_cost: null,
        ascension_er_max: 0,
      };
    }
  }

  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function syncWeapons() {
  const names = genshindb.weapons('names', { matchCategories: true });
  const result = {};

  for (const name of names) {
    const w = genshindb.weapons(name);
    if (!w) continue;
    const key = toGoodKey(w.name);
    const iconName = w.images?.filename_icon || null;
    const substatKey = WEAPON_SUBSTAT_MAP[w.mainStatType] ?? null;
    const erValueMax =
      substatKey === 'enerRech_' && typeof w.stats === 'function'
        ? Math.round((w.stats(w.rarity <= 2 ? 70 : 90)?.specialized || 0) * 1000) / 10
        : 0;

    result[key] = {
      key,
      name: w.name,
      weapon_type: w.weaponText,
      rarity: w.rarity,
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
      substat_key: substatKey,
      er_value_max: erValueMax,
      passive_tags: deriveWeaponPassiveTags(w),
    };
  }

  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function syncArtifactSets() {
  const names = genshindb.artifacts('names', { matchCategories: true });
  const result = {};

  for (const name of names) {
    const a = genshindb.artifacts(name);
    if (!a) continue;
    const key = toGoodKey(a.name);
    const iconName = a.images?.filename_flower || a.images?.filename_circlet || null;

    result[key] = {
      key,
      name: a.name,
      rarity_list: Array.isArray(a.rarityList) ? a.rarityList : [],
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
      effect_2pc: a.effect2Pc || null,
      effect_4pc: a.effect4Pc || null,
    };
  }

  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function main() {
  fs.mkdirSync(REF_DIR, { recursive: true });

  const characters = syncCharacters();
  const weapons = syncWeapons();
  const artifactSets = syncArtifactSets();

  fs.writeFileSync(
    path.join(REF_DIR, 'characters.ref.json'),
    `${JSON.stringify(characters, null, 2)}\n`,
    'utf-8'
  );
  fs.writeFileSync(
    path.join(REF_DIR, 'weapons.ref.json'),
    `${JSON.stringify(weapons, null, 2)}\n`,
    'utf-8'
  );
  fs.writeFileSync(
    path.join(REF_DIR, 'artifact-sets.ref.json'),
    `${JSON.stringify(artifactSets, null, 2)}\n`,
    'utf-8'
  );

  console.log(
    `Synced ref metadata: ${Object.keys(characters).length} characters, ` +
      `${Object.keys(weapons).length} weapons, ` +
      `${Object.keys(artifactSets).length} artifact sets.`
  );
}

main();

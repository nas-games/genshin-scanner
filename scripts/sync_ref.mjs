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

function getTalentUpgradeInfo(charName) {
  const talent = genshindb.talents(charName);
  const costs = talent?.costs;
  if (!costs) return null;

  const bookSeriesSet = new Set();
  const bookKeys = new Set();
  let domainName = null;
  let bookDays = [];
  let bossDrop = null;

  for (const lvlKey of ['lvl2', 'lvl4', 'lvl7', 'lvl8']) {
    const items = Array.isArray(costs[lvlKey]) ? costs[lvlKey] : [];
    for (const item of items) {
      const mat = genshindb.materials(item.name);
      if (!mat) continue;
      if ((mat.typeText || '').includes('Talent') && Array.isArray(mat.daysOfWeek) && mat.daysOfWeek.length > 0) {
        bookKeys.add(toGoodKey(mat.name));
        domainName = domainName || mat.dropDomainName || null;
        if (bookDays.length === 0) bookDays = [...mat.daysOfWeek];
        const stripped = mat.name
          .replace(/^Teachings of /i, '')
          .replace(/^Guide to /i, '')
          .replace(/^Philosophies of /i, '');
        if (stripped) bookSeriesSet.add(stripped);
      } else if (mat.rarity === 5 && mat.name !== 'Mora' && mat.name !== 'Crown of Insight' && (lvlKey === 'lvl7' || lvlKey === 'lvl8')) {
        bossDrop = { key: toGoodKey(mat.name), name: mat.name };
      }
    }
  }

  const bookSeries = [...bookSeriesSet][0] || null;
  if (!bookSeries && !bossDrop) return null;
  return {
    book_series: bookSeries,
    book_keys: [...bookKeys],
    book_days: bookDays,
    domain_name: domainName,
    boss_drop: bossDrop,
  };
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
      talent_upgrade: getTalentUpgradeInfo(c.name),
    };
  }

  // GOOD v3 exports Traveler variants by element (e.g. TravelerDendro).
  const baseTraveler = result.Aether || result.Lumine;
  if (baseTraveler) {
    for (const el of ['Anemo', 'Geo', 'Electro', 'Dendro', 'Hydro', 'Pyro', 'Cryo']) {
      const tKey = `Traveler${el}`;
      const lookupName = el === 'Cryo' ? 'Traveler' : `Traveler (${el})`;
      result[tKey] = {
        key: tKey,
        name: `Traveler (${el})`,
        element: el,
        weapon_type: 'Sword',
        rarity: 5,
        icon_url: baseTraveler.icon_url,
        region: null,
        burst_cost: el === 'Cryo' ? null : getBurstCost(lookupName),
        ascension_er_max: 0,
        talent_upgrade: el === 'Cryo' ? null : getTalentUpgradeInfo(lookupName),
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
    const slotIcons = {};
    for (const slot of ['flower', 'plume', 'sands', 'goblet', 'circlet']) {
      const fname = a.images?.[`filename_${slot}`];
      if (fname) {
        slotIcons[slot] = `https://enka.network/ui/${fname}.png`;
      }
    }

    result[key] = {
      key,
      name: a.name,
      rarity_list: Array.isArray(a.rarityList) ? a.rarityList : [],
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
      slot_icons: slotIcons,
      effect_2pc: a.effect2Pc || null,
      effect_4pc: a.effect4Pc || null,
    };
  }

  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function toOcrLookupToken(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

function deriveFoodBuffTags(f) {
  const tags = new Set();
  const effect = (f.effect || '').toLowerCase();
  const ft = f.filterType || '';

  if (effect.includes('reviv')) tags.add('revive');
  if (effect.includes('restore') && (effect.includes('hp') || effect.includes('health'))) tags.add('healing');
  if (effect.includes('crit rate') || effect.includes('crit dmg')) tags.add('crit');
  if (ft === 'COOK_FOOD_ATTACK' || /\batk\b/.test(effect) || effect.includes('physical dmg')) tags.add('atk');
  if (ft === 'COOK_FOOD_DEFENSE' || /\bdef\b/.test(effect) || effect.includes('shield') || effect.includes('healing bonus')) tags.add('def_shield');
  if (ft === 'COOK_FOOD_FUNCTION' || effect.includes('stamina') || effect.includes('sheer cold')) tags.add('stamina');

  return [...tags].sort();
}

function syncFoods() {
  const names = genshindb.foods('names', { matchCategories: true });
  const allFoods = names.map((name) => genshindb.foods(name)).filter(Boolean);
  const byId = new Map();
  const result = {};
  const scannerLookup = {};

  for (const f of allFoods) {
    if (f.foodtype !== 'NORMAL') continue;
    const key = toGoodKey(f.name);
    const iconName = f.images?.filename_icon || null;
    const entry = {
      key,
      id: Number(f.id),
      name: f.name,
      rarity: Number(f.rarity),
      filter_type: f.filterType || null,
      filter_text: f.filterText || null,
      buff_tags: deriveFoodBuffTags(f),
      effect: f.effect || null,
      description: f.description || null,
      ingredients: Array.isArray(f.ingredients)
        ? f.ingredients.map((item) => ({
            key: toGoodKey(item.name),
            name: item.name,
            count: Number(item.count),
          }))
        : [],
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
      version: f.version || null,
      specialties: [],
    };
    result[key] = entry;
    byId.set(entry.id, entry);
    scannerLookup[toOcrLookupToken(f.name)] = key;
  }

  for (const f of allFoods) {
    if (f.foodtype !== 'SPECIALTY') continue;
    const baseEntry =
      (f.baseDishId ? byId.get(Number(f.baseDishId)) : null) ||
      (f.baseDishName ? result[toGoodKey(f.baseDishName)] : null);
    if (!baseEntry) continue;
    const iconName = f.images?.filename_icon || null;
    baseEntry.specialties.push({
      key: toGoodKey(f.name),
      name: f.name,
      character_key: f.characterName ? toGoodKey(f.characterName) : null,
      character_name: f.characterName || null,
      effect: f.effect || null,
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
    });
  }

  for (const entry of Object.values(result)) {
    entry.specialties.sort((a, b) => a.name.localeCompare(b.name));
  }

  return {
    foodsRef: Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b))),
    scannerLookup: Object.fromEntries(
      Object.entries(scannerLookup).sort(([a], [b]) => a.localeCompare(b))
    ),
  };
}

function syncMaterials() {
  const names = genshindb.materials('names', { matchCategories: true });
  const result = {};

  for (const name of names) {
    const m = genshindb.materials(name);
    if (!m) continue;
    const key = toGoodKey(m.name);
    if (!key) continue;
    const iconName = m.images?.filename_icon || null;
    result[key] = {
      key,
      id: Number(m.id || 0),
      name: m.name,
      category: m.category || null,
      type_text: m.typeText || null,
      rarity: Number(m.rarity || 1),
      icon_url: iconName ? `https://enka.network/ui/${iconName}.png` : null,
      days_of_week: Array.isArray(m.daysOfWeek) ? m.daysOfWeek : [],
      domain_name: m.dropDomainName || null,
    };
  }

  return Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
}

function main() {
  fs.mkdirSync(REF_DIR, { recursive: true });
  const scannerInventoryDir = path.join(ROOT_DIR, 'tools', 'GenshinScanner', 'inventorylists');
  fs.mkdirSync(scannerInventoryDir, { recursive: true });

  const characters = syncCharacters();
  const weapons = syncWeapons();
  const artifactSets = syncArtifactSets();
  const { foodsRef, scannerLookup } = syncFoods();
  const materials = syncMaterials();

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
  fs.writeFileSync(
    path.join(REF_DIR, 'foods.ref.json'),
    `${JSON.stringify(foodsRef, null, 2)}\n`,
    'utf-8'
  );
  fs.writeFileSync(
    path.join(REF_DIR, 'materials.ref.json'),
    `${JSON.stringify(materials, null, 2)}\n`,
    'utf-8'
  );
  fs.writeFileSync(
    path.join(scannerInventoryDir, 'foods.json'),
    `${JSON.stringify(scannerLookup, null, 2)}\n`,
    'utf-8'
  );

  // Merge genshin-db materials into inventorylists/materials.json so newer 5.x/6.x mats & ingredients scan accurately.
  const scannerMaterialsPath = path.join(scannerInventoryDir, 'materials.json');
  let mergedScannerMaterials = {};
  if (fs.existsSync(scannerMaterialsPath)) {
    try {
      mergedScannerMaterials = JSON.parse(fs.readFileSync(scannerMaterialsPath, 'utf-8'));
    } catch {
      mergedScannerMaterials = {};
    }
  }
  for (const m of Object.values(materials)) {
    const token = toOcrLookupToken(m.name);
    if (token && !mergedScannerMaterials[token]) {
      mergedScannerMaterials[token] = m.key;
    }
  }
  const sortedScannerMaterials = Object.fromEntries(
    Object.entries(mergedScannerMaterials).sort(([a], [b]) => a.localeCompare(b))
  );
  fs.writeFileSync(
    scannerMaterialsPath,
    `${JSON.stringify(sortedScannerMaterials, null, 2)}\n`,
    'utf-8'
  );

  console.log(
    `Synced ref metadata: ${Object.keys(characters).length} characters, ` +
      `${Object.keys(weapons).length} weapons, ` +
      `${Object.keys(artifactSets).length} artifact sets, ` +
      `${Object.keys(foodsRef).length} base recipes, ` +
      `${Object.keys(materials).length} materials (scanner lookup: ${Object.keys(sortedScannerMaterials).length}).`
  );
}

main();

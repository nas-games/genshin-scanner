import { uiIcon, elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';

const DRAFT_STORAGE_KEY = 'genshin_roster_teams_draft_v1';
const PITY_DRAFT_STORAGE_KEY = 'genshin_pity_draft_v1';
const THEME_STORAGE_KEY = 'teyvat_archive_theme_v1';
const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const VALID_VIEWS = ['roster', 'weapons', 'artifacts', 'recipes', 'materials', 'teams', 'pity'];

const PITY_BANNER_META = {
  character: {
    label: 'Character Event Wish',
    short: 'Character Event',
    subtitle: 'Shared with Character Event Wish-2 · 50/50 + Capturing Radiance',
    hard5: 90,
    soft5: 74,
    hard4: 10,
  },
  weapon: {
    label: 'Epitome Invocation',
    short: 'Weapon Event',
    subtitle: '75/25 Featured · Epitomized Path (Max 1 Fate Point)',
    hard5: 80,
    soft5: 63,
    hard4: 10,
  },
  chronicled: {
    label: 'Chronicled Wish',
    short: 'Chronicled Wish',
    subtitle: '50/50 Path Target · Chronicled Path (Max 1 Fate Point)',
    hard5: 90,
    soft5: 74,
    hard4: 10,
  },
  standard: {
    label: 'Wanderlust Invocation',
    short: 'Standard Wish',
    subtitle: 'Permanent Standard Pool · Acquaint Fate',
    hard5: 90,
    soft5: 74,
    hard4: 10,
  },
};

const PITY_OUTCOME_LABELS = {
  featured: 'Featured / Target',
  won_50_50: 'Won 50/50',
  lost_50_50: 'Lost 50/50',
  capturing_radiance: 'Capturing Radiance',
  guaranteed: 'Guaranteed',
  fate_path: 'Fate Point Target',
  standard: 'Standard Pool',
  off_banner: 'Off-Banner',
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const MAX_5STAR_ROLL = {
  critRate_: 3.89,
  critDMG_: 7.77,
  atk_: 5.83,
  hp_: 5.83,
  def_: 7.29,
  enerRech_: 6.48,
  eleMas: 23.31,
};

const SCALING_TO_SUB = {
  ATK: 'atk_',
  HP: 'hp_',
  DEF: 'def_',
  EM: 'eleMas',
  ER: 'enerRech_',
};

const RES_SHRED_CHARS = new Set(['Kazuha', 'Sucrose', 'Venti', 'Jean', 'Xilonen', 'Zhongli', 'Chevreuse', 'Citlali', 'Escoffier', 'Faruzan', 'Shenhe']);
const THEATER_ELEMENTS = ['Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo', 'Dendro'];

const DEFAULT_CONSTANTS = {
  NON_STACKING_4PC_SETS: [
    'NoblesseOblige',
    'DeepwoodMemories',
    'TenacityOfTheMillelith',
    'ScrollOfTheHeroOfCinderCity',
    'Instructor',
  ],
  ER_2PC_SETS: [
    'EmblemOfSeveredFate',
    'EmpyreanSojourn',
    'SilkenMoonsSerenade',
    'TheExile',
    'Scholar',
  ],
  RESONANCE_LABELS: {
    Pyro: 'Fervent Flames (Pyro)',
    Hydro: 'Soothing Water (Hydro)',
    Cryo: 'Shattering Ice (Cryo)',
    Electro: 'High Voltage (Electro)',
    Anemo: 'Impetuous Winds (Anemo)',
    Geo: 'Enduring Rock (Geo)',
    Dendro: 'Sprawling Greenery (Dendro)',
  },
  STAT_LABELS: {
    hp: 'Flat HP',
    hp_: 'HP%',
    atk: 'Flat ATK',
    atk_: 'ATK%',
    def: 'Flat DEF',
    def_: 'DEF%',
    eleMas: 'EM',
    enerRech_: 'ER%',
    heal_: 'Healing Bonus',
    critRate_: 'CRIT Rate%',
    critDMG_: 'CRIT DMG%',
    anemo_dmg_: 'Anemo DMG%',
    cryo_dmg_: 'Cryo DMG%',
    dendro_dmg_: 'Dendro DMG%',
    electro_dmg_: 'Electro DMG%',
    geo_dmg_: 'Geo DMG%',
    hydro_dmg_: 'Hydro DMG%',
    physical_dmg_: 'Physical DMG%',
    pyro_dmg_: 'Pyro DMG%',
  },
  ROLE_LABELS: {
    on_field_dps: 'On-Field DPS',
    off_field_dps: 'Off-Field DPS',
    driver: 'Driver',
    buffer: 'Buffer',
    healer: 'Healer',
    shielder: 'Shielder',
    hybrid: 'Hybrid',
    flex: 'Flex',
    battery: 'Battery',
    grouping: 'Grouping',
  },
  WEAPON_ER_MAX: {
    FavoniusSword: 61.3,
    SacrificialSword: 61.3,
    FavoniusWarbow: 61.3,
    SacrificialBow: 30.6,
    SacrificialFragments: 22.1,
    TheCatch: 45.9,
    FavoniusLance: 30.6,
    FavoniusGreatsword: 61.3,
    FavoniusCodex: 45.9,
    EngulfingLightning: 55.1,
    SkywardBlade: 55.1,
    SkywardPride: 36.8,
    SkywardSpine: 36.8,
    ElegyForTheEnd: 55.1,
    FesteringDesire: 45.9,
    FleuveCendreFerryman: 45.9,
  },
  CHAR_ER_ASCENSION_MAX: {
    Bennett: 26.7,
    RaidenShogun: 32.0,
    Venti: 32.0,
    Mona: 32.0,
    YunJin: 26.7,
  },
};

let NON_STACKING_4PC_SETS = new Set(DEFAULT_CONSTANTS.NON_STACKING_4PC_SETS);
let ER_2PC_SETS = new Set(DEFAULT_CONSTANTS.ER_2PC_SETS);
let RESONANCE_LABELS = { ...DEFAULT_CONSTANTS.RESONANCE_LABELS };
let STAT_LABELS = { ...DEFAULT_CONSTANTS.STAT_LABELS };
let ROLE_LABELS = { ...DEFAULT_CONSTANTS.ROLE_LABELS };
let WEAPON_ER_MAX = { ...DEFAULT_CONSTANTS.WEAPON_ER_MAX };
let CHAR_ER_ASCENSION_MAX = { ...DEFAULT_CONSTANTS.CHAR_ER_ASCENSION_MAX };
let WISH_CATALOG = [];

function applyConstants(raw) {
  if (!raw || typeof raw !== 'object') return;
  if (Array.isArray(raw.NON_STACKING_4PC_SETS)) {
    NON_STACKING_4PC_SETS = new Set(raw.NON_STACKING_4PC_SETS);
  }
  if (Array.isArray(raw.ER_2PC_SETS)) {
    ER_2PC_SETS = new Set(raw.ER_2PC_SETS);
  }
  if (raw.RESONANCE_LABELS && typeof raw.RESONANCE_LABELS === 'object') {
    RESONANCE_LABELS = { ...DEFAULT_CONSTANTS.RESONANCE_LABELS, ...raw.RESONANCE_LABELS };
  }
  if (raw.STAT_LABELS && typeof raw.STAT_LABELS === 'object') {
    STAT_LABELS = { ...DEFAULT_CONSTANTS.STAT_LABELS, ...raw.STAT_LABELS };
  }
  if (raw.ROLE_LABELS && typeof raw.ROLE_LABELS === 'object') {
    ROLE_LABELS = { ...DEFAULT_CONSTANTS.ROLE_LABELS, ...raw.ROLE_LABELS };
  }
  if (raw.WEAPON_ER_MAX && typeof raw.WEAPON_ER_MAX === 'object') {
    WEAPON_ER_MAX = { ...DEFAULT_CONSTANTS.WEAPON_ER_MAX, ...raw.WEAPON_ER_MAX };
  }
  if (raw.CHAR_ER_ASCENSION_MAX && typeof raw.CHAR_ER_ASCENSION_MAX === 'object') {
    CHAR_ER_ASCENSION_MAX = { ...DEFAULT_CONSTANTS.CHAR_ER_ASCENSION_MAX, ...raw.CHAR_ER_ASCENSION_MAX };
  }
  if (Array.isArray(raw.WISH_CATALOG)) {
    WISH_CATALOG = raw.WISH_CATALOG;
  }
}

const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];

const state = {
  accountSlug: 'main',
  accountsRegistry: null,
  activeAccountMeta: null,
  characters: [],
  weapons: [],
  artifacts: [],
  recipes: [],
  materials: [],
  repoTeams: [],
  draftTeams: [],
  repoPity: null,
  draftPity: null,
  manifest: null,
  charsByKey: new Map(),
  weaponsById: new Map(),
  artifactsById: new Map(),
  artifactsByCharKey: new Map(),
  materialsByKey: new Map(),
  artifactSets: [],
  activeView: 'roster',
  editingTeamId: null,
  recipesPlannerExpanded: false,
  theaterElements: ['Pyro', 'Hydro', 'Electro'],
  pityPlannerBanner: 'character',
  pityCustomPulls: null,
  pityLoggerOpen: false,
  pityLoggerBanner: 'character',
  pityLoggerRarity: 5,
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatStatKey(key) {
  return STAT_LABELS[key] || key;
}

function formatStatValue(key, value) {
  const num = Number(value);
  if (key === 'hp' || key === 'atk' || key === 'def' || key === 'eleMas') {
    return `${Math.round(num)}`;
  }
  return `${num.toFixed(1)}%`;
}

function formatRole(role) {
  return ROLE_LABELS[role] || role;
}

function showToast(message) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `${uiIcon('sparkle')}<span>${escapeHtml(message)}</span>`;
  region.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3200);
}

/* ---------------- THEME ---------------- */
function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#f1ede4' : '#070b14');
  const icon = document.getElementById('theme-toggle-icon');
  if (icon) icon.innerHTML = next === 'light' ? uiIcon('moon') : uiIcon('sun');
  const toggleBtn = document.getElementById('btn-theme-toggle');
  if (toggleBtn) toggleBtn.setAttribute('aria-pressed', String(next === 'light'));
  localStorage.setItem(THEME_STORAGE_KEY, next);
}

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') {
    applyTheme(saved);
    return;
  }
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  applyTheme(prefersLight ? 'light' : 'dark');
}

function makeAvatar(iconUrl, name, rarity = 0) {
  const initials = escapeHtml(
    String(name || '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
  );
  const rarityClass = rarity >= 4 ? `rarity-bg-${rarity}` : '';
  if (!iconUrl) {
    return `<div class="avatar-wrap ${rarityClass}"><span class="avatar-fallback">${initials}</span></div>`;
  }
  return `
    <div class="avatar-wrap ${rarityClass}">
      <img src="${escapeHtml(iconUrl)}" alt="" loading="lazy"
           onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
      <span class="avatar-fallback" style="display:none">${initials}</span>
    </div>
  `;
}

function getCvTierClass(cv) {
  if (cv >= 40) return 'pill-gold';
  if (cv >= 30) return 'pill-purple';
  if (cv >= 20) return 'pill-accent';
  return 'pill-muted';
}

function getMaxWeaponLevel(wpn) {
  return (wpn?.rarity || 4) <= 2 ? 70 : 90;
}

function getMaxArtifactLevel(art) {
  const r = art?.rarity || 5;
  if (r >= 5) return 20;
  if (r === 4) return 16;
  if (r === 3) return 12;
  return 4;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getDraftKeys(slug) {
  const safeSlug = String(slug || 'main').trim() || 'main';
  return {
    teamsKey: `${DRAFT_STORAGE_KEY}:${safeSlug}`,
    pityKey: `${PITY_DRAFT_STORAGE_KEY}:${safeSlug}`,
  };
}

function migrateLegacyStorage(storage, defaultSlug = 'main') {
  if (!storage) return storage;
  const isWebStorage =
    typeof storage.getItem === 'function' &&
    typeof storage.setItem === 'function' &&
    typeof storage.removeItem === 'function';
  const { teamsKey, pityKey } = getDraftKeys(defaultSlug);
  const pairs = [
    [DRAFT_STORAGE_KEY, teamsKey],
    [PITY_DRAFT_STORAGE_KEY, pityKey],
  ];
  for (const [legacyKey, targetKey] of pairs) {
    if (isWebStorage) {
      const legacyVal = storage.getItem(legacyKey);
      if (legacyVal !== null) {
        if (storage.getItem(targetKey) === null) {
          storage.setItem(targetKey, legacyVal);
        }
        storage.removeItem(legacyKey);
      }
    } else if (Object.prototype.hasOwnProperty.call(storage, legacyKey) && storage[legacyKey] !== undefined) {
      if (!Object.prototype.hasOwnProperty.call(storage, targetKey) || storage[targetKey] === undefined) {
        storage[targetKey] = storage[legacyKey];
      }
      delete storage[legacyKey];
    }
  }
  return storage;
}

if (typeof globalThis !== 'undefined') {
  globalThis.__teyvatMigrateLegacyStorage = migrateLegacyStorage;
}

function safeGetItem(key) {
  try {
    return localStorage.getItem(key);
  } catch (err) {
    console.warn('localStorage.getItem failed:', err);
    return null;
  }
}

function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    const msg = 'Unable to save draft to browser storage (quota exceeded or storage disabled). Changes remain active in memory for this session.';
    if (typeof showToast === 'function') {
      showToast(msg);
    } else {
      console.warn(msg, err);
    }
    return false;
  }
}

function hasDraftEdits() {
  return safeGetItem(getDraftKeys(state.accountSlug).teamsKey) !== null;
}

function saveDraftTeams() {
  safeSetItem(getDraftKeys(state.accountSlug).teamsKey, JSON.stringify(state.draftTeams));
  updateDraftBadge();
  updateNavCounts();
}

function updateDraftBadge() {
  const badge = document.getElementById('draft-status-badge');
  if (!badge) return;
  if (hasDraftEdits()) {
    badge.textContent = 'Unsaved Browser Draft';
    badge.className = 'pill pill-warn';
  } else {
    badge.textContent = 'Synced with Repo';
    badge.className = 'pill pill-success';
  }
}

function getTodayName() {
  return WEEKDAYS[new Date().getDay()];
}

function isOpenToday(days) {
  return Array.isArray(days) && days.includes(getTodayName());
}

function getCharRvUsefulStats(ch) {
  const useful = new Set(['critRate_', 'critDMG_']);
  if (!ch) return useful;
  for (const sc of ch.team_meta?.scaling_stats || []) {
    if (SCALING_TO_SUB[sc]) useful.add(SCALING_TO_SUB[sc]);
  }
  if ((ch.team_meta?.default_er_target || 100) >= 120) {
    useful.add('enerRech_');
  }
  return useful;
}

function computeArtifactRv(art, ch, usefulOverride = null) {
  if (!art || !ch) return 0;
  const useful = usefulOverride || getCharRvUsefulStats(ch);
  let rolls = 0;
  for (const sub of art.substats || []) {
    if (sub.unactivated || !useful.has(sub.key)) continue;
    const maxRoll = MAX_5STAR_ROLL[sub.key];
    if (maxRoll) {
      rolls += Number(sub.value) / maxRoll;
    }
  }
  return Math.round(rolls * 100);
}

function debounce(fn, wait = 90) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function updateNavCounts() {
  const ownedMats = state.materials.filter((m) => m.count > 0).length;
  const map = {
    'nav-count-roster': state.characters.length,
    'nav-count-weapons': state.weapons.length,
    'nav-count-artifacts': state.artifacts.length,
    'nav-count-recipes': state.recipes.length,
    'nav-count-materials': ownedMats || state.materials.length,
    'nav-count-teams': state.draftTeams.length,
    'nav-count-pity': state.draftPity?.banners?.character?.pity_5 ?? 0,
  };
  for (const [id, count] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.textContent = String(count);
  }
}

function renderKpiStrip(containerId, items) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = items
    .map(
      (item) => `
      <div class="kpi-card">
        ${item.icon ? `<span class="kpi-watermark">${item.icon}</span>` : ''}
        <span class="kpi-label">${escapeHtml(item.label)}</span>
        <span class="kpi-value">${escapeHtml(item.value)}</span>
        ${item.sub ? `<span class="kpi-sub">${escapeHtml(item.sub)}</span>` : ''}
      </div>
    `
    )
    .join('');
}

function getCharacterSetSummary(arts) {
  const counts = new Map();
  for (const a of arts) {
    counts.set(a.set_name, (counts.get(a.set_name) || 0) + 1);
  }
  const bonuses = [];
  for (const [setName, count] of counts.entries()) {
    if (count >= 4) bonuses.push(`4pc ${setName}`);
    else if (count >= 2) bonuses.push(`2pc ${setName}`);
  }
  return bonuses;
}

function computeTeamResonances(slots) {
  if (slots.length < 4) return [];
  const counts = new Map();
  let totalValid = 0;
  for (const slot of slots) {
    const ch = state.charsByKey.get(slot.char_key);
    if (ch && ch.element !== 'Adaptive') {
      counts.set(ch.element, (counts.get(ch.element) || 0) + 1);
      totalValid += 1;
    }
  }
  const res = [];
  for (const [el, cnt] of [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (cnt >= 2 && RESONANCE_LABELS[el]) {
      res.push(RESONANCE_LABELS[el]);
    }
  }
  if (res.length === 0 && counts.size === 4 && totalValid === 4) {
    res.push('Protective Canopy (All Elemental RES)');
  }
  return res;
}

function estimateSlotEr(slot) {
  let er = 100.0;
  const ch = state.charsByKey.get(slot.char_key);
  if (ch && CHAR_ER_ASCENSION_MAX[ch.key]) {
    er += CHAR_ER_ASCENSION_MAX[ch.key] * (Math.min(ch.ascension, 6) / 6.0);
  }
  if (slot.assigned_weapon_id) {
    const w = state.weaponsById.get(slot.assigned_weapon_id);
    if (w && w.substat_key === 'enerRech_') {
      const erMax = WEAPON_ER_MAX[w.key] ?? 45.9;
      const maxLv = w.rarity <= 2 ? 70 : 90;
      er += erMax * Math.min(w.level / maxLv, 1.0);
    }
  }
  const setCounts = new Map();
  for (const aid of slot.assigned_artifact_ids || []) {
    const a = state.artifactsById.get(aid);
    if (!a) continue;
    setCounts.set(a.set_key, (setCounts.get(a.set_key) || 0) + 1);
    if (a.main_stat_key === 'enerRech_') {
      er += a.rarity >= 5 ? 51.8 * (Math.min(a.level, 20) / 20) : 38.7 * (Math.min(a.level, 16) / 16);
    }
    for (const sub of a.substats || []) {
      if (!sub.unactivated && sub.key === 'enerRech_') {
        er += Number(sub.value);
      }
    }
  }
  for (const setKey of ER_2PC_SETS) {
    if ((setCounts.get(setKey) || 0) >= 2) {
      er += 20.0;
    }
  }
  return Math.round(er * 10) / 10;
}

function analyzeTeam(team, allTeams) {
  const errors = [];
  const warnings = [];
  const slots = team.slots || [];

  const seenChars = new Set();
  const seenWpns = new Set();
  const seenArts = new Set();

  for (const slot of slots) {
    const ch = state.charsByKey.get(slot.char_key);
    if (!ch) {
      errors.push(`Slot ${slot.slot_index}: unknown character '${slot.char_key}'.`);
    } else if (seenChars.has(slot.char_key)) {
      errors.push(`Duplicate character '${ch.name}' in the same team.`);
    }
    seenChars.add(slot.char_key);

    if (slot.assigned_weapon_id) {
      const w = state.weaponsById.get(slot.assigned_weapon_id);
      if (!w) {
        errors.push(`Slot ${slot.slot_index}: unknown weapon '${slot.assigned_weapon_id}'.`);
      } else {
        if (seenWpns.has(w.id)) {
          errors.push(`Duplicate weapon '${w.name}' in the same team.`);
        }
        if (ch && w.weapon_type !== ch.weapon_type) {
          errors.push(`${ch.name} (${ch.weapon_type}) cannot equip ${w.name} (${w.weapon_type}).`);
        }
        seenWpns.add(w.id);
      }
    }

    const slotArtTypes = new Set();
    for (const aid of slot.assigned_artifact_ids || []) {
      const a = state.artifactsById.get(aid);
      if (!a) {
        errors.push(`Slot ${slot.slot_index}: unknown artifact '${aid}'.`);
        continue;
      }
      if (seenArts.has(aid)) {
        errors.push(`Duplicate artifact '${aid}' assigned twice in this team.`);
      }
      if (slotArtTypes.has(a.slot_key)) {
        errors.push(`Slot ${slot.slot_index} (${slot.char_key}): multiple '${a.slot_key}' artifacts assigned.`);
      }
      seenArts.add(aid);
      slotArtTypes.add(a.slot_key);
    }
  }

  // Non-stacking 4pc support sets.
  const supportUsers = new Map();
  for (const slot of slots) {
    const counts = new Map();
    for (const aid of slot.assigned_artifact_ids || []) {
      const a = state.artifactsById.get(aid);
      if (a) counts.set(a.set_key, (counts.get(a.set_key) || 0) + 1);
    }
    let active4pc = null;
    for (const [sKey, cnt] of counts.entries()) {
      if (cnt >= 4) active4pc = sKey;
    }
    if (active4pc && NON_STACKING_4PC_SETS.has(active4pc)) {
      supportUsers.set(active4pc, [...(supportUsers.get(active4pc) || []), slot.char_key]);
    } else if ((slot.assigned_artifact_ids || []).length < 4) {
      const goal = slot.artifact_set_goal || [];
      if (goal.length === 1 && NON_STACKING_4PC_SETS.has(goal[0])) {
        supportUsers.set(goal[0], [...(supportUsers.get(goal[0]) || []), slot.char_key]);
      }
    }
  }
  for (const [setKey, users] of supportUsers.entries()) {
    if (users.length > 1) {
      warnings.push(`Duplicate non-stacking 4pc support set '${setKey}' on ${users.join(', ')}.`);
    }
  }

  // Multiple on_field_dps.
  const onField = slots.filter((s) => s.role === 'on_field_dps').map((s) => s.char_key);
  if (onField.length > 1) {
    warnings.push(`Multiple slots tagged 'on_field_dps': ${onField.join(', ')}.`);
  }

  // ER shortfalls.
  for (const slot of slots) {
    const hasGear = Boolean(slot.assigned_weapon_id) || (slot.assigned_artifact_ids || []).length > 0;
    if (slot.target_er != null && hasGear) {
      const estEr = estimateSlotEr(slot);
      if (estEr < Number(slot.target_er)) {
        warnings.push(
          `Slot ${slot.slot_index} (${slot.char_key}): estimated ER ${estEr.toFixed(1)}% is below target ${Number(slot.target_er).toFixed(1)}%.`
        );
      }
    }
  }

  // Paired Abyss conflicts.
  if (team.abyss_pair_id) {
    for (const other of allTeams) {
      if (other.id === team.id || other.abyss_pair_id !== team.abyss_pair_id) continue;
      const otherChars = new Set((other.slots || []).map((s) => s.char_key));
      const otherWpns = new Set(
        (other.slots || []).map((s) => s.assigned_weapon_id).filter(Boolean)
      );
      const otherArts = new Set(
        (other.slots || []).flatMap((s) => s.assigned_artifact_ids || [])
      );

      const sharedC = [...seenChars].filter((c) => otherChars.has(c));
      const sharedW = [...seenWpns].filter((w) => otherWpns.has(w));
      const sharedA = [...seenArts].filter((a) => otherArts.has(a));

      if (sharedC.length) {
        warnings.push(
          `Abyss pair '${team.abyss_pair_id}' conflict with '${other.name}': shared character(s) ${sharedC.join(', ')}.`
        );
      }
      if (sharedW.length) {
        const names = sharedW.map((id) => state.weaponsById.get(id)?.name || id);
        warnings.push(
          `Abyss pair '${team.abyss_pair_id}' conflict with '${other.name}': shared weapon(s) ${names.join(', ')}.`
        );
      }
      if (sharedA.length) {
        warnings.push(
          `Abyss pair '${team.abyss_pair_id}' conflict with '${other.name}': shared artifact(s) ${sharedA.join(', ')}.`
        );
      }
    }
  }

  return {
    resonances: computeTeamResonances(slots),
    errors,
    warnings,
  };
}

/* ---------------- ROSTER VIEW ---------------- */
function renderRosterStats() {
  const total = state.characters.length;
  const built = state.characters.filter((c) => c.build_status === 'built').length;
  const fiveStars = state.characters.filter((c) => c.rarity === 5).length;
  const lv90 = state.characters.filter((c) => c.level >= 90).length;

  renderKpiStrip('roster-stats', [
    { label: 'Total Roster', value: String(total), sub: `${fiveStars} 5★ · ${total - fiveStars} 4★`, icon: uiIcon('roster') },
    { label: 'Built Units', value: String(built), sub: `${total ? Math.round((built / total) * 100) : 0}% ready`, icon: uiIcon('check') },
    { label: 'Level 90', value: String(lv90), sub: 'Max ascension tier', icon: uiIcon('star') },
    { label: 'Active Teams', value: String(state.draftTeams.length), sub: 'Abyss & saved comps', icon: uiIcon('teams') },
  ]);
}

function getCharEquippedCv(charKey) {
  const arts = state.artifactsByCharKey.get(charKey) || [];
  return arts.reduce((sum, a) => sum + Number(a.substat_cv || 0), 0);
}

function renderRoster() {
  const search = document.getElementById('roster-search').value.trim().toLowerCase();
  const el = document.getElementById('roster-element').value;
  const wpnType = document.getElementById('roster-weapon').value;
  const role = document.getElementById('roster-role').value;
  const status = document.getElementById('roster-status').value;
  const sortMode = document.getElementById('roster-sort').value;

  const filtered = state.characters.filter((c) => {
    if (el && c.element !== el) return false;
    if (wpnType && c.weapon_type !== wpnType) return false;
    if (role && c.team_meta.primary_role !== role) return false;
    if (status === 'needs_talents') {
      if (Math.min(c.talents.skill, c.talents.burst) >= 8) return false;
    } else if (status === 'farm_today') {
      if (!isOpenToday(c.talent_upgrade?.book_days)) return false;
    } else if (status && c.build_status !== status) {
      return false;
    }
    if (search) {
      const hay = [
        c.name,
        c.key,
        c.element,
        c.team_meta.primary_role,
        ...(c.team_meta.archetypes || []),
        c.talent_upgrade?.book_series || '',
        c.talent_upgrade?.boss_drop?.name || '',
        c.team_meta.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'rarity_desc') {
      return b.rarity - a.rarity || b.level - a.level || a.name.localeCompare(b.name);
    }
    if (sortMode === 'cv_desc') {
      return getCharEquippedCv(b.key) - getCharEquippedCv(a.key) || b.level - a.level;
    }
    if (sortMode === 'name_asc') {
      return a.name.localeCompare(b.name);
    }
    return b.level - a.level || b.rarity - a.rarity || a.name.localeCompare(b.name);
  });

  document.getElementById('roster-count').textContent = `Showing ${filtered.length} of ${state.characters.length} characters · Click a card to inspect full build`;
  const grid = document.getElementById('roster-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No characters match the active filters.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((c) => {
      const wpn = c.equipped_weapon_id ? state.weaponsById.get(c.equipped_weapon_id) : null;
      const equippedArts = state.artifactsByCharKey.get(c.key) || [];
      const artCv = equippedArts.reduce((sum, a) => sum + Number(a.substat_cv || 0), 0);
      const setBonuses = getCharacterSetSummary(equippedArts);

      return `
        <article class="card card-rarity-${c.rarity} is-clickable js-inspect-char" data-char-key="${escapeHtml(c.key)}" tabindex="0" role="button">
          <span class="card-watermark el-${escapeHtml(c.element)}">${elementIcon(c.element)}</span>
          <div class="card-head">
            ${makeAvatar(c.icon_url, c.name, c.rarity)}
            <div class="card-title-block">
              <h3 class="card-title">${escapeHtml(c.name)}</h3>
              <div class="card-subtitle">
                <span class="pill el-${escapeHtml(c.element)}">${elementIcon(c.element)}${escapeHtml(c.element)}</span>
                <span>${c.rarity}★ ${weaponTypeIcon(c.weapon_type)} ${escapeHtml(c.weapon_type)}</span>
                <span>Lv.${c.level} · C${c.constellation}</span>
              </div>
            </div>
          </div>

          <div class="pill-row">
            <span class="pill pill-accent">${escapeHtml(formatRole(c.team_meta.primary_role))}</span>
            <span class="pill ${c.build_status === 'built' ? 'pill-success' : 'pill-muted'}">${escapeHtml(
        c.build_status.replace('_', ' ')
      )}</span>
            <span class="pill ${
              c.build_status !== 'benched' && Math.min(c.talents.skill, c.talents.burst) < 8
                ? 'pill-warn'
                : 'pill-muted'
            }">Talents ${c.talents.auto}/${c.talents.skill}/${c.talents.burst}</span>
            ${
              c.talent_upgrade?.book_series
                ? `<span class="pill ${
                    isOpenToday(c.talent_upgrade.book_days) ? 'pill-gold' : 'pill-muted'
                  }">${escapeHtml(c.talent_upgrade.book_series)}${
                    isOpenToday(c.talent_upgrade.book_days) ? ' ✓ Today' : ''
                  }</span>`
                : ''
            }
          </div>

          <div class="meta-kv">
            <div>
              <span class="label">Scaling</span>
              ${escapeHtml((c.team_meta.scaling_stats || []).join(' · ') || '—')}
            </div>
            <div>
              <span class="label">Equipped Weapon</span>
              ${wpn ? `${escapeHtml(wpn.name)} R${wpn.refinement}` : 'No Weapon'}
            </div>
            <div>
              <span class="label">Artifacts</span>
              ${equippedArts.length}/5 · <span class="${artCv >= 180 ? 'pill-gold' : ''}">${artCv.toFixed(1)} Sub CV</span>
            </div>
            <div>
              <span class="label">Set Bonus</span>
              ${escapeHtml(setBonuses.join(' + ') || '—')}
            </div>
          </div>

          ${
            (c.team_meta.archetypes || []).length
              ? `<div class="pill-row">
                  ${c.team_meta.archetypes
                    .map((arch) => `<span class="pill pill-muted">${escapeHtml(arch)}</span>`)
                    .join('')}
                </div>`
              : ''
          }

          ${c.team_meta.notes ? `<p class="notes-text">${escapeHtml(c.team_meta.notes)}</p>` : ''}

          <div class="card-action-hint">
            <span>${c.team_meta.default_er_target ? `ER Target ${c.team_meta.default_er_target}%` : 'Inspect Gear'}</span>
            <span class="action-cta">View Build ${uiIcon('arrowRight')}</span>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('.js-inspect-char').forEach((card) => {
    const open = () => openCharModal(card.dataset.charKey);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
}

let lastFocusedModalTrigger = null;

function openCharModal(charKey) {
  const c = state.charsByKey.get(charKey);
  if (!c) return;
  lastFocusedModalTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const wpn = c.equipped_weapon_id ? state.weaponsById.get(c.equipped_weapon_id) : null;
  const arts = [...(state.artifactsByCharKey.get(c.key) || [])].sort(
    (a, b) => SLOT_ORDER.indexOf(a.slot_key) - SLOT_ORDER.indexOf(b.slot_key)
  );
  const subCvTotal = arts.reduce((sum, a) => sum + Number(a.substat_cv || 0), 0);
  const totalCvSum = arts.reduce((sum, a) => sum + Number(a.total_cv || 0), 0);
  const setBonuses = getCharacterSetSummary(arts);
  const estEr = estimateSlotEr({
    char_key: c.key,
    assigned_weapon_id: c.equipped_weapon_id,
    assigned_artifact_ids: arts.map((a) => a.id),
  });

  const body = document.getElementById('char-modal-body');
  const tu = c.talent_upgrade;
  const domainLine = tu?.book_series
    ? `<div class="info-banner" style="margin-top:12px;margin-bottom:0">
        <strong>Talent Materials:</strong> ${escapeHtml(tu.book_series)} Books (${escapeHtml(
        (tu.book_days || []).map((d) => d.slice(0, 3)).join('/')
      )}${isOpenToday(tu.book_days) ? ' — <strong>Open Today ✓</strong>' : ''}) · ${escapeHtml(
        tu.domain_name || ''
      )}${tu.boss_drop ? ` · Boss: <strong>${escapeHtml(tu.boss_drop.name)}</strong>` : ''}
      </div>`
    : '';

  body.innerHTML = `
    <div class="card-head" style="justify-content:space-between;flex-wrap:wrap">
      <div class="card-head">
        ${makeAvatar(c.icon_url, c.name, c.rarity)}
        <div class="card-title-block">
          <h2 id="char-modal-title" class="team-card-title">${escapeHtml(c.name)}</h2>
          <div class="card-subtitle">
            <span class="pill el-${escapeHtml(c.element)}">${elementIcon(c.element)}${escapeHtml(c.element)}</span>
            <span>${c.rarity}★ ${weaponTypeIcon(c.weapon_type)} ${escapeHtml(c.weapon_type)}</span>
            <span>Lv.${c.level} (A${c.ascension}) · C${c.constellation}</span>
            <span>Talents ${c.talents.auto}/${c.talents.skill}/${c.talents.burst}</span>
          </div>
        </div>
      </div>
      <button id="btn-export-char-card" class="btn btn-sm btn-accent" type="button" style="margin-right:36px">${uiIcon('download')}<span>Export Build Card PNG</span></button>
    </div>
    ${domainLine}

    <div class="kpi-strip" style="margin-top:14px">
      <div class="kpi-card">
        <span class="kpi-label">Equipped Sub CV</span>
        <span class="kpi-value">${subCvTotal.toFixed(1)}</span>
        <span class="kpi-sub">Total CV ${totalCvSum.toFixed(1)}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Estimated ER</span>
        <span class="kpi-value">${estEr.toFixed(1)}%</span>
        <span class="kpi-sub">${c.team_meta.default_er_target ? `Target ${c.team_meta.default_er_target}%` : 'No ER target'}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Active Sets</span>
        <span class="kpi-value" style="font-size:0.95rem">${escapeHtml(setBonuses.join(' + ') || 'Rainbow')}</span>
        <span class="kpi-sub">${arts.length}/5 pieces equipped</span>
      </div>
    </div>

    <h3 class="modal-section-title">Equipped Weapon</h3>
    ${
      wpn
        ? `<div class="slot-card">
            <div class="slot-head">
              ${makeAvatar(wpn.icon_url, wpn.name, wpn.rarity)}
              <div class="card-title-block">
                <strong>${escapeHtml(wpn.name)}</strong>
                <div class="card-subtitle">
                  <span>${wpn.rarity}★ ${escapeHtml(wpn.weapon_type)}</span>
                  <span class="${wpn.level < getMaxWeaponLevel(wpn) ? 'text-danger' : ''}">Lv.${wpn.level}</span><span>· R${wpn.refinement}</span>
                  ${wpn.substat_key ? `<span class="pill pill-accent">${escapeHtml(formatStatKey(wpn.substat_key))}</span>` : ''}
                </div>
              </div>
            </div>
          </div>`
        : `<p class="notes-text">No weapon currently equipped.</p>`
    }

    <h3 class="modal-section-title">Equipped Artifacts (${arts.length}/5)</h3>
    ${
      arts.length
        ? `<div class="modal-artifacts-grid">
            ${arts
              .map(
                (a) => `
              <div class="slot-card">
                <div class="slot-head">
                  ${makeAvatar(a.icon_url, `${a.set_name} ${a.slot_key}`, a.rarity)}
                  <div class="card-title-block">
                    <div class="cv-header">
                      <strong class="slot-title-line">${artifactSlotIcon(a.slot_key)}${escapeHtml(a.slot_key)} · <span class="${a.level < getMaxArtifactLevel(a) ? 'text-danger' : ''}">+${a.level}</span></strong>
                      <span class="pill ${getCvTierClass(a.substat_cv)}">CV ${a.substat_cv.toFixed(1)}</span>
                    </div>
                    <div class="notes-text">${escapeHtml(a.set_name)}</div>
                  </div>
                </div>
                <span class="pill pill-accent" style="width:fit-content">${escapeHtml(formatStatKey(a.main_stat_key))}</span>
                <ul class="substats-list">
                  ${a.substats
                    .map(
                      (s) => `
                    <li class="${s.key === 'critRate_' || s.key === 'critDMG_' ? 'is-crit' : ''} ${s.unactivated ? 'is-unactivated' : ''}">
                      <span>${escapeHtml(formatStatKey(s.key))}</span>
                      <strong>+${escapeHtml(formatStatValue(s.key, s.value))}</strong>
                    </li>`
                    )
                    .join('')}
                </ul>
              </div>
            `
              )
              .join('')}
          </div>`
        : `<p class="notes-text">No artifacts currently equipped.</p>`
    }
  `;

  document.getElementById('char-modal').classList.remove('hidden');
  document.getElementById('char-modal-close')?.focus();
  document.getElementById('btn-export-char-card')?.addEventListener('click', () => {
    exportCharacterBuildCardPng(c.key);
  });
}

function exportCharacterBuildCardPng(charKey) {
  const c = state.charsByKey.get(charKey);
  if (!c) return;
  const wpn = c.equipped_weapon_id ? state.weaponsById.get(c.equipped_weapon_id) : null;
  const arts = [...(state.artifactsByCharKey.get(c.key) || [])].sort(
    (a, b) => SLOT_ORDER.indexOf(a.slot_key) - SLOT_ORDER.indexOf(b.slot_key)
  );
  const subCv = arts.reduce((s, a) => s + Number(a.substat_cv || 0), 0);
  const totCv = arts.reduce((s, a) => s + Number(a.total_cv || 0), 0);
  const estEr = estimateSlotEr({
    char_key: c.key,
    assigned_weapon_id: c.equipped_weapon_id,
    assigned_artifact_ids: arts.map((a) => a.id),
  });
  const sets = getCharacterSetSummary(arts);

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 1200, 675);
  grad.addColorStop(0, '#0a1224');
  grad.addColorStop(1, '#141d33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1200, 675);

  ctx.strokeStyle = 'rgba(230, 190, 106, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 1160, 635);

  ctx.fillStyle = '#f3d382';
  ctx.font = 'bold 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(c.name, 48, 78);

  ctx.fillStyle = '#9aa8c7';
  ctx.font = '20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${c.element} · ${c.rarity}★ ${c.weapon_type} · Lv.${c.level} · C${c.constellation} · Talents ${c.talents.auto}/${c.talents.skill}/${c.talents.burst}`,
    48,
    114
  );

  ctx.fillStyle = '#e8ecf5';
  ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Weapon: ${wpn ? `${wpn.name} (Lv.${wpn.level} R${wpn.refinement})` : 'None'}`,
    48,
    162
  );
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(
    `Sub CV: ${subCv.toFixed(1)}   |   Total CV: ${totCv.toFixed(1)}   |   Est. ER: ${estEr.toFixed(1)}%   |   Sets: ${sets.join(' + ') || 'Rainbow'}`,
    48,
    196
  );

  const startY = 232;
  const colW = 216;
  const gap = 14;
  SLOT_ORDER.forEach((slotName, idx) => {
    const a = arts.find((x) => x.slot_key === slotName);
    const x = 48 + idx * (colW + gap);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(x, startY, colW, 370);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.strokeRect(x, startY, colW, 370);

    ctx.fillStyle = '#f3d382';
    ctx.font = 'bold 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(slotName.toUpperCase(), x + 14, startY + 30);

    if (!a) {
      ctx.fillStyle = '#7d89a3';
      ctx.font = '16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Empty Slot', x + 14, startY + 70);
      return;
    }

    ctx.fillStyle = '#e8ecf5';
    ctx.font = '14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`+${a.level} · CV ${a.substat_cv.toFixed(1)}`, x + 14, startY + 56);
    ctx.fillStyle = '#9aa8c7';
    ctx.fillText(a.set_name.slice(0, 22), x + 14, startY + 80);

    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formatStatKey(a.main_stat_key), x + 14, startY + 114);

    ctx.font = '14px "Plus Jakarta Sans", sans-serif';
    (a.substats || []).forEach((s, si) => {
      const isCrit = s.key === 'critRate_' || s.key === 'critDMG_';
      ctx.fillStyle = isCrit ? '#f3d382' : '#cbd5e1';
      ctx.fillText(
        `${formatStatKey(s.key)}: +${formatStatValue(s.key, s.value)}`,
        x + 14,
        startY + 154 + si * 36
      );
    });
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Generated by Teyvat Archive · GOOD v3 Pipeline', 48, 636);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${c.key}_build_card.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported ${c.name} build card PNG`);
  }, 'image/png');
}

function closeCharModal() {
  document.getElementById('char-modal').classList.add('hidden');
  if (
    lastFocusedModalTrigger &&
    typeof lastFocusedModalTrigger.focus === 'function' &&
    document.contains(lastFocusedModalTrigger)
  ) {
    lastFocusedModalTrigger.focus();
  }
  lastFocusedModalTrigger = null;
}

/* ---------------- WEAPONS VIEW ---------------- */
function renderWeaponsStats() {
  const total = state.weapons.length;
  const fiveStars = state.weapons.filter((w) => w.rarity === 5).length;
  const equipped = state.weapons.filter((w) => Boolean(w.equipped_char_key)).length;
  const r5Count = state.weapons.filter((w) => w.refinement === 5).length;

  renderKpiStrip('weapons-stats', [
    { label: 'Total Weapons', value: String(total), sub: `${fiveStars} 5★ · ${total - fiveStars} 4★/3★`, icon: uiIcon('weapons') },
    { label: 'Equipped', value: String(equipped), sub: `${total - equipped} spare in bag`, icon: uiIcon('check') },
    { label: 'Refinement R5', value: String(r5Count), sub: 'Max refinement', icon: uiIcon('star') },
  ]);
}

function renderWeapons() {
  const search = document.getElementById('weapons-search').value.trim().toLowerCase();
  const type = document.getElementById('weapons-type').value;
  const rarity = document.getElementById('weapons-rarity').value;
  const equipped = document.getElementById('weapons-equipped').value;
  const sortMode = document.getElementById('weapons-sort').value;

  const filtered = state.weapons.filter((w) => {
    if (type && w.weapon_type !== type) return false;
    if (rarity && String(w.rarity) !== rarity) return false;
    if (equipped === 'equipped' && !w.equipped_char_key) return false;
    if (equipped === 'unequipped' && w.equipped_char_key) return false;
    if (search) {
      const ownerName = w.equipped_char_key
        ? state.charsByKey.get(w.equipped_char_key)?.name || w.equipped_char_key
        : '';
      const hay = [w.name, w.key, w.weapon_type, ownerName, ...(w.passive_tags || [])]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'level_desc') {
      return b.level - a.level || b.rarity - a.rarity || a.name.localeCompare(b.name);
    }
    if (sortMode === 'refinement_desc') {
      return b.refinement - a.refinement || b.rarity - a.rarity || b.level - a.level;
    }
    if (sortMode === 'name_asc') {
      return a.name.localeCompare(b.name);
    }
    return b.rarity - a.rarity || b.level - a.level || a.name.localeCompare(b.name);
  });

  document.getElementById('weapons-count').textContent = `Showing ${filtered.length} of ${state.weapons.length} weapons`;
  const grid = document.getElementById('weapons-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No weapons match the active filters.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((w) => {
      const owner = w.equipped_char_key ? state.charsByKey.get(w.equipped_char_key) : null;
      return `
        <article class="card card-rarity-${w.rarity}">
          <span class="card-watermark">${weaponTypeIcon(w.weapon_type)}</span>
          <div class="card-head">
            ${makeAvatar(w.icon_url, w.name, w.rarity)}
            <div class="card-title-block">
              <h3 class="card-title">${escapeHtml(w.name)}</h3>
              <div class="card-subtitle">
                <span>${w.rarity}★ ${weaponTypeIcon(w.weapon_type)} ${escapeHtml(w.weapon_type)}</span>
                <span class="${w.level < getMaxWeaponLevel(w) ? 'text-danger' : ''}">Lv.${w.level}</span><span>· R${w.refinement}</span>
              </div>
            </div>
          </div>

          <div class="pill-row">
            ${w.base_atk_max ? `<span class="pill pill-muted">Lv.90 ATK ${w.base_atk_max}</span>` : ''}
            ${w.substat_key ? `<span class="pill pill-accent">${escapeHtml(formatStatKey(w.substat_key))}${w.substat_key === 'enerRech_' && w.er_value_max ? ` ${w.er_value_max}%` : ''}</span>` : ''}
            ${
              owner
                ? `<span class="pill el-${escapeHtml(owner.element)}">${elementIcon(owner.element)}Equipped: ${escapeHtml(owner.name)}</span>`
                : `<span class="pill pill-muted">Unequipped</span>`
            }
            ${w.locked ? `<span class="pill pill-muted">${uiIcon('lock')}Locked</span>` : ''}
          </div>

          ${
            (w.passive_tags || []).length
              ? `<div class="pill-row">
                  ${w.passive_tags
                    .map((tag) => `<span class="pill pill-muted">${escapeHtml(tag)}</span>`)
                    .join('')}
                </div>`
              : ''
          }
          ${
            w.effect_name && w.effect_template
              ? (() => {
                  const vals = (w.refinements && w.refinements[String(w.refinement)]) || [];
                  const resolved = escapeHtml(w.effect_template).replace(/\{(\d+)\}/g, (_m, i) =>
                    vals[Number(i)] != null ? `<strong>${escapeHtml(String(vals[Number(i)]))}</strong>` : _m,
                  );
                  return `<p class="notes-text"><strong>${escapeHtml(w.effect_name)} (R${w.refinement}):</strong> ${resolved}</p>`;
                })()
              : ''
          }
          ${
            w.ascension_materials && (w.ascension_materials.domain_series || w.ascension_materials.enemy_series)
              ? `<p class="notes-text"><strong>Ascension:</strong> ${escapeHtml(
                  [w.ascension_materials.domain_series, w.ascension_materials.domain, w.ascension_materials.enemy_series]
                    .filter(Boolean)
                    .join(' · '),
                )}</p>`
              : ''
          }
          <p class="notes-text">ID: <code>${escapeHtml(w.id)}</code></p>
        </article>
      `;
    })
    .join('');
}

/* ---------------- ARTIFACTS VIEW ---------------- */
function renderArtifactsStats() {
  const total = state.artifacts.length;
  const cv40 = state.artifacts.filter((a) => a.substat_cv >= 40).length;
  const cv30 = state.artifacts.filter((a) => a.substat_cv >= 30).length;
  const astral = state.artifacts.filter((a) => a.astral_mark).length;
  const fodder = state.artifacts.filter((a) => a.fodder_candidate).length;

  renderKpiStrip('artifacts-stats', [
    { label: 'Total 5★ Artifacts', value: String(total), sub: `${state.artifactSets.length} distinct sets`, icon: uiIcon('artifacts') },
    { label: '40+ Sub CV', value: String(cv40), sub: `${cv30} total pieces ≥ 30 CV`, icon: uiIcon('star') },
    { label: 'Astral Marked', value: String(astral), sub: 'Priority pieces', icon: uiIcon('astral') },
    { label: 'Strongbox Fodder', value: String(fodder), sub: 'Unequipped Lv.0–4 ≤1 utility', icon: uiIcon('trash') },
  ]);
}

function populateArtifactFilterOptions() {
  const setSelect = document.getElementById('artifacts-set');
  const mainSelect = document.getElementById('artifacts-main');
  const rvCharSelect = document.getElementById('artifacts-rv-char');

  const sets = [...new Map(state.artifacts.map((a) => [a.set_key, a.set_name])).entries()].sort(
    (a, b) => a[1].localeCompare(b[1])
  );
  state.artifactSets = sets;
  setSelect.innerHTML = `<option value="">All Sets</option>${sets
    .map(([k, name]) => `<option value="${escapeHtml(k)}">${escapeHtml(name)}</option>`)
    .join('')}`;

  const mains = [...new Set(state.artifacts.map((a) => a.main_stat_key))].sort();
  mainSelect.innerHTML = `<option value="">All Main Stats</option>${mains
    .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(formatStatKey(m))}</option>`)
    .join('')}`;

  if (rvCharSelect) {
    rvCharSelect.innerHTML = `<option value="">RV% Score: Select Character…</option>${[...state.characters]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (c) =>
          `<option value="${escapeHtml(c.key)}">${escapeHtml(c.name)} (${escapeHtml(
            (c.team_meta?.scaling_stats || []).join('/')
          )})</option>`
      )
      .join('')}`;
  }
}

function renderArtifacts() {
  const search = document.getElementById('artifacts-search').value.trim().toLowerCase();
  const setKey = document.getElementById('artifacts-set').value;
  const slotKey = document.getElementById('artifacts-slot').value;
  const mainKey = document.getElementById('artifacts-main').value;
  const rvCharKey = document.getElementById('artifacts-rv-char')?.value || '';
  const sortMode = document.getElementById('artifacts-sort').value;
  const minCv = Number(document.getElementById('artifacts-min-cv').value || 0);
  const astralOnly = document.getElementById('artifacts-astral').checked;
  const elixirOnly = document.getElementById('artifacts-elixir').checked;
  const unequippedOnly = document.getElementById('artifacts-unequipped').checked;
  const fodderOnly = document.getElementById('artifacts-fodder')?.checked || false;
  const rvChar = rvCharKey ? state.charsByKey.get(rvCharKey) : null;

  const rvById = new Map();
  const equippedRvBySlot = new Map();
  if (rvChar) {
    const useful = getCharRvUsefulStats(rvChar);
    for (const a of state.artifacts) {
      rvById.set(a.id, computeArtifactRv(a, rvChar, useful));
    }
    for (const eq of state.artifactsByCharKey.get(rvChar.key) || []) {
      equippedRvBySlot.set(eq.slot_key, rvById.get(eq.id) ?? computeArtifactRv(eq, rvChar, useful));
    }
  }

  const filtered = state.artifacts.filter((a) => {
    if (setKey && a.set_key !== setKey) return false;
    if (slotKey && a.slot_key !== slotKey) return false;
    if (mainKey && a.main_stat_key !== mainKey) return false;
    if (a.substat_cv < minCv) return false;
    if (astralOnly && !a.astral_mark) return false;
    if (elixirOnly && !a.elixir_crafted) return false;
    if (unequippedOnly && a.equipped_char_key) return false;
    if (fodderOnly && !a.fodder_candidate) return false;
    if (search) {
      const ownerName = a.equipped_char_key
        ? state.charsByKey.get(a.equipped_char_key)?.name || a.equipped_char_key
        : '';
      const subText = a.substats.map((s) => formatStatKey(s.key)).join(' ');
      const hay = [a.set_name, a.slot_key, formatStatKey(a.main_stat_key), ownerName, subText, a.id]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'rv_desc' && rvChar) {
      return (rvById.get(b.id) ?? 0) - (rvById.get(a.id) ?? 0) || b.substat_cv - a.substat_cv;
    }
    if (sortMode === 'total_cv_desc') {
      return b.total_cv - a.total_cv || b.substat_cv - a.substat_cv;
    }
    if (sortMode === 'level_desc') {
      return b.level - a.level || b.substat_cv - a.substat_cv;
    }
    if (sortMode === 'set_asc') {
      return a.set_name.localeCompare(b.set_name) || b.substat_cv - a.substat_cv;
    }
    return b.substat_cv - a.substat_cv || b.total_cv - a.total_cv;
  });

  document.getElementById('artifacts-count').textContent = `Showing ${filtered.length} of ${state.artifacts.length} artifacts${
    rvChar ? ` · Scored for ${rvChar.name} (${(rvChar.team_meta?.scaling_stats || []).join('/')})` : ''
  }`;
  const grid = document.getElementById('artifacts-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No artifacts match the active filters.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((a) => {
      const owner = a.equipped_char_key ? state.charsByKey.get(a.equipped_char_key) : null;
      const rvPct = rvChar ? (rvById.get(a.id) ?? 0) : null;
      const eqSlotRv = rvChar ? equippedRvBySlot.get(a.slot_key) : null;
      const rvDelta =
        rvChar && rvPct != null && eqSlotRv != null && a.equipped_char_key !== rvChar.key
          ? rvPct - eqSlotRv
          : null;
      return `
        <article class="card card-rarity-${a.rarity}">
          <span class="card-watermark">${artifactSlotIcon(a.slot_key)}</span>
          <div class="card-head">
            ${makeAvatar(a.icon_url, `${a.set_name} ${a.slot_key}`, a.rarity)}
            <div class="card-title-block">
              <h3 class="card-title">${escapeHtml(a.set_name)}</h3>
              <div class="card-subtitle">
                <span class="slot-title-line">${artifactSlotIcon(a.slot_key)}${escapeHtml(a.slot_key)}</span>
                <span class="${a.level < getMaxArtifactLevel(a) ? 'text-danger' : ''}">+${a.level}</span>
                <span>${a.rarity}★</span>
              </div>
            </div>
          </div>
          <div class="pill-row">
            <span class="pill ${getCvTierClass(a.substat_cv)}">Sub CV ${a.substat_cv.toFixed(1)}</span>
            ${
              rvPct != null
                ? `<span class="pill ${rvPct >= 450 ? 'pill-gold' : 'pill-accent'}">RV ${rvPct}%</span>`
                : ''
            }
            ${
              a.total_cv !== a.substat_cv
                ? `<span class="pill pill-gold">Total ${a.total_cv.toFixed(1)}</span>`
                : ''
            }
          </div>

          <div class="pill-row">
            <span class="pill pill-accent">Main: ${escapeHtml(formatStatKey(a.main_stat_key))}</span>
            ${
              owner
                ? `<span class="pill el-${escapeHtml(owner.element)}">${elementIcon(owner.element)}${escapeHtml(owner.name)}</span>`
                : `<span class="pill pill-muted">Unequipped</span>`
            }
            ${
              rvDelta != null && rvDelta > 0
                ? `<span class="pill pill-success">+${rvDelta}% RV Upgrade for ${escapeHtml(rvChar.name)}</span>`
                : ''
            }
            ${a.astral_mark ? `<span class="pill pill-gold">${uiIcon('astral')}Astral</span>` : ''}
            ${a.elixir_crafted ? `<span class="pill pill-purple">${uiIcon('elixir')}Elixir</span>` : ''}
            ${
              a.fodder_candidate
                ? `<span class="pill pill-warn" title="${escapeHtml(a.fodder_reason || '')}">Strongbox Fodder</span>`
                : ''
            }
          </div>

          <ul class="substats-list">
            ${a.substats
              .map(
                (s) => `
                <li class="${s.key === 'critRate_' || s.key === 'critDMG_' ? 'is-crit' : ''} ${
                  s.unactivated ? 'is-unactivated' : ''
                }">
                  <span>${escapeHtml(formatStatKey(s.key))}${s.unactivated ? ' (unactivated)' : ''}</span>
                  <strong>+${escapeHtml(formatStatValue(s.key, s.value))}</strong>
                </li>`
              )
              .join('')}
          </ul>
          <p class="notes-text">ID: <code>${escapeHtml(a.id)}</code></p>
        </article>
      `;
    })
    .join('');
}

/* ---------------- RECIPES VIEW ---------------- */
function populateRecipeFilterOptions() {
  const select = document.getElementById('recipes-category');
  if (!select) return;
  const categories = [
    ...new Set(state.recipes.map((r) => r.filter_text).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));
  select.innerHTML = `<option value="">All Categories</option>${categories
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
    .join('')}`;
}

function renderRecipesStats() {
  const total = state.recipes.length;
  const unlocked = state.recipes.filter((r) => r.unlocked).length;
  const missing = total - unlocked;
  const mastered = state.recipes.filter((r) => r.mastered).length;
  const withSpecialty = state.recipes.filter((r) => (r.specialties || []).length > 0).length;

  renderKpiStrip('recipes-stats', [
    { label: 'Total Recipes', value: String(total), sub: 'Teyvat culinary archive', icon: uiIcon('recipes') },
    {
      label: 'Unlocked',
      value: String(unlocked),
      sub: `${total ? Math.round((unlocked / total) * 100) : 0}% learned · ${missing} missing`,
      icon: uiIcon('check'),
    },
    { label: 'Mastered', value: String(mastered), sub: `${Math.max(0, unlocked - mastered)} unmastered`, icon: uiIcon('star') },
    { label: 'Specialties', value: String(withSpecialty), sub: 'Signature character dishes', icon: uiIcon('sparkle') },
  ]);
}

function computeMasteryIngredientTotals() {
  const totals = new Map();
  const unmastered = state.recipes.filter(
    (r) => r.unlocked && !r.mastered && r.max_proficiency && r.proficiency != null
  );
  for (const r of unmastered) {
    const rem = Math.max(0, r.max_proficiency - r.proficiency);
    if (!rem) continue;
    for (const ing of r.ingredients || []) {
      const k = ing.key || ing.name;
      const cur = totals.get(k) || { key: ing.key || '', name: ing.name, needed: 0 };
      cur.needed += rem * Number(ing.count || 1);
      totals.set(k, cur);
    }
  }
  return {
    dishCount: unmastered.length,
    items: [...totals.values()].sort((a, b) => b.needed - a.needed || a.name.localeCompare(b.name)),
  };
}

function renderRecipesPlanner() {
  const panel = document.getElementById('recipes-planner');
  if (!panel) return;
  const plan = computeMasteryIngredientTotals();
  if (!plan.dishCount) {
    panel.innerHTML = `<div class="planner-header"><h2>Mastery Ingredient Planner</h2><span class="pill pill-success">All unlocked recipes mastered!</span></div>`;
    return;
  }

  const hasBag = Boolean(state.manifest?.materials_scanned);
  const itemsToShow = state.recipesPlannerExpanded ? plan.items : plan.items.slice(0, 12);

  panel.innerHTML = `
    <div class="planner-header">
      <div>
        <h2>Ingredients to Master Remaining ${plan.dishCount} Unlocked Recipes</h2>
        <span class="notes-text">${plan.items.length} distinct ingredients required${
    hasBag ? ' · Compared against scanned Bag Materials' : ' · Run scan --materials --dev-items --sync-db for Bag stock'
  }</span>
      </div>
      <div class="pill-row">
        <button id="btn-copy-shopping-list" class="btn btn-sm btn-accent" type="button">${uiIcon('copy')}<span>Copy Shopping List</span></button>
        <button id="btn-toggle-planner" class="btn btn-sm btn-secondary" type="button">${
          state.recipesPlannerExpanded ? 'Show Top 12' : `Show All (${plan.items.length})`
        }</button>
      </div>
    </div>
    <div class="planner-grid">
      ${itemsToShow
        .map((item) => {
          const bagCount = hasBag ? state.materialsByKey.get(item.key)?.count || 0 : null;
          const ok = bagCount != null && bagCount >= item.needed;
          return `
            <div class="planner-item">
              <span>${escapeHtml(item.name)}</span>
              <span class="pill ${bagCount == null ? 'pill-accent' : ok ? 'pill-success' : 'pill-warn'}">${
            bagCount == null ? `×${item.needed}` : `${bagCount}/${item.needed}`
          }</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  document.getElementById('btn-toggle-planner')?.addEventListener('click', () => {
    state.recipesPlannerExpanded = !state.recipesPlannerExpanded;
    renderRecipesPlanner();
  });

  document.getElementById('btn-copy-shopping-list')?.addEventListener('click', async () => {
    const text = plan.items.map((it) => `${it.name} x${it.needed}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${plan.items.length} ingredients to clipboard`);
    } catch {
      showToast('Clipboard blocked; copy manually');
    }
  });
}

function renderRecipes() {
  const search = document.getElementById('recipes-search').value.trim().toLowerCase();
  const category = document.getElementById('recipes-category').value;
  const buffTag = document.getElementById('recipes-buff')?.value || '';
  const rarity = document.getElementById('recipes-rarity').value;
  const status = document.getElementById('recipes-status').value;
  const sortMode = document.getElementById('recipes-sort').value;

  const filtered = state.recipes.filter((r) => {
    if (category && r.filter_text !== category) return false;
    if (buffTag && !(r.buff_tags || []).includes(buffTag)) return false;
    if (rarity && String(r.rarity) !== rarity) return false;
    if (status === 'unlocked' && !r.unlocked) return false;
    if (status === 'unmastered' && (!r.unlocked || r.mastered)) return false;
    if (status === 'mastered' && !r.mastered) return false;
    if (status === 'locked' && r.unlocked) return false;
    if (status === 'specialty' && !(r.specialties || []).length) return false;
    if (
      status === 'specialty_owned' &&
      !(r.specialties || []).some((sp) => sp.character_key && state.charsByKey.has(sp.character_key))
    ) {
      return false;
    }
    if (search) {
      const ingText = (r.ingredients || []).map((i) => i.name).join(' ');
      const specText = (r.specialties || [])
        .map((s) => `${s.name} ${s.character_name || ''}`)
        .join(' ');
      const hay = [r.name, r.filter_text || '', ...(r.buff_tags || []), r.effect || '', ingText, specText]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'rarity_desc') {
      return b.rarity - a.rarity || a.name.localeCompare(b.name);
    }
    if (sortMode === 'name_asc') {
      return a.name.localeCompare(b.name);
    }
    return Number(b.unlocked) - Number(a.unlocked) || b.rarity - a.rarity || a.name.localeCompare(b.name);
  });

  document.getElementById('recipes-count').textContent = `Showing ${filtered.length} of ${state.recipes.length} recipes`;
  const grid = document.getElementById('recipes-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No recipes match the active filters.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((r) => {
      const profPct =
        r.proficiency != null && r.max_proficiency
          ? Math.min(100, Math.round((r.proficiency / r.max_proficiency) * 100))
          : 0;

      return `
        <article class="card card-rarity-${r.rarity}">
          <div class="card-head">
            ${makeAvatar(r.icon_url, r.name, r.rarity)}
            <div class="card-title-block">
              <h3 class="card-title">${escapeHtml(r.name)}</h3>
              <div class="card-subtitle">
                <span>${'★'.repeat(r.rarity)}</span>
                ${r.filter_text ? `<span>${escapeHtml(r.filter_text)}</span>` : ''}
                ${r.version ? `<span>v${escapeHtml(r.version)}</span>` : ''}
              </div>
            </div>
          </div>

          <div class="pill-row">
            ${
              r.mastered
                ? `<span class="pill pill-gold">${uiIcon('star')}Mastered</span>`
                : r.unlocked
                ? `<span class="pill pill-success">${uiIcon('check')}Unlocked</span>`
                : state.manifest?.recipes_scanned_at
                ? `<span class="pill pill-danger">Missing</span>`
                : `<span class="pill pill-muted">Not Scanned</span>`
            }
            ${
              r.proficiency != null && r.max_proficiency
                ? `<span class="pill pill-accent">Proficiency ${r.proficiency}/${r.max_proficiency}</span>`
                : ''
            }
          </div>

          ${
            r.proficiency != null && r.max_proficiency
              ? `<div class="progress-track"><div class="progress-fill" style="width:${profPct}%"></div></div>`
              : ''
          }

          ${r.effect ? `<p class="recipe-effect">${escapeHtml(r.effect)}</p>` : ''}

          ${
            (r.ingredients || []).length
              ? `<div class="ingredient-list">
                  ${r.ingredients
                    .map((i) => `<span class="pill pill-muted">${escapeHtml(i.name)} ×${i.count}</span>`)
                    .join('')}
                </div>`
              : ''
          }

          ${(r.specialties || [])
            .map((sp) => {
              const charOwned = sp.character_key && state.charsByKey.has(sp.character_key);
              return `
              <div class="specialty-box">
                ${sp.icon_url ? `<img src="${escapeHtml(sp.icon_url)}" alt="" loading="lazy" onerror="this.style.display='none';" />` : ''}
                <div>
                  <strong>${escapeHtml(sp.name)}</strong>
                  ${
                    sp.character_name
                      ? `<span class="pill ${charOwned ? 'pill-success' : 'pill-gold'}" style="margin-left:4px">${escapeHtml(
                          sp.character_name
                        )}${charOwned ? ' ✓ Owned' : ''}</span>`
                      : ''
                  }
                  ${sp.effect ? `<div class="notes-text">${escapeHtml(sp.effect)}</div>` : ''}
                </div>
              </div>
            `;
            })
            .join('')}
        </article>
      `;
    })
    .join('');
}

/* ---------------- MATERIALS VIEW ---------------- */
function populateMaterialFilterOptions() {
  const select = document.getElementById('materials-type');
  if (!select) return;
  const types = [...new Set(state.materials.map((m) => m.type_text).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
  select.innerHTML = `<option value="">All Material Types</option>${types
    .map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
    .join('')}`;
}

function renderMaterialsStats() {
  const total = state.materials.length;
  const owned = state.materials.filter((m) => m.count > 0);
  const ownedUnits = owned.reduce((acc, m) => acc + Number(m.count || 0), 0);
  const talentOpen = state.materials.filter(
    (m) => (m.type_text || '').includes('Talent') && isOpenToday(m.days_of_week)
  ).length;

  renderKpiStrip('materials-stats', [
    { label: 'Catalog Materials', value: String(total), sub: `${owned.length} types owned in bag`, icon: uiIcon('materials') },
    { label: 'Total Owned Units', value: ownedUnits.toLocaleString(), sub: 'Across scanned materials', icon: uiIcon('check') },
    { label: 'Talent Books Open Today', value: String(talentOpen), sub: `${getTodayName()} farmable tiers`, icon: uiIcon('calendar') },
  ]);

  const hint = document.getElementById('materials-scan-hint');
  if (hint) {
    if (!state.manifest?.materials_scanned) {
      hint.innerHTML = `No bag material counts scanned yet. Run <code>python scripts/genshin_scanner.py scan --materials --dev-items --sync-db</code> to populate live counts (Mora, talent books, boss drops, and cooking ingredients).`;
      hint.classList.remove('hidden');
    } else {
      hint.classList.add('hidden');
    }
  }
}

function renderMaterials() {
  const search = document.getElementById('materials-search')?.value.trim().toLowerCase() || '';
  const typeText = document.getElementById('materials-type')?.value || '';
  const rarity = document.getElementById('materials-rarity')?.value || '';
  const ownedOnly = document.getElementById('materials-owned')?.checked || false;
  const todayOnly = document.getElementById('materials-today')?.checked || false;

  const filtered = state.materials.filter((m) => {
    if (typeText && m.type_text !== typeText) return false;
    if (rarity && String(m.rarity) !== rarity) return false;
    if (ownedOnly && m.count <= 0) return false;
    if (todayOnly && !isOpenToday(m.days_of_week)) return false;
    if (search) {
      const hay = [m.name, m.key, m.type_text || '', m.domain_name || '', ...(m.days_of_week || [])]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const maxDisplay = 180;
  const sliced = filtered.slice(0, maxDisplay);
  document.getElementById('materials-count').textContent = `Showing ${sliced.length} of ${filtered.length} matching materials (${state.materials.length} total)`;
  const grid = document.getElementById('materials-grid');
  if (!sliced.length) {
    grid.innerHTML = `<div class="empty-state">No materials match the active filters.</div>`;
    return;
  }

  grid.innerHTML = sliced
    .map(
      (m) => `
      <article class="card card-rarity-${m.rarity}">
        <div class="card-head">
          ${makeAvatar(m.icon_url, m.name, m.rarity)}
          <div class="card-title-block">
            <h3 class="card-title">${escapeHtml(m.name)}</h3>
            <div class="card-subtitle">
              <span>${'★'.repeat(m.rarity)}</span>
              ${m.type_text ? `<span>${escapeHtml(m.type_text)}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="pill-row">
          <span class="pill ${m.count > 0 ? 'pill-success' : 'pill-muted'}">Bag: ${m.count.toLocaleString()}</span>
          ${
            m.days_of_week?.length
              ? `<span class="pill ${isOpenToday(m.days_of_week) ? 'pill-gold' : 'pill-muted'}">${escapeHtml(
                  m.days_of_week.map((d) => d.slice(0, 3)).join('/')
                )}${isOpenToday(m.days_of_week) ? ' ✓ Today' : ''}</span>`
              : ''
          }
        </div>
        ${m.domain_name ? `<p class="notes-text">${escapeHtml(m.domain_name)}</p>` : ''}
      </article>
    `
    )
    .join('');
}

/* ---------------- TEAM BUILDER VIEW ---------------- */
function renderTeamEditor() {
  const panel = document.getElementById('team-editor-panel');
  if (!state.editingTeamId) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }

  const team = state.draftTeams.find((t) => t.id === state.editingTeamId);
  if (!team) {
    state.editingTeamId = null;
    panel.classList.add('hidden');
    return;
  }

  const analysis = analyzeTeam(team, state.draftTeams);
  panel.classList.remove('hidden');

  panel.innerHTML = `
    <div class="editor-header">
      <h2>Editing Team: ${escapeHtml(team.name)}</h2>
      <div class="pill-row">
        <button id="btn-add-slot" class="btn btn-sm btn-secondary" type="button" ${
          team.slots.length >= 4 ? 'disabled' : ''
        }>+ Add Slot</button>
        <button id="btn-close-editor" class="btn btn-sm btn-primary" type="button">Done Editing</button>
      </div>
    </div>

    ${
      analysis.errors.length
        ? `<div class="team-errors"><strong>Integrity Errors:</strong><ul>${analysis.errors
            .map((e) => `<li>${escapeHtml(e)}</li>`)
            .join('')}</ul></div>`
        : ''
    }
    ${
      analysis.warnings.length
        ? `<div class="team-warnings"><strong>Live Advisory Warnings:</strong><ul>${analysis.warnings
            .map((w) => `<li>${escapeHtml(w)}</li>`)
            .join('')}</ul></div>`
        : ''
    }

    <div class="form-grid">
      <label class="form-field">
        Team Name
        <input id="edit-team-name" class="input" type="text" value="${escapeHtml(team.name)}" />
      </label>
      <label class="form-field">
        Mode
        <select id="edit-team-mode" class="select">
          ${['abyss', 'theater', 'stygian', 'overworld', 'boss']
            .map(
              (m) =>
                `<option value="${m}" ${team.mode === m ? 'selected' : ''}>${m}</option>`
            )
            .join('')}
        </select>
      </label>
      <label class="form-field">
        Archetype
        <input id="edit-team-archetype" class="input" type="text" value="${escapeHtml(team.archetype)}" />
      </label>
      <label class="form-field">
        Abyss Pair ID (for cross-half conflict check)
        <input id="edit-team-pair" class="input" type="text" placeholder="e.g. abyss_floor_12" value="${escapeHtml(
          team.abyss_pair_id || ''
        )}" />
      </label>
    </div>

    <div class="editor-slots-grid">
      ${team.slots
        .map((slot, idx) => {
          const ch = state.charsByKey.get(slot.char_key);
          const charOptions = state.characters
            .map(
              (c) =>
                `<option value="${escapeHtml(c.key)}" ${
                  c.key === slot.char_key ? 'selected' : ''
                }>${escapeHtml(c.name)} (${escapeHtml(c.element)})</option>`
            )
            .join('');

          const wpnOptions = [
            `<option value="">— None —</option>`,
            ...state.weapons.map((w) => {
              const compat = ch && w.weapon_type !== ch.weapon_type ? ' [Incompatible]' : '';
              return `<option value="${escapeHtml(w.id)}" ${
                slot.assigned_weapon_id === w.id ? 'selected' : ''
              }>${escapeHtml(w.name)} R${w.refinement} Lv.${w.level}${compat}</option>`;
            }),
          ].join('');

          const goal1 = (slot.artifact_set_goal || [])[0] || '';
          const setGoalOptions = [
            `<option value="">— No Set Goal —</option>`,
            ...state.artifactSets.map(
              ([k, name]) =>
                `<option value="${escapeHtml(k)}" ${goal1 === k ? 'selected' : ''}>${escapeHtml(
                  name
                )}</option>`
            ),
          ].join('');

          const assignedBySlot = new Map();
          for (const aid of slot.assigned_artifact_ids || []) {
            const art = state.artifactsById.get(aid);
            if (art) assignedBySlot.set(art.slot_key, art.id);
          }

          return `
            <div class="editor-slot-card" data-slot-idx="${idx}">
              <div class="cv-header">
                <strong>Slot ${slot.slot_index}</strong>
                <div class="pill-row">
                  <button class="btn btn-sm btn-secondary js-sync-gear" data-slot-idx="${idx}" type="button">Use Equipped</button>
                  ${
                    team.slots.length > 1
                      ? `<button class="btn btn-sm btn-danger js-remove-slot" data-slot-idx="${idx}" type="button">Remove</button>`
                      : ''
                  }
                </div>
              </div>

              <label class="form-field">
                Character
                <select class="select js-slot-char" data-slot-idx="${idx}">${charOptions}</select>
              </label>

              <div class="form-grid">
                <label class="form-field">
                  Role
                  <select class="select js-slot-role" data-slot-idx="${idx}">
                    ${['on_field_dps', 'off_field_dps', 'driver', 'buffer', 'healer', 'shielder', 'flex']
                      .map(
                        (r) =>
                          `<option value="${r}" ${slot.role === r ? 'selected' : ''}>${escapeHtml(
                            formatRole(r)
                          )}</option>`
                      )
                      .join('')}
                  </select>
                </label>

                <label class="form-field">
                  Target ER (%)
                  <input class="input js-slot-er" data-slot-idx="${idx}" type="number" min="100" max="350" step="5"
                         value="${slot.target_er ?? ''}" placeholder="e.g. 180" />
                </label>
              </div>

              <label class="form-field">
                Assigned Weapon
                <select class="select js-slot-wpn" data-slot-idx="${idx}">${wpnOptions}</select>
              </label>

              <label class="form-field">
                4pc Artifact Set Goal
                <select class="select js-slot-set-goal" data-slot-idx="${idx}">${setGoalOptions}</select>
              </label>

              <div class="form-field">
                Assigned Artifacts
                <div class="artifact-picker-grid">
                  ${SLOT_ORDER.map((artSlot) => {
                    const choices = state.artifacts.filter((a) => a.slot_key === artSlot);
                    const currentId = assignedBySlot.get(artSlot) || '';
                    return `
                      <div class="artifact-picker-row">
                        <span style="text-transform:capitalize">${artSlot}</span>
                        <select class="select js-slot-art" data-slot-idx="${idx}" data-art-slot="${artSlot}">
                          <option value="">— None —</option>
                          ${choices
                            .map(
                              (a) =>
                                `<option value="${escapeHtml(a.id)}" ${
                                  currentId === a.id ? 'selected' : ''
                                }>${escapeHtml(a.set_name)} (${escapeHtml(
                                  formatStatKey(a.main_stat_key)
                                )}, CV ${a.substat_cv.toFixed(1)})</option>`
                            )
                            .join('')}
                        </select>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>

              <label class="form-field">
                Slot Notes
                <input class="input js-slot-notes" data-slot-idx="${idx}" type="text" value="${escapeHtml(
                  slot.slot_notes || ''
                )}" />
              </label>
            </div>
          `;
        })
        .join('')}
    </div>

    <div class="form-grid">
      <label class="form-field">
        Rotation Steps (one per line)
        <textarea id="edit-team-rotation" class="textarea" rows="3">${escapeHtml(
          (team.rotation || []).join('\n')
        )}</textarea>
      </label>
      <label class="form-field">
        Team Notes
        <textarea id="edit-team-notes" class="textarea" rows="3">${escapeHtml(team.notes || '')}</textarea>
      </label>
    </div>
  `;

  bindEditorEvents(team);
}

function bindEditorEvents(team) {
  document.getElementById('btn-close-editor').addEventListener('click', () => {
    state.editingTeamId = null;
    renderTeamBuilder();
  });

  document.getElementById('btn-add-slot').addEventListener('click', () => {
    if (team.slots.length >= 4 || !state.characters.length) return;
    const usedChars = new Set(team.slots.map((s) => s.char_key));
    const nextChar = state.characters.find((c) => !usedChars.has(c.key)) || state.characters[0];
    if (!nextChar) return;
    team.slots.push({
      slot_index: team.slots.length + 1,
      char_key: nextChar.key,
      role: 'flex',
      target_er: nextChar.team_meta.default_er_target || 140,
      assigned_weapon_id: nextChar.equipped_weapon_id || null,
      artifact_set_goal: [],
      assigned_artifact_ids: state.artifacts
        .filter((a) => a.equipped_char_key === nextChar.key)
        .map((a) => a.id),
      slot_notes: '',
    });
    saveDraftTeams();
    renderTeamBuilder();
  });

  document.getElementById('edit-team-name').addEventListener('input', (e) => {
    team.name = e.target.value || 'Untitled Team';
    saveDraftTeams();
    renderTeamsList();
  });

  document.getElementById('edit-team-mode').addEventListener('change', (e) => {
    team.mode = e.target.value;
    saveDraftTeams();
    renderTeamsList();
  });

  document.getElementById('edit-team-archetype').addEventListener('input', (e) => {
    team.archetype = e.target.value || 'Custom';
    saveDraftTeams();
    renderTeamsList();
  });

  document.getElementById('edit-team-pair').addEventListener('input', (e) => {
    const val = e.target.value.trim();
    team.abyss_pair_id = val || null;
    saveDraftTeams();
    renderTeamsList();
  });

  document.getElementById('edit-team-rotation').addEventListener('input', (e) => {
    team.rotation = e.target.value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    saveDraftTeams();
    renderTeamsList();
  });

  document.getElementById('edit-team-notes').addEventListener('input', (e) => {
    team.notes = e.target.value;
    saveDraftTeams();
    renderTeamsList();
  });

  const panel = document.getElementById('team-editor-panel');

  panel.querySelectorAll('.js-slot-char').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      const charKey = e.target.value;
      const ch = state.charsByKey.get(charKey);
      team.slots[idx].char_key = charKey;
      if (ch) {
        team.slots[idx].assigned_weapon_id = ch.equipped_weapon_id || null;
        team.slots[idx].assigned_artifact_ids = state.artifacts
          .filter((a) => a.equipped_char_key === charKey)
          .map((a) => a.id);
        if (ch.team_meta.default_er_target) {
          team.slots[idx].target_er = ch.team_meta.default_er_target;
        }
      }
      saveDraftTeams();
      renderTeamBuilder();
    });
  });

  panel.querySelectorAll('.js-slot-role').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      team.slots[idx].role = e.target.value;
      saveDraftTeams();
      renderTeamBuilder();
    });
  });

  panel.querySelectorAll('.js-slot-er').forEach((el) => {
    el.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      const raw = e.target.value.trim();
      team.slots[idx].target_er = raw === '' ? null : Number(raw);
      saveDraftTeams();
      renderTeamsList();
    });
  });

  panel.querySelectorAll('.js-slot-wpn').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      team.slots[idx].assigned_weapon_id = e.target.value || null;
      saveDraftTeams();
      renderTeamBuilder();
    });
  });

  panel.querySelectorAll('.js-slot-set-goal').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      team.slots[idx].artifact_set_goal = e.target.value ? [e.target.value] : [];
      saveDraftTeams();
      renderTeamBuilder();
    });
  });

  panel.querySelectorAll('.js-slot-art').forEach((el) => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.slotIdx);
      const selects = panel.querySelectorAll(`.js-slot-art[data-slot-idx="${idx}"]`);
      team.slots[idx].assigned_artifact_ids = [...selects]
        .map((s) => s.value)
        .filter(Boolean);
      saveDraftTeams();
      renderTeamBuilder();
    });
  });

  panel.querySelectorAll('.js-slot-notes').forEach((el) => {
    el.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      team.slots[idx].slot_notes = e.target.value;
      saveDraftTeams();
      renderTeamsList();
    });
  });

  panel.querySelectorAll('.js-sync-gear').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      const slot = team.slots[idx];
      const ch = state.charsByKey.get(slot.char_key);
      if (ch) {
        slot.assigned_weapon_id = ch.equipped_weapon_id || null;
        slot.assigned_artifact_ids = state.artifacts
          .filter((a) => a.equipped_char_key === ch.key)
          .map((a) => a.id);
      }
      saveDraftTeams();
      renderTeamBuilder();
      showToast(`Synced ${ch?.name || slot.char_key}'s equipped gear`);
    });
  });

  panel.querySelectorAll('.js-remove-slot').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = Number(e.target.dataset.slotIdx);
      if (team.slots.length <= 1) return;
      team.slots.splice(idx, 1);
      team.slots.forEach((s, i) => {
        s.slot_index = i + 1;
      });
      saveDraftTeams();
      renderTeamBuilder();
    });
  });
}

function computeTeamChecklist(team) {
  const slots = team.slots || [];
  let hasSustain = false;
  let hasShred = false;
  let hasSupportSet = false;
  let hasEnergy = false;

  for (const s of slots) {
    const ch = state.charsByKey.get(s.char_key);
    const wpn = s.assigned_weapon_id ? state.weaponsById.get(s.assigned_weapon_id) : null;
    const arts = (s.assigned_artifact_ids || []).map((id) => state.artifactsById.get(id)).filter(Boolean);
    const roles = new Set([s.role, ...(ch?.team_meta?.roles || [])]);
    if (roles.has('healer') || roles.has('shielder')) hasSustain = true;
    if (roles.has('battery')) hasEnergy = true;
    if (RES_SHRED_CHARS.has(s.char_key) || RES_SHRED_CHARS.has(ch?.name || '')) hasShred = true;
    if ((wpn?.passive_tags || []).some((t) => t === 'favonius_particles' || t === 'energy_support')) {
      hasEnergy = true;
    }

    const setCounts = new Map();
    for (const a of arts) {
      setCounts.set(a.set_key, (setCounts.get(a.set_key) || 0) + 1);
    }
    for (const goal of s.artifact_set_goal || []) {
      if (goal === 'ViridescentVenerer') hasShred = true;
      if (NON_STACKING_4PC_SETS.has(goal)) hasSupportSet = true;
    }
    for (const [setKey, cnt] of setCounts.entries()) {
      if (cnt >= 4 && setKey === 'ViridescentVenerer') hasShred = true;
      if (cnt >= 4 && NON_STACKING_4PC_SETS.has(setKey)) hasSupportSet = true;
    }
  }

  return [
    { label: 'Sustain', ok: hasSustain },
    { label: 'RES Shred / VV', ok: hasShred },
    { label: '4pc Support', ok: hasSupportSet },
    { label: 'Energy Support', ok: hasEnergy },
  ];
}

function renderTheaterChecker() {
  const panel = document.getElementById('theater-checker');
  if (!panel) return;
  const selected = new Set(state.theaterElements);
  const eligible = state.characters
    .filter((c) => c.level >= 70 && (selected.has(c.element) || c.element === 'Adaptive'))
    .sort((a, b) => Number(b.build_status === 'built') - Number(a.build_status === 'built') || b.level - a.level);

  const builtCount = eligible.filter((c) => c.build_status === 'built').length;
  const visionaryTarget = 22;
  const hardTarget = 16;

  panel.innerHTML = `
    <div class="planner-header">
      <div>
        <h2>Imaginarium Theater Readiness Checker (Pick 3 Elements)</h2>
        <span class="notes-text">${eligible.length} Lv.70+ eligible (${builtCount} built) · Hard ${hardTarget}+ · Visionary ${visionaryTarget}+</span>
      </div>
      <div class="pill-row">
        ${THEATER_ELEMENTS.map(
          (el) => `
          <button class="btn btn-sm ${selected.has(el) ? 'btn-accent' : 'btn-secondary'} js-theater-el" data-el="${el}" type="button">${elementIcon(el)}<span>${el}</span></button>
        `
        ).join('')}
        <span class="pill ${
          eligible.length >= visionaryTarget
            ? 'pill-gold'
            : eligible.length >= hardTarget
            ? 'pill-success'
            : 'pill-warn'
        }">${
          eligible.length >= visionaryTarget
            ? `Visionary Ready (${eligible.length}/${visionaryTarget})`
            : eligible.length >= hardTarget
            ? `Hard Ready (${eligible.length}/${visionaryTarget} Visionary)`
            : `Need ${hardTarget - eligible.length} more for Hard`
        }</span>
      </div>
    </div>
    <div class="pill-row">
      ${eligible
        .map(
          (c) =>
            `<span class="pill ${c.build_status === 'built' ? 'pill-success' : 'el-' + escapeHtml(c.element)}">${escapeHtml(
              c.name
            )} Lv.${c.level}</span>`
        )
        .join('')}
    </div>
  `;

  panel.querySelectorAll('.js-theater-el').forEach((btn) => {
    btn.addEventListener('click', () => {
      const el = btn.dataset.el;
      const cur = [...state.theaterElements];
      if (cur.includes(el)) {
        if (cur.length <= 1) return;
        state.theaterElements = cur.filter((x) => x !== el);
      } else {
        if (cur.length >= 3) cur.shift();
        cur.push(el);
        state.theaterElements = cur;
      }
      renderTheaterChecker();
    });
  });
}

function renderTeamsList() {
  const container = document.getElementById('teams-list');
  if (!state.draftTeams.length) {
    container.innerHTML = `<div class="empty-state">No teams defined. Click "+ New Team" to build one.</div>`;
    return;
  }

  container.innerHTML = state.draftTeams
    .map((team) => {
      const analysis = analyzeTeam(team, state.draftTeams);
      const resonances = analysis.resonances;

      return `
        <article class="team-card">
          <div class="team-card-header">
            <div>
              <h3 class="team-card-title">${escapeHtml(team.name)}</h3>
              <div class="pill-row" style="margin-top:6px">
                <span class="pill pill-accent">${escapeHtml(team.mode.toUpperCase())}</span>
                <span class="pill pill-purple">${escapeHtml(team.archetype)}</span>
                ${
                  team.abyss_pair_id
                    ? `<span class="pill pill-gold">Conflict Group: ${escapeHtml(team.abyss_pair_id)}</span>`
                    : `<span class="pill pill-muted">No Conflict Group</span>`
                }
                ${resonances
                  .map((r) => `<span class="pill pill-success">${escapeHtml(r)}</span>`)
                  .join('')}
              </div>
            </div>
            <div class="pill-row">
              <button class="btn btn-sm btn-secondary js-toggle-pair" data-team-id="${escapeHtml(
                team.id
              )}" type="button">${
        team.abyss_pair_id ? 'Clear Group' : 'Group: abyss_floor_12'
      }</button>
              <button class="btn btn-sm btn-primary js-edit-team" data-team-id="${escapeHtml(
                team.id
              )}" type="button">${uiIcon('edit')}<span>Edit Team</span></button>
              <button class="btn btn-sm btn-danger js-delete-team" data-team-id="${escapeHtml(
                team.id
              )}" type="button">${uiIcon('trash')}<span>Delete</span></button>
            </div>
          </div>

          <div class="checklist-row">
            ${computeTeamChecklist(team)
              .map(
                (item) =>
                  `<span class="pill ${item.ok ? 'pill-success' : 'pill-muted'}">${item.ok ? '✓' : '○'} ${escapeHtml(
                    item.label
                  )}</span>`
              )
              .join('')}
          </div>

          ${
            analysis.errors.length
              ? `<div class="team-errors"><strong>Hard Integrity Errors:</strong><ul>${analysis.errors
                  .map((e) => `<li>${escapeHtml(e)}</li>`)
                  .join('')}</ul></div>`
              : ''
          }
          ${
            analysis.warnings.length
              ? `<div class="team-warnings"><strong>Advisory Warnings:</strong><ul>${analysis.warnings
                  .map((w) => `<li>${escapeHtml(w)}</li>`)
                  .join('')}</ul></div>`
              : ''
          }

          <div class="team-slots-grid">
            ${(team.slots || [])
              .map((slot) => {
                const ch = state.charsByKey.get(slot.char_key);
                const wpn = slot.assigned_weapon_id
                  ? state.weaponsById.get(slot.assigned_weapon_id)
                  : null;
                const arts = (slot.assigned_artifact_ids || [])
                  .map((id) => state.artifactsById.get(id))
                  .filter(Boolean);
                const estEr = estimateSlotEr(slot);
                const totalSubCv = arts.reduce((acc, a) => acc + Number(a.substat_cv || 0), 0);
                const erTarget = slot.target_er != null ? Number(slot.target_er) : null;
                const erShortfall = erTarget != null && estEr < erTarget;
                const erPct = erTarget ? Math.min(100, Math.round((estEr / erTarget) * 100)) : 100;

                return `
                  <div class="slot-card el-border-${escapeHtml(ch?.element || 'Adaptive')}">
                    <div class="slot-head">
                      ${makeAvatar(ch?.icon_url || null, ch?.name || slot.char_key, ch?.rarity || 0)}
                      <div class="card-title-block">
                        <strong>${escapeHtml(ch?.name || slot.char_key)}</strong>
                        <div class="card-subtitle">
                          <span class="pill el-${escapeHtml(ch?.element || 'Adaptive')}">${elementIcon(
                  ch?.element || 'Adaptive'
                )}${escapeHtml(ch?.element || '?')}</span>
                          <span>${escapeHtml(formatRole(slot.role))}</span>
                        </div>
                      </div>
                    </div>

                    <div class="pill-row">
                      <span class="pill pill-muted">Est. ER ${estEr.toFixed(1)}%</span>
                      ${
                        erTarget != null
                          ? `<span class="pill ${erShortfall ? 'pill-warn' : 'pill-success'}">Target ${erTarget}%</span>`
                          : ''
                      }
                    </div>
                    ${
                      erTarget != null
                        ? `<div class="progress-track"><div class="progress-fill ${
                            erShortfall ? 'is-warn' : ''
                          }" style="width:${erPct}%"></div></div>`
                        : ''
                    }

                    <div class="notes-text">
                      <strong>Weapon:</strong> ${
                        wpn
                          ? `${escapeHtml(wpn.name)} (R${wpn.refinement} <span class="${wpn.level < getMaxWeaponLevel(wpn) ? 'text-danger' : ''}">Lv.${wpn.level}</span>)`
                          : 'None'
                      }
                    </div>
                    <div class="notes-text">
                      <strong>Set Goal:</strong> ${
                        (slot.artifact_set_goal || []).join(', ') || 'Flexible'
                      } · <strong>${arts.length}/5</strong> (${totalSubCv.toFixed(1)} CV)
                    </div>
                    ${
                      arts.length
                        ? `<div class="slot-artifacts-thumbs">
                            ${[...arts]
                              .sort((a, b) => SLOT_ORDER.indexOf(a.slot_key) - SLOT_ORDER.indexOf(b.slot_key))
                              .map((a) =>
                                a.icon_url
                                  ? `<img class="art-thumb rarity-bg-${a.rarity}" src="${escapeHtml(a.icon_url)}" alt="" title="${escapeHtml(
                                      `${a.slot_key} +${a.level} · ${a.set_name} (${formatStatKey(a.main_stat_key)}, CV ${a.substat_cv.toFixed(1)})`
                                    )}" loading="lazy" onerror="this.style.display='none';" />`
                                  : ''
                              )
                              .join('')}
                          </div>`
                        : ''
                    }
                    ${slot.slot_notes ? `<p class="notes-text">${escapeHtml(slot.slot_notes)}</p>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>

          ${
            (team.rotation || []).length
              ? `
                <div class="rotation-box">
                  <strong>Rotation</strong>
                  <div class="rotation-steps">
                    ${team.rotation
                      .map((step, i) => `<span class="pill pill-muted">${i + 1}. ${escapeHtml(step)}</span>`)
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }
          ${team.notes ? `<p class="notes-text">${escapeHtml(team.notes)}</p>` : ''}
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.js-edit-team').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingTeamId = btn.dataset.teamId;
      renderTeamBuilder();
      document.getElementById('team-editor-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  container.querySelectorAll('.js-toggle-pair').forEach((btn) => {
    btn.addEventListener('click', () => {
      const team = state.draftTeams.find((t) => t.id === btn.dataset.teamId);
      if (!team) return;
      team.abyss_pair_id = team.abyss_pair_id ? null : 'abyss_floor_12';
      saveDraftTeams();
      renderTeamBuilder();
    });
  });

  container.querySelectorAll('.js-delete-team').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.teamId;
      state.draftTeams = state.draftTeams.filter((t) => t.id !== id);
      if (state.editingTeamId === id) state.editingTeamId = null;
      saveDraftTeams();
      renderTeamBuilder();
      showToast('Team removed from browser draft');
    });
  });
}

function renderTeamBuilder() {
  updateDraftBadge();
  renderTheaterChecker();
  renderTeamEditor();
  renderTeamsList();
}

function exportTeamsSourceJson() {
  const cleanTeams = state.draftTeams.map((team) => ({
    id: team.id,
    name: team.name,
    mode: team.mode,
    abyss_pair_id: team.abyss_pair_id || null,
    archetype: team.archetype,
    slots: (team.slots || []).map((slot, idx) => {
      const cleanSlot = {
        slot_index: idx + 1,
        char_key: slot.char_key,
        role: slot.role,
        target_er: slot.target_er ?? null,
        assigned_weapon_id: slot.assigned_weapon_id || null,
        artifact_set_goal: slot.artifact_set_goal || [],
        assigned_artifact_ids: slot.assigned_artifact_ids || [],
      };
      if (slot.slot_notes) cleanSlot.slot_notes = slot.slot_notes;
      return cleanSlot;
    }),
    rotation: team.rotation || [],
    notes: team.notes || '',
  }));

  const blob = new Blob([`${JSON.stringify(cleanTeams, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  const slug = state.accountSlug || 'main';
  const filename = state.accountsRegistry ? `teams.source.${slug}.json` : 'teams.source.json';
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  showToast(
    state.accountsRegistry
      ? `Exported ${filename} -> data/accounts/${slug}/overrides/teams.source.json`
      : 'Exported teams.source.json'
  );
}

/* ---------------- PITY SYSTEM ---------------- */
function defaultPityState() {
  return {
    banners: {
      character: {
        pity_5: 0,
        pity_4: 0,
        guaranteed_featured_5: false,
        guaranteed_featured_4: false,
        radiance_counter: 0,
      },
      weapon: {
        pity_5: 0,
        pity_4: 0,
        guaranteed_featured_5: false,
        guaranteed_featured_4: false,
        fate_points: 0,
        fate_target_key: null,
      },
      chronicled: {
        pity_5: 0,
        pity_4: 0,
        fate_points: 0,
        fate_target_key: null,
      },
      standard: {
        pity_5: 0,
        pity_4: 0,
      },
    },
    resources: {
      primogems: 0,
      intertwined_fate: 0,
      acquaint_fate: 0,
      starglitter: 0,
    },
    history: [],
  };
}

function clampNum(val, min, max) {
  const n = Math.floor(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function normalizePityState(raw) {
  const def = defaultPityState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const bIn = src.banners || {};
  const rIn = src.resources || {};

  const out = {
    banners: {
      character: {
        pity_5: clampNum(bIn.character?.pity_5 ?? def.banners.character.pity_5, 0, 89),
        pity_4: clampNum(bIn.character?.pity_4 ?? def.banners.character.pity_4, 0, 9),
        guaranteed_featured_5: Boolean(bIn.character?.guaranteed_featured_5),
        guaranteed_featured_4: Boolean(bIn.character?.guaranteed_featured_4),
        radiance_counter: clampNum(bIn.character?.radiance_counter ?? 0, 0, 3),
      },
      weapon: {
        pity_5: clampNum(bIn.weapon?.pity_5 ?? def.banners.weapon.pity_5, 0, 79),
        pity_4: clampNum(bIn.weapon?.pity_4 ?? def.banners.weapon.pity_4, 0, 9),
        guaranteed_featured_5: Boolean(bIn.weapon?.guaranteed_featured_5),
        guaranteed_featured_4: Boolean(bIn.weapon?.guaranteed_featured_4),
        fate_points: clampNum(bIn.weapon?.fate_points ?? 0, 0, 1),
        fate_target_key: bIn.weapon?.fate_target_key || null,
      },
      chronicled: {
        pity_5: clampNum(bIn.chronicled?.pity_5 ?? def.banners.chronicled.pity_5, 0, 89),
        pity_4: clampNum(bIn.chronicled?.pity_4 ?? def.banners.chronicled.pity_4, 0, 9),
        fate_points: clampNum(bIn.chronicled?.fate_points ?? 0, 0, 1),
        fate_target_key: bIn.chronicled?.fate_target_key || null,
      },
      standard: {
        pity_5: clampNum(bIn.standard?.pity_5 ?? def.banners.standard.pity_5, 0, 89),
        pity_4: clampNum(bIn.standard?.pity_4 ?? def.banners.standard.pity_4, 0, 9),
      },
    },
    resources: {
      primogems: Math.max(0, Math.floor(Number(rIn.primogems) || 0)),
      intertwined_fate: Math.max(0, Math.floor(Number(rIn.intertwined_fate) || 0)),
      acquaint_fate: Math.max(0, Math.floor(Number(rIn.acquaint_fate) || 0)),
      starglitter: Math.max(0, Math.floor(Number(rIn.starglitter) || 0)),
    },
    history: Array.isArray(src.history) ? deepClone(src.history) : [],
  };
  return out;
}

function hasPityDraftEdits() {
  return localStorage.getItem(getDraftKeys(state.accountSlug).pityKey) !== null;
}

function saveDraftPity() {
  localStorage.setItem(getDraftKeys(state.accountSlug).pityKey, JSON.stringify(state.draftPity));
  updatePityDraftBadge();
  updateNavCounts();
}

function updatePityDraftBadge() {
  const badge = document.getElementById('pity-draft-badge');
  if (!badge) return;
  if (hasPityDraftEdits()) {
    badge.textContent = 'Unsaved Browser Draft';
    badge.className = 'pill pill-warn';
  } else {
    badge.textContent = 'Synced with Repo';
    badge.className = 'pill pill-success';
  }
}

function singlePullFiveRate(bannerKey, currentPity) {
  const nextPull = currentPity + 1;
  if (bannerKey === 'weapon') {
    if (nextPull >= 80) return 1.0;
    if (nextPull < 63) return 0.007;
    return Math.min(1.0, 0.007 + (nextPull - 62) * 0.07);
  }
  if (nextPull >= 90) return 1.0;
  if (nextPull < 74) return 0.006;
  return Math.min(1.0, 0.006 + (nextPull - 73) * 0.06);
}

function cumulativeAnyFiveChance(bannerKey, currentPity, pulls) {
  if (pulls <= 0) return 0;
  let survival = 1.0;
  const hard = PITY_BANNER_META[bannerKey].hard5;
  for (let i = 0; i < pulls; i += 1) {
    const p = singlePullFiveRate(bannerKey, Math.min(hard - 1, currentPity + i));
    survival *= 1 - p;
    if (survival <= 1e-9) return 1.0;
  }
  return Math.max(0, Math.min(1, 1 - survival));
}

function computeTargetFiveChance(bannerKey, bState, pulls) {
  if (pulls <= 0) return 0;
  if (bannerKey === 'standard') {
    return cumulativeAnyFiveChance('standard', bState.pity_5, pulls);
  }

  let dp = new Map();
  if (bannerKey === 'character') {
    const k0 = `${bState.pity_5}|${bState.guaranteed_featured_5 ? 1 : 0}|${bState.radiance_counter || 0}`;
    dp.set(k0, 1.0);
  } else if (bannerKey === 'weapon') {
    const k0 = `${bState.pity_5}|${bState.guaranteed_featured_5 ? 1 : 0}|${bState.fate_points || 0}`;
    dp.set(k0, 1.0);
  } else {
    const k0 = `${bState.pity_5}|0|${bState.fate_points || 0}`;
    dp.set(k0, 1.0);
  }

  let winProb = 0;
  const addProb = (nextMap, key, val) => {
    if (val <= 1e-12) return;
    nextMap.set(key, (nextMap.get(key) || 0) + val);
  };

  for (let step = 0; step < pulls; step += 1) {
    const nextDp = new Map();
    for (const [key, prob] of dp.entries()) {
      const [pStr, gStr, fStr] = key.split('|');
      const pity = Number(pStr);
      const guar = gStr === '1';
      const extra = Number(fStr);
      const p5 = singlePullFiveRate(bannerKey, pity);

      if (p5 < 1) {
        addProb(nextDp, `${pity + 1}|${guar ? 1 : 0}|${extra}`, prob * (1 - p5));
      }

      if (bannerKey === 'character') {
        if (guar || extra >= 3) {
          winProb += prob * p5;
        } else {
          const pWin = extra === 2 ? 0.75 : extra === 1 ? 0.55 : 0.5;
          winProb += prob * p5 * pWin;
          addProb(nextDp, `0|1|${Math.min(3, extra + 1)}`, prob * p5 * (1 - pWin));
        }
      } else if (bannerKey === 'weapon') {
        if (extra >= 1) {
          winProb += prob * p5;
        } else if (guar) {
          winProb += prob * p5 * 0.5;
          addProb(nextDp, `0|0|1`, prob * p5 * 0.5);
        } else {
          winProb += prob * p5 * 0.375;
          addProb(nextDp, `0|0|1`, prob * p5 * 0.375);
          addProb(nextDp, `0|1|1`, prob * p5 * 0.25);
        }
      } else {
        if (extra >= 1) {
          winProb += prob * p5;
        } else {
          winProb += prob * p5 * 0.5;
          addProb(nextDp, `0|0|1`, prob * p5 * 0.5);
        }
      }
    }
    dp = nextDp;
    if (dp.size === 0) break;
  }

  return Math.max(0, Math.min(1, winProb));
}

function getBannerStatusInfo(bannerKey, bState) {
  if (bannerKey === 'character') {
    if (bState.guaranteed_featured_5) {
      return { text: 'Guaranteed Featured', cls: 'pill-gold' };
    }
    if ((bState.radiance_counter || 0) >= 3) {
      return { text: 'Capturing Radiance 100%', cls: 'pill-gold' };
    }
    const radPct = bState.radiance_counter === 2 ? '75%' : bState.radiance_counter === 1 ? '55%' : '50%';
    return { text: `50/50 · Radiance ${bState.radiance_counter || 0}/3 (~${radPct})`, cls: 'pill-accent' };
  }
  if (bannerKey === 'weapon') {
    if ((bState.fate_points || 0) >= 1) {
      return { text: 'Fate Point 1/1 · Target Guaranteed', cls: 'pill-gold' };
    }
    if (bState.guaranteed_featured_5) {
      return { text: 'Featured Guaranteed (50% Target)', cls: 'pill-purple' };
    }
    return { text: '75/25 Featured · Fate 0/1', cls: 'pill-accent' };
  }
  if (bannerKey === 'chronicled') {
    if ((bState.fate_points || 0) >= 1) {
      return { text: 'Fate Point 1/1 · Target Guaranteed', cls: 'pill-gold' };
    }
    return { text: '50/50 Path Target · Fate 0/1', cls: 'pill-accent' };
  }
  return { text: 'Permanent Standard Pool', cls: 'pill-muted' };
}

function resolveWishIcon(itemType, itemKey) {
  if (!itemKey) return null;
  if (itemType === 'character') {
    const owned = state.charsByKey.get(itemKey)?.icon_url;
    if (owned) return owned;
  }
  if (itemType === 'weapon') {
    const match = state.weapons.find((w) => w.key === itemKey || w.name === itemKey);
    if (match?.icon_url) return match.icon_url;
  }
  const cat = WISH_CATALOG.find(
    (x) =>
      (!itemType || x.type === itemType) &&
      (x.key.toLowerCase() === String(itemKey).toLowerCase() ||
        x.name.toLowerCase() === String(itemKey).toLowerCase())
  );
  return cat?.icon_url || null;
}

function applyPullToBanner(bannerKey, rarity, outcome) {
  const b = state.draftPity.banners[bannerKey];
  const meta = PITY_BANNER_META[bannerKey];
  if (!b || !meta) return;

  if (rarity === 5) {
    b.pity_5 = 0;
    if (bannerKey === 'character') {
      if (outcome === 'lost_50_50') {
        b.guaranteed_featured_5 = true;
        b.radiance_counter = Math.min(3, (b.radiance_counter || 0) + 1);
      } else if (outcome === 'capturing_radiance') {
        b.guaranteed_featured_5 = false;
        b.radiance_counter = 0;
      } else if (outcome === 'won_50_50') {
        b.guaranteed_featured_5 = false;
        b.radiance_counter = Math.max(0, (b.radiance_counter || 0) - 1);
      } else {
        b.guaranteed_featured_5 = false;
      }
    } else if (bannerKey === 'weapon') {
      if (outcome === 'fate_path' || outcome === 'featured' || outcome === 'won_50_50' || outcome === 'guaranteed') {
        b.guaranteed_featured_5 = false;
        b.fate_points = 0;
      } else if (outcome === 'off_banner') {
        b.guaranteed_featured_5 = false;
        b.fate_points = 1;
      } else if (outcome === 'lost_50_50' || outcome === 'standard') {
        b.guaranteed_featured_5 = true;
        b.fate_points = 1;
      }
    } else if (bannerKey === 'chronicled') {
      if (outcome === 'fate_path' || outcome === 'featured' || outcome === 'won_50_50' || outcome === 'guaranteed') {
        b.fate_points = 0;
      } else if (outcome === 'lost_50_50' || outcome === 'off_banner') {
        b.fate_points = 1;
      }
    }
  } else if (rarity === 4) {
    b.pity_4 = 0;
    b.pity_5 = Math.min(meta.hard5 - 1, (b.pity_5 || 0) + 1);
    if (bannerKey === 'character' || bannerKey === 'weapon') {
      b.guaranteed_featured_4 = outcome === 'off_banner' || outcome === 'standard';
    }
  } else {
    b.pity_4 = Math.min(meta.hard4 - 1, (b.pity_4 || 0) + 1);
    b.pity_5 = Math.min(meta.hard5 - 1, (b.pity_5 || 0) + 1);
  }
}

function renderPityStats() {
  const p = state.draftPity;
  if (!p) return;
  const res = p.resources;
  const intertwinedPulls = res.intertwined_fate + Math.floor(res.primogems / 160);
  const starglitterPulls = Math.floor(res.starglitter / 5);
  const charB = p.banners.character;
  const wpnB = p.banners.weapon;
  const fiveStars = p.history.filter((h) => h.rarity === 5);
  const char5s = fiveStars.filter((h) => h.banner === 'character');
  const wins = char5s.filter((h) => h.outcome === 'won_50_50' || h.outcome === 'capturing_radiance').length;
  const losses = char5s.filter((h) => h.outcome === 'lost_50_50').length;
  const winRate = wins + losses > 0 ? `${Math.round((wins / (wins + losses)) * 100)}%` : '—';
  const avg5 = fiveStars.length
    ? (fiveStars.reduce((acc, h) => acc + Number(h.pity || 0), 0) / fiveStars.length).toFixed(1)
    : '—';

  const charStatus = getBannerStatusInfo('character', charB);

  renderKpiStrip('pity-stats', [
    {
      label: 'Saved Intertwined Pulls',
      value: String(intertwinedPulls),
      sub: `${res.primogems.toLocaleString()} Primos + ${res.intertwined_fate} Fates (+${starglitterPulls} Starglitter)`,
      icon: uiIcon('wish'),
    },
    {
      label: 'Character 5★ Pity',
      value: `${charB.pity_5} / 90`,
      sub: `${charStatus.text} · ${Math.max(0, 74 - charB.pity_5)} to soft`,
      icon: uiIcon('star'),
    },
    {
      label: 'Weapon / Standard Pity',
      value: `${wpnB.pity_5}/80 · ${p.banners.standard.pity_5}/90`,
      sub: `Weapon Fate ${wpnB.fate_points}/1 · ${res.acquaint_fate} Acquaint`,
      icon: uiIcon('weapons'),
    },
    {
      label: '5★ Avg & 50/50 Rate',
      value: `${avg5} · ${winRate}`,
      sub: `${fiveStars.length} logged 5★ (${wins}W / ${losses}L)`,
      icon: uiIcon('astral'),
    },
  ]);
}

function renderPityBanners() {
  const container = document.getElementById('pity-banners');
  if (!container || !state.draftPity) return;

  const bannerOrder = ['character', 'weapon', 'chronicled', 'standard'];
  container.innerHTML = bannerOrder
    .map((key) => {
      const meta = PITY_BANNER_META[key];
      const b = state.draftPity.banners[key];
      const pct5 = Math.min(100, (b.pity_5 / meta.hard5) * 100);
      const pct4 = Math.min(100, (b.pity_4 / meta.hard4) * 100);
      const softMarkPct = (meta.soft5 / meta.hard5) * 100;
      const inSoft = b.pity_5 >= meta.soft5 - 1;
      const nextRatePct = (singlePullFiveRate(key, b.pity_5) * 100).toFixed(1);
      const status = getBannerStatusInfo(key, b);

      return `
        <article class="pity-banner-card ${inSoft ? 'is-soft-pity' : ''}">
          <div class="pity-banner-head">
            <div>
              <h3 class="pity-banner-title">${escapeHtml(meta.label)}</h3>
              <div class="pity-banner-sub">${escapeHtml(meta.subtitle)}</div>
            </div>
            <span class="pill ${status.cls}">${escapeHtml(status.text)}</span>
          </div>

          <div class="pity-meter-row">
            <div class="pity-meter-label">
              <span>5★ Pity ${inSoft ? '<span class="pill pill-gold" style="margin-left:4px">Soft Pity!</span>' : ''}</span>
              <span class="pity-meter-num">${b.pity_5} / ${meta.hard5}</span>
            </div>
            <div class="pity-progress-wrap" title="Soft pity starts at pull ${meta.soft5}">
              <div class="pity-progress-fill ${inSoft ? 'is-soft' : ''}" style="width:${pct5.toFixed(1)}%"></div>
              <div class="pity-soft-marker" style="left:${softMarkPct.toFixed(1)}%"></div>
            </div>
            <div class="pity-meter-label">
              <span>Next pull rate: <strong>${nextRatePct}%</strong></span>
              <span>${Math.max(0, meta.soft5 - 1 - b.pity_5)} to soft · ${meta.hard5 - b.pity_5} max</span>
            </div>
          </div>

          <div class="pity-meter-row">
            <div class="pity-meter-label">
              <span>4★ Pity</span>
              <span class="pity-meter-num">${b.pity_4} / ${meta.hard4}</span>
            </div>
            <div class="pity-progress-wrap">
              <div class="pity-progress-fill is-four" style="width:${pct4.toFixed(1)}%"></div>
            </div>
          </div>

          <div class="pity-controls-row">
            <button class="btn btn-sm btn-primary js-pity-step" data-banner="${key}" data-delta="1" type="button">+1 Pull</button>
            <button class="btn btn-sm btn-secondary js-pity-step" data-banner="${key}" data-delta="10" type="button">+10 Pulls</button>
            <button class="btn btn-sm btn-secondary js-pity-step" data-banner="${key}" data-delta="-1" type="button">-1</button>
            <button class="btn btn-sm btn-accent js-pity-open-log" data-banner="${key}" data-rarity="5" type="button">Log 5★</button>
            <button class="btn btn-sm btn-secondary js-pity-open-log" data-banner="${key}" data-rarity="4" type="button">Log 4★</button>
            <button class="btn btn-sm btn-danger js-pity-reset-5" data-banner="${key}" type="button">Reset 5★</button>
          </div>

          <div class="pity-options-grid">
            <div class="pity-controls-row">
              <label class="inline-field">
                <span>5★ Pity</span>
                <input class="input input-sm js-pity-input" data-banner="${key}" data-field="pity_5" type="number" min="0" max="${meta.hard5 - 1}" value="${b.pity_5}" />
              </label>
              <label class="inline-field">
                <span>4★ Pity</span>
                <input class="input input-sm js-pity-input" data-banner="${key}" data-field="pity_4" type="number" min="0" max="${meta.hard4 - 1}" value="${b.pity_4}" />
              </label>
            </div>

            ${
              key === 'character'
                ? `<div class="pity-controls-row">
                    <label class="checkbox-pill">
                      <input type="checkbox" class="js-pity-check" data-banner="character" data-field="guaranteed_featured_5" ${b.guaranteed_featured_5 ? 'checked' : ''} />
                      <span>5★ Guaranteed</span>
                    </label>
                    <label class="checkbox-pill">
                      <input type="checkbox" class="js-pity-check" data-banner="character" data-field="guaranteed_featured_4" ${b.guaranteed_featured_4 ? 'checked' : ''} />
                      <span>4★ Guaranteed</span>
                    </label>
                    <label class="inline-field">
                      <span>Radiance</span>
                      <select class="select js-pity-select" data-banner="character" data-field="radiance_counter">
                        <option value="0" ${b.radiance_counter === 0 ? 'selected' : ''}>0 / 3</option>
                        <option value="1" ${b.radiance_counter === 1 ? 'selected' : ''}>1 / 3</option>
                        <option value="2" ${b.radiance_counter === 2 ? 'selected' : ''}>2 / 3</option>
                        <option value="3" ${b.radiance_counter === 3 ? 'selected' : ''}>3 / 3 (Guar.)</option>
                      </select>
                    </label>
                  </div>`
                : ''
            }

            ${
              key === 'weapon'
                ? `<div class="pity-controls-row">
                    <label class="checkbox-pill">
                      <input type="checkbox" class="js-pity-check" data-banner="weapon" data-field="guaranteed_featured_5" ${b.guaranteed_featured_5 ? 'checked' : ''} />
                      <span>Featured 5★ Guar.</span>
                    </label>
                    <label class="checkbox-pill">
                      <input type="checkbox" class="js-pity-check" data-banner="weapon" data-field="guaranteed_featured_4" ${b.guaranteed_featured_4 ? 'checked' : ''} />
                      <span>4★ Guaranteed</span>
                    </label>
                    <label class="inline-field">
                      <span>Fate Point</span>
                      <select class="select js-pity-select" data-banner="weapon" data-field="fate_points">
                        <option value="0" ${b.fate_points === 0 ? 'selected' : ''}>0 / 1</option>
                        <option value="1" ${b.fate_points === 1 ? 'selected' : ''}>1 / 1 (Target)</option>
                      </select>
                    </label>
                  </div>
                  <label class="inline-field">
                    <span>Path Target</span>
                    <input class="input js-pity-text" data-banner="weapon" data-field="fate_target_key" type="text" placeholder="Optional weapon name…" value="${escapeHtml(b.fate_target_key || '')}" />
                  </label>`
                : ''
            }

            ${
              key === 'chronicled'
                ? `<div class="pity-controls-row">
                    <label class="inline-field">
                      <span>Fate Point</span>
                      <select class="select js-pity-select" data-banner="chronicled" data-field="fate_points">
                        <option value="0" ${b.fate_points === 0 ? 'selected' : ''}>0 / 1</option>
                        <option value="1" ${b.fate_points === 1 ? 'selected' : ''}>1 / 1 (Target)</option>
                      </select>
                    </label>
                    <label class="inline-field" style="flex:1">
                      <span>Path Target</span>
                      <input class="input js-pity-text" data-banner="chronicled" data-field="fate_target_key" type="text" placeholder="Optional target…" value="${escapeHtml(b.fate_target_key || '')}" />
                    </label>
                  </div>`
                : ''
            }
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.js-pity-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bKey = btn.dataset.banner;
      const delta = Number(btn.dataset.delta);
      const b = state.draftPity.banners[bKey];
      const meta = PITY_BANNER_META[bKey];
      b.pity_5 = clampNum(b.pity_5 + delta, 0, meta.hard5 - 1);
      b.pity_4 = ((b.pity_4 + delta) % meta.hard4 + meta.hard4) % meta.hard4;
      saveDraftPity();
      renderPityView();
    });
  });

  container.querySelectorAll('.js-pity-reset-5').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bKey = btn.dataset.banner;
      state.draftPity.banners[bKey].pity_5 = 0;
      saveDraftPity();
      renderPityView();
      showToast(`Reset ${PITY_BANNER_META[bKey].short} 5★ pity to 0`);
    });
  });

  container.querySelectorAll('.js-pity-open-log').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.pityLoggerOpen = true;
      state.pityLoggerBanner = btn.dataset.banner;
      state.pityLoggerRarity = Number(btn.dataset.rarity);
      renderPityLogger();
      document.getElementById('pity-logger-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  container.querySelectorAll('.js-pity-input').forEach((input) => {
    input.addEventListener('change', () => {
      const bKey = input.dataset.banner;
      const field = input.dataset.field;
      const meta = PITY_BANNER_META[bKey];
      const maxVal = field === 'pity_5' ? meta.hard5 - 1 : meta.hard4 - 1;
      state.draftPity.banners[bKey][field] = clampNum(input.value, 0, maxVal);
      saveDraftPity();
      renderPityView();
    });
  });

  container.querySelectorAll('.js-pity-check').forEach((chk) => {
    chk.addEventListener('change', () => {
      const bKey = chk.dataset.banner;
      const field = chk.dataset.field;
      state.draftPity.banners[bKey][field] = chk.checked;
      saveDraftPity();
      renderPityView();
    });
  });

  container.querySelectorAll('.js-pity-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const bKey = sel.dataset.banner;
      const field = sel.dataset.field;
      state.draftPity.banners[bKey][field] = Number(sel.value) || 0;
      saveDraftPity();
      renderPityView();
    });
  });

  container.querySelectorAll('.js-pity-text').forEach((input) => {
    input.addEventListener('change', () => {
      const bKey = input.dataset.banner;
      const field = input.dataset.field;
      state.draftPity.banners[bKey][field] = input.value.trim() || null;
      saveDraftPity();
      renderPityStats();
    });
  });
}

function renderPityPlanner() {
  const container = document.getElementById('pity-planner');
  if (!container || !state.draftPity) return;

  const res = state.draftPity.resources;
  const basePulls =
    state.pityPlannerBanner === 'standard'
      ? res.acquaint_fate
      : res.intertwined_fate + Math.floor(res.primogems / 160);
  const glitterBonus = state.pityPlannerBanner === 'standard' ? 0 : Math.floor(res.starglitter / 5);
  const simPulls = state.pityCustomPulls != null ? state.pityCustomPulls : basePulls;

  const bKey = state.pityPlannerBanner;
  const bState = state.draftPity.banners[bKey];
  const any5Saved = cumulativeAnyFiveChance(bKey, bState.pity_5, basePulls) * 100;
  const target5Saved = computeTargetFiveChance(bKey, bState, basePulls) * 100;
  const target5WithGlitter = computeTargetFiveChance(bKey, bState, basePulls + glitterBonus) * 100;
  const target5Sim = computeTargetFiveChance(bKey, bState, simPulls) * 100;

  container.innerHTML = `
    <div class="planner-header">
      <div>
        <h3 style="margin:0;font-family:var(--font-display);font-size:1.03rem">Wish Resources &amp; Pull Odds Calculator</h3>
        <span class="notes-text">Exact Genshin soft/hard pity + 50/50, Capturing Radiance &amp; Epitomized Path odds</span>
      </div>
      <div class="pity-controls-row">
        <label class="inline-field">
          <span>Target Banner</span>
          <select id="pity-planner-banner" class="select">
            <option value="character" ${bKey === 'character' ? 'selected' : ''}>Character Event (90)</option>
            <option value="weapon" ${bKey === 'weapon' ? 'selected' : ''}>Weapon Event (80)</option>
            <option value="chronicled" ${bKey === 'chronicled' ? 'selected' : ''}>Chronicled Wish (90)</option>
            <option value="standard" ${bKey === 'standard' ? 'selected' : ''}>Standard Wish (90)</option>
          </select>
        </label>
      </div>
    </div>

    <div class="pity-planner-grid">
      <div class="form-grid">
        <label class="form-field">
          <span>Primogems</span>
          <input id="pity-res-primos" class="input" type="number" min="0" step="160" value="${res.primogems}" />
        </label>
        <label class="form-field">
          <span>Intertwined Fates</span>
          <input id="pity-res-intertwined" class="input" type="number" min="0" value="${res.intertwined_fate}" />
        </label>
        <label class="form-field">
          <span>Acquaint Fates</span>
          <input id="pity-res-acquaint" class="input" type="number" min="0" value="${res.acquaint_fate}" />
        </label>
        <label class="form-field">
          <span>Masterless Starglitter</span>
          <input id="pity-res-starglitter" class="input" type="number" min="0" value="${res.starglitter}" />
        </label>
      </div>

      <div style="display:grid;gap:10px">
        <div class="pity-odds-grid">
          <div class="pity-odds-tile">
            <span class="label">Any 5★ (Saved ${basePulls})</span>
            <strong>${any5Saved.toFixed(1)}%</strong>
            <span class="sub">From pity ${bState.pity_5}</span>
          </div>
          <div class="pity-odds-tile">
            <span class="label">Target 5★ (Saved ${basePulls})</span>
            <strong>${target5Saved.toFixed(1)}%</strong>
            <span class="sub">${escapeHtml(getBannerStatusInfo(bKey, bState).text)}</span>
          </div>
          <div class="pity-odds-tile">
            <span class="label">With Starglitter (${basePulls + glitterBonus})</span>
            <strong>${target5WithGlitter.toFixed(1)}%</strong>
            <span class="sub">+${glitterBonus} extra fates</span>
          </div>
          <div class="pity-odds-tile">
            <span class="label">What-If (${simPulls} Pulls)</span>
            <strong>${target5Sim.toFixed(1)}%</strong>
            <span class="sub">Target 5★ chance</span>
          </div>
        </div>
        <div class="pity-controls-row">
          <label class="inline-field" style="flex:1">
            <span>Simulate Pull Budget</span>
            <input id="pity-sim-pulls" class="input input-sm" type="number" min="0" max="500" value="${simPulls}" />
          </label>
          <input id="pity-sim-range" type="range" min="0" max="240" value="${Math.min(240, simPulls)}" style="flex:2" />
        </div>
      </div>
    </div>
  `;

  document.getElementById('pity-planner-banner')?.addEventListener('change', (e) => {
    state.pityPlannerBanner = e.target.value;
    state.pityCustomPulls = null;
    renderPityPlanner();
  });

  const bindRes = (id, field) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      state.draftPity.resources[field] = Math.max(0, Math.floor(Number(e.target.value) || 0));
      saveDraftPity();
      renderPityStats();
      renderPityPlanner();
    });
  };
  bindRes('pity-res-primos', 'primogems');
  bindRes('pity-res-intertwined', 'intertwined_fate');
  bindRes('pity-res-acquaint', 'acquaint_fate');
  bindRes('pity-res-starglitter', 'starglitter');

  const syncSim = (val) => {
    state.pityCustomPulls = Math.max(0, Math.floor(Number(val) || 0));
    renderPityPlanner();
  };
  document.getElementById('pity-sim-pulls')?.addEventListener('change', (e) => syncSim(e.target.value));
  document.getElementById('pity-sim-range')?.addEventListener('input', (e) => syncSim(e.target.value));
}

function getLoggerOutcomeOptions(bannerKey, rarity) {
  if (rarity === 4) {
    if (bannerKey === 'standard') {
      return [{ value: 'standard', label: 'Standard 4★' }];
    }
    return [
      { value: 'featured', label: 'Featured 4★' },
      { value: 'guaranteed', label: 'Guaranteed Featured 4★' },
      { value: 'off_banner', label: 'Off-Banner 4★ (Sets Guarantee)' },
    ];
  }
  if (bannerKey === 'character') {
    return [
      { value: 'won_50_50', label: 'Won 50/50 (Featured)' },
      { value: 'lost_50_50', label: 'Lost 50/50 (Standard · Sets Guarantee)' },
      { value: 'guaranteed', label: 'Guaranteed Featured' },
      { value: 'capturing_radiance', label: 'Capturing Radiance (Featured)' },
    ];
  }
  if (bannerKey === 'weapon') {
    return [
      { value: 'fate_path', label: 'Path Target Weapon (Resets Fate Points)' },
      { value: 'off_banner', label: 'Other Featured Weapon (+1 Fate Point)' },
      { value: 'lost_50_50', label: 'Standard 5★ Weapon (+1 Fate Point & Guar.)' },
    ];
  }
  if (bannerKey === 'chronicled') {
    return [
      { value: 'fate_path', label: 'Path Target (Resets Fate Points)' },
      { value: 'lost_50_50', label: 'Lost 50/50 (+1 Fate Point)' },
    ];
  }
  return [{ value: 'standard', label: 'Standard 5★' }];
}

function renderPityLogger() {
  const panel = document.getElementById('pity-logger-panel');
  if (!panel || !state.draftPity) return;
  if (!state.pityLoggerOpen) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }

  panel.classList.remove('hidden');
  const bKey = state.pityLoggerBanner || 'character';
  const rarity = Number(state.pityLoggerRarity || 5);
  const bState = state.draftPity.banners[bKey];
  const defaultPity = rarity === 5 ? (bState.pity_5 || 0) + 1 : rarity === 4 ? (bState.pity_4 || 0) + 1 : 1;
  const defaultType = bKey === 'weapon' ? 'weapon' : 'character';
  const outcomes = getLoggerOutcomeOptions(bKey, rarity);
  const todayStr = new Date().toISOString().slice(0, 10);

  const datalistItems = [
    ...WISH_CATALOG.map((x) => x.name),
    ...state.characters.map((c) => c.name),
    'Diluc',
    'Jean',
    'Mona',
    'Qiqi',
    'Keqing',
    'Tighnari',
    'Dehya',
    'Yumemizuki Mizuki',
    ...[...new Set(state.weapons.map((w) => w.name))],
  ];
  const uniqueNames = [...new Set(datalistItems)].sort((a, b) => a.localeCompare(b));

  panel.innerHTML = `
    <div class="editor-header">
      <h2>Log Wish Pull</h2>
      <button id="btn-pity-close-logger" class="btn btn-sm btn-secondary" type="button">${uiIcon('close')}<span>Close</span></button>
    </div>

    <datalist id="pity-item-datalist">
      ${uniqueNames.map((n) => `<option value="${escapeHtml(n)}"></option>`).join('')}
    </datalist>

    <div class="form-grid">
      <label class="form-field">
        <span>Banner</span>
        <select id="log-wish-banner" class="select">
          <option value="character" ${bKey === 'character' ? 'selected' : ''}>Character Event</option>
          <option value="weapon" ${bKey === 'weapon' ? 'selected' : ''}>Weapon Event</option>
          <option value="chronicled" ${bKey === 'chronicled' ? 'selected' : ''}>Chronicled Wish</option>
          <option value="standard" ${bKey === 'standard' ? 'selected' : ''}>Standard Wish</option>
        </select>
      </label>
      <label class="form-field">
        <span>Rarity</span>
        <select id="log-wish-rarity" class="select">
          <option value="5" ${rarity === 5 ? 'selected' : ''}>5★</option>
          <option value="4" ${rarity === 4 ? 'selected' : ''}>4★</option>
        </select>
      </label>
      <label class="form-field">
        <span>Type</span>
        <select id="log-wish-type" class="select">
          <option value="character" ${defaultType === 'character' ? 'selected' : ''}>Character</option>
          <option value="weapon" ${defaultType === 'weapon' ? 'selected' : ''}>Weapon</option>
        </select>
      </label>
      <label class="form-field">
        <span>Item Name</span>
        <input id="log-wish-name" class="input" type="text" list="pity-item-datalist" placeholder="e.g. Varesa, Qiqi, Wolf's Gravestone" />
      </label>
      <label class="form-field">
        <span>Pity Count</span>
        <input id="log-wish-pity" class="input" type="number" min="1" max="${rarity === 5 ? PITY_BANNER_META[bKey].hard5 : PITY_BANNER_META[bKey].hard4}" value="${defaultPity}" />
      </label>
      <label class="form-field">
        <span>Outcome</span>
        <select id="log-wish-outcome" class="select">
          ${outcomes.map((o) => `<option value="${o.value}">${escapeHtml(o.label)}</option>`).join('')}
        </select>
      </label>
      <label class="form-field">
        <span>Date</span>
        <input id="log-wish-date" class="input" type="date" value="${todayStr}" />
      </label>
      <label class="form-field">
        <span>Notes (Optional)</span>
        <input id="log-wish-notes" class="input" type="text" placeholder="e.g. Early soft pity!" />
      </label>
    </div>

    <div class="pity-controls-row" style="justify-content:space-between">
      <label class="checkbox-pill">
        <input id="log-wish-auto-update" type="checkbox" checked />
        <span>Auto-update banner pity, guarantee &amp; Fate/Radiance counters</span>
      </label>
      <button id="btn-pity-save-pull" class="btn btn-primary" type="button">${uiIcon('check')}<span>Save Pull</span></button>
    </div>
  `;

  document.getElementById('btn-pity-close-logger')?.addEventListener('click', () => {
    state.pityLoggerOpen = false;
    renderPityLogger();
  });

  document.getElementById('log-wish-banner')?.addEventListener('change', (e) => {
    state.pityLoggerBanner = e.target.value;
    renderPityLogger();
  });

  document.getElementById('log-wish-rarity')?.addEventListener('change', (e) => {
    state.pityLoggerRarity = Number(e.target.value);
    renderPityLogger();
  });

  document.getElementById('btn-pity-save-pull')?.addEventListener('click', () => {
    const banner = document.getElementById('log-wish-banner').value;
    const rar = Number(document.getElementById('log-wish-rarity').value);
    const itemType = document.getElementById('log-wish-type').value;
    const itemName = document.getElementById('log-wish-name').value.trim();
    if (!itemName) {
      showToast('Enter an item name before saving');
      return;
    }
    const maxP = rar === 5 ? PITY_BANNER_META[banner].hard5 : PITY_BANNER_META[banner].hard4;
    const pityVal = clampNum(document.getElementById('log-wish-pity').value, 1, maxP);
    const outcome = document.getElementById('log-wish-outcome').value;
    const dateVal = document.getElementById('log-wish-date').value || null;
    const notesVal = document.getElementById('log-wish-notes').value.trim();
    const autoUpdate = document.getElementById('log-wish-auto-update').checked;

    const matchedChar = state.characters.find(
      (c) => c.name.toLowerCase() === itemName.toLowerCase() || c.key.toLowerCase() === itemName.toLowerCase()
    );
    const matchedWpn = state.weapons.find(
      (w) => w.name.toLowerCase() === itemName.toLowerCase() || w.key.toLowerCase() === itemName.toLowerCase()
    );
    const matchedCat = WISH_CATALOG.find(
      (x) =>
        x.type === itemType &&
        (x.name.toLowerCase() === itemName.toLowerCase() || x.key.toLowerCase() === itemName.toLowerCase())
    );
    const itemKey =
      itemType === 'character' && matchedChar
        ? matchedChar.key
        : itemType === 'weapon' && matchedWpn
        ? matchedWpn.key
        : matchedCat
        ? matchedCat.key
        : itemName.replace(/[^a-zA-Z0-9]+/g, '');

    const entry = {
      id: `wish_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      banner,
      item_key: itemKey || itemName,
      item_name: itemName,
      item_type: itemType,
      rarity: rar,
      pity: pityVal,
      outcome,
      icon_url: resolveWishIcon(itemType, itemKey),
      date: dateVal,
    };
    if (notesVal) entry.notes = notesVal;

    state.draftPity.history.unshift(entry);
    if (autoUpdate) {
      applyPullToBanner(banner, rar, outcome);
    }

    state.pityLoggerOpen = false;
    saveDraftPity();
    renderPityView();
    showToast(`Logged ${rar}★ ${itemName} at ${pityVal} pity`);
  });
}

function renderPityHistory() {
  const list = document.getElementById('pity-history-list');
  const countEl = document.getElementById('pity-history-count');
  if (!list || !state.draftPity) return;

  const search = document.getElementById('pity-history-search')?.value.trim().toLowerCase() || '';
  const bannerFilter = document.getElementById('pity-history-banner')?.value || '';
  const rarityFilter = document.getElementById('pity-history-rarity')?.value || '';

  const filtered = state.draftPity.history.filter((h) => {
    if (bannerFilter && h.banner !== bannerFilter) return false;
    if (rarityFilter && String(h.rarity) !== rarityFilter) return false;
    if (search) {
      const hay = [
        h.item_name,
        h.item_key,
        PITY_BANNER_META[h.banner]?.label || h.banner,
        PITY_OUTCOME_LABELS[h.outcome] || h.outcome,
        h.notes || '',
        h.date || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (countEl) {
    countEl.textContent = `Showing ${filtered.length} of ${state.draftPity.history.length} logged pulls`;
  }

  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state">No logged pulls yet. Click <strong>Log Pull</strong> above (or <strong>Log 5★ / 4★</strong> on any banner card) to record your wish history.</div>`;
    return;
  }

  list.innerHTML = filtered
    .map((h) => {
      const iconUrl = h.icon_url || resolveWishIcon(h.item_type, h.item_key);
      const softStart = PITY_BANNER_META[h.banner]?.soft5 || 74;
      const pityCls =
        h.rarity === 5
          ? h.pity <= 40
            ? 'pill-success'
            : h.pity >= softStart
            ? 'pill-warn'
            : 'pill-accent'
          : 'pill-muted';
      const outcomeCls =
        h.outcome === 'lost_50_50' || h.outcome === 'off_banner'
          ? 'pill-danger'
          : h.outcome === 'capturing_radiance' || h.outcome === 'won_50_50' || h.outcome === 'fate_path'
          ? 'pill-gold'
          : 'pill-accent';

      return `
        <div class="pity-history-row rarity-${h.rarity}">
          <div class="pity-history-main">
            ${makeAvatar(iconUrl, h.item_name, h.rarity)}
            <div>
              <strong>${escapeHtml(h.item_name)}</strong>
              <div class="notes-text">
                ${'★'.repeat(h.rarity)} · ${escapeHtml(PITY_BANNER_META[h.banner]?.short || h.banner)}${
        h.date ? ` · ${escapeHtml(h.date)}` : ''
      }
              </div>
              ${h.notes ? `<div class="notes-text">${escapeHtml(h.notes)}</div>` : ''}
            </div>
          </div>
          <div class="pity-history-meta">
            <span class="pill ${pityCls}">${h.pity} Pity</span>
            <span class="pill ${outcomeCls}">${escapeHtml(PITY_OUTCOME_LABELS[h.outcome] || h.outcome)}</span>
            <button class="btn btn-sm btn-danger js-delete-wish" data-wish-id="${escapeHtml(h.id)}" type="button" title="Delete entry">${uiIcon('trash')}</button>
          </div>
        </div>
      `;
    })
    .join('');

  list.querySelectorAll('.js-delete-wish').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.wishId;
      state.draftPity.history = state.draftPity.history.filter((h) => h.id !== id);
      saveDraftPity();
      renderPityView();
      showToast('Removed wish history entry');
    });
  });
}

function renderPityView() {
  updatePityDraftBadge();
  renderPityStats();
  renderPityBanners();
  renderPityPlanner();
  renderPityLogger();
  renderPityHistory();
}

function exportPitySourceJson() {
  const clean = normalizePityState(state.draftPity);
  clean.history = clean.history.map((h) => {
    const out = {
      id: h.id,
      banner: h.banner,
      item_key: h.item_key,
      item_name: h.item_name,
      item_type: h.item_type,
      rarity: h.rarity,
      pity: h.pity,
      outcome: h.outcome,
      date: h.date || null,
    };
    if (h.notes) out.notes = h.notes;
    return out;
  });

  const blob = new Blob([`${JSON.stringify(clean, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  const slug = state.accountSlug || 'main';
  const filename = state.accountsRegistry ? `pity.source.${slug}.json` : 'pity.source.json';
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  showToast(
    state.accountsRegistry
      ? `Exported ${filename} -> data/accounts/${slug}/overrides/pity.source.json`
      : 'Exported pity.source.json'
  );
}

/* ---------------- NAVIGATION & BOOT ---------------- */
function buildUrlWithAccount(rawHref, slug) {
  if (!rawHref) return rawHref;
  try {
    const u = new URL(rawHref, location.href);
    if (slug) {
      u.searchParams.set('account', slug);
    } else {
      u.searchParams.delete('account');
    }
    const pathname = rawHref.split(/[?#]/)[0];
    return `${pathname}${u.search}${u.hash}`;
  } catch {
    return rawHref;
  }
}

function syncAccountUrl(slug) {
  const url = new URL(location.href);
  if (slug) {
    url.searchParams.set('account', slug);
  } else {
    url.searchParams.delete('account');
  }
  history.replaceState(null, '', `${url.pathname}${url.search}${location.hash}`);
}

function resolveInitialAccountSlug(registry) {
  const accounts = Array.isArray(registry?.accounts) ? registry.accounts : [];
  const validSlugs = new Set(accounts.map((a) => a.slug));
  const paramSlug = new URLSearchParams(location.search).get('account')?.trim() || '';
  if (paramSlug && (!validSlugs.size || validSlugs.has(paramSlug))) {
    return paramSlug;
  }
  const storedSlug = localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY)?.trim() || '';
  if (storedSlug && (!validSlugs.size || validSlugs.has(storedSlug))) {
    return storedSlug;
  }
  if (registry?.default_account && (!validSlugs.size || validSlugs.has(registry.default_account))) {
    return registry.default_account;
  }
  return accounts[0]?.slug || 'main';
}

function populateAccountSwitcher(registry, activeSlug) {
  const switcher = document.getElementById('account-switcher');
  const accounts = Array.isArray(registry?.accounts) ? registry.accounts : [];
  if (switcher) {
    if (!accounts.length) {
      switcher.innerHTML = `<option value="${escapeHtml(activeSlug)}">${escapeHtml(activeSlug)}</option>`;
      switcher.disabled = true;
    } else {
      switcher.disabled = false;
      switcher.innerHTML = accounts
        .map((acc) => {
          const serverPart = acc.server ? ` (${acc.server})` : '';
          const emptyPart = acc.has_scan === false ? ' [Empty]' : '';
          return `<option value="${escapeHtml(acc.slug)}">${escapeHtml(`${acc.label}${serverPart}${emptyPart}`)}</option>`;
        })
        .join('');
      switcher.value = activeSlug;
    }
  }
  document.querySelectorAll('.tab-nav a.tab-btn').forEach((link) => {
    const baseHref = link.dataset.baseHref || link.getAttribute('href') || '';
    if (!link.dataset.baseHref) link.dataset.baseHref = baseHref;
    if (baseHref) {
      link.setAttribute('href', buildUrlWithAccount(baseHref, activeSlug));
    }
  });
}

function renderEmptyAccountBanner(slug, accountMeta, hasScan) {
  const banner = document.getElementById('empty-account-banner');
  if (!banner) return;
  if (hasScan && state.characters.length > 0) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }
  const label = accountMeta?.label || slug;
  const serverNote = accountMeta?.server ? ` (${accountMeta.server})` : '';
  banner.innerHTML = `
    <h2 class="onboarding-banner-title">No Scan Data Yet for ${escapeHtml(label)}${escapeHtml(serverNote)}</h2>
    <p>This account profile is registered in <code>data/accounts/accounts.json</code>, but no GOOD v3 character/gear export has been scanned yet. Switch accounts in the top bar or run GenshinScanner to populate this profile:</p>
    <pre>python scripts/genshin_scanner.py scan --account ${escapeHtml(slug)} --sync-db</pre>
  `;
  banner.classList.remove('hidden');
}

function switchView(viewName, updateHash = true) {
  const target = VALID_VIEWS.includes(viewName) ? viewName : 'roster';
  state.activeView = target;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === target);
  });
  VALID_VIEWS.forEach((v) => {
    document.getElementById(`view-${v}`).classList.toggle('hidden', v !== target);
  });
  if (updateHash && location.hash !== `#${target}`) {
    history.replaceState(null, '', `${location.pathname}${location.search}#${target}`);
  }
}

function bindEvents() {
  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const current = document.documentElement.dataset.theme;
    applyTheme(current === 'light' ? 'dark' : 'light');
  });

  document.getElementById('account-switcher')?.addEventListener('change', async (e) => {
    const nextSlug = e.target.value;
    if (!nextSlug || nextSlug === state.accountSlug) return;
    const prevSlug = state.accountSlug;
    try {
      await loadAccountData(nextSlug, state.accountsRegistry);
      localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, nextSlug);
      syncAccountUrl(nextSlug);
      populateAccountSwitcher(state.accountsRegistry, nextSlug);
    } catch (err) {
      populateAccountSwitcher(state.accountsRegistry, prevSlug);
      console.error(err);
    }
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  window.addEventListener('hashchange', () => {
    const viewFromHash = location.hash.replace('#', '');
    if (VALID_VIEWS.includes(viewFromHash)) {
      switchView(viewFromHash, false);
    }
  });

  const modal = document.getElementById('char-modal');
  document.getElementById('char-modal-close').addEventListener('click', closeCharModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeCharModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      closeCharModal();
      return;
    }
    if (
      e.key === '/' &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)
    ) {
      const searchId = {
        roster: 'roster-search',
        weapons: 'weapons-search',
        artifacts: 'artifacts-search',
        recipes: 'recipes-search',
        materials: 'materials-search',
        pity: 'pity-history-search',
      }[state.activeView];
      const searchEl = searchId ? document.getElementById(searchId) : null;
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
      }
    }
  });

  ['roster-search', 'roster-element', 'roster-weapon', 'roster-role', 'roster-status', 'roster-sort'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id.endsWith('-search')) {
        el.addEventListener('input', debounce(renderRoster, 90));
      } else {
        el.addEventListener('input', renderRoster);
        el.addEventListener('change', renderRoster);
      }
    }
  );

  ['weapons-search', 'weapons-type', 'weapons-rarity', 'weapons-equipped', 'weapons-sort'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id.endsWith('-search')) {
        el.addEventListener('input', debounce(renderWeapons, 90));
      } else {
        el.addEventListener('input', renderWeapons);
        el.addEventListener('change', renderWeapons);
      }
    }
  );

  [
    'artifacts-search',
    'artifacts-set',
    'artifacts-slot',
    'artifacts-main',
    'artifacts-rv-char',
    'artifacts-sort',
    'artifacts-min-cv',
    'artifacts-astral',
    'artifacts-elixir',
    'artifacts-unequipped',
    'artifacts-fodder',
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (id.endsWith('-search')) {
      el.addEventListener('input', debounce(renderArtifacts, 90));
    } else {
      el.addEventListener('input', renderArtifacts);
      el.addEventListener('change', renderArtifacts);
    }
  });

  ['recipes-search', 'recipes-category', 'recipes-buff', 'recipes-rarity', 'recipes-status', 'recipes-sort'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id.endsWith('-search')) {
        el.addEventListener('input', debounce(renderRecipes, 90));
      } else {
        el.addEventListener('input', renderRecipes);
        el.addEventListener('change', renderRecipes);
      }
    }
  );

  ['materials-search', 'materials-type', 'materials-rarity', 'materials-owned', 'materials-today'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (id.endsWith('-search')) {
        el.addEventListener('input', debounce(renderMaterials, 90));
      } else {
        el.addEventListener('input', renderMaterials);
        el.addEventListener('change', renderMaterials);
      }
    }
  );

  document.getElementById('roster-clear').addEventListener('click', () => {
    ['roster-search', 'roster-element', 'roster-weapon', 'roster-role', 'roster-status'].forEach(
      (id) => {
        document.getElementById(id).value = '';
      }
    );
    document.getElementById('roster-sort').value = 'level_desc';
    renderRoster();
  });

  document.getElementById('weapons-clear').addEventListener('click', () => {
    ['weapons-search', 'weapons-type', 'weapons-rarity', 'weapons-equipped'].forEach((id) => {
      document.getElementById(id).value = '';
    });
    document.getElementById('weapons-sort').value = 'rarity_level';
    renderWeapons();
  });

  document.getElementById('artifacts-clear').addEventListener('click', () => {
    ['artifacts-search', 'artifacts-set', 'artifacts-slot', 'artifacts-main', 'artifacts-rv-char'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    document.getElementById('artifacts-sort').value = 'sub_cv_desc';
    document.getElementById('artifacts-min-cv').value = '0';
    ['artifacts-astral', 'artifacts-elixir', 'artifacts-unequipped', 'artifacts-fodder'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.checked = false;
    });
    renderArtifacts();
  });

  document.getElementById('recipes-clear').addEventListener('click', () => {
    ['recipes-search', 'recipes-category', 'recipes-buff', 'recipes-rarity', 'recipes-status'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    document.getElementById('recipes-sort').value = 'unlocked_rarity';
    renderRecipes();
  });

  document.getElementById('materials-clear')?.addEventListener('click', () => {
    ['materials-search', 'materials-type', 'materials-rarity'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    ['materials-owned', 'materials-today'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.checked = false;
    });
    renderMaterials();
  });

  document.getElementById('btn-new-stygian-trio')?.addEventListener('click', () => {
    const groupId = `stygian_${Date.now().toString(36)}`;
    const baseChars = state.characters.filter((c) => c.build_status === 'built' || c.level >= 80);
    for (let t = 1; t <= 3; t++) {
      const starter = baseChars[t - 1] || state.characters[t - 1];
      state.draftTeams.unshift({
        id: `team_${groupId}_${4 - t}`,
        name: `Stygian Boss ${4 - t}`,
        mode: 'stygian',
        abyss_pair_id: groupId,
        archetype: 'Stygian Onslaught',
        slots: starter
          ? [
              {
                slot_index: 1,
                char_key: starter.key,
                role: 'on_field_dps',
                target_er: starter.team_meta.default_er_target || 140,
                assigned_weapon_id: starter.equipped_weapon_id || null,
                artifact_set_goal: [],
                assigned_artifact_ids: state.artifacts
                  .filter((a) => a.equipped_char_key === starter.key)
                  .map((a) => a.id),
                slot_notes: '',
              },
            ]
          : [],
        rotation: [],
        notes: '3-team Stygian Onslaught conflict group',
      });
    }
    saveDraftTeams();
    renderTeamBuilder();
    showToast('Added 3-team Stygian Onslaught group');
  });

  document.getElementById('btn-new-team').addEventListener('click', () => {
    const newId = `team_custom_${Date.now().toString(36)}`;
    const starter = state.characters[0];
    const newTeam = {
      id: newId,
      name: 'New Custom Team',
      mode: 'abyss',
      abyss_pair_id: 'abyss_floor_12',
      archetype: 'Custom',
      slots: starter
        ? [
            {
              slot_index: 1,
              char_key: starter.key,
              role: 'on_field_dps',
              target_er: starter.team_meta.default_er_target || 140,
              assigned_weapon_id: starter.equipped_weapon_id || null,
              artifact_set_goal: [],
              assigned_artifact_ids: state.artifacts
                .filter((a) => a.equipped_char_key === starter.key)
                .map((a) => a.id),
              slot_notes: '',
            },
          ]
        : [],
      rotation: [],
      notes: '',
    };
    state.draftTeams.unshift(newTeam);
    state.editingTeamId = newId;
    saveDraftTeams();
    renderTeamBuilder();
    showToast('Created new custom team draft');
  });

  document.getElementById('btn-reset-teams').addEventListener('click', () => {
    localStorage.removeItem(getDraftKeys(state.accountSlug).teamsKey);
    state.draftTeams = deepClone(state.repoTeams);
    state.editingTeamId = null;
    updateNavCounts();
    renderTeamBuilder();
    showToast('Reset team drafts to repository baseline');
  });

  document.getElementById('btn-export-teams').addEventListener('click', exportTeamsSourceJson);

  ['pity-history-search', 'pity-history-banner', 'pity-history-rarity'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (id.endsWith('-search')) {
      el.addEventListener('input', debounce(renderPityHistory, 90));
    } else {
      el.addEventListener('input', renderPityHistory);
      el.addEventListener('change', renderPityHistory);
    }
  });

  document.getElementById('pity-history-clear')?.addEventListener('click', () => {
    ['pity-history-search', 'pity-history-banner', 'pity-history-rarity'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    renderPityHistory();
  });

  document.getElementById('btn-pity-log-pull')?.addEventListener('click', () => {
    state.pityLoggerOpen = !state.pityLoggerOpen;
    renderPityLogger();
  });

  document.getElementById('btn-pity-reset')?.addEventListener('click', () => {
    localStorage.removeItem(getDraftKeys(state.accountSlug).pityKey);
    state.draftPity = normalizePityState(state.repoPity);
    state.pityCustomPulls = null;
    updateNavCounts();
    renderPityView();
    showToast('Reset pity tracker to repository baseline');
  });

  document.getElementById('btn-pity-export')?.addEventListener('click', exportPitySourceJson);

  document.getElementById('btn-pity-import')?.addEventListener('click', () => {
    document.getElementById('pity-import-file')?.click();
  });

  document.getElementById('pity-import-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      state.draftPity = normalizePityState(parsed);
      saveDraftPity();
      renderPityView();
      showToast(`Imported ${file.name}`);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });
}

async function loadAccountData(slug, registry) {
  const loadBanner = document.getElementById('load-error');
  if (loadBanner) loadBanner.classList.add('hidden');

  const accounts = Array.isArray(registry?.accounts) ? registry.accounts : [];
  const accountMeta = accounts.find((a) => a.slug === slug) || null;
  const baseDir = registry ? `./data/${encodeURIComponent(slug)}` : './data';

  try {
    const [characters, weapons, artifacts, teams, manifest, recipes, materials, pity] = await Promise.all([
      fetch(`${baseDir}/characters.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`characters.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/weapons.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`weapons.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/artifacts.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`artifacts.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/teams.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`teams.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/manifest.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`manifest.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/recipes.json`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
      fetch(`${baseDir}/materials.json`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
      fetch(`${baseDir}/pity.json`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    state.accountSlug = slug;
    state.accountsRegistry = registry;
    state.activeAccountMeta = accountMeta;
    state.editingTeamId = null;
    state.pityCustomPulls = null;
    state.pityLoggerOpen = false;

    state.characters = characters;
    state.weapons = weapons;
    state.artifacts = artifacts;
    state.recipes = Array.isArray(recipes) ? recipes : [];
    state.materials = Array.isArray(materials) ? materials : [];
    state.repoTeams = teams;
    state.repoPity = normalizePityState(pity);
    state.manifest = manifest;

    state.charsByKey = new Map(characters.map((c) => [c.key, c]));
    state.weaponsById = new Map(weapons.map((w) => [w.id, w]));
    state.artifactsById = new Map(artifacts.map((a) => [a.id, a]));
    state.materialsByKey = new Map(state.materials.map((m) => [m.key, m]));
    state.artifactsByCharKey = new Map();
    for (const a of artifacts) {
      if (!a.equipped_char_key) continue;
      if (!state.artifactsByCharKey.has(a.equipped_char_key)) {
        state.artifactsByCharKey.set(a.equipped_char_key, []);
      }
      state.artifactsByCharKey.get(a.equipped_char_key).push(a);
    }

    const { teamsKey, pityKey } = getDraftKeys(slug);
    const savedDraft = localStorage.getItem(teamsKey);
    if (savedDraft) {
      try {
        const parsed = JSON.parse(savedDraft);
        state.draftTeams = Array.isArray(parsed) ? parsed : deepClone(teams);
      } catch {
        state.draftTeams = deepClone(teams);
      }
    } else {
      state.draftTeams = deepClone(teams);
    }

    const savedPityDraft = localStorage.getItem(pityKey);
    if (savedPityDraft) {
      try {
        state.draftPity = normalizePityState(JSON.parse(savedPityDraft));
      } catch {
        state.draftPity = normalizePityState(state.repoPity);
      }
    } else {
      state.draftPity = normalizePityState(state.repoPity);
    }

    const builtDate = new Date(manifest.built_at).toLocaleString();
    const unlockedRecipes = manifest.counts?.unlocked_recipes ?? state.recipes.filter((r) => r.unlocked).length;
    const acctPrefix = accountMeta
      ? `${accountMeta.label}${accountMeta.server ? ` (${accountMeta.server})` : ''}${accountMeta.uid_public && accountMeta.uid ? ` · UID ${accountMeta.uid}` : ''} · `
      : '';
    document.getElementById('manifest-summary').textContent =
      `${acctPrefix}${manifest.counts.characters} Characters · ${manifest.counts.weapons} Weapons · ` +
      `${manifest.counts.artifacts} Artifacts · ${unlockedRecipes}/${state.recipes.length} Recipes · Built ${builtDate}`;

    const footerMeta = document.getElementById('footer-meta');
    if (footerMeta) {
      footerMeta.textContent = `Account: ${slug} · Schema v${manifest.schema_version || '1.0.0'} · ${manifest.good_format || 'GOOD'} v${manifest.good_version || 3} · ${manifest.good_source || 'GenshinScanner'}`;
    }

    const hasScan = accountMeta ? accountMeta.has_scan !== false : characters.length > 0;
    renderEmptyAccountBanner(slug, accountMeta, hasScan);

    updateNavCounts();
    populateArtifactFilterOptions();
    populateRecipeFilterOptions();
    populateMaterialFilterOptions();
    renderRosterStats();
    renderWeaponsStats();
    renderArtifactsStats();
    renderRecipesStats();
    renderMaterialsStats();
    renderRoster();
    renderWeapons();
    renderArtifacts();
    renderRecipesPlanner();
    renderRecipes();
    renderMaterials();
    renderTeamBuilder();
    renderPityView();
  } catch (err) {
    if (loadBanner) {
      loadBanner.textContent = `Failed to load compiled data for '${slug}': ${err.message}. Run 'python scripts/build_db.py' and serve docs/ over HTTP.`;
      loadBanner.classList.remove('hidden');
    }
  }
}

function initExtensionStatus() {
  const badge = document.getElementById('ext-status-badge');
  const label = document.getElementById('ext-status-label');
  if (!badge || !label) return;

  const state = {
    installed: false,
    installedVersion: null,
    serverConnected: false,
    serverVersion: null,
    serverLastSeenS: null,
    installPath: 'tools/hoyolab_live_bridge/',
    isLocalhost: window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost',
    checkedOnce: false,
  };

  const modal = document.getElementById('ext-modal');
  const modalClose = document.getElementById('ext-modal-close');
  const modalStatus = document.getElementById('ext-modal-status');
  const pathInput = document.getElementById('ext-path-input');
  const copyPathBtn = document.getElementById('ext-btn-copy-path');
  const copyUrlBtn = document.getElementById('ext-btn-copy-chrome-url');
  const openFolderBtn = document.getElementById('ext-btn-open-folder');

  const updateModalContent = () => {
    if (pathInput) pathInput.value = state.installPath;
    if (openFolderBtn) {
      openFolderBtn.classList.toggle('hidden', !state.isLocalhost);
    }
    if (!modalStatus) return;
    if (state.installed) {
      const v = state.installedVersion ? `v${state.installedVersion}` : 'installed';
      const syncMsg = state.serverConnected
        ? 'Actively connected to Live Map Sync.'
        : 'Ready — open HoYoLAB Interactive Map to start live sync.';
      modalStatus.textContent = `Detected ${v} in this browser. ${syncMsg}`;
    } else if (state.serverConnected) {
      const v = state.serverVersion ? `v${state.serverVersion}` : '';
      modalStatus.textContent = `Active in Chrome ${v} (last seen ${state.serverLastSeenS ?? 0}s ago). Reload in chrome://extensions to enable direct detection here.`;
    } else {
      modalStatus.textContent = 'Extension not detected yet. Follow the quick one-time steps below to load it into Chrome.';
    }
  };

  const render = () => {
    badge.classList.remove('is-checking', 'is-installed', 'is-connected', 'is-missing');
    if (state.installed) {
      badge.classList.add('is-installed');
      const v = state.installedVersion ? ` v${state.installedVersion}` : '';
      label.textContent = `Ext${v}`;
      const connNote = state.serverConnected ? ' · Live Map Sync active' : ' · Idle (open HoYoLAB map to sync)';
      badge.title = `Live Map Sync extension installed${v}${connNote}. Click for details.`;
    } else if (state.serverConnected) {
      badge.classList.add('is-connected');
      const v = state.serverVersion ? ` v${state.serverVersion}` : '';
      label.textContent = 'Ext Active';
      badge.title = `Live Map Sync extension connected via Chrome${v} (seen ${state.serverLastSeenS ?? 0}s ago). Click for details.`;
    } else if (state.checkedOnce) {
      badge.classList.add('is-missing');
      label.textContent = 'Install Ext';
      badge.title = 'Live Map Sync Chrome extension not detected. Click to install.';
    } else {
      badge.classList.add('is-checking');
      label.textContent = 'Ext…';
    }
    updateModalContent();
  };

  const recordInstalled = (version) => {
    state.installed = true;
    state.installedVersion = version || state.installedVersion || null;
    state.checkedOnce = true;
    render();
  };

  if (document.documentElement?.dataset?.lmsExtension) {
    recordInstalled(document.documentElement.dataset.lmsExtension);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (msg && msg.source === 'teyvat-live-ext' && msg.type === 'EXT_PRESENT') {
      recordInstalled(msg.version);
    }
  });

  const ping = () => {
    try {
      window.postMessage(
        { source: 'teyvat-live-page', type: 'PING_EXT', id: `ext-${Date.now()}` },
        window.location.origin,
      );
    } catch {
      // Ignore postMessage errors (e.g. file:// origin).
    }
  };

  const pollHealth = async () => {
    if (!state.isLocalhost) {
      state.checkedOnce = true;
      render();
      return;
    }
    try {
      const resp = await fetch('/api/live-health', { cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        const ext = data && data.extension;
        if (ext && typeof ext === 'object') {
          state.serverConnected = Boolean(ext.connected);
          state.serverVersion = ext.version || null;
          state.serverLastSeenS = typeof ext.last_seen_s === 'number' ? ext.last_seen_s : null;
          if (ext.install_path) state.installPath = ext.install_path;
        }
      }
    } catch {
      // Local Live Map Sync server not reachable (e.g., static preview).
    } finally {
      state.checkedOnce = true;
      render();
    }
  };

  const closeModal = () => {
    if (modal) modal.classList.add('hidden');
  };

  badge.addEventListener('click', () => {
    updateModalContent();
    if (modal) {
      modal.classList.remove('hidden');
    } else {
      showToast(`Load unpacked in chrome://extensions → ${state.installPath}`);
    }
  });

  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modal) {
    modal.addEventListener('click', (ev) => {
      if (ev.target === modal) closeModal();
    });
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
      closeModal();
    }
  });

  if (copyPathBtn) {
    copyPathBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(state.installPath);
        showToast('Extension folder path copied to clipboard.');
      } catch {
        if (pathInput) {
          pathInput.select();
          document.execCommand('copy');
          showToast('Extension folder path copied.');
        }
      }
    });
  }

  if (copyUrlBtn) {
    copyUrlBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText('chrome://extensions');
        showToast('Copied chrome://extensions — paste it into Chrome\'s address bar.');
      } catch {
        showToast('Open chrome://extensions in Chrome\'s address bar.');
      }
    });
  }

  if (openFolderBtn) {
    openFolderBtn.addEventListener('click', async () => {
      try {
        const resp = await fetch('/api/open-extension-folder', { method: 'POST' });
        if (resp.ok) {
          showToast('Opened extension folder in Explorer.');
        } else {
          showToast('Could not open folder — use Copy Folder Path instead.');
        }
      } catch {
        showToast('Local Live Map Sync server not reachable — use Copy Folder Path.');
      }
    });
  }

  ping();
  setTimeout(ping, 350);
  setTimeout(() => {
    state.checkedOnce = true;
    render();
  }, 600);
  pollHealth();
  if (state.isLocalhost) {
    setInterval(pollHealth, 15000);
  }
}

function initLocalScannerUi() {
  const openBtn = document.getElementById('btn-open-scan');
  const modal = document.getElementById('scan-modal');
  const closeBtn = document.getElementById('scan-modal-close');
  if (!openBtn || !modal) return;
  if (window.location.hostname !== '127.0.0.1' && window.location.hostname !== 'localhost') return;

  const BLOCKED = new Set(['login_screen', 'dialogue', 'domain', 'domain_hud', 'shooting_range', 'edge_of_survival', 'game_hidden']);
  const CLOSABLE = new Set([
    'character', 'inventory', 'paimon_menu', 'settings', 'wish', 'battle_pass', 'events',
    'quests', 'cooking', 'crafting', 'forging', 'adventurer_handbook', 'archive', 'coop',
    'shop', 'tcg', 'serenitea_pot', 'party_setup', 'dressing_room', 'enhance',
    'training_guide', 'miliastra', 'mail', 'achievements', 'friends', 'notices',
    'reputation', 'feedback', 'time', 'camera',
  ]);
  const VIEW_TO_SCAN_ACTION = {
    roster: 'team',
    teams: 'team',
    weapons: 'weapons',
    artifacts: 'artifacts',
    materials: 'materials',
    recipes: 'recipes',
  };

  let pollTimer = null;
  let wasRunning = false;
  let lastBlocked = false;
  let lastScreenId = '';

  const isOpen = () => !modal.classList.contains('hidden');
  const closeModal = () => modal.classList.add('hidden');
  const setButtonsDisabled = (disabled) => {
    modal.querySelectorAll('[data-scan-action]').forEach((b) => { b.disabled = disabled; });
  };

  const renderScanStatus = (st) => {
    const box = document.getElementById('scan-status-box');
    if (!box || !st) return;
    box.classList.remove('is-idle', 'is-running', 'is-ok', 'is-warning', 'is-error');
    const cls = st.running ? 'is-running' : (st.status === 'ok' ? 'is-ok' : st.status === 'warning' ? 'is-warning' : st.status === 'error' ? 'is-error' : 'is-idle');
    box.classList.add(cls);
    box.textContent = st.summary || 'Ready — approve the Windows UAC prompt and avoid moving mouse/keyboard while scanning.';
    setButtonsDisabled(Boolean(st.running) || lastBlocked);
  };

  const renderDetectedAccount = (det) => {
    const el = document.getElementById('scan-acct-detect');
    if (!el || !det) return;
    el.innerHTML = '';
    el.className = 'scan-acct-detect';
    if (det.detected && det.slug) {
      if (det.slug === state.accountSlug) {
        el.classList.add('is-match');
        el.textContent = '· In-Game';
      } else {
        el.classList.add('is-mismatch');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scan-inline-btn';
        btn.textContent = `In-Game: ${det.label || det.slug} — Switch`;
        btn.addEventListener('click', async () => {
          const sel = document.getElementById('account-switcher');
          if (sel) sel.value = det.slug;
          localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, det.slug);
          syncAccountUrl(det.slug);
          await loadAccountData(det.slug, state.accountsRegistry);
          const acctNameEl = document.getElementById('scan-acct-name');
          if (acctNameEl) {
            acctNameEl.textContent = state.activeAccountMeta
              ? `${state.activeAccountMeta.label} (${state.accountSlug})`
              : state.accountSlug;
          }
          renderDetectedAccount(det);
        });
        el.appendChild(btn);
      }
    } else if (det.uid_present && !det.bound) {
      el.classList.add('is-unbound');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scan-inline-btn';
      btn.textContent = `Bind login to ${state.activeAccountMeta?.label || state.accountSlug}`;
      btn.addEventListener('click', async () => {
        try {
          const r = await fetch('/api/bind-account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ account: state.accountSlug }),
          });
          const data = await r.json();
          if (r.ok && data.ok) {
            showToast(`Bound current game login to ${data.label} (${data.slug}).`);
            renderDetectedAccount({ detected: true, slug: data.slug, label: data.label, uid_present: true, bound: true });
          }
        } catch {
          showToast('Could not bind current login.');
        }
      });
      el.appendChild(btn);
    } else {
      el.classList.add('hidden');
    }
  };

  const pollScreen = async () => {
    const pill = document.getElementById('scan-screen-pill');
    if (!pill) return;
    try {
      const resp = await fetch('/api/live-pos', { cache: 'no-store' });
      if (!resp.ok) throw new Error('offline');
      const p = await resp.json();
      if (p.detected_account) renderDetectedAccount(p.detected_account);
      pill.classList.remove('is-ready', 'is-menu', 'is-blocked', 'is-unknown');
      const sc = String(p.screen || '').toLowerCase();
      lastScreenId = sc;
      const lbl = p.screen_label || p.screen || 'Unknown';
      if (p.status === 'tracking_global' || p.status === 'tracking_local' || p.status === 'tracking_m_seed' || sc === 'open_world' || sc === 'open_world_layered') {
        pill.classList.add('is-ready');
        pill.textContent = 'Open World — Ready';
        lastBlocked = false;
      } else if (p.status === 'game_hidden' || BLOCKED.has(sc)) {
        pill.classList.add('is-blocked');
        pill.textContent = `${lbl} — Switch to Open World/menu`;
        lastBlocked = true;
      } else if (p.mode === 'm_map' || CLOSABLE.has(sc)) {
        pill.classList.add('is-menu');
        pill.textContent = `${lbl} — Will auto-return`;
        lastBlocked = false;
      } else {
        pill.classList.add('is-unknown');
        pill.textContent = `${lbl}`;
        lastBlocked = false;
      }
    } catch {
      pill.className = 'scan-screen-pill is-unknown';
      pill.textContent = 'Live Map Sync offline';
      lastBlocked = false;
    }
  };

  const pollScan = async () => {
    try {
      const resp = await fetch('/api/scan-status', { cache: 'no-store' });
      if (!resp.ok) return;
      const st = await resp.json();
      openBtn.classList.remove('hidden');
      if (wasRunning && !st.running && (st.status === 'ok' || st.status === 'warning') && st.account === state.accountSlug) {
        await loadAccountData(state.accountSlug, state.accountsRegistry);
        showToast(st.summary || 'Game data refreshed.');
      }
      wasRunning = Boolean(st.running);
      if (isOpen()) renderScanStatus(st);
    } catch {
      // Static preview server without live_map API.
    }
  };

  const startPolling = () => {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (!isOpen() && !wasRunning) return;
      if (isOpen()) pollScreen();
      pollScan();
    }, 2000);
  };

  openBtn.addEventListener('click', () => {
    const acctNameEl = document.getElementById('scan-acct-name');
    if (acctNameEl) {
      acctNameEl.textContent = state.activeAccountMeta
        ? `${state.activeAccountMeta.label} (${state.accountSlug})`
        : state.accountSlug;
    }
    const matchAction = VIEW_TO_SCAN_ACTION[state.activeView] || null;
    modal.querySelectorAll('[data-scan-action]').forEach((b) => {
      b.classList.toggle('is-current-tab', b.dataset.scanAction === matchAction);
    });
    const recipeHint = document.getElementById('scan-recipe-hint');
    if (recipeHint) recipeHint.classList.toggle('hidden', matchAction !== 'recipes');
    modal.classList.remove('hidden');
    pollScreen();
    pollScan();
    startPolling();
  });

  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) closeModal();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && isOpen()) closeModal();
  });

  modal.querySelectorAll('[data-scan-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const action = btn.dataset.scanAction;
      if (action === 'recipes' && lastScreenId !== 'cooking') {
        const ok = window.confirm(
          'Before scanning recipes:\n\n' +
          '• Stand in front of a stove with "F Cook" visible, OR open the Cook menu in-game.\n' +
          '• Avoid standing next to NPCs or other interactive objects (the scanner presses F).\n\n' +
          'Continue with Update Recipes?'
        );
        if (!ok) return;
      }
      setButtonsDisabled(true);
      const box = document.getElementById('scan-status-box');
      if (box) {
        box.className = 'scan-status-box is-running';
        box.textContent = `Starting ${btn.querySelector('strong').textContent} (${state.accountSlug}) — approve the UAC prompt…`;
      }
      try {
        const resp = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, account: state.accountSlug }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          renderScanStatus({ running: false, status: 'error', summary: data.error || `HTTP ${resp.status}` });
          return;
        }
        wasRunning = true;
        renderScanStatus(data.scan);
        startPolling();
      } catch (err) {
        renderScanStatus({ running: false, status: 'error', summary: String(err.message || err) });
      }
    });
  });

  pollScan();
}

async function init() {
  initTheme();
  initExtensionStatus();
  initLocalScannerUi();
  bindEvents();

  const initialHash = location.hash.replace('#', '');
  if (VALID_VIEWS.includes(initialHash)) {
    switchView(initialHash, false);
  }

  const [constants, registry] = await Promise.all([
    fetch('./data/constants.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch('./data/accounts.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  if (constants) applyConstants(constants);
  migrateLegacyStorage(localStorage, registry?.default_account || 'main');

  let initialSlug = resolveInitialAccountSlug(registry);
  const hasExplicitAccountParam = new URLSearchParams(location.search).has('account');
  if (!hasExplicitAccountParam && (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost')) {
    try {
      const h = await fetch('/api/live-health', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
      const det = h && h.detected_account;
      if (det && det.detected && det.slug && (registry?.accounts || []).some((a) => a.slug === det.slug)) {
        initialSlug = det.slug;
      }
    } catch {
      // Ignore when served without live_map API.
    }
  }
  localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, initialSlug);
  if (registry) syncAccountUrl(initialSlug);
  populateAccountSwitcher(registry, initialSlug);

  await loadAccountData(initialSlug, registry);
}

init();

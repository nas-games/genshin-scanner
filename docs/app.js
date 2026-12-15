import { uiIcon, elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';

const DRAFT_STORAGE_KEY = 'genshin_roster_teams_draft_v1';
const THEME_STORAGE_KEY = 'teyvat_archive_theme_v1';
const VALID_VIEWS = ['roster', 'weapons', 'artifacts', 'recipes', 'materials', 'teams'];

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

const NON_STACKING_4PC_SETS = new Set([
  'NoblesseOblige',
  'DeepwoodMemories',
  'TenacityOfTheMillelith',
  'ScrollOfTheHeroOfCinderCity',
  'Instructor',
]);

const ER_2PC_SETS = new Set([
  'EmblemOfSeveredFate',
  'SilkenMoonsSerenade',
  'TheExile',
  'Scholar',
]);

const RESONANCE_LABELS = {
  Pyro: 'Fervent Flames (Pyro)',
  Hydro: 'Soothing Water (Hydro)',
  Cryo: 'Shattering Ice (Cryo)',
  Electro: 'High Voltage (Electro)',
  Anemo: 'Impetuous Winds (Anemo)',
  Geo: 'Enduring Rock (Geo)',
  Dendro: 'Sprawling Greenery (Dendro)',
};

const STAT_LABELS = {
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
};

const ROLE_LABELS = {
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
};

const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];

const WEAPON_ER_MAX = {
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
};

const CHAR_ER_ASCENSION_MAX = {
  Bennett: 26.7,
  RaidenShogun: 32.0,
  Venti: 32.0,
  Mona: 32.0,
  YunJin: 26.7,
};

const state = {
  characters: [],
  weapons: [],
  artifacts: [],
  recipes: [],
  materials: [],
  repoTeams: [],
  draftTeams: [],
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

function hasDraftEdits() {
  return localStorage.getItem(DRAFT_STORAGE_KEY) !== null;
}

function saveDraftTeams() {
  localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state.draftTeams));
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

function computeArtifactRv(art, ch) {
  if (!art || !ch) return 0;
  const useful = getCharRvUsefulStats(ch);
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

function updateNavCounts() {
  const ownedMats = state.materials.filter((m) => m.count > 0).length;
  const map = {
    'nav-count-roster': state.characters.length,
    'nav-count-weapons': state.weapons.length,
    'nav-count-artifacts': state.artifacts.length,
    'nav-count-recipes': state.recipes.length,
    'nav-count-materials': ownedMats || state.materials.length,
    'nav-count-teams': state.draftTeams.length,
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
      break;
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

function openCharModal(charKey) {
  const c = state.charsByKey.get(charKey);
  if (!c) return;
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
            ${w.substat_key ? `<span class="pill pill-accent">${escapeHtml(formatStatKey(w.substat_key))}</span>` : ''}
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

  const equippedRvBySlot = new Map();
  if (rvChar) {
    for (const eq of state.artifactsByCharKey.get(rvChar.key) || []) {
      equippedRvBySlot.set(eq.slot_key, computeArtifactRv(eq, rvChar));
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
      return computeArtifactRv(b, rvChar) - computeArtifactRv(a, rvChar) || b.substat_cv - a.substat_cv;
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
      const rvPct = rvChar ? computeArtifactRv(a, rvChar) : null;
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
    if (team.slots.length >= 4) return;
    const usedChars = new Set(team.slots.map((s) => s.char_key));
    const nextChar = state.characters.find((c) => !usedChars.has(c.key)) || state.characters[0];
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
  anchor.download = 'teams.source.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  showToast('Exported teams.source.json');
}

/* ---------------- NAVIGATION & BOOT ---------------- */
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
    history.replaceState(null, '', `#${target}`);
  }
}

function bindEvents() {
  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    const current = document.documentElement.dataset.theme;
    applyTheme(current === 'light' ? 'dark' : 'light');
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
      document.getElementById(id).addEventListener('input', renderRoster);
      document.getElementById(id).addEventListener('change', renderRoster);
    }
  );

  ['weapons-search', 'weapons-type', 'weapons-rarity', 'weapons-equipped', 'weapons-sort'].forEach(
    (id) => {
      document.getElementById(id).addEventListener('input', renderWeapons);
      document.getElementById(id).addEventListener('change', renderWeapons);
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
    el.addEventListener('input', renderArtifacts);
    el.addEventListener('change', renderArtifacts);
  });

  ['recipes-search', 'recipes-category', 'recipes-buff', 'recipes-rarity', 'recipes-status', 'recipes-sort'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', renderRecipes);
      el.addEventListener('change', renderRecipes);
    }
  );

  ['materials-search', 'materials-type', 'materials-rarity', 'materials-owned', 'materials-today'].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', renderMaterials);
      el.addEventListener('change', renderMaterials);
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
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    state.draftTeams = deepClone(state.repoTeams);
    state.editingTeamId = null;
    updateNavCounts();
    renderTeamBuilder();
    showToast('Reset team drafts to repository baseline');
  });

  document.getElementById('btn-export-teams').addEventListener('click', exportTeamsSourceJson);
}

async function init() {
  initTheme();
  bindEvents();

  const initialHash = location.hash.replace('#', '');
  if (VALID_VIEWS.includes(initialHash)) {
    switchView(initialHash, false);
  }

  try {
    const [characters, weapons, artifacts, teams, manifest, recipes, materials] = await Promise.all([
      fetch('./data/characters.json', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`characters.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('./data/weapons.json', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`weapons.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('./data/artifacts.json', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`artifacts.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('./data/teams.json', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`teams.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('./data/manifest.json', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`manifest.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('./data/recipes.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
      fetch('./data/materials.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
    ]);

    state.characters = characters;
    state.weapons = weapons;
    state.artifacts = artifacts;
    state.recipes = Array.isArray(recipes) ? recipes : [];
    state.materials = Array.isArray(materials) ? materials : [];
    state.repoTeams = teams;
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

    const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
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

    const builtDate = new Date(manifest.built_at).toLocaleString();
    const unlockedRecipes = manifest.counts?.unlocked_recipes ?? state.recipes.filter((r) => r.unlocked).length;
    document.getElementById('manifest-summary').textContent =
      `${manifest.counts.characters} Characters · ${manifest.counts.weapons} Weapons · ` +
      `${manifest.counts.artifacts} Artifacts · ${unlockedRecipes}/${state.recipes.length} Recipes · Built ${builtDate}`;

    const footerMeta = document.getElementById('footer-meta');
    if (footerMeta) {
      footerMeta.textContent = `Schema v${manifest.schema_version || '1.0.0'} · ${manifest.good_format || 'GOOD'} v${manifest.good_version || 3} · ${manifest.good_source || 'GenshinScanner'}`;
    }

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
  } catch (err) {
    const banner = document.getElementById('load-error');
    banner.textContent = `Failed to load compiled data: ${err.message}. Run 'python scripts/build_db.py' and serve docs/ over HTTP.`;
    banner.classList.remove('hidden');
  }
}

init();

const DRAFT_STORAGE_KEY = 'genshin_roster_teams_draft_v1';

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
  repoTeams: [],
  draftTeams: [],
  manifest: null,
  charsByKey: new Map(),
  weaponsById: new Map(),
  artifactsById: new Map(),
  artifactSets: [],
  activeView: 'roster',
  editingTeamId: null,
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

function makeAvatar(iconUrl, name) {
  const initials = escapeHtml(
    String(name || '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
  );
  if (!iconUrl) {
    return `<div class="avatar-wrap"><span class="avatar-fallback">${initials}</span></div>`;
  }
  return `
    <div class="avatar-wrap">
      <img src="${escapeHtml(iconUrl)}" alt="${escapeHtml(name)}" loading="lazy"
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

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function hasDraftEdits() {
  return localStorage.getItem(DRAFT_STORAGE_KEY) !== null;
}

function saveDraftTeams() {
  localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state.draftTeams));
  updateDraftBadge();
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
function renderRoster() {
  const search = document.getElementById('roster-search').value.trim().toLowerCase();
  const el = document.getElementById('roster-element').value;
  const wpnType = document.getElementById('roster-weapon').value;
  const role = document.getElementById('roster-role').value;
  const status = document.getElementById('roster-status').value;

  const filtered = state.characters.filter((c) => {
    if (el && c.element !== el) return false;
    if (wpnType && c.weapon_type !== wpnType) return false;
    if (role && c.team_meta.primary_role !== role) return false;
    if (status && c.build_status !== status) return false;
    if (search) {
      const hay = [
        c.name,
        c.key,
        c.element,
        c.team_meta.primary_role,
        ...(c.team_meta.archetypes || []),
        c.team_meta.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  document.getElementById('roster-count').textContent = `Showing ${filtered.length} of ${state.characters.length} characters`;
  const grid = document.getElementById('roster-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No characters match the active filters.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((c) => {
      const wpn = c.equipped_weapon_id ? state.weaponsById.get(c.equipped_weapon_id) : null;
      const equippedArts = state.artifacts.filter((a) => a.equipped_char_key === c.key);
      const artCv = equippedArts.reduce((sum, a) => sum + Number(a.substat_cv || 0), 0);

      return `
        <article class="card card-rarity-${c.rarity}">
          <div class="card-head">
            ${makeAvatar(c.icon_url, c.name)}
            <div class="card-title-block">
              <h3 class="card-title">${escapeHtml(c.name)}</h3>
              <div class="card-subtitle">
                <span class="pill el-${escapeHtml(c.element)}">${escapeHtml(c.element)}</span>
                <span>${c.rarity}★ ${escapeHtml(c.weapon_type)}</span>
                <span>Lv.${c.level} · C${c.constellation}</span>
              </div>
            </div>
          </div>

          <div class="pill-row">
            <span class="pill pill-accent">${escapeHtml(formatRole(c.team_meta.primary_role))}</span>
            <span class="pill pill-muted">${escapeHtml(c.build_status.replace('_', ' '))}</span>
            <span class="pill pill-muted">Talents ${c.talents.auto}/${c.talents.skill}/${c.talents.burst}</span>
          </div>

          <div class="meta-kv">
            <div>
              <span class="label">Scaling</span>
              ${escapeHtml((c.team_meta.scaling_stats || []).join(' · ') || '—')}
            </div>
            <div>
              <span class="label">Equipped Gear</span>
              ${wpn ? `${escapeHtml(wpn.name)} R${wpn.refinement}` : 'No Weapon'}
            </div>
            <div>
              <span class="label">Artifacts</span>
              ${equippedArts.length}/5 equipped (${artCv.toFixed(1)} Sub CV)
            </div>
            <div>
              <span class="label">ER Target</span>
              ${c.team_meta.default_er_target ? `${c.team_meta.default_er_target}%` : '—'}
            </div>
          </div>

          <div class="pill-row">
            ${(c.team_meta.archetypes || [])
              .map((arch) => `<span class="pill pill-muted">${escapeHtml(arch)}</span>`)
              .join('')}
          </div>

          ${c.team_meta.notes ? `<p class="notes-text">${escapeHtml(c.team_meta.notes)}</p>` : ''}
        </article>
      `;
    })
    .join('');
}

/* ---------------- WEAPONS VIEW ---------------- */
function renderWeapons() {
  const search = document.getElementById('weapons-search').value.trim().toLowerCase();
  const type = document.getElementById('weapons-type').value;
  const rarity = document.getElementById('weapons-rarity').value;
  const equipped = document.getElementById('weapons-equipped').value;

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
          <div class="card-head">
            ${makeAvatar(w.icon_url, w.name)}
            <div class="card-title-block">
              <h3 class="card-title">${escapeHtml(w.name)}</h3>
              <div class="card-subtitle">
                <span>${w.rarity}★ ${escapeHtml(w.weapon_type)}</span>
                <span>Lv.${w.level} · R${w.refinement}</span>
              </div>
            </div>
          </div>

          <div class="pill-row">
            ${w.substat_key ? `<span class="pill pill-accent">${escapeHtml(formatStatKey(w.substat_key))}</span>` : ''}
            ${
              owner
                ? `<span class="pill el-${escapeHtml(owner.element)}">Equipped: ${escapeHtml(owner.name)}</span>`
                : `<span class="pill pill-muted">Unequipped</span>`
            }
            ${w.locked ? `<span class="pill pill-muted">Locked</span>` : ''}
          </div>

          <div class="pill-row">
            ${(w.passive_tags || [])
              .map((tag) => `<span class="pill pill-muted">${escapeHtml(tag)}</span>`)
              .join('')}
          </div>
          <p class="notes-text">ID: <code>${escapeHtml(w.id)}</code></p>
        </article>
      `;
    })
    .join('');
}

/* ---------------- ARTIFACTS VIEW ---------------- */
function populateArtifactFilterOptions() {
  const setSelect = document.getElementById('artifacts-set');
  const mainSelect = document.getElementById('artifacts-main');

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
}

function renderArtifacts() {
  const search = document.getElementById('artifacts-search').value.trim().toLowerCase();
  const setKey = document.getElementById('artifacts-set').value;
  const slotKey = document.getElementById('artifacts-slot').value;
  const mainKey = document.getElementById('artifacts-main').value;
  const minCv = Number(document.getElementById('artifacts-min-cv').value || 0);
  const astralOnly = document.getElementById('artifacts-astral').checked;
  const elixirOnly = document.getElementById('artifacts-elixir').checked;
  const unequippedOnly = document.getElementById('artifacts-unequipped').checked;

  const filtered = state.artifacts.filter((a) => {
    if (setKey && a.set_key !== setKey) return false;
    if (slotKey && a.slot_key !== slotKey) return false;
    if (mainKey && a.main_stat_key !== mainKey) return false;
    if (a.substat_cv < minCv) return false;
    if (astralOnly && !a.astral_mark) return false;
    if (elixirOnly && !a.elixir_crafted) return false;
    if (unequippedOnly && a.equipped_char_key) return false;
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

  document.getElementById('artifacts-count').textContent = `Showing ${filtered.length} of ${state.artifacts.length} artifacts`;
  const grid = document.getElementById('artifacts-grid');
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No artifacts match the active filters.</div>`;
    return;
  }

  grid.innerHTML = filtered
    .map((a) => {
      const owner = a.equipped_char_key ? state.charsByKey.get(a.equipped_char_key) : null;
      return `
        <article class="card card-rarity-${a.rarity}">
          <div class="cv-header">
            <div>
              <h3 class="card-title">${escapeHtml(a.set_name)}</h3>
              <div class="card-subtitle">
                <span style="text-transform:capitalize">${escapeHtml(a.slot_key)}</span>
                <span>+${a.level}</span>
                <span>${a.rarity}★</span>
              </div>
            </div>
            <div class="pill-row">
              <span class="pill ${getCvTierClass(a.substat_cv)}">Sub CV ${a.substat_cv.toFixed(1)}</span>
              ${
                a.total_cv !== a.substat_cv
                  ? `<span class="pill pill-gold">Total ${a.total_cv.toFixed(1)}</span>`
                  : ''
              }
            </div>
          </div>

          <div class="pill-row">
            <span class="pill pill-accent">Main: ${escapeHtml(formatStatKey(a.main_stat_key))}</span>
            ${
              owner
                ? `<span class="pill el-${escapeHtml(owner.element)}">${escapeHtml(owner.name)}</span>`
                : `<span class="pill pill-muted">Unequipped</span>`
            }
            ${a.astral_mark ? `<span class="pill pill-gold">★ Astral</span>` : ''}
            ${a.elixir_crafted ? `<span class="pill pill-purple">Elixir</span>` : ''}
          </div>

          <ul class="substats-list">
            ${a.substats
              .map(
                (s) => `
                <li class="${s.unactivated ? 'is-unactivated' : ''}">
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
                    ? `<span class="pill pill-gold">Abyss Pair: ${escapeHtml(team.abyss_pair_id)}</span>`
                    : `<span class="pill pill-muted">No Abyss Pair</span>`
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
        team.abyss_pair_id ? 'Clear Abyss Pair' : 'Pair: abyss_floor_12'
      }</button>
              <button class="btn btn-sm btn-primary js-edit-team" data-team-id="${escapeHtml(
                team.id
              )}" type="button">Edit Team</button>
              <button class="btn btn-sm btn-danger js-delete-team" data-team-id="${escapeHtml(
                team.id
              )}" type="button">Delete</button>
            </div>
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

                return `
                  <div class="slot-card">
                    <div class="slot-head">
                      ${makeAvatar(ch?.icon_url || null, ch?.name || slot.char_key)}
                      <div class="card-title-block">
                        <strong>${escapeHtml(ch?.name || slot.char_key)}</strong>
                        <div class="card-subtitle">
                          <span class="pill el-${escapeHtml(ch?.element || 'Adaptive')}">${escapeHtml(
                  ch?.element || '?'
                )}</span>
                          <span>${escapeHtml(formatRole(slot.role))}</span>
                        </div>
                      </div>
                    </div>

                    <div class="pill-row">
                      <span class="pill pill-muted">Est. ER ${estEr.toFixed(1)}%</span>
                      ${
                        slot.target_er != null
                          ? `<span class="pill ${
                              estEr < Number(slot.target_er) ? 'pill-warn' : 'pill-success'
                            }">Target ${slot.target_er}%</span>`
                          : ''
                      }
                    </div>

                    <div class="notes-text">
                      <strong>Weapon:</strong> ${
                        wpn ? `${escapeHtml(wpn.name)} (R${wpn.refinement} Lv.${wpn.level})` : 'None'
                      }
                    </div>
                    <div class="notes-text">
                      <strong>Set Goal:</strong> ${
                        (slot.artifact_set_goal || []).join(', ') || 'Flexible'
                      } · <strong>${arts.length}/5</strong> (${totalSubCv.toFixed(1)} CV)
                    </div>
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
    });
  });
}

function renderTeamBuilder() {
  updateDraftBadge();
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
}

/* ---------------- NAVIGATION & BOOT ---------------- */
function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === viewName);
  });
  ['roster', 'weapons', 'artifacts', 'teams'].forEach((v) => {
    document.getElementById(`view-${v}`).classList.toggle('hidden', v !== viewName);
  });
}

function bindEvents() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  ['roster-search', 'roster-element', 'roster-weapon', 'roster-role', 'roster-status'].forEach(
    (id) => {
      document.getElementById(id).addEventListener('input', renderRoster);
      document.getElementById(id).addEventListener('change', renderRoster);
    }
  );

  ['weapons-search', 'weapons-type', 'weapons-rarity', 'weapons-equipped'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderWeapons);
    document.getElementById(id).addEventListener('change', renderWeapons);
  });

  [
    'artifacts-search',
    'artifacts-set',
    'artifacts-slot',
    'artifacts-main',
    'artifacts-min-cv',
    'artifacts-astral',
    'artifacts-elixir',
    'artifacts-unequipped',
  ].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderArtifacts);
    document.getElementById(id).addEventListener('change', renderArtifacts);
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
  });

  document.getElementById('btn-reset-teams').addEventListener('click', () => {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    state.draftTeams = deepClone(state.repoTeams);
    state.editingTeamId = null;
    renderTeamBuilder();
  });

  document.getElementById('btn-export-teams').addEventListener('click', exportTeamsSourceJson);
}

async function init() {
  bindEvents();

  try {
    const [characters, weapons, artifacts, teams, manifest] = await Promise.all([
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
    ]);

    state.characters = characters;
    state.weapons = weapons;
    state.artifacts = artifacts;
    state.repoTeams = teams;
    state.manifest = manifest;

    state.charsByKey = new Map(characters.map((c) => [c.key, c]));
    state.weaponsById = new Map(weapons.map((w) => [w.id, w]));
    state.artifactsById = new Map(artifacts.map((a) => [a.id, a]));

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
    document.getElementById('manifest-summary').textContent =
      `${manifest.counts.characters} Characters · ${manifest.counts.weapons} Weapons · ` +
      `${manifest.counts.artifacts} Artifacts · ${manifest.counts.teams} Teams · Built ${builtDate}`;

    populateArtifactFilterOptions();
    renderRoster();
    renderWeapons();
    renderArtifacts();
    renderTeamBuilder();
  } catch (err) {
    const banner = document.getElementById('load-error');
    banner.textContent = `Failed to load compiled data: ${err.message}. Run 'python scripts/build_db.py' and serve docs/ over HTTP.`;
    banner.classList.remove('hidden');
  }
}

init();

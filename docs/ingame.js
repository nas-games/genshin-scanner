/* In-Game Archive — Interactive Character, Weapon, Artifact, Dev Items & Materials Viewer */
(() => {
  'use strict';

  const STAT_LABELS = {
    hp: 'HP', hp_: 'HP%', atk: 'ATK', atk_: 'ATK%', def: 'DEF', def_: 'DEF%',
    eleMas: 'Elemental Mastery', enerRech_: 'Energy Recharge', heal_: 'Healing Bonus',
    critRate_: 'CRIT Rate', critDMG_: 'CRIT DMG',
    anemo_dmg_: 'Anemo DMG Bonus', cryo_dmg_: 'Cryo DMG Bonus', dendro_dmg_: 'Dendro DMG Bonus',
    electro_dmg_: 'Electro DMG Bonus', geo_dmg_: 'Geo DMG Bonus', hydro_dmg_: 'Hydro DMG Bonus',
    physical_dmg_: 'Physical DMG Bonus', pyro_dmg_: 'Pyro DMG Bonus',
  };

  const PCT_STATS = new Set([
    'hp_', 'atk_', 'def_', 'enerRech_', 'heal_', 'critRate_', 'critDMG_',
    'anemo_dmg_', 'cryo_dmg_', 'dendro_dmg_', 'electro_dmg_', 'geo_dmg_',
    'hydro_dmg_', 'physical_dmg_', 'pyro_dmg_',
  ]);

  const MAIN_STAT_BASE = {
    5: { hp: 717, atk: 47, hp_: 7.0, atk_: 7.0, def_: 8.7, eleMas: 28.0, enerRech_: 7.8, heal_: 5.4, critRate_: 4.7, critDMG_: 9.3, anemo_dmg_: 7.0, cryo_dmg_: 7.0, dendro_dmg_: 7.0, electro_dmg_: 7.0, geo_dmg_: 7.0, hydro_dmg_: 7.0, pyro_dmg_: 7.0, physical_dmg_: 8.7 },
    4: { hp: 645, atk: 42, hp_: 6.3, atk_: 6.3, def_: 7.9, eleMas: 25.2, enerRech_: 7.0, heal_: 4.8, critRate_: 4.2, critDMG_: 8.4, anemo_dmg_: 6.3, cryo_dmg_: 6.3, dendro_dmg_: 6.3, electro_dmg_: 6.3, geo_dmg_: 6.3, hydro_dmg_: 6.3, pyro_dmg_: 6.3, physical_dmg_: 7.9 },
    3: { hp: 573, atk: 37, hp_: 5.6, atk_: 5.6, def_: 7.0, eleMas: 22.4, enerRech_: 6.2, heal_: 4.3, critRate_: 3.7, critDMG_: 7.5, anemo_dmg_: 5.6, cryo_dmg_: 5.6, dendro_dmg_: 5.6, electro_dmg_: 5.6, geo_dmg_: 5.6, hydro_dmg_: 5.6, pyro_dmg_: 5.6, physical_dmg_: 7.0 },
  };

  const MAIN_STAT_MAX = {
    5: { hp: 4780, atk: 311, hp_: 46.6, atk_: 46.6, def_: 58.3, eleMas: 186.5, enerRech_: 51.8, heal_: 35.9, critRate_: 31.1, critDMG_: 62.2, anemo_dmg_: 46.6, cryo_dmg_: 46.6, dendro_dmg_: 46.6, electro_dmg_: 46.6, geo_dmg_: 46.6, hydro_dmg_: 46.6, pyro_dmg_: 46.6, physical_dmg_: 58.3 },
    4: { hp: 3571, atk: 232, hp_: 34.8, atk_: 34.8, def_: 43.5, eleMas: 139.3, enerRech_: 38.7, heal_: 26.8, critRate_: 23.2, critDMG_: 46.4, anemo_dmg_: 34.8, cryo_dmg_: 34.8, dendro_dmg_: 34.8, electro_dmg_: 34.8, geo_dmg_: 34.8, hydro_dmg_: 34.8, pyro_dmg_: 34.8, physical_dmg_: 43.5 },
    3: { hp: 2366, atk: 154, hp_: 23.1, atk_: 23.1, def_: 28.9, eleMas: 92.4, enerRech_: 25.7, heal_: 17.8, critRate_: 15.4, critDMG_: 30.8, anemo_dmg_: 23.1, cryo_dmg_: 23.1, dendro_dmg_: 23.1, electro_dmg_: 23.1, geo_dmg_: 23.1, hydro_dmg_: 23.1, pyro_dmg_: 23.1, physical_dmg_: 28.9 },
  };

  const WEAPON_SUBSTAT_KEY_MAP = {
    'ATK': 'atk_',
    'HP': 'hp_',
    'DEF': 'def_',
    'CRIT Rate': 'critRate_',
    'CRIT DMG': 'critDMG_',
    'Elemental Mastery': 'eleMas',
    'Energy Recharge': 'enerRech_',
    'Physical DMG Bonus': 'physical_dmg_',
  };

  const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];
  const SLOT_LABELS = { flower: 'Flower of Life', plume: 'Plume of Death', sands: 'Sands of Eon', goblet: 'Goblet of Eonothem', circlet: 'Circlet of Logos' };
  const ASC_MAX_LV = [20, 40, 50, 60, 70, 80, 90];
  const CHAR_TABS = ['attributes', 'weapons', 'artifacts', 'constellation', 'talents', 'profile'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const TODAY_NAME = DAYS[new Date().getDay()];

  const DEV_ITEM_CATEGORIES = new Set(['EXP_FRUIT', 'WEAPON_EXP_STONE', 'AVATAR_MATERIAL']);
  const ALL_SCREENS = ['characters', 'weapons', 'artifacts', 'devitems', 'materials', 'recipes', 'teams', 'wishes'];
  const WISH_STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2 14.7 9.3 21.8 12l-7.1 2.7L12 21.8l-2.7-7.1L2.2 12l7.1-2.7L12 2.2Z" fill="#ffe48f"/></svg>';

  const ELEMENT_ICON_PATH = (elem) => `./assets/elements/${String(elem || '').toLowerCase()}.svg`;
  const elemIconHtml = (elem, cls = 'elem-icon-xs') => (elem && ['Pyro', 'Hydro', 'Anemo', 'Electro', 'Dendro', 'Cryo', 'Geo'].includes(elem))
    ? `<img class="${cls}" src="${ELEMENT_ICON_PATH(elem)}" alt="${esc(elem)}" />`
    : '';
  const INVENTORY_BAG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6a2 2 0 0 1 2 2v1h2a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a2 2 0 0 1 2-2h2V5a2 2 0 0 1 2-2Zm0 3h6V5H9v1Zm-4 4v2h14v-2H5Zm5 5v2h4v-2h-4Z" fill="#f4e6c1"/></svg>';

  // Global state
  let accountsMeta = null;
  let constantsData = null;
  let constellationsData = {};
  let talentsData = {};
  let weaponsMeta = {};
  const dataCache = new Map(); // slug -> { characters, weapons, artifacts, materials, manifest }
  const state = {
    account: null,
    screen: 'characters', // characters | weapons | artifacts | devitems | materials
    charKey: null,
    charTab: 'attributes',
    charSearch: '',
    charElemFilter: 'All',
    charRarityFilter: 'All',
    charConstFilter: 'All',
    artSlotFocus: null,
    invSearch: '',
    invFilter: 'All',
    invSubFilter: 'All',
    invRarityFilter: 'All',
    invSort: 'default',
    invOwnedOnly: true,
    invSelectedId: null,
    recipeUnlockedOnly: false,
    recipeMasteredOnly: false,
    recipeSpecialtyOnly: false,
    recipePlannerOpen: false,
    recipePlannerExpanded: false,
    rvCharKey: '',
    theaterOpen: false,
    theaterElements: ['Pyro', 'Hydro', 'Electro'],
    pityPlannerOpen: false,
    pityPlannerBanner: 'character',
    pityCustomPulls: null,
    teamsModeFilter: 'All',
    teamsSearch: '',
    teamsHighlightId: null,
    wishBannerFilter: 'All',
    wishRarityFilter: 'All',
    wishSearch: '',
    cmpMode: 'characters',
    cmpAcctA: null,
    cmpAcctB: null,
    cmpItemA: null,
    cmpItemB: null,
  };

  // Helpers
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stars = (n) => '★'.repeat(Math.max(0, Math.min(5, Number(n) || 0)));
  const maxLvForAsc = (asc) => ASC_MAX_LV[Math.max(0, Math.min(6, Number(asc) || 0))];
  const fmtStat = (k, v) => `${Number(v).toFixed(PCT_STATS.has(k) ? 1 : 0)}${PCT_STATS.has(k) ? '%' : ''}`;
  const cleanMarkup = (s) => String(s || '')
    .replace(/\{LINK#[^}]*\}|\{\/LINK\}/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
  const getArtifactMainVal = (art) => {
    const baseTable = MAIN_STAT_BASE[art.rarity] || MAIN_STAT_BASE[5];
    const maxTable = MAIN_STAT_MAX[art.rarity] || MAIN_STAT_MAX[5];
    const baseV = baseTable[art.main_stat_key] || 0;
    const maxV = maxTable[art.main_stat_key] || 0;
    const maxLv = art.rarity === 5 ? 20 : art.rarity === 4 ? 16 : 12;
    const ratio = Math.max(0, Math.min(1, (Number(art.level) || 0) / maxLv));
    return baseV + (maxV - baseV) * ratio;
  };
  const fmtMainVal = (art) => fmtStat(art.main_stat_key, getArtifactMainVal(art));
  const getWeaponExactStats = (wpn) => {
    if (!wpn) return null;
    const meta = weaponsMeta[wpn.key] || null;
    if (!meta || !meta.statsByLv) return null;
    const exact = meta.statsByLv[`${wpn.level}:${wpn.ascension}`] || null;
    if (!exact) return null;
    const subKey = WEAPON_SUBSTAT_KEY_MAP[meta.substatText] || wpn.substat_key || null;
    const subNum = exact.subVal != null ? parseFloat(String(exact.subVal).replace(/[^0-9.-]/g, '')) : NaN;
    return {
      baseAtk: Number(exact.baseAtk) || 0,
      subKey,
      subLabel: meta.substatText || STAT_LABELS[subKey] || subKey || '—',
      subText: exact.subVal || '—',
      subNum: Number.isFinite(subNum) ? subNum : 0,
    };
  };
  const syncUrl = () => {
    const url = new URL(location.href);
    if (state.account) url.searchParams.set('account', state.account);
    url.searchParams.set('screen', state.screen);
    if (state.screen === 'characters') {
      if (state.charKey) url.searchParams.set('char', state.charKey);
      else url.searchParams.delete('char');
      if (state.charTab && state.charTab !== 'attributes') url.searchParams.set('tab', state.charTab);
      else url.searchParams.delete('tab');
      url.searchParams.delete('item');
    } else {
      url.searchParams.delete('char');
      url.searchParams.delete('tab');
      if ((state.screen === 'weapons' || state.screen === 'artifacts' || state.screen === 'recipes') && state.invSelectedId) {
        url.searchParams.set('item', state.invSelectedId);
      } else {
        url.searchParams.delete('item');
      }
    }
    history.replaceState(null, '', url);
    if (state.account) {
      const autoHref = `./auto-teams.html?account=${encodeURIComponent(state.account)}`;
      ['btn-team-auto-builder', 'nav-bottom-auto-builder'].forEach((id) => {
        const el = $(id);
        if (el) el.setAttribute('href', autoHref);
      });
    }
  };
  const matchMaterialFilter = (m, filterKey, isDev) => {
    if (filterKey === 'All') return true;
    const tt = m.type_text || '';
    if (isDev) {
      if (filterKey === 'Talent') return tt === 'Character Talent Material';
      if (filterKey === 'Weapon Ascension') return tt === 'Weapon Ascension Material';
      if (filterKey === 'char_asc') return tt === 'Character Ascension Material' || tt === 'Character Level-Up Material';
      if (filterKey === 'Enhancement') return tt === 'Character and Weapon Enhancement Material' || tt === 'Refinement Material';
      if (filterKey === 'EXP') return m.category === 'EXP_FRUIT' || m.category === 'WEAPON_EXP_STONE';
      return tt.includes(filterKey) || m.category === filterKey;
    }
    if (filterKey === 'Local Specialty') return tt.includes('Local Specialty');
    if (filterKey === 'Cooking') return tt.includes('Cooking');
    if (filterKey === 'Forging Ore') return tt.includes('Forging Ore');
    if (filterKey === 'WOOD') return m.category === 'WOOD';
    if (filterKey === 'fish_bait') return m.category === 'FISH_BAIT' || m.category === 'FISH_ROD' || tt.includes('Fish');
    return tt.includes(filterKey) || m.category === filterKey;
  };

  async function loadAccountData(slug) {
    if (dataCache.has(slug)) return dataCache.get(slug);
    const base = `./data/${encodeURIComponent(slug)}`;
    const [characters, weapons, artifacts, materialsRaw, recipesRaw, teamsRaw, pityRaw, manifest] = await Promise.all([
      fetch(`${base}/characters.json`).then((r) => r.json()),
      fetch(`${base}/weapons.json`).then((r) => r.json()),
      fetch(`${base}/artifacts.json`).then((r) => r.json()),
      fetch(`${base}/materials.json`).then((r) => r.json()),
      fetch(`${base}/recipes.json`).then((r) => r.ok ? r.json() : []).catch(() => []),
      fetch(`${base}/teams.json`).then((r) => r.ok ? r.json() : []).catch(() => []),
      fetch(`${base}/pity.json`).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(`${base}/manifest.json`).then((r) => r.json()),
    ]);
    const materials = Array.isArray(materialsRaw) ? materialsRaw : (materialsRaw.materials || []);
    const recipes = Array.isArray(recipesRaw) ? recipesRaw : (recipesRaw.recipes || []);
    const teams = Array.isArray(teamsRaw) ? teamsRaw : (teamsRaw.teams || []);
    const pity = pityRaw && typeof pityRaw === 'object' ? pityRaw : { banners: {}, resources: {}, history: [], summary: {} };
    const charactersByKey = new Map(characters.map((c) => [c.key, c]));
    const weaponsById = new Map(weapons.map((w) => [w.id, w]));
    const artifactsById = new Map(artifacts.map((a) => [a.id, a]));
    const materialsByName = new Map(materials.map((m) => [String(m.name || '').toLowerCase(), m]));
    const materialsByKey = new Map(materials.map((m) => [m.key, m]));
    const payload = { characters, charactersByKey, weapons, weaponsById, artifacts, artifactsById, materials, materialsByName, materialsByKey, recipes, teams, pity, manifest };
    dataCache.set(slug, payload);
    return payload;
  }

  function currentData() { return dataCache.get(state.account); }

  function computeCharGearStats(data, char) {
    const wpn = data.weapons.find((w) => w.id === char.equipped_weapon_id) || data.weapons.find((w) => w.equipped_char_key === char.key) || null;
    const arts = data.artifacts.filter((a) => a.equipped_char_key === char.key);
    const totals = { critRate_: 5, critDMG_: 50, enerRech_: 100, eleMas: 0, atk_: 0, hp_: 0, def_: 0, atk: 0, hp: 0, def: 0, physical_dmg_: 0, wpnBaseAtk: 0 };
    const sets = {};
    let totalCv = 0;
    for (const a of arts) {
      totalCv += a.total_cv || 0;
      sets[a.set_key] = (sets[a.set_key] || { name: a.set_name, count: 0 });
      sets[a.set_key].count++;
      const mainVal = getArtifactMainVal(a);
      if (totals[a.main_stat_key] !== undefined && mainVal > 0) {
        totals[a.main_stat_key] += mainVal;
      }
      for (const s of (a.substats || [])) {
        if (s.unactivated) continue;
        if (totals[s.key] !== undefined) totals[s.key] += s.value;
      }
    }
    const wpnStats = getWeaponExactStats(wpn);
    if (wpnStats) {
      totals.wpnBaseAtk = wpnStats.baseAtk;
      if (wpnStats.subKey && totals[wpnStats.subKey] !== undefined) {
        totals[wpnStats.subKey] += wpnStats.subNum;
      }
    } else {
      const wpnErMax = (constantsData && constantsData.WEAPON_ER_MAX && wpn) ? (constantsData.WEAPON_ER_MAX[wpn.key] || 0) : 0;
      if (wpnErMax > 0) totals.enerRech_ += wpnErMax * ((wpn.level || 1) / 90);
    }
    // 2pc ER sets
    const er2pc = new Set((constantsData && constantsData.ER_2PC_SETS) || []);
    for (const [k, info] of Object.entries(sets)) {
      if (info.count >= 2 && er2pc.has(k)) totals.enerRech_ += 20;
    }
    return { wpn, wpnStats, arts, sets, totals, totalCv: Number(totalCv.toFixed(1)) };
  }

  function getFilteredChars() {
    const data = currentData();
    if (!data) return [];
    const q = state.charSearch.trim().toLowerCase();
    return [...data.characters]
      .filter((c) => state.charElemFilter === 'All' || c.element === state.charElemFilter)
      .filter((c) => state.charRarityFilter === 'All' || Number(c.rarity) === Number(state.charRarityFilter))
      .filter((c) => state.charConstFilter === 'All' || Number(c.constellation) === Number(state.charConstFilter))
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.element.toLowerCase().includes(q) || c.weapon_type.toLowerCase().includes(q))
      .sort((a, b) => (b.level - a.level) || (b.rarity - a.rarity) || a.name.localeCompare(b.name));
  }

  function getTalentBonus(char, slot) {
    if (!char || !['auto', 'skill', 'burst'].includes(slot)) return 0;
    const cList = constellationsData[char.key] || [];
    const tList = (talentsData[char.key] || []).filter((t) => ['auto', 'skill', 'burst'].includes(t.kind) && t.name);
    const unlocked = Number(char.constellation) || 0;
    for (const c of cList) {
      if ((c.index !== 3 && c.index !== 5) || c.index > unlocked) continue;
      const cleaned = cleanMarkup(c.effect);
      const clauseMatch = cleaned.match(/(?:Increases?|Boosts?)\s+the\s+Level\s+of\s+([^.]+)/i);
      const searchText = clauseMatch ? clauseMatch[1] : cleaned;
      let boostedKind = null;
      for (const t of tList) {
        if (searchText.toLowerCase().includes(t.name.toLowerCase())) {
          boostedKind = t.kind;
          break;
        }
      }
      if (!boostedKind) {
        if (/normal attack/i.test(searchText)) boostedKind = 'auto';
        else if (/elemental skill/i.test(searchText)) boostedKind = 'skill';
        else if (/elemental burst/i.test(searchText)) boostedKind = 'burst';
      }
      if (boostedKind === slot) return 3;
    }
    return 0;
  }

  // ==================== HEADER & NAVIGATION ====================
  function renderAccountSelect() {
    const sel = $('account-select');
    sel.innerHTML = accountsMeta.accounts
      .map((a) => `<option value="${esc(a.slug)}"${a.slug === state.account ? ' selected' : ''}>${esc(a.label)} (${esc(a.slug)})</option>`)
      .join('');
    ['cmp-acct-a', 'cmp-acct-b'].forEach((id) => {
      const el = $(id);
      if (el) el.innerHTML = accountsMeta.accounts.map((a) => `<option value="${esc(a.slug)}">${esc(a.label)} (${esc(a.slug)})</option>`).join('');
    });
  }

  function setScreen(screen, selectedId = null) {
    state.screen = screen;
    state.invFilter = 'All';
    state.invSubFilter = 'All';
    state.invRarityFilter = 'All';
    state.invSearch = '';
    state.invSort = 'default';
    if (selectedId && screen === 'recipes') {
      state.recipeUnlockedOnly = false;
      state.recipeMasteredOnly = false;
      state.recipeSpecialtyOnly = false;
    }
    state.invSelectedId = screen === 'teams' ? null : selectedId;
    if (selectedId && (screen === 'artifacts' || screen === 'weapons' || screen === 'recipes' || screen === 'materials' || screen === 'devitems')) {
      state.invSpotlightId = selectedId;
      state.invScrollPending = true;
    } else {
      state.invSpotlightId = null;
      state.invScrollPending = false;
    }
    if (screen === 'teams' && selectedId) state.teamsHighlightId = selectedId;
    if ($('inv-search')) $('inv-search').value = '';

    const isChars = screen === 'characters';
    const isTeams = screen === 'teams';
    const isWishes = screen === 'wishes';
    document.body.dataset.screen = isChars ? 'characters' : 'inventory';
    $('screen-characters').hidden = !isChars;
    $('screen-inventory').hidden = isChars || isTeams || isWishes;
    if ($('screen-teams')) $('screen-teams').hidden = !isTeams;
    if ($('screen-wishes')) $('screen-wishes').hidden = !isWishes;
    $('hud-center-chars').hidden = !isChars;
    $('hud-center-inv').hidden = isChars;

    document.querySelectorAll('.inv-tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.screen === screen));
    syncUrl();
    render();
  }

  function selectCharacter(key, tab = null) {
    state.charKey = key;
    state.artSlotFocus = null;
    if (tab) state.charTab = tab;
    if (state.screen !== 'characters') {
      state.screen = 'characters';
      document.body.dataset.screen = 'characters';
      $('screen-characters').hidden = false;
      $('screen-inventory').hidden = true;
      if ($('screen-teams')) $('screen-teams').hidden = true;
      if ($('screen-wishes')) $('screen-wishes').hidden = true;
      $('hud-center-chars').hidden = false;
      $('hud-center-inv').hidden = true;
    }
    syncUrl();
    render();
  }

  // ==================== CHARACTERS SCREEN ====================
  function renderCharactersScreen() {
    const data = currentData();
    // Always render filter chip rows so user can clear filters even when 0 characters match
    const elems = ['All', 'Pyro', 'Hydro', 'Anemo', 'Electro', 'Dendro', 'Cryo', 'Geo'];
    const chipBox = $('char-elem-chips');
    chipBox.innerHTML = elems.map((e) => `<button class="elem-chip${state.charElemFilter === e ? ' is-active' : ''}" data-elem="${e}" type="button" title="${e}">${e === 'All' ? 'All' : elemIconHtml(e, 'elem-chip-icon')}</button>`).join('');
    chipBox.querySelectorAll('.elem-chip').forEach((b) => b.addEventListener('click', () => { state.charElemFilter = b.dataset.elem; renderCharactersScreen(); }));

    const rarities = ['All', '5', '4'];
    const rarityBox = $('char-rarity-chips');
    rarityBox.innerHTML = rarities.map((rv) => `<button class="elem-chip${state.charRarityFilter === rv ? ' is-active' : ''}" data-rarity="${rv}" type="button" title="${rv === 'All' ? 'All rarities' : `${rv}-star characters`}">${rv === 'All' ? 'All ★' : `${rv}★`}</button>`).join('');
    rarityBox.querySelectorAll('.elem-chip').forEach((b) => b.addEventListener('click', () => { state.charRarityFilter = b.dataset.rarity; renderCharactersScreen(); }));

    const consts = ['All', '0', '1', '2', '3', '4', '5', '6'];
    const constBox = $('char-const-chips');
    constBox.innerHTML = consts.map((cv) => `<button class="elem-chip${state.charConstFilter === cv ? ' is-active' : ''}" data-const="${cv}" type="button" title="${cv === 'All' ? 'All constellations' : `Constellation C${cv}`}">${cv === 'All' ? 'All C' : `C${cv}`}</button>`).join('');
    constBox.querySelectorAll('.elem-chip').forEach((b) => b.addEventListener('click', () => { state.charConstFilter = b.dataset.const; renderCharactersScreen(); }));

    const list = getFilteredChars();
    const showcase = $('char-showcase');
    if (!list.length) {
      $('avatar-strip').innerHTML = '';
      $('hud-crest').innerHTML = '';
      $('hud-breadcrumb').textContent = 'No Matching Characters';
      $('hud-sub').textContent = `${state.charElemFilter} · ${state.charRarityFilter === 'All' ? 'All ★' : `${state.charRarityFilter}★`} · ${state.charConstFilter === 'All' ? 'All C' : `C${state.charConstFilter}`}`;
      if (showcase) showcase.classList.add('is-empty');
      $('showcase-img').removeAttribute('src');
      $('showcase-img').alt = '';
      $('showcase-reflect-img').removeAttribute('src');
      $('showcase-stars').textContent = '';
      $('showcase-badges').innerHTML = '';
      $('char-right').innerHTML = `<h1 class="rp-name">No Matches</h1><p class="rp-desc">No characters match your current search, element, rarity, and constellation filters.</p>`;
      return;
    }
    if (showcase) showcase.classList.remove('is-empty');
    let char = list.find((c) => c.key === state.charKey);
    if (!char) { char = list[0]; state.charKey = char.key; syncUrl(); }

    document.body.dataset.element = char.element;
    $('hud-crest').innerHTML = elemIconHtml(char.element, 'hud-crest-img');
    $('hud-breadcrumb').textContent = `${char.element} / ${char.name}`;
    $('hud-sub').textContent = `${char.weapon_type} · ${char.rarity}★ · C${char.constellation} · Lv. ${char.level}/${maxLvForAsc(char.ascension)}`;

    // Avatar strip
    const strip = $('avatar-strip');
    strip.innerHTML = list.map((c) => `
      <button class="avatar-dot r${c.rarity}${c.key === char.key ? ' is-active' : ''}" data-ckey="${esc(c.key)}" type="button" title="${esc(c.name)} (Lv.${c.level} · C${c.constellation})">
        <img src="${esc(c.icon_url)}" alt="${esc(c.name)}" loading="lazy" />
      </button>
    `).join('');
    strip.querySelectorAll('.avatar-dot').forEach((btn) => btn.addEventListener('click', () => selectCharacter(btn.dataset.ckey)));
    const activeDot = strip.querySelector('.is-active');
    if (activeDot) activeDot.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });

    // Left menu highlight
    document.querySelectorAll('.char-menu-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.ctab === state.charTab));

    // Center showcase
    $('showcase-img').src = char.icon_url;
    $('showcase-img').alt = char.name;
    $('showcase-reflect-img').src = char.icon_url;
    $('showcase-stars').textContent = stars(char.rarity);
    const gear = computeCharGearStats(data, char);
    const roleText = (char.team_meta && char.team_meta.primary_role) ? char.team_meta.primary_role.replace(/_/g, ' ') : char.build_status;
    $('showcase-badges').innerHTML = `
      <span class="badge-chip badge-with-icon">${elemIconHtml(char.element)}${esc(char.element)} · ${esc(char.weapon_type)}</span>
      <span class="badge-chip gold">C${char.constellation}</span>
      <span class="badge-chip${char.build_status === 'built' ? ' green' : ''}">${esc(roleText)}</span>
      ${gear.totalCv > 0 ? `<span class="badge-chip">CV ${gear.totalCv}</span>` : ''}
    `;

    // Manifest stamp
    const acctObj = accountsMeta.accounts.find((a) => a.slug === state.account);
    $('manifest-stamp').textContent = `${acctObj ? acctObj.label : state.account} · ${data.characters.length} chars · ${data.weapons.length} wpns · ${data.artifacts.length} arts · ${data.teams.length} teams`;

    // Right panel per tab
    const rp = $('char-right');
    if (state.charTab === 'attributes') rp.innerHTML = renderCharAttributes(char, gear);
    else if (state.charTab === 'weapons') rp.innerHTML = renderCharWeaponTab(char, gear);
    else if (state.charTab === 'artifacts') rp.innerHTML = renderCharArtifactsTab(char, gear);
    else if (state.charTab === 'constellation') rp.innerHTML = renderCharConstellationTab(char);
    else if (state.charTab === 'talents') rp.innerHTML = renderCharTalentsTab(char);
    else rp.innerHTML = renderCharProfileTab(char, gear);

    // Wire dynamic buttons inside right panel
    const detailsBtn = rp.querySelector('#btn-stat-details');
    if (detailsBtn) detailsBtn.addEventListener('click', () => openDetailsModal(char, gear));
    rp.querySelectorAll('.art-slot-btn').forEach((b) => b.addEventListener('click', () => { state.artSlotFocus = b.dataset.slot; renderCharactersScreen(); }));
    rp.querySelectorAll('.const-node').forEach((n) => n.addEventListener('click', () => n.classList.toggle('is-open')));
    rp.querySelectorAll('.talent-row.is-expandable').forEach((n) => n.addEventListener('click', () => n.classList.toggle('is-open')));
    rp.querySelectorAll('[data-jump-weapon]').forEach((b) => b.addEventListener('click', () => setScreen('weapons', b.dataset.jumpWeapon)));
    rp.querySelectorAll('[data-jump-art]').forEach((b) => b.addEventListener('click', () => setScreen('artifacts', b.dataset.jumpArt)));
    rp.querySelectorAll('[data-jump-team]').forEach((b) => b.addEventListener('click', () => setScreen('teams', b.dataset.jumpTeam)));
    rp.querySelectorAll('[data-jump-recipe]').forEach((b) => b.addEventListener('click', () => setScreen('recipes', b.dataset.jumpRecipe)));
  }

  function getCharSpecialtyRecipes(char, data) {
    return (data.recipes || []).filter((r) => (r.specialties || []).some((sp) => sp.character_key === char.key));
  }

  function renderCharFoodSpecialtyBox(char, data, compact = false) {
    const sigRecipes = getCharSpecialtyRecipes(char, data);
    if (!sigRecipes.length) {
      if (compact) return '';
      return `
        <div class="profile-links-box">
          <div class="profile-links-title">Food Specialty</div>
          <p class="rp-note" style="margin:2px 0 0">No unique food specialty recorded for ${esc(char.name)}.</p>
        </div>
      `;
    }
    return `
      <div class="profile-links-box">
        <div class="profile-links-title">Food Specialty${sigRecipes.length > 1 ? ` (${sigRecipes.length})` : ''}</div>
        <div class="profile-links-list" style="gap:8px">
          ${sigRecipes.map((r) => {
            const sp = r.specialties.find((x) => x.character_key === char.key) || r.specialties[0];
            const statusCls = r.mastered ? 'is-mastered' : (r.unlocked ? 'is-unlocked' : 'is-locked');
            const statusLabel = r.mastered ? 'Recipe Mastered' : (r.unlocked ? 'Recipe Unlocked' : 'Recipe Not Unlocked');
            const ings = (r.ingredients || []).map((ing) => {
              const mat = data.materialsByKey.get(ing.key) || data.materialsByName.get(String(ing.name || '').toLowerCase()) || null;
              const owned = mat ? Number(mat.count || 0) : null;
              const req = Number(ing.count || 0);
              const ok = owned !== null && owned >= req;
              return `<span class="char-spec-ing ${owned === null ? '' : (ok ? 'is-ok' : 'is-short')}">${esc(ing.name)} ${owned !== null ? `${owned.toLocaleString()}/${req}` : `×${req}`}</span>`;
            }).join('');
            return `
              <div class="char-specialty-card${compact ? ' is-compact' : ''}">
                <div class="char-specialty-top">
                  <button class="char-specialty-icon-btn" data-jump-recipe="${esc(r.key)}" type="button" title="Inspect base recipe ${esc(r.name)} in Food inventory">
                    <img src="${esc(sp.icon_url || r.icon_url)}" alt="${esc(sp.name)}" />
                  </button>
                  <div class="char-specialty-info">
                    <div class="char-specialty-name">${esc(sp.name)}</div>
                    <div class="char-specialty-badges">
                      <span class="char-spec-status ${statusCls}">${statusLabel}</span>
                      ${r.rarity ? `<span class="char-spec-rarity">${stars(r.rarity)}</span>` : ''}
                    </div>
                  </div>
                </div>
                <p class="char-specialty-how">
                  <strong>How to make:</strong> Cook <strong>${esc(r.name)}</strong> using <strong>${esc(char.name)}</strong> for a chance to create <strong>${esc(sp.name)}</strong>.
                </p>
                ${!compact && sp.effect ? `<div class="char-specialty-effect">${esc(sp.effect)}</div>` : ''}
                ${!compact && ings ? `<div class="char-spec-ings">${ings}</div>` : ''}
                <button class="rp-btn char-spec-jump-btn" data-jump-recipe="${esc(r.key)}" type="button">Inspect "${esc(String(r.name || '').replace(/^"+|"+$/g, ''))}" in Food Inventory</button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderCharAttributes(char, gear) {
    const data = currentData();
    const maxLv = maxLvForAsc(char.ascension);
    const xpPct = Math.round((char.level / 90) * 100);
    const ascStars = Array.from({ length: 6 }, (_, i) => `<span class="rp-asc-star${i < char.ascension ? ' is-lit' : ''}">✦</span>`).join('');
    const targetEr = (char.team_meta && char.team_meta.default_er_target) || 120;
    const erClass = gear.totals.enerRech_ >= targetEr ? 'is-ok' : 'is-warn';
    const desc = (char.team_meta && char.team_meta.notes) || `${char.rarity}★ ${char.element} ${char.weapon_type} character.`;
    const tAuto = char.talents.auto + getTalentBonus(char, 'auto');
    const tSkill = char.talents.skill + getTalentBonus(char, 'skill');
    const tBurst = char.talents.burst + getTalentBonus(char, 'burst');
    return `
      <h1 class="rp-name"><span>${esc(char.name)}</span><span class="badge-chip gold" style="font-size:12px">C${char.constellation}</span></h1>
      <div class="rp-asc-stars" title="Ascension ${char.ascension}/6">${ascStars}</div>
      <div class="rp-level-row">
        <div class="rp-level">Level ${char.level} <span>/ ${maxLv}</span></div>
        <span class="rp-note" style="margin:0" title="Includes unlocked C3/C5 +3 bonuses">Talents ${tAuto}/${tSkill}/${tBurst}</span>
      </div>
      <div class="rp-xp-bar"><div class="rp-xp-fill" style="width:${xpPct}%"></div></div>
      <div class="stat-table">
        <div class="stat-row"><span class="stat-label">CRIT Rate *</span><span class="stat-val">${gear.totals.critRate_.toFixed(1)}%</span></div>
        <div class="stat-row"><span class="stat-label">CRIT DMG *</span><span class="stat-val">${gear.totals.critDMG_.toFixed(1)}%</span></div>
        <div class="stat-row"><span class="stat-label">Energy Recharge *</span><span class="stat-val ${erClass}">${gear.totals.enerRech_.toFixed(1)}%</span></div>
        <div class="stat-row"><span class="stat-label">Elemental Mastery *</span><span class="stat-val">${Math.round(gear.totals.eleMas)}</span></div>
        <div class="stat-row"><span class="stat-label">Total Artifact CV</span><span class="stat-val">${gear.totalCv.toFixed(1)}</span></div>
      </div>
      <button class="rp-btn" id="btn-stat-details" type="button">Details</button>
      ${renderCharFoodSpecialtyBox(char, data, true)}
      <p class="rp-desc">${esc(desc)}</p>
      <p class="rp-note">* Estimated from equipped artifacts, 2pc ER sets &amp; exact weapon substat (excludes character base/ascension stats &amp; passive effects, which GOOD v3 does not store).</p>
    `;
  }

  function renderCharWeaponTab(char, gear) {
    if (!gear.wpn) return `<h1 class="rp-name">${esc(char.name)}</h1><p class="rp-desc">No weapon equipped.</p>`;
    return `
      <h1 class="rp-name" style="margin-bottom:12px"><span>Equipped Weapon</span></h1>
      ${renderWeaponDetailCard(gear.wpn, false)}
      <button class="rp-btn" style="margin-top:12px" data-jump-weapon="${esc(gear.wpn.id)}" type="button">Inspect in Weapons Inventory</button>
    `;
  }

  function renderCharArtifactsTab(char, gear) {
    const bySlot = Object.fromEntries(gear.arts.map((a) => [a.slot_key, a]));
    const activeSlot = state.artSlotFocus || SLOT_ORDER.find((s) => bySlot[s]) || 'flower';
    const focused = bySlot[activeSlot];
    const setLines = Object.values(gear.sets).sort((a, b) => b.count - a.count)
      .map((s) => `<div class="set-bonus-line"><span>${esc(s.name)}</span><span class="set-bonus-tag">${s.count >= 4 ? '4pc' : s.count >= 2 ? '2pc' : `${s.count}pc`}</span></div>`).join('');

    return `
      <h1 class="rp-name"><span>Artifacts</span><span class="badge-chip" style="font-size:12px">Total CV ${gear.totalCv}</span></h1>
      <div class="art-ring">
        ${SLOT_ORDER.map((slot) => {
          const a = bySlot[slot];
          return `<button class="art-slot-btn${slot === activeSlot ? ' is-active' : ''}" data-slot="${slot}" type="button" title="${SLOT_LABELS[slot]}">
            ${a ? `<img src="${esc(a.icon_url)}" alt="${SLOT_LABELS[slot]}" /><span class="slot-lv">+${a.level}</span>` : `<span class="slot-empty">${slot}</span>`}
          </button>`;
        }).join('')}
      </div>
      ${setLines ? `<div class="set-bonus-box">${setLines}</div>` : ''}
      ${focused ? `${renderArtifactDetailCard(focused, false)}<button class="rp-btn" style="margin-top:10px" data-jump-art="${esc(focused.id)}" type="button">Inspect in Artifacts Inventory</button>` : '<p class="rp-desc">No artifact equipped in this slot.</p>'}
    `;
  }

  function renderCharConstellationTab(char) {
    const entries = constellationsData[char.key] || [
      'First Constellation', 'Second Constellation', 'Third Constellation (+3 Skill/Burst)',
      'Fourth Constellation', 'Fifth Constellation (+3 Burst/Skill)', 'Sixth Constellation',
    ].map((name, idx) => ({ index: idx + 1, name, effect: '', icon_url: null }));
    return `
      <h1 class="rp-name"><span>Constellation</span><span class="badge-chip gold" style="font-size:13px">C${char.constellation} / 6</span></h1>
      <div class="const-arc">
        ${entries.map((c) => {
          const unlocked = c.index <= char.constellation;
          const cleanEffect = cleanMarkup(c.effect);
          const iconHtml = c.icon_url
            ? `<div class="const-icon-ring"><img src="${esc(c.icon_url)}" alt="${esc(c.name)}" loading="lazy" /></div>`
            : `<div class="const-star">${c.index}</div>`;
          return `
          <div class="const-node${unlocked ? ' is-unlocked' : ''}${cleanEffect ? ' is-expandable' : ''}" title="${cleanEffect ? 'Click to expand description' : ''}">
            <div class="const-row-head">
              ${iconHtml}
              <div class="const-meta">
                <div class="const-name">C${c.index} · ${esc(c.name)}</div>
                <div class="const-status">${unlocked ? 'Activated' : 'Locked'}${cleanEffect ? ' · Click for details' : ''}</div>
              </div>
              <span class="const-state-mark">${unlocked ? '✦' : '🔒'}</span>
            </div>
            ${cleanEffect ? `<div class="const-effect">${esc(cleanEffect)}</div>` : ''}
          </div>`;
        }).join('')}
      </div>
    `;
  }

  function renderCharTalentsTab(char) {
    const tu = char.talent_upgrade || {};
    const days = tu.book_days || [];
    const entries = talentsData[char.key] || [
      { kind: 'auto', label: 'Normal Attack', name: 'Normal Attack', effect: '', icon_url: null },
      { kind: 'skill', label: 'Elemental Skill', name: 'Elemental Skill', effect: '', icon_url: null },
      { kind: 'burst', label: 'Elemental Burst', name: 'Elemental Burst', effect: '', icon_url: null },
    ];
    const combatCount = entries.filter((e) => e.kind !== 'passive').length;
    const passiveCount = entries.filter((e) => e.kind === 'passive').length;
    const levelFor = (kind) => (kind === 'auto' || kind === 'skill' || kind === 'burst') ? char.talents[kind] : null;

    return `
      <h1 class="rp-name"><span>Talents</span><span class="badge-chip" style="font-size:12px">${combatCount} Combat · ${passiveCount} Passive</span></h1>
      <div class="talent-list">
        ${entries.map((t) => {
          const baseLv = levelFor(t.kind);
          const bonusLv = baseLv !== null ? getTalentBonus(char, t.kind) : 0;
          const effLv = baseLv !== null ? baseLv + bonusLv : null;
          const desc = cleanMarkup(t.effect);
          const isPassive = t.kind === 'passive';
          const lbl = t.label || '';
          const reqAsc = /1st Ascension/i.test(lbl) ? 1 : (/4th Ascension/i.test(lbl) ? 4 : 0);
          const locked = reqAsc > 0 && Number(char.ascension || 0) < reqAsc;
          const iconHtml = t.icon_url
            ? `<div class="talent-icon-ring${isPassive ? ' is-passive' : ''}${locked ? ' is-locked' : ''}"><img src="${esc(t.icon_url)}" alt="${esc(t.name)}" loading="lazy" />${locked ? '<span class="talent-lock-badge" title="Unlocks at Ascension Phase ' + reqAsc + '">🔒</span>' : ''}</div>`
            : `<div class="talent-icon-ring${locked ? ' is-locked' : ''}">${locked ? '🔒' : '✦'}</div>`;
          const rightBadge = effLv !== null
            ? `<div class="talent-lv-wrap"><span class="talent-lv${bonusLv > 0 ? ' is-boosted' : ''}" title="${bonusLv > 0 ? `Base Lv. ${baseLv} + ${bonusLv} from Constellation` : `Base Lv. ${baseLv}`}">Lv. ${effLv}</span>${bonusLv > 0 ? `<span class="talent-bonus-pill">+${bonusLv}</span>` : ''}${baseLv >= 10 ? '<span class="talent-crown" title="Crowned">👑</span>' : ''}</div>`
            : (locked
              ? `<span class="badge-chip talent-locked-pill">A${reqAsc} 🔒</span>`
              : `<span class="badge-chip" style="font-size:10px">Passive</span>`);
          return `
            <div class="talent-row${isPassive ? ' is-passive' : ''}${locked ? ' is-locked' : ''}${desc ? ' is-expandable' : ''}" title="${desc ? 'Click to expand description' : ''}">
              <div class="talent-row-head">
                ${iconHtml}
                <div class="talent-meta">
                  <div class="talent-title">${esc(t.name)}</div>
                  <div class="talent-sub">${locked ? `Unlocks at Ascension Phase ${reqAsc}` : esc(lbl)}${baseLv !== null && baseLv >= 10 ? ' · Crowned' : ''}${bonusLv > 0 ? ` · Base ${baseLv}+${bonusLv}` : ''}${desc ? ' · Click for details' : ''}</div>
                </div>
                ${rightBadge}
              </div>
              ${desc ? `<div class="talent-effect">${locked ? `<div class="talent-lock-banner">Unlocks at Character Ascension Phase ${reqAsc} (currently A${char.ascension})</div>` : ''}${esc(desc)}</div>` : ''}
            </div>`;
        }).join('')}
      </div>
      ${tu.book_series ? `
        <div class="domain-card">
          <div><strong>Talent Books:</strong> ${esc(tu.book_series)}</div>
          <div><strong>Domain:</strong> ${esc(tu.domain_name || '—')}</div>
          <div class="day-chips">${days.map((d) => `<span class="day-chip${d === TODAY_NAME ? ' is-today' : ''}">${d}${d === TODAY_NAME ? ' (Today!)' : ''}</span>`).join('')}</div>
          ${tu.boss_drop ? `<div><strong>Weekly Boss Drop:</strong> ${esc(tu.boss_drop.name)}</div>` : ''}
        </div>
      ` : ''}
    `;
  }

  function renderCharProfileTab(char, gear) {
    const data = currentData();
    const tm = char.team_meta || {};
    const usedTeams = (data.teams || []).filter((t) => (t.slots || []).some((sl) => sl.char_key === char.key));
    const sigRecipes = (data.recipes || []).filter((r) => (r.specialties || []).some((sp) => sp.character_key === char.key));
    return `
      <h1 class="rp-name"><span>Profile</span></h1>
      <div class="stat-table" style="margin-top:12px">
        <div class="stat-row"><span class="stat-label">Rarity</span><span class="stat-val" style="color:var(--star-gold)">${stars(char.rarity)}</span></div>
        <div class="stat-row"><span class="stat-label">Element</span><span class="stat-val badge-with-icon">${elemIconHtml(char.element)}${esc(char.element)}</span></div>
        <div class="stat-row"><span class="stat-label">Weapon Type</span><span class="stat-val">${esc(char.weapon_type)}</span></div>
        <div class="stat-row"><span class="stat-label">Build Status</span><span class="stat-val">${esc(char.build_status)}</span></div>
        <div class="stat-row"><span class="stat-label">Primary Role</span><span class="stat-val">${esc((tm.primary_role || '—').replace(/_/g, ' '))}</span></div>
        <div class="stat-row"><span class="stat-label">Scaling Stats</span><span class="stat-val">${esc((tm.scaling_stats || []).join(', ') || '—')}</span></div>
        <div class="stat-row"><span class="stat-label">Burst Cost</span><span class="stat-val">${tm.burst_cost ?? '—'}</span></div>
        <div class="stat-row"><span class="stat-label">Target ER</span><span class="stat-val">${tm.default_er_target ? `${tm.default_er_target}%` : '—'}</span></div>
        <div class="stat-row"><span class="stat-label">Archetypes</span><span class="stat-val">${esc((tm.archetypes || []).join(', ') || '—')}</span></div>
        <div class="stat-row"><span class="stat-label">Equipped Weapon</span><span class="stat-val">${gear.wpn ? esc(gear.wpn.name) : 'None'}</span></div>
      </div>
      ${usedTeams.length ? `
        <div class="profile-links-box">
          <div class="profile-links-title">In Saved Teams (${usedTeams.length})</div>
          <div class="profile-links-list">
            ${usedTeams.map((t) => `<button class="profile-link-chip" data-jump-team="${esc(t.id)}" type="button"><span class="mode-pill mode-${esc(t.mode || 'boss')}">${esc(t.mode || 'team')}</span> ${esc(t.name)}</button>`).join('')}
          </div>
        </div>
      ` : ''}
      ${renderCharFoodSpecialtyBox(char, data, false)}
      ${tm.notes ? `<p class="rp-desc">${esc(tm.notes)}</p>` : ''}
    `;
  }

  function openDetailsModal(char, gear) {
    $('modal-details-title').textContent = `${char.name} — Detailed Gear Stats`;
    const rows = [
      ['Weapon Base ATK', gear.totals.wpnBaseAtk ? String(gear.totals.wpnBaseAtk) : '—'],
      ['CRIT Rate *', `${gear.totals.critRate_.toFixed(1)}%`],
      ['CRIT DMG *', `${gear.totals.critDMG_.toFixed(1)}%`],
      ['Energy Recharge *', `${gear.totals.enerRech_.toFixed(1)}%`],
      ['Elemental Mastery *', `${Math.round(gear.totals.eleMas)}`],
      ['ATK% (gear)', `${gear.totals.atk_.toFixed(1)}%`],
      ['Flat ATK (artifacts)', `${Math.round(gear.totals.atk)}`],
      ['HP% (gear)', `${gear.totals.hp_.toFixed(1)}%`],
      ['Flat HP (artifacts)', `${Math.round(gear.totals.hp)}`],
      ['DEF% (gear)', `${gear.totals.def_.toFixed(1)}%`],
      ['Total Artifact CV', `${gear.totalCv.toFixed(1)}`],
    ];
    if (gear.totals.physical_dmg_ > 0) rows.push(['Physical DMG Bonus (weapon)', `${gear.totals.physical_dmg_.toFixed(1)}%`]);
    $('modal-details-body').innerHTML = `
      <div class="stat-table">${rows.map(([k, v]) => `<div class="stat-row"><span class="stat-label">${k}</span><span class="stat-val">${v}</span></div>`).join('')}</div>
      <p class="rp-note">* Computed from equipped artifacts (exact Lv.0→max curve), 2pc ER sets &amp; exact weapon substat/Base ATK. Character base HP/ATK/DEF, ascension bonus stats &amp; passive effects are not part of GOOD v3 exports.</p>
    `;
    $('modal-details').hidden = false;
  }

  // ==================== IN-GAME DETAIL CARDS (Cream Panels) ====================
  function renderWeaponPassiveHtml(meta, refinement) {
    if (!meta || !meta.effectTemplate) return '';
    const r = Math.max(1, Math.min(5, Number(refinement) || 1));
    const vals = (meta.refinements && (meta.refinements[String(r)] || meta.refinements[r])) || [];
    const safeTpl = esc(meta.effectTemplate);
    return safeTpl.replace(/\{(\d+)\}/g, (_, idx) => {
      const v = vals[Number(idx)];
      return v !== undefined ? `<span class="wpn-ref-num">${esc(v)}</span>` : `{${idx}}`;
    });
  }

  function renderWeaponDetailCard(w, showOwnerBtn = true) {
    const data = currentData();
    const owner = w.equipped_char_key ? data.charactersByKey.get(w.equipped_char_key) || null : null;
    const meta = weaponsMeta[w.key] || null;
    const lvKey = `${w.level}:${w.ascension}`;
    const exactStats = meta && meta.statsByLv ? meta.statsByLv[lvKey] : null;
    const subLabel = (meta && meta.substatText) || STAT_LABELS[w.substat_key] || w.substat_key || '—';
    const subVal = exactStats ? exactStats.subVal : '—';
    const baseAtk = exactStats ? exactStats.baseAtk : '—';
    const asc = Math.max(0, Math.min(6, Number(w.ascension) || 0));
    const ascStars = Array.from({ length: 6 }, (_, i) => `<span class="wpn-asc-star${i < asc ? ' is-lit' : ''}" aria-hidden="true">✦</span>`).join('');
    const passiveHtml = renderWeaponPassiveHtml(meta, w.refinement);

    return `
      <div class="ig-card ig-wpn-card">
        <div class="ig-wpn-titlebar r${w.rarity}">
          <span class="ornament">◇</span>
          <span class="ig-wpn-title">${esc(w.name)}</span>
          <span class="ornament">◇</span>
        </div>
        <div class="ig-card-head ig-wpn-head r${w.rarity}">
          <div class="ig-card-meta">
            <div class="ig-wpn-type">${esc(w.weapon_type)}</div>
            <div class="ig-wpn-stat-label">${esc(subLabel)}</div>
            <div class="ig-wpn-sub-val">${esc(subVal)}</div>
            <div class="ig-wpn-stat-label" style="margin-top:6px">Base ATK</div>
            <div class="ig-wpn-base-atk">${esc(baseAtk)}</div>
            <div class="ig-card-stars" style="font-size:17px;margin-top:6px">${stars(w.rarity)}</div>
          </div>
          <img class="ig-wpn-icon" src="${esc(w.icon_url)}" alt="${esc(w.name)}" />
        </div>
        <div class="ig-card-body ig-wpn-body">
          <div class="ig-wpn-top-row">
            <div class="ig-wpn-lv-group">
              <span class="ig-lv-pill">Lv. ${w.level}<span class="ig-lv-max">/${maxLvForAsc(w.ascension)}</span></span>
              <span class="wpn-asc-stars" role="img" aria-label="Ascension ${asc} of 6" title="Ascension ${asc}/6">${ascStars}</span>
            </div>
            <span class="wpn-lock-box${w.locked ? ' is-locked' : ''}" title="${w.locked ? 'Locked' : 'Unlocked'}">${w.locked ? '🔒' : '🔓'}</span>
          </div>
          <div class="ig-wpn-ref-row">
            <span class="wpn-ref-box">${w.refinement}</span>
            <span class="wpn-ref-label">Refinement Rank ${w.refinement}</span>
          </div>
          ${meta && meta.effectName ? `
            <div class="ig-wpn-passive">
              <div class="wpn-passive-name">${esc(meta.effectName)}</div>
              <div class="wpn-passive-text">· ${passiveHtml}</div>
            </div>
          ` : ''}
          ${meta && meta.description ? `<p class="wpn-lore">${esc(meta.description)}</p>` : ''}
        </div>
        ${showOwnerBtn ? `<div class="ig-owner-bar"><span>${owner ? `Equipped: ${esc(owner.name)}` : 'Unequipped'}</span>${owner ? `<button class="ig-owner-link" data-jump-char="${esc(owner.key)}" type="button">View Character</button>` : ''}</div>` : ''}
      </div>
    `;
  }

  function renderArtifactDetailCard(a, showOwnerBtn = true) {
    const data = currentData();
    const owner = a.equipped_char_key ? data.characters.find((c) => c.key === a.equipped_char_key) : null;
    return `
      <div class="ig-card">
        <div class="ig-card-head r${a.rarity}">
          <div class="ig-card-meta">
            <div class="ig-card-name">${esc(a.set_name)}</div>
            <div class="ig-card-type">${esc(SLOT_LABELS[a.slot_key] || a.slot_key)}</div>
            <div class="ig-card-main-label">${esc(STAT_LABELS[a.main_stat_key] || a.main_stat_key)}</div>
            <div class="ig-card-main-val">${fmtMainVal(a)}</div>
            <div class="ig-card-stars">${stars(a.rarity)}</div>
          </div>
          <img class="ig-card-icon" src="${esc(a.icon_url)}" alt="${esc(a.set_name)}" />
        </div>
        <div class="ig-card-body">
          <div class="ig-lv-row">
            <span class="ig-lv-pill">+${a.level}</span>
            <span class="ig-tag-pill">CV ${a.total_cv.toFixed(1)}</span>
            ${state.rvCharKey && data.charactersByKey.has(state.rvCharKey) && window.IngameTools ? `<span class="ig-tag-pill" style="background:#2b6cb0;color:#fff">RV ${window.IngameTools.computeArtifactRv(a, data.charactersByKey.get(state.rvCharKey))}%</span>` : ''}
            ${a.elixir_crafted ? '<span class="ig-tag-pill elixir">Elixir</span>' : ''}
            ${a.astral_mark ? '<span class="ig-tag-pill astral">Astral</span>' : ''}
            ${a.locked ? '<span class="ig-tag-pill lock">Locked</span>' : ''}
          </div>
          <ul class="ig-substat-list">
            ${(a.substats || []).map((s) => `<li class="${s.unactivated ? 'is-unactivated' : ''}"><span>• ${esc(STAT_LABELS[s.key] || s.key)}${s.unactivated ? ' (unactivated)' : ''}</span><span>+${fmtStat(s.key, s.value)}</span></li>`).join('')}
          </ul>
          <div class="ig-divider"></div>
          <div class="ig-set-name">${esc(a.set_name)}</div>
          ${a.fodder_candidate ? `<div style="font-size:11.5px;color:#b54708">⚠ Fodder candidate: ${esc(a.fodder_reason || '')}</div>` : ''}
        </div>
        ${showOwnerBtn ? `<div class="ig-owner-bar"><span>${owner ? `Equipped: ${esc(owner.name)}` : 'Unequipped'}</span>${owner ? `<button class="ig-owner-link" data-jump-char="${esc(owner.key)}" type="button">View Character</button>` : ''}</div>` : ''}
      </div>
    `;
  }

  function renderMaterialDetailCard(m) {
    const days = m.days_of_week || [];
    const openToday = days.includes(TODAY_NAME);
    return `
      <div class="ig-card">
        <div class="ig-card-head r${m.rarity || 1}">
          <div class="ig-card-meta">
            <div class="ig-card-name">${esc(m.name)}</div>
            <div class="ig-card-type">${esc(m.type_text || m.category || 'Material')}</div>
            <div class="ig-card-main-label">Owned Quantity</div>
            <div class="ig-card-main-val">${Number(m.count || 0).toLocaleString()}</div>
            <div class="ig-card-stars">${stars(m.rarity || 1)}</div>
          </div>
          <img class="ig-card-icon" src="${esc(m.icon_url)}" alt="${esc(m.name)}" />
        </div>
        <div class="ig-card-body">
          <div class="ig-lv-row">
            <span class="ig-tag-pill">${esc(m.category)}</span>
            ${openToday ? '<span class="ig-tag-pill" style="background:#2f855a;color:#fff">Open Today!</span>' : ''}
          </div>
          ${m.domain_name ? `<div style="font-size:12.5px"><strong>Domain:</strong> ${esc(m.domain_name)}</div>` : ''}
          ${days.length ? `<div class="ig-lv-row">${days.map((d) => `<span class="ig-tag-pill"${d === TODAY_NAME ? ' style="background:#2f855a;color:#fff"' : ''}>${d}</span>`).join('')}</div>` : ''}
          <div class="ig-divider"></div>
          <div style="font-size:11.5px;color:var(--ink-soft)">ID: ${esc(m.id ?? '—')} · Key: <code>${esc(m.key)}</code></div>
        </div>
      </div>
    `;
  }

  function renderRecipeDetailCard(r) {
    const data = currentData();
    const ings = r.ingredients || [];
    const ingRows = ings.map((ing) => {
      const mat = data.materialsByKey.get(ing.key) || data.materialsByName.get(String(ing.name || '').toLowerCase()) || null;
      const owned = mat ? Number(mat.count || 0) : null;
      const req = Number(ing.count || 0);
      const ok = owned !== null && owned >= req;
      const maxCraft = (owned !== null && req > 0) ? Math.floor(owned / req) : null;
      return { ing, mat, owned, req, ok, maxCraft };
    });
    const craftCounts = ingRows.filter((x) => x.maxCraft !== null).map((x) => x.maxCraft);
    const allKnown = ingRows.length > 0 && ingRows.every((x) => x.owned !== null);
    const craftableQty = allKnown ? Math.min(...craftCounts) : null;
    const maxProf = Number(r.max_proficiency || 0);
    const curProf = Number(r.proficiency || 0);
    const profPct = maxProf > 0 ? Math.min(100, Math.round((curProf / maxProf) * 100)) : 0;

    return `
      <div class="ig-card">
        <div class="ig-card-head r${r.rarity || 1}">
          <div class="ig-card-meta">
            <div class="ig-card-name">${esc(r.name)}</div>
            <div class="ig-card-type">${esc(r.filter_text || 'Dish')}</div>
            <div class="ig-card-main-label">Proficiency</div>
            <div class="ig-card-main-val" style="font-size:20px">${r.unlocked ? (r.mastered ? `Mastered (${curProf}/${maxProf})` : `${curProf} / ${maxProf}`) : 'Locked'}</div>
            <div class="ig-card-stars">${stars(r.rarity || 1)}</div>
          </div>
          <img class="ig-card-icon" src="${esc(r.icon_url)}" alt="${esc(r.name)}" />
        </div>
        <div class="ig-card-body">
          <div class="ig-lv-row">
            <span class="ig-tag-pill"${r.unlocked ? ' style="background:#2f855a;color:#fff"' : ''}>${r.unlocked ? (r.mastered ? 'Mastered' : 'Unlocked') : 'Not Unlocked'}</span>
            ${craftableQty !== null && craftableQty > 0 ? `<span class="ig-tag-pill" style="background:#2b6cb0;color:#fff">Can Cook ×${craftableQty}</span>` : ''}
            ${r.version ? `<span class="ig-tag-pill">v${esc(r.version)}</span>` : ''}
          </div>
          ${r.unlocked && maxProf > 0 ? `<div class="ig-prof-bar"><div class="ig-prof-fill${r.mastered ? ' is-mastered' : ''}" style="width:${profPct}%"></div></div>` : ''}
          ${r.effect ? `<div class="ig-recipe-effect">${esc(r.effect)}</div>` : ''}
          ${ingRows.length ? `
            <div class="ig-divider"></div>
            <div class="ig-sub-heading">Ingredients</div>
            <ul class="ig-ing-list">
              ${ingRows.map(({ ing, mat, owned, req, ok }) => `
                <li>
                  <span class="ig-ing-name">${mat ? `<img src="${esc(mat.icon_url)}" alt="" />` : ''}${esc(ing.name)}</span>
                  <span class="ig-ing-qty ${owned === null ? '' : (ok ? 'is-ok' : 'is-short')}">${owned !== null ? `${owned.toLocaleString()} / ${req}` : `×${req}`}</span>
                </li>
              `).join('')}
            </ul>
          ` : ''}
          ${(r.specialties && r.specialties.length) ? `
            <div class="ig-divider"></div>
            <div class="ig-sub-heading">Character Specialty</div>
            ${r.specialties.map((sp) => {
              const owner = sp.character_key ? data.charactersByKey.get(sp.character_key) : null;
              return `
                <div class="ig-specialty-card">
                  <img src="${esc(sp.icon_url || r.icon_url)}" alt="${esc(sp.name)}" />
                  <div class="ig-specialty-meta">
                    <div class="ig-specialty-name">${esc(sp.name)}</div>
                    <div class="ig-specialty-char">${esc(sp.character_name || sp.character_key || '')}</div>
                    ${sp.effect ? `<div class="ig-specialty-eff">${esc(sp.effect)}</div>` : ''}
                  </div>
                </div>
                ${owner ? `<button class="ig-owner-link" style="width:100%;margin-top:4px" data-jump-char="${esc(owner.key)}" type="button">View ${esc(owner.name)}</button>` : ''}
              `;
            }).join('')}
          ` : ''}
          ${r.description ? `<p class="wpn-lore">${esc(r.description)}</p>` : ''}
        </div>
      </div>
    `;
  }

  // ==================== INVENTORY SCREENS ====================
  function renderInventoryScreen() {
    const data = currentData();
    const s = state.screen;
    const labelMap = { weapons: 'Weapons', artifacts: 'Artifacts', devitems: 'Character Development Items', materials: 'Materials', recipes: 'Food & Recipes' };
    $('hud-breadcrumb').textContent = `Inventory / ${labelMap[s]}`;
    $('hud-sub').textContent = accountsMeta.accounts.find((a) => a.slug === state.account)?.label || state.account;
    $('hud-crest').innerHTML = INVENTORY_BAG_SVG;

    const q = state.invSearch.trim().toLowerCase();
    const charByKey = Object.fromEntries(data.characters.map((c) => [c.key, c]));

    let items = [];
    let filtersHtml = '';
    let sortOpts = [];

    if (s === 'weapons') {
      const types = ['All', 'Sword', 'Claymore', 'Polearm', 'Catalyst', 'Bow'];
      filtersHtml = types.map((t) => `<button class="inv-chip${state.invFilter === t ? ' is-active' : ''}" data-f="${t}" type="button">${t}</button>`).join('')
        + ['5', '4'].map((r) => `<button class="inv-chip${state.invRarityFilter === r ? ' is-active' : ''}" data-rf="${state.invRarityFilter === r ? 'All' : r}" type="button">${r}★</button>`).join('')
        + `<button class="inv-chip${state.invSubFilter === 'equipped' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'equipped' ? 'All' : 'equipped'}" type="button">Equipped</button>`;
      sortOpts = [['default', 'Sort: Level'], ['rarity', 'Sort: Rarity'], ['ref', 'Sort: Refinement'], ['name', 'Sort: Name']];
      items = data.weapons
        .filter((w) => state.invFilter === 'All' || w.weapon_type === state.invFilter)
        .filter((w) => state.invRarityFilter === 'All' || Number(w.rarity) === Number(state.invRarityFilter))
        .filter((w) => state.invSubFilter !== 'equipped' || w.equipped_char_key)
        .filter((w) => !q || w.name.toLowerCase().includes(q) || (w.equipped_char_key || '').toLowerCase().includes(q));
      if (state.invSort === 'rarity') items.sort((a, b) => b.rarity - a.rarity || b.level - a.level);
      else if (state.invSort === 'ref') items.sort((a, b) => b.refinement - a.refinement || b.level - a.level);
      else if (state.invSort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
      else items.sort((a, b) => b.level - a.level || b.rarity - a.rarity || b.refinement - a.refinement);
    } else if (s === 'artifacts') {
      const slots = ['All', ...SLOT_ORDER];
      filtersHtml = slots.map((sl) => `<button class="inv-chip${state.invFilter === sl ? ' is-active' : ''}" data-f="${sl}" type="button">${sl === 'All' ? 'All' : sl[0].toUpperCase() + sl.slice(1)}</button>`).join('')
        + ['5', '4'].map((r) => `<button class="inv-chip${state.invRarityFilter === r ? ' is-active' : ''}" data-rf="${state.invRarityFilter === r ? 'All' : r}" type="button">${r}★</button>`).join('')
        + `<button class="inv-chip${state.invSubFilter === 'equipped' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'equipped' ? 'All' : 'equipped'}" type="button">Equipped</button>`
        + `<button class="inv-chip${state.invSubFilter === 'elixir' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'elixir' ? 'All' : 'elixir'}" type="button">Elixir</button>`
        + `<button class="inv-chip${state.invSubFilter === 'astral' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'astral' ? 'All' : 'astral'}" type="button">Astral</button>`
        + `<button class="inv-chip${state.invSubFilter === 'fodder' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'fodder' ? 'All' : 'fodder'}" type="button">Fodder</button>`;
      sortOpts = [['default', 'Sort: Total CV'], ['rv', 'Sort: Char RV%'], ['level', 'Sort: Level'], ['rarity', 'Sort: Rarity'], ['set', 'Sort: Set']];
      const rvChar = state.rvCharKey ? data.charactersByKey.get(state.rvCharKey) : null;
      items = data.artifacts
        .filter((a) => state.invFilter === 'All' || a.slot_key === state.invFilter)
        .filter((a) => state.invRarityFilter === 'All' || Number(a.rarity) === Number(state.invRarityFilter))
        .filter((a) => {
          if (state.invSubFilter === 'All') return true;
          if (state.invSubFilter === 'equipped') return Boolean(a.equipped_char_key);
          if (state.invSubFilter === 'elixir') return Boolean(a.elixir_crafted);
          if (state.invSubFilter === 'astral') return Boolean(a.astral_mark);
          if (state.invSubFilter === 'fodder') return Boolean(a.fodder_candidate);
          return true;
        })
        .filter((a) => !q || a.set_name.toLowerCase().includes(q) || (STAT_LABELS[a.main_stat_key] || '').toLowerCase().includes(q) || (a.equipped_char_key || '').toLowerCase().includes(q));
      if (state.invSort === 'rv' && rvChar && window.IngameTools) items.sort((a, b) => window.IngameTools.computeArtifactRv(b, rvChar) - window.IngameTools.computeArtifactRv(a, rvChar) || b.total_cv - a.total_cv);
      else if (state.invSort === 'level') items.sort((a, b) => b.level - a.level || b.total_cv - a.total_cv);
      else if (state.invSort === 'rarity') items.sort((a, b) => b.rarity - a.rarity || b.total_cv - a.total_cv);
      else if (state.invSort === 'set') items.sort((a, b) => a.set_name.localeCompare(b.set_name) || b.total_cv - a.total_cv);
      else items.sort((a, b) => b.total_cv - a.total_cv || b.level - a.level);
    } else if (s === 'recipes') {
      const types = [['All', 'All'], ['COOK_FOOD_ATTACK', 'ATK-Boost'], ['COOK_FOOD_HEAL', 'Recovery'], ['COOK_FOOD_DEFENSE', 'DEF-Boost'], ['COOK_FOOD_FUNCTION', 'Adventurer']];
      filtersHtml = types.map(([k, lbl]) => `<button class="inv-chip${state.invFilter === k ? ' is-active' : ''}" data-f="${k}" type="button">${lbl}</button>`).join('')
        + `<button class="inv-chip${state.recipeUnlockedOnly ? ' is-active' : ''}" data-ru="1" type="button">Unlocked</button>`
        + `<button class="inv-chip${state.recipeMasteredOnly ? ' is-active' : ''}" data-rm="1" type="button">Mastered</button>`
        + `<button class="inv-chip${state.recipeSpecialtyOnly ? ' is-active' : ''}" data-rs="1" type="button">Specialty</button>`
        + `<button class="inv-chip${state.recipePlannerOpen ? ' is-active' : ''}" data-rp="1" type="button">Planner</button>`;
      sortOpts = [['default', 'Sort: Rarity'], ['prof', 'Sort: Proficiency'], ['name', 'Sort: Name']];
      items = (data.recipes || [])
        .filter((r) => state.invFilter === 'All' || r.filter_type === state.invFilter)
        .filter((r) => !state.recipeUnlockedOnly || r.unlocked)
        .filter((r) => !state.recipeMasteredOnly || r.mastered)
        .filter((r) => !state.recipeSpecialtyOnly || (r.specialties && r.specialties.length > 0))
        .filter((r) => !q || (r.name || '').toLowerCase().includes(q) || (r.effect || '').toLowerCase().includes(q) || (r.filter_text || '').toLowerCase().includes(q) || (r.specialties || []).some((sp) => (sp.character_name || '').toLowerCase().includes(q) || (sp.name || '').toLowerCase().includes(q)));
      if (state.invSort === 'prof') items.sort((a, b) => (Number(b.proficiency || 0) - Number(a.proficiency || 0)) || (b.unlocked - a.unlocked) || (b.rarity - a.rarity));
      else if (state.invSort === 'name') items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      else items.sort((a, b) => (Number(b.unlocked) - Number(a.unlocked)) || ((b.rarity || 0) - (a.rarity || 0)) || String(a.name || '').localeCompare(String(b.name || '')));
    } else {
      const isDev = s === 'devitems';
      const pool = data.materials.filter((m) => isDev ? DEV_ITEM_CATEGORIES.has(m.category) : !DEV_ITEM_CATEGORIES.has(m.category));
      const subTypes = isDev
        ? [['All', 'All'], ['Talent', 'Talent Books'], ['Weapon Ascension', 'Weapon Asc.'], ['char_asc', 'Boss/Char Asc.'], ['Enhancement', 'Drops'], ['EXP', 'EXP']]
        : [['All', 'All'], ['Local Specialty', 'Specialties'], ['Cooking', 'Cooking'], ['Forging Ore', 'Ores'], ['WOOD', 'Wood'], ['fish_bait', 'Fish/Bait']];
      filtersHtml = subTypes.map(([k, lbl]) => `<button class="inv-chip${state.invFilter === k ? ' is-active' : ''}" data-f="${k}" type="button">${lbl}</button>`).join('')
        + `<button class="inv-chip${state.invOwnedOnly ? ' is-active' : ''}" data-owned="1" type="button">Owned Only</button>`
        + (isDev ? `<button class="inv-chip${state.invSubFilter === 'today' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'today' ? 'All' : 'today'}" type="button">Open Today</button>` : '');
      sortOpts = [['default', 'Sort: Count'], ['rarity', 'Sort: Rarity'], ['name', 'Sort: Name']];
      items = pool
        .filter((m) => !state.invOwnedOnly || m.count > 0)
        .filter((m) => matchMaterialFilter(m, state.invFilter, isDev))
        .filter((m) => state.invSubFilter !== 'today' || (m.days_of_week || []).includes(TODAY_NAME))
        .filter((m) => !q || m.name.toLowerCase().includes(q) || (m.type_text || '').toLowerCase().includes(q));
      if (state.invSort === 'rarity') items.sort((a, b) => (b.rarity || 0) - (a.rarity || 0) || b.count - a.count);
      else if (state.invSort === 'name') items.sort((a, b) => a.name.localeCompare(b.name));
      else items.sort((a, b) => b.count - a.count || (b.rarity || 0) - (a.rarity || 0));
    }

    $('inv-filters').innerHTML = filtersHtml;
    $('inv-filters').querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { state.invFilter = b.dataset.f; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-rf]').forEach((b) => b.addEventListener('click', () => { state.invRarityFilter = b.dataset.rf; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-sf]').forEach((b) => b.addEventListener('click', () => { state.invSubFilter = b.dataset.sf; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-owned]').forEach((b) => b.addEventListener('click', () => { state.invOwnedOnly = !state.invOwnedOnly; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-ru]').forEach((b) => b.addEventListener('click', () => { state.recipeUnlockedOnly = !state.recipeUnlockedOnly; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { state.recipeMasteredOnly = !state.recipeMasteredOnly; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-rs]').forEach((b) => b.addEventListener('click', () => { state.recipeSpecialtyOnly = !state.recipeSpecialtyOnly; renderInventoryScreen(); }));
    $('inv-filters').querySelectorAll('[data-rp]').forEach((b) => b.addEventListener('click', () => { state.recipePlannerOpen = !state.recipePlannerOpen; renderInventoryScreen(); }));

    const rvSel = $('inv-rv-char');
    if (rvSel) {
      rvSel.hidden = s !== 'artifacts';
      if (s === 'artifacts') {
        const sortedChars = [...data.characters].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
        rvSel.innerHTML = '<option value="">RV%: Select Char…</option>' + sortedChars.map((c) => `<option value="${esc(c.key)}"${state.rvCharKey === c.key ? ' selected' : ''}>RV: ${esc(c.name)}</option>`).join('');
      }
    }

    const toolPanel = $('inv-tool-panel');
    if (toolPanel && window.IngameTools) {
      if (s === 'recipes') {
        window.IngameTools.renderRecipesPlanner(toolPanel, data, {
          open: state.recipePlannerOpen,
          expanded: state.recipePlannerExpanded,
          onToggleExpanded: () => { state.recipePlannerExpanded = !state.recipePlannerExpanded; renderInventoryScreen(); },
        });
      } else {
        toolPanel.hidden = true;
        toolPanel.innerHTML = '';
      }
    }

    const sortSel = $('inv-sort');
    sortSel.innerHTML = sortOpts.map(([v, l]) => `<option value="${v}"${state.invSort === v ? ' selected' : ''}>${l}</option>`).join('');

    const itemId = (it) => s === 'weapons' || s === 'artifacts' ? it.id : it.key;
    $('inv-counter').textContent = `${items.length} shown`;
    $('inv-empty').hidden = items.length > 0;

    let selected = items.find((it) => itemId(it) === state.invSelectedId);
    if (!selected && items.length) { selected = items[0]; state.invSelectedId = itemId(selected); }

    $('inv-grid').innerHTML = items.map((it) => {
      const id = itemId(it);
      const isSel = selected && itemId(selected) === id;
      const isSpot = isSel && state.invSpotlightId && state.invSpotlightId === id;
      const selCls = `${isSel ? ' is-selected' : ''}${isSpot ? ' is-spotlight' : ''}`;
      if (s === 'weapons') {
        const owner = it.equipped_char_key ? charByKey[it.equipped_char_key] : null;
        return `<button class="inv-card${selCls}" data-id="${esc(id)}" type="button">
          <div class="inv-card-art r${it.rarity}">
            <span class="inv-card-ref">R${it.refinement}</span>
            ${owner ? `<span class="inv-card-owner" title="${esc(owner.name)}"><img src="${esc(owner.icon_url)}" alt="${esc(owner.name)}" /></span>` : ''}
            <img src="${esc(it.icon_url)}" alt="${esc(it.name)}" loading="lazy" />
            <div class="inv-card-stars">${stars(it.rarity)}</div>
          </div>
          <div class="inv-card-label">Lv. ${it.level}</div>
        </button>`;
      }
      if (s === 'artifacts') {
        const owner = it.equipped_char_key ? charByKey[it.equipped_char_key] : null;
        const rvChar = state.rvCharKey ? data.charactersByKey.get(state.rvCharKey) : null;
        const badgeText = rvChar && window.IngameTools ? `${window.IngameTools.computeArtifactRv(it, rvChar)}% RV` : `${it.total_cv.toFixed(0)} CV`;
        return `<button class="inv-card${selCls}" data-id="${esc(id)}" type="button">
          <div class="inv-card-art r${it.rarity}">
            <span class="inv-card-ref">${badgeText}</span>
            ${owner ? `<span class="inv-card-owner" title="${esc(owner.name)}"><img src="${esc(owner.icon_url)}" alt="${esc(owner.name)}" /></span>` : ''}
            <img src="${esc(it.icon_url)}" alt="${esc(it.set_name)}" loading="lazy" />
            <div class="inv-card-stars">${stars(it.rarity)}</div>
          </div>
          <div class="inv-card-label">+${it.level}</div>
        </button>`;
      }
      if (s === 'recipes') {
        const badge = it.mastered ? '✓' : (it.unlocked ? `${it.proficiency || 0}/${it.max_proficiency || 0}` : '🔒');
        return `<button class="inv-card${selCls}${!it.unlocked ? ' is-zero' : ''}" data-id="${esc(id)}" type="button" title="${esc(it.name)}">
          <div class="inv-card-art r${it.rarity || 1}">
            <span class="inv-card-ref${it.mastered ? ' is-mastered' : ''}">${badge}</span>
            ${(it.specialties && it.specialties.length) ? `<span class="inv-card-owner" title="Has Character Specialty (${esc(it.specialties[0].character_name || '')})">★</span>` : ''}
            <img src="${esc(it.icon_url)}" alt="${esc(it.name)}" loading="lazy" />
            <div class="inv-card-stars">${stars(it.rarity || 1)}</div>
          </div>
          <div class="inv-card-label">${esc(String(it.name || '').length > 11 ? `${String(it.name).slice(0, 10)}…` : (it.name || ''))}</div>
        </button>`;
      }
      return `<button class="inv-card${selCls}${it.count === 0 ? ' is-zero' : ''}" data-id="${esc(id)}" type="button" title="${esc(it.name)}">
        <div class="inv-card-art r${it.rarity || 1}">
          <img src="${esc(it.icon_url)}" alt="${esc(it.name)}" loading="lazy" />
          <div class="inv-card-stars">${stars(it.rarity || 1)}</div>
        </div>
        <div class="inv-card-label">${Number(it.count || 0).toLocaleString()}</div>
      </button>`;
    }).join('');

    if (state.invSpotlightId && state.invScrollPending) {
      state.invScrollPending = false;
      requestAnimationFrame(() => {
        const target = $('inv-grid').querySelector('.inv-card.is-spotlight');
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    $('inv-grid').querySelectorAll('.inv-card').forEach((btn) => btn.addEventListener('click', () => {
      state.invSelectedId = btn.dataset.id;
      state.invSpotlightId = null;
      syncUrl();
      renderInventoryScreen();
    }));

    const detail = $('inv-detail');
    if (!selected) { detail.innerHTML = ''; return; }
    if (s === 'weapons') detail.innerHTML = renderWeaponDetailCard(selected, true);
    else if (s === 'artifacts') detail.innerHTML = renderArtifactDetailCard(selected, true);
    else if (s === 'recipes') detail.innerHTML = renderRecipeDetailCard(selected);
    else detail.innerHTML = renderMaterialDetailCard(selected);

    detail.querySelectorAll('[data-jump-char]').forEach((b) => b.addEventListener('click', () => selectCharacter(b.dataset.jumpChar, s === 'weapons' ? 'weapons' : s === 'artifacts' ? 'artifacts' : 'profile')));
  }

  // ==================== PARTY SETUP / TEAMS SCREEN ====================
  function renderTeamsScreen() {
    const data = currentData();
    const acctLabel = accountsMeta.accounts.find((a) => a.slug === state.account)?.label || state.account;
    const loadedTeams = window.IngameTools ? window.IngameTools.loadDraftTeams(state.account, data.teams || []) : { teams: data.teams || [], isDraft: false };
    const workingTeams = loadedTeams.teams;
    const draftBadge = $('teams-draft-badge');
    if (draftBadge) {
      draftBadge.textContent = loadedTeams.isDraft ? 'Browser Draft' : 'Synced';
      draftBadge.className = `ig-tool-pill${loadedTeams.isDraft ? ' is-warn' : ' is-ok'}`;
    }
    if (window.IngameTools && $('teams-theater-panel')) {
      window.IngameTools.renderTheaterChecker($('teams-theater-panel'), data, {
        open: state.theaterOpen,
        elements: state.theaterElements,
        onToggleElement: (el) => {
          const cur = [...state.theaterElements];
          if (cur.includes(el)) { if (cur.length > 1) state.theaterElements = cur.filter((x) => x !== el); }
          else { if (cur.length >= 3) cur.shift(); cur.push(el); state.theaterElements = cur; }
          renderTeamsScreen();
        },
      });
    }
    $('hud-breadcrumb').textContent = 'Party Setup / Saved Teams';
    $('hud-sub').textContent = `${acctLabel} · ${workingTeams.length} team${workingTeams.length === 1 ? '' : 's'}`;
    $('hud-crest').innerHTML = INVENTORY_BAG_SVG;

    const modes = ['All', 'boss', 'abyss', 'stygian'];
    const filtersEl = $('teams-filters');
    filtersEl.innerHTML = modes.map((m) => `<button class="inv-chip${state.teamsModeFilter === m ? ' is-active' : ''}" data-tmode="${m}" type="button">${m === 'All' ? 'All Modes' : m[0].toUpperCase() + m.slice(1)}</button>`).join('');
    filtersEl.querySelectorAll('[data-tmode]').forEach((b) => b.addEventListener('click', () => { state.teamsModeFilter = b.dataset.tmode; renderTeamsScreen(); }));

    const q = state.teamsSearch.trim().toLowerCase();
    const teams = workingTeams
      .filter((t) => state.teamsModeFilter === 'All' || t.mode === state.teamsModeFilter)
      .filter((t) => {
        if (!q) return true;
        if ((t.name || '').toLowerCase().includes(q) || (t.archetype || '').toLowerCase().includes(q)) return true;
        return (t.slots || []).some((sl) => {
          const ch = data.charactersByKey.get(sl.char_key);
          return sl.char_key.toLowerCase().includes(q) || (ch && ch.name.toLowerCase().includes(q));
        });
      });

    $('teams-counter').textContent = `${teams.length} team${teams.length === 1 ? '' : 's'}`;
    const emptyEl = $('teams-empty');
    if (!workingTeams.length) {
      emptyEl.textContent = `No saved teams configured for ${acctLabel} yet. Click "+ New Team" to build one.`;
      emptyEl.hidden = false;
      $('teams-list').innerHTML = '';
      return;
    }
    emptyEl.textContent = 'No saved teams match your current filter.';
    emptyEl.hidden = teams.length > 0;

    $('teams-list').innerHTML = teams.map((t) => {
      const isHi = state.teamsHighlightId && state.teamsHighlightId === t.id;
      const analysis = window.IngameTools
        ? window.IngameTools.analyzeTeam(t, workingTeams, data, constantsData, getArtifactMainVal, getWeaponExactStats)
        : { resonances: t.resonances || [], warnings: t.warnings || [] };
      const resonances = (analysis.resonances || []).map((res) => `<span class="team-res-pill">${esc(res)}</span>`).join('');
      const warnings = (analysis.warnings || []);
      const slotCards = (t.slots || []).map((sl) => {
        const ch = data.charactersByKey.get(sl.char_key);
        const wpn = sl.assigned_weapon_id ? data.weaponsById.get(sl.assigned_weapon_id) : null;
        const arts = (sl.assigned_artifact_ids || []).map((id) => data.artifactsById.get(id)).filter(Boolean);
        let er = 100;
        let cv = 0;
        const sets = {};
        for (const a of arts) {
          cv += a.total_cv || 0;
          sets[a.set_key] = sets[a.set_key] || { name: a.set_name, count: 0 };
          sets[a.set_key].count++;
          if (a.main_stat_key === 'enerRech_') er += getArtifactMainVal(a);
          for (const sub of (a.substats || [])) {
            if (!sub.unactivated && sub.key === 'enerRech_') er += sub.value;
          }
        }
        const ws = getWeaponExactStats(wpn);
        if (ws && ws.subKey === 'enerRech_') er += ws.subNum;
        const er2pc = new Set((constantsData && constantsData.ER_2PC_SETS) || []);
        for (const [sk, info] of Object.entries(sets)) {
          if (info.count >= 2 && er2pc.has(sk)) er += 20;
        }
        const targetEr = Number(sl.target_er || 0);
        const erOk = !targetEr || er >= targetEr;
        const erPct = targetEr ? Math.min(100, Math.round((er / targetEr) * 100)) : 100;
        const setSummary = Object.values(sets).sort((a, b) => b.count - a.count)
          .filter((x) => x.count >= 2)
          .map((x) => `${x.count >= 4 ? '4pc' : '2pc'} ${x.name}`).join(' + ') || (sl.artifact_set_goal || []).join(', ') || 'No set';

        return `
          <div class="team-slot-card${ch ? ` el-${esc(ch.element.toLowerCase())}` : ''}">
            <button class="team-slot-head" data-jump-char="${esc(sl.char_key)}" type="button" title="Open ${esc(ch ? ch.name : sl.char_key)}">
              <div class="team-slot-avatar r${ch ? ch.rarity : 4}">
                ${ch ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" loading="lazy" />` : ''}
                ${ch ? `<span class="team-slot-elem">${elemIconHtml(ch.element, 'elem-icon-xs')}</span>` : ''}
              </div>
              <div class="team-slot-title">
                <div class="team-slot-name">${esc(ch ? ch.name : sl.char_key)}</div>
                <div class="team-slot-meta">${ch ? `Lv.${ch.level} · C${ch.constellation}` : 'Missing'} · <span class="team-role">${esc((sl.role || '').replace(/_/g, ' '))}</span></div>
              </div>
            </button>
            ${wpn ? `
              <button class="team-slot-wpn" data-jump-weapon="${esc(wpn.id)}" type="button" title="Inspect ${esc(wpn.name)}">
                <img src="${esc(wpn.icon_url)}" alt="${esc(wpn.name)}" loading="lazy" />
                <span>${esc(wpn.name)}</span>
                <span class="team-wpn-lv">Lv.${wpn.level} R${wpn.refinement}</span>
              </button>
            ` : `<div class="team-slot-wpn is-empty">No weapon assigned</div>`}
            <div class="team-slot-arts">
              <div class="team-art-set">${esc(setSummary)}</div>
              <div class="team-art-metrics"><span>CV ${cv.toFixed(1)}</span><span>${arts.length}/5 pcs</span></div>
              ${targetEr ? `
                <div class="team-er-row">
                  <span class="${erOk ? 'is-ok' : 'is-warn'}">ER ${er.toFixed(1)}% / ${targetEr}%</span>
                  <div class="team-er-bar"><div class="team-er-fill ${erOk ? 'is-ok' : 'is-warn'}" style="width:${erPct}%"></div></div>
                </div>
              ` : ''}
            </div>
            ${sl.slot_notes ? `<div class="team-slot-note">${esc(sl.slot_notes)}</div>` : ''}
          </div>
        `;
      }).join('');

      return `
        <article class="team-card${isHi ? ' is-highlighted' : ''}" data-team-id="${esc(t.id)}">
          <div class="team-card-head">
            <div class="team-card-title-wrap">
              <span class="mode-pill mode-${esc(t.mode || 'boss')}">${esc(t.mode || 'team')}</span>
              <h2 class="team-card-title">${esc(t.name)}</h2>
              ${t.archetype ? `<span class="badge-chip">${esc(t.archetype)}</span>` : ''}
            </div>
            <div class="team-card-actions">
              <div class="team-resonances">${resonances}</div>
              <button class="inv-chip" data-edit-team="${esc(t.id)}" type="button">Edit</button>
              <button class="inv-chip is-danger" data-del-team="${esc(t.id)}" type="button">Delete</button>
            </div>
          </div>
          <div class="team-slots-grid">${slotCards}</div>
          ${warnings.length ? `<div class="team-warnings">${warnings.map((w) => `<div>⚠ ${esc(w)}</div>`).join('')}</div>` : ''}
        </article>
      `;
    }).join('');

    const listEl = $('teams-list');
    listEl.querySelectorAll('[data-jump-char]').forEach((b) => b.addEventListener('click', () => selectCharacter(b.dataset.jumpChar, 'attributes')));
    listEl.querySelectorAll('[data-jump-weapon]').forEach((b) => b.addEventListener('click', () => setScreen('weapons', b.dataset.jumpWeapon)));
    listEl.querySelectorAll('[data-edit-team]').forEach((b) => b.addEventListener('click', () => {
      if (!window.IngameTools) return;
      const team = workingTeams.find((x) => x.id === b.dataset.editTeam);
      if (!team) return;
      window.IngameTools.openTeamEditorModal($('modal-team-editor'), $('modal-team-editor-body'), team, data, {
        onChange: () => { window.IngameTools.saveDraftTeams(state.account, workingTeams); },
        onClose: () => { renderTeamsScreen(); },
      });
    }));
    listEl.querySelectorAll('[data-del-team]').forEach((b) => b.addEventListener('click', () => {
      if (!window.IngameTools) return;
      if (!window.confirm('Delete this team from your browser draft?')) return;
      const next = workingTeams.filter((x) => x.id !== b.dataset.delTeam);
      window.IngameTools.saveDraftTeams(state.account, next);
      renderTeamsScreen();
    }));

    if (state.teamsHighlightId) {
      const target = listEl.querySelector(`[data-team-id="${CSS.escape(state.teamsHighlightId)}"]`);
      if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      state.teamsHighlightId = null;
    }
  }

  // ==================== WISHES / PITY SCREEN ====================
  function renderWishesScreen() {
    const data = currentData();
    const loadedPity = window.IngameTools ? window.IngameTools.loadDraftPity(state.account, data.pity) : { pity: data.pity || { banners: {}, resources: {}, history: [], summary: {} }, isDraft: false };
    const pity = window.IngameTools ? window.IngameTools.enrichPityForRender(loadedPity.pity) : loadedPity.pity;
    const pBadge = $('pity-draft-badge');
    if (pBadge) {
      pBadge.textContent = loadedPity.isDraft ? 'Browser Draft' : 'Synced';
      pBadge.className = `ig-tool-pill${loadedPity.isDraft ? ' is-warn' : ' is-ok'}`;
    }
    if (window.IngameTools && $('wishes-planner-panel')) {
      window.IngameTools.renderPityPlanner($('wishes-planner-panel'), pity, {
        open: state.pityPlannerOpen,
        banner: state.pityPlannerBanner,
        customPulls: state.pityCustomPulls,
        onBannerChange: (b) => { state.pityPlannerBanner = b; state.pityCustomPulls = null; renderWishesScreen(); },
        onPullsChange: (v) => { state.pityCustomPulls = Number.isFinite(v) ? v : 0; renderWishesScreen(); },
      });
    }
    const res = pity.resources || {};
    const sum = pity.summary || {};
    const banners = pity.banners || {};
    const acctLabel = accountsMeta.accounts.find((a) => a.slug === state.account)?.label || state.account;

    $('hud-breadcrumb').textContent = 'Wishes / Pity Tracker';
    $('hud-sub').textContent = `${acctLabel} · ${Number(sum.total_logged || (pity.history || []).length)} logged`;
    $('hud-crest').innerHTML = WISH_STAR_SVG;

    const totalAvail = Number(sum.total_intertwined_pulls || 0) + Number(sum.total_starglitter_pulls || 0);
    const resEl = $('wishes-resources');
    resEl.innerHTML = `
      <div class="wish-kpi-card wish-kpi-primo">
        <div class="wish-kpi-label">Primogems</div>
        <div class="wish-kpi-val">${Number(res.primogems || 0).toLocaleString()}</div>
      </div>
      <div class="wish-kpi-card">
        <div class="wish-kpi-label">Intertwined Fate</div>
        <div class="wish-kpi-val">${Number(res.intertwined_fate || 0).toLocaleString()} <span class="wish-kpi-sub">(${totalAvail} w/ SG)</span></div>
      </div>
      <div class="wish-kpi-card">
        <div class="wish-kpi-label">Acquaint Fate</div>
        <div class="wish-kpi-val">${Number(res.acquaint_fate || 0).toLocaleString()}</div>
      </div>
      <div class="wish-kpi-card">
        <div class="wish-kpi-label">Starglitter</div>
        <div class="wish-kpi-val">${Number(res.starglitter || 0).toLocaleString()} <span class="wish-kpi-sub">(+${Number(sum.total_starglitter_pulls || 0)} pulls)</span></div>
      </div>
      <div class="wish-kpi-card">
        <div class="wish-kpi-label">5★ Pulled</div>
        <div class="wish-kpi-val" style="color:var(--star-gold)">${Number(sum.five_star_count || 0)} <span class="wish-kpi-sub">Avg ${sum.avg_5_pity != null ? Number(sum.avg_5_pity).toFixed(1) : '—'}</span></div>
      </div>
      <div class="wish-kpi-card">
        <div class="wish-kpi-label">50/50 Win Rate</div>
        <div class="wish-kpi-val">${sum.fifty_fifty_win_rate != null ? `${Number(sum.fifty_fifty_win_rate).toFixed(0)}%` : '—'} <span class="wish-kpi-sub">${Number(sum.fifty_fifty_wins || 0)}W / ${Number(sum.fifty_fifty_losses || 0)}L</span></div>
      </div>
    `;

    const bannerDefs = [
      ['character', 'Character Event', 'event'],
      ['weapon', 'Weapon Event', 'weapon'],
      ['chronicled', 'Chronicled Wish', 'chronicled'],
      ['standard', 'Standard Wish', 'standard'],
    ];

    $('wishes-banners').innerHTML = bannerDefs.map(([key, title, cls]) => {
      const b = banners[key] || {};
      const pity5 = Number(b.pity_5 || 0);
      const hard5 = Number(b.hard_pity_5 || 90);
      const soft5 = Number(b.soft_pity_5 || 74);
      const pity4 = Number(b.pity_4 || 0);
      const pct5 = Math.min(100, Math.round((pity5 / hard5) * 100));
      const softPos = Math.min(100, Math.round((soft5 / hard5) * 100));
      const inSoft = pity5 >= soft5;
      const status = String(b.next_5_status || '—');
      const isGuaranteed = /guaranteed/i.test(status);
      const toSoft = Math.max(0, soft5 - pity5);
      const toHard = Math.max(0, hard5 - pity5);
      const ratePct = b.next_5_rate != null ? `${(Number(b.next_5_rate) * 100).toFixed(1)}%` : '—';
      const targetMeta = b.fate_target_key ? weaponsMeta[b.fate_target_key] : null;
      const targetName = targetMeta ? targetMeta.name : b.fate_target_key;
      const extras = [];
      if (key === 'character') {
        if (b.guaranteed_featured_4) extras.push('<span class="wish-extra-pill is-gold">4★ Guaranteed</span>');
        if (b.radiance_counter !== undefined) extras.push(`<span class="wish-extra-pill">Radiance ${Number(b.radiance_counter || 0)}/3</span>`);
      }
      if (key === 'weapon' || key === 'chronicled') {
        const fp = Number(b.fate_points || 0);
        extras.push(`<span class="wish-extra-pill${fp > 0 ? ' is-gold' : ''}">Fate Points ${fp}/1</span>`);
        if (targetName) extras.push(`<span class="wish-extra-pill">Path: ${esc(targetName)}</span>`);
      }

      return `
        <article class="wish-banner-card banner-${cls}">
          <div class="wish-banner-head">
            <h2 class="wish-banner-title">${title}</h2>
            <span class="wish-status-pill${isGuaranteed ? ' is-guaranteed' : ''}">${esc(status)}</span>
          </div>
          <div class="wish-pity-big">
            <span class="wish-pity-num${inSoft ? ' is-soft' : ''}">${pity5}</span>
            <span class="wish-pity-den">/ ${hard5}</span>
            <span class="wish-rate-chip">Rate ${ratePct}</span>
          </div>
          <div class="wish-pity-bar" title="Soft pity starts at ${soft5}">
            <div class="wish-pity-fill${inSoft ? ' is-soft' : ''}" style="width:${pct5}%"></div>
            <div class="wish-soft-mark" style="left:${softPos}%"></div>
          </div>
          <div class="wish-pity-meta">
            <span>4★ Pity: <strong>${pity4}</strong> / 10</span>
            <span>${inSoft ? `In soft pity (${toHard} to hard)` : `${toSoft} to soft · ${toHard} to hard`}</span>
          </div>
          ${extras.length ? `<div class="wish-extras">${extras.join('')}</div>` : ''}
        </article>
      `;
    }).join('');

    const bFilters = [['All', 'All Banners'], ['character', 'Character'], ['weapon', 'Weapon'], ['chronicled', 'Chronicled'], ['standard', 'Standard']];
    const rFilters = [['All', 'All ★'], ['5', '5★'], ['4', '4★']];
    const filtersEl = $('wishes-filters');
    filtersEl.innerHTML = bFilters.map(([k, lbl]) => `<button class="inv-chip${state.wishBannerFilter === k ? ' is-active' : ''}" data-wb="${k}" type="button">${lbl}</button>`).join('')
      + rFilters.map(([k, lbl]) => `<button class="inv-chip${state.wishRarityFilter === k ? ' is-active' : ''}" data-wr="${k}" type="button">${lbl}</button>`).join('');
    filtersEl.querySelectorAll('[data-wb]').forEach((b) => b.addEventListener('click', () => { state.wishBannerFilter = b.dataset.wb; renderWishesScreen(); }));
    filtersEl.querySelectorAll('[data-wr]').forEach((b) => b.addEventListener('click', () => { state.wishRarityFilter = b.dataset.wr; renderWishesScreen(); }));

    const q = state.wishSearch.trim().toLowerCase();
    const outcomeLabels = {
      won_50_50: ['Won 50/50', 'win'],
      lost_50_50: ['Lost 50/50', 'loss'],
      guaranteed: ['Guaranteed', 'win'],
      featured: ['Featured', 'feat'],
      off_banner: ['Off-Banner', 'off'],
      standard: ['Standard', 'std'],
    };

    const history = (pity.history || [])
      .filter((h) => state.wishBannerFilter === 'All' || h.banner === state.wishBannerFilter)
      .filter((h) => state.wishRarityFilter === 'All' || Number(h.rarity) === Number(state.wishRarityFilter))
      .filter((h) => !q || (h.item_name || '').toLowerCase().includes(q) || (h.banner || '').toLowerCase().includes(q) || (h.notes || '').toLowerCase().includes(q) || (h.outcome || '').toLowerCase().includes(q));

    $('wishes-counter').textContent = `${history.length} pull${history.length === 1 ? '' : 's'}`;
    const emptyEl = $('wishes-empty');
    if (!(pity.history || []).length) {
      emptyEl.textContent = `No pulls logged for ${acctLabel} yet. All pity counters are currently at 0.`;
      emptyEl.hidden = false;
      $('wishes-history').innerHTML = '';
      return;
    }
    emptyEl.textContent = 'No pulls match your current filters.';
    emptyEl.hidden = history.length > 0;

    $('wishes-history').innerHTML = history.map((h) => {
      const [outLbl, outCls] = outcomeLabels[h.outcome] || [h.outcome || '—', 'std'];
      const ownedChar = h.item_type === 'character' ? data.charactersByKey.get(h.item_key) : null;
      const ownedWpn = h.item_type === 'weapon' ? data.weapons.find((w) => w.key === h.item_key) : null;
      const pityCls = h.rarity === 5 ? (h.pity < 40 ? 'is-early' : h.pity >= 74 ? 'is-late' : 'is-mid') : '';
      const clickableAttr = ownedChar
        ? `data-jump-char="${esc(ownedChar.key)}"`
        : (ownedWpn ? `data-jump-weapon="${esc(ownedWpn.id)}"` : '');
      return `
        <div class="wish-hist-row r${h.rarity || 4}${clickableAttr ? ' is-clickable' : ''}" ${clickableAttr}${clickableAttr ? ' role="button" tabindex="0"' : ''}>
          <div class="wish-hist-icon r${h.rarity || 4}">
            ${h.icon_url ? `<img src="${esc(h.icon_url)}" alt="${esc(h.item_name)}" loading="lazy" />` : ''}
          </div>
          <div class="wish-hist-main">
            <div class="wish-hist-name">${esc(h.item_name)} <span class="wish-hist-stars">${stars(h.rarity || 4)}</span></div>
            <div class="wish-hist-sub">${esc(h.date || '—')} · ${esc(h.banner || '—')}${h.notes ? ` · ${esc(h.notes)}` : ''}</div>
          </div>
          <span class="wish-outcome-pill out-${outCls}">${esc(outLbl)}</span>
          <span class="wish-pity-pill ${pityCls}">Pity ${Number(h.pity || 0)}</span>
          <button class="wish-del-btn" data-del-pull="${esc(h.id || '')}" type="button" title="Delete pull from draft">✕</button>
        </div>
      `;
    }).join('');

    const histEl = $('wishes-history');
    histEl.querySelectorAll('[data-jump-char]').forEach((b) => b.addEventListener('click', (e) => { if (e.target.closest('[data-del-pull]')) return; selectCharacter(b.dataset.jumpChar, 'attributes'); }));
    histEl.querySelectorAll('[data-jump-weapon]').forEach((b) => b.addEventListener('click', (e) => { if (e.target.closest('[data-del-pull]')) return; setScreen('weapons', b.dataset.jumpWeapon); }));
    histEl.querySelectorAll('[data-del-pull]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!window.IngameTools || !b.dataset.delPull) return;
      loadedPity.pity.history = loadedPity.pity.history.filter((x) => x.id !== b.dataset.delPull);
      window.IngameTools.saveDraftPity(state.account, loadedPity.pity);
      renderWishesScreen();
    }));
  }

  // ==================== SIDE-BY-SIDE COMPARE MODAL ====================
  async function openCompareModal(mode = null, preKeyA = null) {
    if (mode) state.cmpMode = mode;
    if (!state.cmpAcctA) state.cmpAcctA = state.account;
    if (!state.cmpAcctB) state.cmpAcctB = state.account;
    $('cmp-acct-a').value = state.cmpAcctA;
    $('cmp-acct-b').value = state.cmpAcctB;
    document.querySelectorAll('.cmp-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.cmode === state.cmpMode));
    await Promise.all([loadAccountData(state.cmpAcctA), loadAccountData(state.cmpAcctB)]);
    populateComparePickers(preKeyA);
    renderCompareGrid();
    $('modal-compare').hidden = false;
  }

  function populateComparePickers(preKeyA = null) {
    const dA = dataCache.get(state.cmpAcctA);
    const dB = dataCache.get(state.cmpAcctB);
    const opts = (d) => {
      if (state.cmpMode === 'characters') return [...d.characters].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).map((c) => [c.key, `${c.name} (Lv.${c.level} C${c.constellation})`]);
      if (state.cmpMode === 'weapons') return [...d.weapons].sort((a, b) => b.level - a.level || b.rarity - a.rarity).map((w) => [w.id, `${w.name} (Lv.${w.level} R${w.refinement}${w.equipped_char_key ? ` · ${w.equipped_char_key}` : ''})`]);
      return [...d.artifacts].sort((a, b) => b.total_cv - a.total_cv).map((a) => [a.id, `${a.set_name} ${a.slot_key} +${a.level} (${a.total_cv} CV)`]);
    };
    const oA = opts(dA), oB = opts(dB);
    if (preKeyA && oA.some(([k]) => k === preKeyA)) state.cmpItemA = preKeyA;
    if (!oA.some(([k]) => k === state.cmpItemA)) state.cmpItemA = oA[0]?.[0];
    if (!oB.some(([k]) => k === state.cmpItemB)) state.cmpItemB = oB[1]?.[0] || oB[0]?.[0];
    $('cmp-item-a').innerHTML = oA.map(([k, l]) => `<option value="${esc(k)}"${k === state.cmpItemA ? ' selected' : ''}>${esc(l)}</option>`).join('');
    $('cmp-item-b').innerHTML = oB.map(([k, l]) => `<option value="${esc(k)}"${k === state.cmpItemB ? ' selected' : ''}>${esc(l)}</option>`).join('');
  }

  function cmpClass(a, b) { return a > b ? 'cmp-delta-win' : a < b ? 'cmp-delta-lose' : ''; }

  function renderCompareGrid() {
    const dA = dataCache.get(state.cmpAcctA);
    const dB = dataCache.get(state.cmpAcctB);
    const grid = $('compare-grid');
    if (state.cmpMode === 'characters') {
      const cA = dA.characters.find((c) => c.key === state.cmpItemA);
      const cB = dB.characters.find((c) => c.key === state.cmpItemB);
      if (!cA || !cB) { grid.innerHTML = ''; return; }
      const gA = computeCharGearStats(dA, cA);
      const gB = computeCharGearStats(dB, cB);
      const col = (c, g, og, acct) => `
        <div class="cmp-col">
          <div class="cmp-header">
            <img src="${esc(c.icon_url)}" alt="${esc(c.name)}" />
            <div><div style="font-weight:700;font-size:17px">${esc(c.name)}</div><div style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:4px">${esc(acct)} · ${elemIconHtml(c.element)}${esc(c.element)} ${esc(c.weapon_type)} · ${stars(c.rarity)}</div></div>
          </div>
          <div class="stat-table">
            <div class="stat-row"><span class="stat-label">Level</span><span class="stat-val ${cmpClass(c.level, og.c.level)}">${c.level} / ${maxLvForAsc(c.ascension)}</span></div>
            <div class="stat-row"><span class="stat-label">Constellation</span><span class="stat-val ${cmpClass(c.constellation, og.c.constellation)}">C${c.constellation}</span></div>
            <div class="stat-row"><span class="stat-label">Talents</span><span class="stat-val">${c.talents.auto} / ${c.talents.skill} / ${c.talents.burst}</span></div>
            <div class="stat-row"><span class="stat-label">Weapon</span><span class="stat-val" style="font-size:12px">${g.wpn ? `${esc(g.wpn.name)} Lv.${g.wpn.level} R${g.wpn.refinement}` : 'None'}</span></div>
            <div class="stat-row"><span class="stat-label">Total CV</span><span class="stat-val ${cmpClass(g.totalCv, og.g.totalCv)}">${g.totalCv.toFixed(1)}</span></div>
            <div class="stat-row"><span class="stat-label">CRIT Rate *</span><span class="stat-val ${cmpClass(g.totals.critRate_, og.g.totals.critRate_)}">${g.totals.critRate_.toFixed(1)}%</span></div>
            <div class="stat-row"><span class="stat-label">CRIT DMG *</span><span class="stat-val ${cmpClass(g.totals.critDMG_, og.g.totals.critDMG_)}">${g.totals.critDMG_.toFixed(1)}%</span></div>
            <div class="stat-row"><span class="stat-label">Energy Recharge *</span><span class="stat-val ${cmpClass(g.totals.enerRech_, og.g.totals.enerRech_)}">${g.totals.enerRech_.toFixed(1)}%</span></div>
            <div class="stat-row"><span class="stat-label">Elemental Mastery *</span><span class="stat-val ${cmpClass(g.totals.eleMas, og.g.totals.eleMas)}">${Math.round(g.totals.eleMas)}</span></div>
          </div>
        </div>`;
      grid.innerHTML = col(cA, gA, { c: cB, g: gB }, state.cmpAcctA) + col(cB, gB, { c: cA, g: gA }, state.cmpAcctB);
    } else if (state.cmpMode === 'weapons') {
      const wA = dA.weapons.find((w) => w.id === state.cmpItemA);
      const wB = dB.weapons.find((w) => w.id === state.cmpItemB);
      if (!wA || !wB) { grid.innerHTML = ''; return; }
      const sA = getWeaponExactStats(wA);
      const sB = getWeaponExactStats(wB);
      const sameSub = sA && sB && sA.subKey && sA.subKey === sB.subKey;
      const wpnCmp = (w, s, ow, os) => `
        <div class="cmp-col">
          <div class="stat-table cmp-summary-table">
            <div class="stat-row"><span class="stat-label">Rarity</span><span class="stat-val ${cmpClass(w.rarity, ow.rarity)}">${stars(w.rarity)}</span></div>
            <div class="stat-row"><span class="stat-label">Level</span><span class="stat-val ${cmpClass(w.level, ow.level)}">${w.level} / ${maxLvForAsc(w.ascension)}</span></div>
            <div class="stat-row"><span class="stat-label">Refinement</span><span class="stat-val ${cmpClass(w.refinement, ow.refinement)}">R${w.refinement}</span></div>
            <div class="stat-row"><span class="stat-label">Base ATK</span><span class="stat-val ${s && os ? cmpClass(s.baseAtk, os.baseAtk) : ''}">${s ? s.baseAtk : '—'}</span></div>
            <div class="stat-row"><span class="stat-label">${esc(s ? s.subLabel : 'Substat')}</span><span class="stat-val ${sameSub ? cmpClass(s.subNum, os.subNum) : ''}">${s ? esc(s.subText) : '—'}</span></div>
          </div>
          ${renderWeaponDetailCard(w, false)}
        </div>`;
      grid.innerHTML = wpnCmp(wA, sA, wB, sB) + wpnCmp(wB, sB, wA, sA);
    } else {
      const aA = dA.artifacts.find((a) => a.id === state.cmpItemA);
      const aB = dB.artifacts.find((a) => a.id === state.cmpItemB);
      if (!aA || !aB) { grid.innerHTML = ''; return; }
      const sameMain = aA.main_stat_key === aB.main_stat_key;
      const mA = getArtifactMainVal(aA);
      const mB = getArtifactMainVal(aB);
      const artCmp = (a, ma, oa, oma) => `
        <div class="cmp-col">
          <div class="stat-table cmp-summary-table">
            <div class="stat-row"><span class="stat-label">Rarity</span><span class="stat-val ${cmpClass(a.rarity, oa.rarity)}">${stars(a.rarity)}</span></div>
            <div class="stat-row"><span class="stat-label">Level</span><span class="stat-val ${cmpClass(a.level, oa.level)}">+${a.level}</span></div>
            <div class="stat-row"><span class="stat-label">Total CV</span><span class="stat-val ${cmpClass(a.total_cv || 0, oa.total_cv || 0)}">${Number(a.total_cv || 0).toFixed(1)}</span></div>
            <div class="stat-row"><span class="stat-label">Substat CV</span><span class="stat-val ${cmpClass(a.substat_cv || 0, oa.substat_cv || 0)}">${Number(a.substat_cv || 0).toFixed(1)}</span></div>
            <div class="stat-row"><span class="stat-label">${esc(STAT_LABELS[a.main_stat_key] || a.main_stat_key)}</span><span class="stat-val ${sameMain ? cmpClass(ma, oma) : ''}">${fmtMainVal(a)}</span></div>
          </div>
          ${renderArtifactDetailCard(a, false)}
        </div>`;
      grid.innerHTML = artCmp(aA, mA, aB, mB) + artCmp(aB, mB, aA, mA);
    }
  }

  // ==================== MAIN RENDER & EVENTS ====================
  function render() {
    if (state.screen === 'characters') renderCharactersScreen();
    else if (state.screen === 'teams') renderTeamsScreen();
    else if (state.screen === 'wishes') renderWishesScreen();
    else renderInventoryScreen();
  }

  function stepChar(delta) {
    const list = getFilteredChars();
    if (!list.length) return;
    const idx = Math.max(0, list.findIndex((c) => c.key === state.charKey));
    const next = list[(idx + delta + list.length) % list.length];
    selectCharacter(next.key);
  }

  function stepCharTab(delta) {
    const idx = CHAR_TABS.indexOf(state.charTab);
    state.charTab = CHAR_TABS[(idx + delta + CHAR_TABS.length) % CHAR_TABS.length];
    syncUrl();
    renderCharactersScreen();
  }

  function bindEvents() {
    $('account-select').addEventListener('change', async (e) => {
      state.account = e.target.value;
      await loadAccountData(state.account);
      state.charKey = null;
      state.invSelectedId = null;
      syncUrl();
      render();
    });

    document.querySelectorAll('button[data-screen]').forEach((b) => b.addEventListener('click', () => setScreen(b.dataset.screen)));
    document.querySelectorAll('.char-menu-btn').forEach((b) => b.addEventListener('click', () => { state.charTab = b.dataset.ctab; syncUrl(); renderCharactersScreen(); }));
    $('btn-char-prev-key').addEventListener('click', () => stepChar(-1));
    $('btn-char-next-key').addEventListener('click', () => stepChar(1));
    $('btn-arrow-prev').addEventListener('click', () => stepChar(-1));
    $('btn-arrow-next').addEventListener('click', () => stepChar(1));
    $('btn-tab-prev').addEventListener('click', () => stepCharTab(-1));
    $('btn-tab-next').addEventListener('click', () => stepCharTab(1));
    $('char-search').addEventListener('input', (e) => { state.charSearch = e.target.value; renderCharactersScreen(); });
    $('inv-search').addEventListener('input', (e) => { state.invSearch = e.target.value; renderInventoryScreen(); });
    $('inv-sort').addEventListener('change', (e) => { state.invSort = e.target.value; renderInventoryScreen(); });
    if ($('inv-rv-char')) $('inv-rv-char').addEventListener('change', (e) => { state.rvCharKey = e.target.value; renderInventoryScreen(); });
    if ($('teams-search')) $('teams-search').addEventListener('input', (e) => { state.teamsSearch = e.target.value; renderTeamsScreen(); });
    if ($('wishes-search')) $('wishes-search').addEventListener('input', (e) => { state.wishSearch = e.target.value; renderWishesScreen(); });

    const createTeam = (slotCount, mode, title) => {
      if (!window.IngameTools) return;
      const data = currentData();
      const loaded = window.IngameTools.loadDraftTeams(state.account, data.teams || []);
      const starters = [...data.characters].sort((a, b) => b.level - a.level).slice(0, slotCount);
      const team = {
        id: `team_${Date.now()}`,
        name: title,
        mode,
        abyss_pair_id: null,
        archetype: 'Custom',
        slots: starters.map((c, idx) => ({
          slot_index: idx + 1,
          char_key: c.key,
          role: idx === 0 ? 'on_field_dps' : 'flex',
          target_er: c.team_meta?.default_er_target || 140,
          assigned_weapon_id: c.equipped_weapon_id || null,
          artifact_set_goal: [],
          assigned_artifact_ids: data.artifacts.filter((a) => a.equipped_char_key === c.key).map((a) => a.id),
          slot_notes: '',
        })),
        rotation: [],
        notes: '',
      };
      loaded.teams.unshift(team);
      window.IngameTools.saveDraftTeams(state.account, loaded.teams);
      renderTeamsScreen();
      window.IngameTools.openTeamEditorModal($('modal-team-editor'), $('modal-team-editor-body'), team, data, {
        onChange: () => { window.IngameTools.saveDraftTeams(state.account, loaded.teams); },
        onClose: () => { renderTeamsScreen(); },
      });
    };
    if ($('btn-team-new')) $('btn-team-new').addEventListener('click', () => createTeam(4, 'boss', 'New Team'));
    if ($('btn-team-stygian')) $('btn-team-stygian').addEventListener('click', () => createTeam(3, 'stygian', 'Stygian Trio'));
    if ($('btn-team-theater')) $('btn-team-theater').addEventListener('click', () => { state.theaterOpen = !state.theaterOpen; renderTeamsScreen(); });
    if ($('btn-team-reset')) $('btn-team-reset').addEventListener('click', () => { if (window.IngameTools) { window.IngameTools.clearDraftTeams(state.account); renderTeamsScreen(); } });
    if ($('btn-team-export')) $('btn-team-export').addEventListener('click', () => {
      if (!window.IngameTools) return;
      const loaded = window.IngameTools.loadDraftTeams(state.account, currentData().teams || []);
      window.IngameTools.exportTeamsJson(state.account, loaded.teams);
    });

    if ($('btn-pity-log')) $('btn-pity-log').addEventListener('click', () => {
      if (!window.IngameTools) return;
      const data = currentData();
      const loaded = window.IngameTools.loadDraftPity(state.account, data.pity);
      window.IngameTools.openPityLoggerModal($('modal-pity-logger'), $('modal-pity-logger-body'), loaded.pity, data, {
        onSaved: () => { window.IngameTools.saveDraftPity(state.account, loaded.pity); renderWishesScreen(); },
      });
    });
    if ($('btn-pity-planner')) $('btn-pity-planner').addEventListener('click', () => { state.pityPlannerOpen = !state.pityPlannerOpen; renderWishesScreen(); });
    if ($('btn-pity-reset')) $('btn-pity-reset').addEventListener('click', () => { if (window.IngameTools) { window.IngameTools.clearDraftPity(state.account); state.pityCustomPulls = null; renderWishesScreen(); } });
    if ($('btn-pity-export')) $('btn-pity-export').addEventListener('click', () => {
      if (!window.IngameTools) return;
      const loaded = window.IngameTools.loadDraftPity(state.account, currentData().pity);
      window.IngameTools.exportPityJson(state.account, loaded.pity);
    });
    if ($('btn-pity-import')) $('btn-pity-import').addEventListener('click', () => $('pity-import-input')?.click());
    if ($('pity-import-input')) $('pity-import-input').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f || !window.IngameTools) return;
      try {
        const parsed = JSON.parse(await f.text());
        window.IngameTools.saveDraftPity(state.account, parsed);
        renderWishesScreen();
      } catch { /* ignore bad JSON */ }
      e.target.value = '';
    });

    $('btn-open-compare').addEventListener('click', () => openCompareModal(state.screen === 'characters' ? 'characters' : state.screen === 'weapons' ? 'weapons' : state.screen === 'artifacts' ? 'artifacts' : 'characters'));
    $('btn-compare-current').addEventListener('click', () => openCompareModal('characters', state.charKey));
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { $(b.dataset.close).hidden = true; }));
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));

    document.querySelectorAll('.cmp-tab').forEach((b) => b.addEventListener('click', async () => {
      state.cmpMode = b.dataset.cmode;
      document.querySelectorAll('.cmp-tab').forEach((x) => x.classList.toggle('is-active', x === b));
      populateComparePickers();
      renderCompareGrid();
    }));
    ['cmp-acct-a', 'cmp-acct-b'].forEach((id) => $(id).addEventListener('change', async (e) => {
      if (id === 'cmp-acct-a') state.cmpAcctA = e.target.value; else state.cmpAcctB = e.target.value;
      await loadAccountData(e.target.value);
      populateComparePickers();
      renderCompareGrid();
    }));
    ['cmp-item-a', 'cmp-item-b'].forEach((id) => $(id).addEventListener('change', (e) => {
      if (id === 'cmp-item-a') state.cmpItemA = e.target.value; else state.cmpItemB = e.target.value;
      renderCompareGrid();
    }));

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (e.key === 'Escape') {
        $('modal-details').hidden = true;
        $('modal-compare').hidden = true;
        if ($('modal-scan')) $('modal-scan').hidden = true;
        if ($('modal-ext')) $('modal-ext').hidden = true;
        if ($('modal-team-editor')) $('modal-team-editor').hidden = true;
        if ($('modal-pity-logger')) $('modal-pity-logger').hidden = true;
        return;
      }
      if (!$('modal-compare').hidden || !$('modal-details').hidden || ($('modal-scan') && !$('modal-scan').hidden) || ($('modal-ext') && !$('modal-ext').hidden) || ($('modal-team-editor') && !$('modal-team-editor').hidden) || ($('modal-pity-logger') && !$('modal-pity-logger').hidden)) return;
      const k = e.key.toLowerCase();
      if (k === 'c') { openCompareModal(state.screen === 'weapons' ? 'weapons' : state.screen === 'artifacts' ? 'artifacts' : 'characters', state.charKey); return; }
      if (state.screen === 'characters') {
        if (k === 'q' || e.key === 'ArrowLeft') stepChar(-1);
        else if (k === 'e' || e.key === 'ArrowRight') stepChar(1);
        else if (k === 'w' || e.key === 'ArrowUp') { e.preventDefault(); stepCharTab(-1); }
        else if (k === 's' || e.key === 'ArrowDown') { e.preventDefault(); stepCharTab(1); }
      }
    });
  }

  async function init() {
    [accountsMeta, constantsData, constellationsData, talentsData, weaponsMeta] = await Promise.all([
      fetch('./data/accounts.json').then((r) => r.json()),
      fetch('./data/constants.json').then((r) => r.json()),
      fetch('./data/constellations.json').then((r) => r.ok ? r.json() : {}).catch(() => ({})),
      fetch('./data/talents.json').then((r) => r.ok ? r.json() : {}).catch(() => ({})),
      fetch('./data/weapons-meta.json').then((r) => r.ok ? r.json() : {}).catch(() => ({})),
    ]);
    const params = new URLSearchParams(location.search);
    const reqAcct = params.get('account');
    if (reqAcct && accountsMeta.accounts.some((a) => a.slug === reqAcct)) {
      state.account = reqAcct;
    } else {
      state.account = accountsMeta.default_account;
      if (location.hostname === '127.0.0.1' || location.hostname === 'localhost') {
        try {
          const h = await fetch('/api/live-health', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
          const det = h && h.detected_account;
          if (det && det.detected && det.slug && accountsMeta.accounts.some((a) => a.slug === det.slug)) {
            state.account = det.slug;
          }
        } catch {
          // Ignore when served without live_map API.
        }
      }
    }
    renderAccountSelect();
    await loadAccountData(state.account);
    const reqChar = params.get('char');
    const reqTab = params.get('tab');
    const reqScreen = params.get('screen');
    const reqItem = params.get('item');
    const acctData = currentData();
    if (reqChar && acctData && acctData.charactersByKey.has(reqChar)) state.charKey = reqChar;
    if (reqTab && CHAR_TABS.includes(reqTab)) state.charTab = reqTab;
    bindEvents();
    initExtensionStatus();
    initLocalScannerUi();
    if (reqScreen && ALL_SCREENS.includes(reqScreen)) setScreen(reqScreen, reqItem || null);
    else { syncUrl(); render(); }
  }

  function initExtensionStatus() {
    const badge = $('ext-status-badge');
    const label = $('ext-status-label');
    if (!badge || !label) return;

    const extState = {
      installed: false,
      installedVersion: null,
      serverConnected: false,
      serverVersion: null,
      serverLastSeenS: null,
      installPath: 'tools/hoyolab_live_bridge/',
      isLocalhost: location.hostname === '127.0.0.1' || location.hostname === 'localhost',
      checkedOnce: false,
    };

    const modal = $('modal-ext');
    const modalStatus = $('ext-modal-status');
    const pathInput = $('ext-path-input');
    const copyPathBtn = $('ext-btn-copy-path');
    const copyUrlBtn = $('ext-btn-copy-chrome-url');
    const openFolderBtn = $('ext-btn-open-folder');
    const actionMsg = $('ext-action-msg');

    const flashMsg = (msg) => {
      if (!actionMsg) return;
      actionMsg.textContent = msg;
      actionMsg.hidden = false;
      clearTimeout(flashMsg._t);
      flashMsg._t = setTimeout(() => { actionMsg.hidden = true; }, 3200);
    };

    const updateModalContent = () => {
      if (pathInput) pathInput.value = extState.installPath;
      if (openFolderBtn) openFolderBtn.hidden = !extState.isLocalhost;
      if (!modalStatus) return;
      modalStatus.classList.remove('is-idle', 'is-ok', 'is-warning');
      if (extState.installed) {
        modalStatus.classList.add('is-ok');
        const v = extState.installedVersion ? `v${extState.installedVersion}` : 'installed';
        const syncMsg = extState.serverConnected
          ? 'Actively connected to Live Map Sync.'
          : 'Ready — open HoYoLAB Interactive Map to start live sync.';
        modalStatus.textContent = `Detected ${v} in this browser. ${syncMsg}`;
      } else if (extState.serverConnected) {
        modalStatus.classList.add('is-ok');
        const v = extState.serverVersion ? `v${extState.serverVersion}` : '';
        modalStatus.textContent = `Active in Chrome ${v} (last seen ${extState.serverLastSeenS ?? 0}s ago). Reload in chrome://extensions to enable direct detection here.`;
      } else {
        modalStatus.classList.add('is-warning');
        modalStatus.textContent = 'Extension not detected yet. Follow the quick one-time steps below to load it into Chrome.';
      }
    };

    const renderBadge = () => {
      badge.classList.remove('is-checking', 'is-installed', 'is-connected', 'is-missing');
      if (extState.installed) {
        badge.classList.add('is-installed');
        const v = extState.installedVersion ? ` v${extState.installedVersion}` : '';
        label.textContent = `Ext${v}`;
        const connNote = extState.serverConnected ? ' · Live Map Sync active' : ' · Idle (open HoYoLAB map to sync)';
        badge.title = `Live Map Sync extension installed${v}${connNote}. Click for details.`;
      } else if (extState.serverConnected) {
        badge.classList.add('is-connected');
        const v = extState.serverVersion ? ` v${extState.serverVersion}` : '';
        label.textContent = 'Ext Active';
        badge.title = `Live Map Sync extension connected via Chrome${v} (seen ${extState.serverLastSeenS ?? 0}s ago). Click for details.`;
      } else if (extState.checkedOnce) {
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
      extState.installed = true;
      extState.installedVersion = version || extState.installedVersion || null;
      extState.checkedOnce = true;
      renderBadge();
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
          location.origin,
        );
      } catch {
        // Ignore postMessage errors (e.g. file:// origin).
      }
    };

    const pollHealth = async () => {
      if (!extState.isLocalhost) {
        extState.checkedOnce = true;
        renderBadge();
        return;
      }
      try {
        const resp = await fetch('/api/live-health', { cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          const ext = data && data.extension;
          if (ext && typeof ext === 'object') {
            extState.serverConnected = Boolean(ext.connected);
            extState.serverVersion = ext.version || null;
            extState.serverLastSeenS = typeof ext.last_seen_s === 'number' ? ext.last_seen_s : null;
            if (ext.install_path) extState.installPath = ext.install_path;
          }
          const acctSel = $('account-select');
          const det = data && data.detected_account;
          if (acctSel && det) {
            acctSel.classList.remove('is-ingame-match', 'is-ingame-mismatch', 'is-ingame-unbound');
            if (det.detected && det.slug) {
              if (det.slug === state.account) {
                acctSel.classList.add('is-ingame-match');
                acctSel.title = `Detected in-game account: ${det.label || det.slug} (${det.method || 'live'})`;
              } else {
                acctSel.classList.add('is-ingame-mismatch');
                acctSel.title = `In-game is ${det.label || det.slug} (${det.slug}) — click Update Data to switch`;
              }
            } else if (det.uid_present && !det.bound) {
              acctSel.classList.add('is-ingame-unbound');
              acctSel.title = 'In-game login is not bound yet — open Update Data to bind';
            } else {
              acctSel.title = 'Switch account';
            }
          }
        }
      } catch {
        // Local server unreachable (e.g. static preview).
      } finally {
        extState.checkedOnce = true;
        renderBadge();
      }
    };

    badge.addEventListener('click', () => {
      updateModalContent();
      if (modal) modal.hidden = false;
    });

    if (copyPathBtn) {
      copyPathBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(extState.installPath);
          flashMsg('Extension folder path copied to clipboard.');
        } catch {
          if (pathInput) {
            pathInput.select();
            document.execCommand('copy');
            flashMsg('Extension folder path copied.');
          }
        }
      });
    }

    if (copyUrlBtn) {
      copyUrlBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText('chrome://extensions');
          flashMsg("Copied chrome://extensions — paste it into Chrome's address bar.");
        } catch {
          flashMsg("Open chrome://extensions in Chrome's address bar.");
        }
      });
    }

    if (openFolderBtn) {
      openFolderBtn.addEventListener('click', async () => {
        try {
          const resp = await fetch('/api/open-extension-folder', { method: 'POST' });
          flashMsg(resp.ok ? 'Opened extension folder in Explorer.' : 'Could not open folder — use Copy Folder Path.');
        } catch {
          flashMsg('Local Live Map Sync server not reachable.');
        }
      });
    }

    ping();
    setTimeout(ping, 350);
    setTimeout(() => { extState.checkedOnce = true; renderBadge(); }, 600);
    pollHealth();
    if (extState.isLocalhost) setInterval(pollHealth, 15000);
  }

  function initLocalScannerUi() {
    const openBtn = $('btn-open-scan');
    const modal = $('modal-scan');
    if (!openBtn || !modal) return;
    if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;

    const BLOCKED = new Set(['login_screen', 'dialogue', 'domain', 'domain_hud', 'shooting_range', 'edge_of_survival', 'game_hidden']);
    const CLOSABLE = new Set([
      'character', 'inventory', 'paimon_menu', 'settings', 'wish', 'battle_pass', 'events',
      'quests', 'cooking', 'crafting', 'forging', 'adventurer_handbook', 'archive', 'coop',
      'shop', 'tcg', 'serenitea_pot', 'party_setup', 'dressing_room', 'enhance',
      'training_guide', 'miliastra', 'mail', 'achievements', 'friends', 'notices',
      'reputation', 'feedback', 'time', 'camera',
    ]);
    let pollTimer = null;
    let wasRunning = false;
    let lastBlocked = false;
    let lastScreenId = '';

    const setButtonsDisabled = (disabled) => {
      modal.querySelectorAll('[data-scan-action]').forEach((b) => { b.disabled = disabled; });
    };

    const renderScanStatus = (st) => {
      const box = $('scan-status-box');
      if (!box || !st) return;
      box.classList.remove('is-idle', 'is-running', 'is-ok', 'is-warning', 'is-error');
      const cls = st.running ? 'is-running' : (st.status === 'ok' ? 'is-ok' : st.status === 'warning' ? 'is-warning' : st.status === 'error' ? 'is-error' : 'is-idle');
      box.classList.add(cls);
      box.textContent = st.summary || 'Ready — approve the Windows UAC prompt and avoid moving mouse/keyboard while scanning.';
      setButtonsDisabled(Boolean(st.running) || lastBlocked);
    };

    const renderDetectedAccount = (det) => {
      const el = $('scan-acct-detect');
      if (!el || !det) return;
      el.innerHTML = '';
      el.className = 'scan-acct-detect';
      el.hidden = false;
      if (det.detected && det.slug) {
        if (det.slug === state.account) {
          el.classList.add('is-match');
          el.textContent = '· In-Game';
        } else {
          el.classList.add('is-mismatch');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'scan-inline-btn';
          btn.textContent = `In-Game: ${det.label || det.slug} — Switch`;
          btn.addEventListener('click', async () => {
            state.account = det.slug;
            $('account-select').value = det.slug;
            await loadAccountData(state.account);
            state.charKey = null;
            state.invSelectedId = null;
            syncUrl();
            render();
            const acct = accountsMeta.accounts.find((a) => a.slug === state.account);
            if ($('scan-acct-name')) $('scan-acct-name').textContent = acct ? `${acct.label} (${acct.slug})` : state.account;
            renderDetectedAccount(det);
          });
          el.appendChild(btn);
        }
      } else if (det.uid_present && !det.bound) {
        el.classList.add('is-unbound');
        const acct = accountsMeta.accounts.find((a) => a.slug === state.account);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scan-inline-btn';
        btn.textContent = `Bind login to ${acct ? acct.label : state.account}`;
        btn.addEventListener('click', async () => {
          try {
            const r = await fetch('/api/bind-account', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ account: state.account }),
            });
            const data = await r.json();
            if (r.ok && data.ok) {
              renderDetectedAccount({ detected: true, slug: data.slug, label: data.label, uid_present: true, bound: true });
            }
          } catch {
            // Ignore errors.
          }
        });
        el.appendChild(btn);
      } else {
        el.hidden = true;
      }
    };

    const pollScreen = async () => {
      const pill = $('scan-screen-pill');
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
        openBtn.hidden = false;
        if (wasRunning && !st.running && (st.status === 'ok' || st.status === 'warning') && st.account) {
          dataCache.delete(st.account);
          if (st.account === state.account) {
            await loadAccountData(state.account);
            render();
          }
        }
        wasRunning = Boolean(st.running);
        if (!modal.hidden) renderScanStatus(st);
      } catch {
        // Static preview server without live_map API.
      }
    };

    const startPolling = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (modal.hidden && !wasRunning) return;
        if (!modal.hidden) pollScreen();
        pollScan();
      }, 2000);
    };

    const SCREEN_TO_SCAN_ACTION = {
      weapons: 'weapons',
      artifacts: 'artifacts',
      materials: 'materials',
      devitems: 'dev_items',
      recipes: 'recipes',
      characters: 'team',
      teams: 'team',
    };

    openBtn.addEventListener('click', () => {
      const acct = accountsMeta.accounts.find((a) => a.slug === state.account);
      if ($('scan-acct-name')) {
        $('scan-acct-name').textContent = acct ? `${acct.label} (${acct.slug})` : state.account;
      }
      const matchAction = SCREEN_TO_SCAN_ACTION[state.screen] || null;
      modal.querySelectorAll('[data-scan-action]').forEach((b) => {
        b.classList.toggle('is-current-tab', b.dataset.scanAction === matchAction);
      });
      const recipeHint = $('scan-recipe-hint');
      if (recipeHint) recipeHint.hidden = matchAction !== 'recipes';
      modal.hidden = false;
      pollScreen();
      pollScan();
      startPolling();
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
        const box = $('scan-status-box');
        if (box) {
          box.className = 'scan-status-box is-running';
          box.textContent = `Starting ${btn.querySelector('strong').textContent} (${state.account}) — approve the UAC prompt…`;
        }
        try {
          const resp = await fetch('/api/scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, account: state.account }),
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

  init().catch((err) => {
    console.error('Failed to initialize In-Game Archive:', err);
    $('hud-breadcrumb').textContent = 'Load Error';
    $('hud-sub').textContent = String(err.message || err);
  });
})();

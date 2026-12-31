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

  const MAIN_STAT_MAX = {
    5: { hp: 4780, atk: 311, hp_: 46.6, atk_: 46.6, def_: 58.3, eleMas: 186.5, enerRech_: 51.8, heal_: 35.9, critRate_: 31.1, critDMG_: 62.2, anemo_dmg_: 46.6, cryo_dmg_: 46.6, dendro_dmg_: 46.6, electro_dmg_: 46.6, geo_dmg_: 46.6, hydro_dmg_: 46.6, pyro_dmg_: 46.6, physical_dmg_: 58.3 },
    4: { hp: 3571, atk: 232, hp_: 34.8, atk_: 34.8, def_: 43.5, eleMas: 139.3, enerRech_: 38.7, heal_: 26.8, critRate_: 23.2, critDMG_: 46.4, anemo_dmg_: 34.8, cryo_dmg_: 34.8, dendro_dmg_: 34.8, electro_dmg_: 34.8, geo_dmg_: 34.8, hydro_dmg_: 34.8, pyro_dmg_: 34.8, physical_dmg_: 43.5 },
    3: { hp: 2366, atk: 154, hp_: 23.1, atk_: 23.1, def_: 28.9, eleMas: 92.4, enerRech_: 25.7, heal_: 17.8, critRate_: 15.4, critDMG_: 30.8, anemo_dmg_: 23.1, cryo_dmg_: 23.1, dendro_dmg_: 23.1, electro_dmg_: 23.1, geo_dmg_: 23.1, hydro_dmg_: 23.1, pyro_dmg_: 23.1, physical_dmg_: 28.9 },
  };

  const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];
  const SLOT_LABELS = { flower: 'Flower of Life', plume: 'Plume of Death', sands: 'Sands of Eon', goblet: 'Goblet of Eonothem', circlet: 'Circlet of Logos' };
  const ASC_MAX_LV = [20, 40, 50, 60, 70, 80, 90];
  const CHAR_TABS = ['attributes', 'weapons', 'artifacts', 'constellation', 'talents', 'profile'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const TODAY_NAME = DAYS[new Date().getDay()];

  const DEV_ITEM_CATEGORIES = new Set(['EXP_FRUIT', 'WEAPON_EXP_STONE', 'AVATAR_MATERIAL']);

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
  const fmtMainVal = (art) => {
    const table = MAIN_STAT_MAX[art.rarity] || MAIN_STAT_MAX[5];
    const maxV = table[art.main_stat_key] || 0;
    const maxLv = art.rarity === 5 ? 20 : art.rarity === 4 ? 16 : 12;
    const val = maxV * Math.max(0, Math.min(1, (art.level || 0) / maxLv || 0.15));
    return fmtStat(art.main_stat_key, art.level === 0 ? maxV * 0.15 : val);
  };

  async function loadAccountData(slug) {
    if (dataCache.has(slug)) return dataCache.get(slug);
    const base = `./data/${encodeURIComponent(slug)}`;
    const [characters, weapons, artifacts, materialsRaw, manifest] = await Promise.all([
      fetch(`${base}/characters.json`).then((r) => r.json()),
      fetch(`${base}/weapons.json`).then((r) => r.json()),
      fetch(`${base}/artifacts.json`).then((r) => r.json()),
      fetch(`${base}/materials.json`).then((r) => r.json()),
      fetch(`${base}/manifest.json`).then((r) => r.json()),
    ]);
    const materials = Array.isArray(materialsRaw) ? materialsRaw : (materialsRaw.materials || []);
    const charactersByKey = new Map(characters.map((c) => [c.key, c]));
    const payload = { characters, charactersByKey, weapons, artifacts, materials, manifest };
    dataCache.set(slug, payload);
    return payload;
  }

  function currentData() { return dataCache.get(state.account); }

  function computeCharGearStats(data, char) {
    const wpn = data.weapons.find((w) => w.id === char.equipped_weapon_id) || data.weapons.find((w) => w.equipped_char_key === char.key) || null;
    const arts = data.artifacts.filter((a) => a.equipped_char_key === char.key);
    const totals = { critRate_: 5, critDMG_: 50, enerRech_: 100, eleMas: 0, atk_: 0, hp_: 0, def_: 0, atk: 0, hp: 0 };
    const sets = {};
    let totalCv = 0;
    for (const a of arts) {
      totalCv += a.total_cv || 0;
      sets[a.set_key] = (sets[a.set_key] || { name: a.set_name, count: 0 });
      sets[a.set_key].count++;
      const table = MAIN_STAT_MAX[a.rarity] || MAIN_STAT_MAX[5];
      const maxLv = a.rarity === 5 ? 20 : a.rarity === 4 ? 16 : 12;
      const ratio = a.level === 0 ? 0.15 : (a.level / maxLv);
      if (totals[a.main_stat_key] !== undefined && table[a.main_stat_key]) {
        totals[a.main_stat_key] += table[a.main_stat_key] * ratio;
      }
      for (const s of (a.substats || [])) {
        if (s.unactivated) continue;
        if (totals[s.key] !== undefined) totals[s.key] += s.value;
      }
    }
    const wpnErMax = (constantsData && constantsData.WEAPON_ER_MAX && wpn) ? (constantsData.WEAPON_ER_MAX[wpn.key] || 0) : 0;
    if (wpnErMax > 0) totals.enerRech_ += wpnErMax * ((wpn.level || 1) / 90);
    // 2pc ER sets
    const er2pc = new Set((constantsData && constantsData.ER_2PC_SETS) || []);
    for (const [k, info] of Object.entries(sets)) {
      if (info.count >= 2 && er2pc.has(k)) totals.enerRech_ += 20;
    }
    return { wpn, arts, sets, totals, totalCv: Number(totalCv.toFixed(1)) };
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
    // Standard C3/C5 +3 indication if scanned constellation >= 3/5
    if (slot === 'skill' && char.constellation >= 3 && char.talents.skill < 11) return 0; // GOOD stores base levels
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
    state.invSelectedId = selectedId;
    if ($('inv-search')) $('inv-search').value = '';

    const isChars = screen === 'characters';
    document.body.dataset.screen = isChars ? 'characters' : 'inventory';
    $('screen-characters').hidden = !isChars;
    $('screen-inventory').hidden = isChars;
    $('hud-center-chars').hidden = !isChars;
    $('hud-center-inv').hidden = isChars;

    document.querySelectorAll('.inv-tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.screen === screen));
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
      $('hud-center-chars').hidden = false;
      $('hud-center-inv').hidden = true;
    }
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
    if (!list.length) {
      $('avatar-strip').innerHTML = '';
      $('hud-breadcrumb').textContent = 'No Matching Characters';
      $('hud-sub').textContent = `${state.charElemFilter} · ${state.charRarityFilter === 'All' ? 'All ★' : `${state.charRarityFilter}★`} · ${state.charConstFilter === 'All' ? 'All C' : `C${state.charConstFilter}`}`;
      $('char-right').innerHTML = `<h1 class="rp-name">No Matches</h1><p class="rp-desc">No characters match your current search, element, rarity, and constellation filters.</p>`;
      return;
    }
    let char = list.find((c) => c.key === state.charKey);
    if (!char) { char = list[0]; state.charKey = char.key; }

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
    $('manifest-stamp').textContent = `${acctObj ? acctObj.label : state.account} · ${data.characters.length} chars · ${data.weapons.length} wpns · ${data.artifacts.length} arts`;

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
  }

  function renderCharAttributes(char, gear) {
    const maxLv = maxLvForAsc(char.ascension);
    const xpPct = Math.round((char.level / 90) * 100);
    const ascStars = Array.from({ length: 6 }, (_, i) => `<span class="rp-asc-star${i < char.ascension ? ' is-lit' : ''}">✦</span>`).join('');
    const targetEr = (char.team_meta && char.team_meta.default_er_target) || 120;
    const erClass = gear.totals.enerRech_ >= targetEr ? 'is-ok' : 'is-warn';
    const desc = (char.team_meta && char.team_meta.notes) || `${char.rarity}★ ${char.element} ${char.weapon_type} character.`;
    return `
      <h1 class="rp-name"><span>${esc(char.name)}</span><span class="badge-chip gold" style="font-size:12px">C${char.constellation}</span></h1>
      <div class="rp-asc-stars" title="Ascension ${char.ascension}/6">${ascStars}</div>
      <div class="rp-level-row">
        <div class="rp-level">Level ${char.level} <span>/ ${maxLv}</span></div>
        <span class="rp-note" style="margin:0">Talents ${char.talents.auto}/${char.talents.skill}/${char.talents.burst}</span>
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
      <p class="rp-desc">${esc(desc)}</p>
      <p class="rp-note">* Estimated from equipped artifacts, 2pc ER sets &amp; weapon ER (excludes character ascension/base HP/ATK/DEF, which GOOD v3 does not store).</p>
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
          const cleanEffect = (c.effect || '').replace(/<[^>]+>/g, '');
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
    const cleanText = (s) => (s || '').replace(/<[^>]+>/g, '');

    return `
      <h1 class="rp-name"><span>Talents</span><span class="badge-chip" style="font-size:12px">${combatCount} Combat · ${passiveCount} Passive</span></h1>
      <div class="talent-list">
        ${entries.map((t) => {
          const lv = levelFor(t.kind);
          const desc = cleanText(t.effect);
          const isPassive = t.kind === 'passive';
          const lbl = t.label || '';
          const reqAsc = /1st Ascension/i.test(lbl) ? 1 : (/4th Ascension/i.test(lbl) ? 4 : 0);
          const locked = reqAsc > 0 && Number(char.ascension || 0) < reqAsc;
          const iconHtml = t.icon_url
            ? `<div class="talent-icon-ring${isPassive ? ' is-passive' : ''}${locked ? ' is-locked' : ''}"><img src="${esc(t.icon_url)}" alt="${esc(t.name)}" loading="lazy" />${locked ? '<span class="talent-lock-badge" title="Unlocks at Ascension Phase ' + reqAsc + '">🔒</span>' : ''}</div>`
            : `<div class="talent-icon-ring${locked ? ' is-locked' : ''}">${locked ? '🔒' : '✦'}</div>`;
          const rightBadge = lv !== null
            ? `<div class="talent-lv-wrap"><span class="talent-lv">Lv. ${lv}</span>${lv >= 10 ? '<span class="talent-crown" title="Crowned">👑</span>' : ''}</div>`
            : (locked
              ? `<span class="badge-chip talent-locked-pill">A${reqAsc} 🔒</span>`
              : `<span class="badge-chip" style="font-size:10px">Passive</span>`);
          return `
            <div class="talent-row${isPassive ? ' is-passive' : ''}${locked ? ' is-locked' : ''}${desc ? ' is-expandable' : ''}" title="${desc ? 'Click to expand description' : ''}">
              <div class="talent-row-head">
                ${iconHtml}
                <div class="talent-meta">
                  <div class="talent-title">${esc(t.name)}</div>
                  <div class="talent-sub">${locked ? `Unlocks at Ascension Phase ${reqAsc}` : esc(lbl)}${lv !== null && lv >= 10 ? ' · Crowned' : ''}${desc ? ' · Click for details' : ''}</div>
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
    const tm = char.team_meta || {};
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
      ${tm.notes ? `<p class="rp-desc">${esc(tm.notes)}</p>` : ''}
    `;
  }

  function openDetailsModal(char, gear) {
    $('modal-details-title').textContent = `${char.name} — Detailed Gear Stats`;
    const rows = [
      ['CRIT Rate *', `${gear.totals.critRate_.toFixed(1)}%`],
      ['CRIT DMG *', `${gear.totals.critDMG_.toFixed(1)}%`],
      ['Energy Recharge *', `${gear.totals.enerRech_.toFixed(1)}%`],
      ['Elemental Mastery *', `${Math.round(gear.totals.eleMas)}`],
      ['ATK% (artifacts)', `${gear.totals.atk_.toFixed(1)}%`],
      ['Flat ATK (artifacts)', `${Math.round(gear.totals.atk)}`],
      ['HP% (artifacts)', `${gear.totals.hp_.toFixed(1)}%`],
      ['Flat HP (artifacts)', `${Math.round(gear.totals.hp)}`],
      ['DEF% (artifacts)', `${gear.totals.def_.toFixed(1)}%`],
      ['Total Artifact CV', `${gear.totalCv.toFixed(1)}`],
    ];
    $('modal-details-body').innerHTML = `
      <div class="stat-table">${rows.map(([k, v]) => `<div class="stat-row"><span class="stat-label">${k}</span><span class="stat-val">${v}</span></div>`).join('')}</div>
      <p class="rp-note">* Computed from equipped artifacts + 2pc ER sets + known weapon ER max. Base character HP/ATK/DEF and ascension bonus stats are not part of GOOD v3 exports.</p>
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

  // ==================== INVENTORY SCREENS ====================
  function renderInventoryScreen() {
    const data = currentData();
    const s = state.screen;
    const labelMap = { weapons: 'Weapons', artifacts: 'Artifacts', devitems: 'Character Development Items', materials: 'Materials' };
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
        + `<button class="inv-chip${state.invSubFilter === 'elixir' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'elixir' ? 'All' : 'elixir'}" type="button">Elixir</button>`;
      sortOpts = [['default', 'Sort: Total CV'], ['level', 'Sort: Level'], ['rarity', 'Sort: Rarity'], ['set', 'Sort: Set']];
      items = data.artifacts
        .filter((a) => state.invFilter === 'All' || a.slot_key === state.invFilter)
        .filter((a) => state.invRarityFilter === 'All' || Number(a.rarity) === Number(state.invRarityFilter))
        .filter((a) => state.invSubFilter === 'All' || (state.invSubFilter === 'equipped' ? a.equipped_char_key : a.elixir_crafted))
        .filter((a) => !q || a.set_name.toLowerCase().includes(q) || (STAT_LABELS[a.main_stat_key] || '').toLowerCase().includes(q) || (a.equipped_char_key || '').toLowerCase().includes(q));
      if (state.invSort === 'level') items.sort((a, b) => b.level - a.level || b.total_cv - a.total_cv);
      else if (state.invSort === 'rarity') items.sort((a, b) => b.rarity - a.rarity || b.total_cv - a.total_cv);
      else if (state.invSort === 'set') items.sort((a, b) => a.set_name.localeCompare(b.set_name) || b.total_cv - a.total_cv);
      else items.sort((a, b) => b.total_cv - a.total_cv || b.level - a.level);
    } else {
      const isDev = s === 'devitems';
      const pool = data.materials.filter((m) => isDev ? DEV_ITEM_CATEGORIES.has(m.category) : !DEV_ITEM_CATEGORIES.has(m.category));
      const subTypes = isDev
        ? [['All', 'All'], ['Talent', 'Talent Books'], ['Weapon Ascension', 'Weapon Asc.'], ['Character Ascension', 'Boss/Char Asc.'], ['Enhancement', 'Drops'], ['EXP', 'EXP']]
        : [['All', 'All'], ['Local Specialty', 'Specialties'], ['Cooking', 'Cooking'], ['Forging Ore', 'Ores'], ['WOOD', 'Wood'], ['Fish', 'Fish/Bait']];
      filtersHtml = subTypes.map(([k, lbl]) => `<button class="inv-chip${state.invFilter === k ? ' is-active' : ''}" data-f="${k}" type="button">${lbl}</button>`).join('')
        + `<button class="inv-chip${state.invOwnedOnly ? ' is-active' : ''}" data-owned="1" type="button">Owned Only</button>`
        + (isDev ? `<button class="inv-chip${state.invSubFilter === 'today' ? ' is-active' : ''}" data-sf="${state.invSubFilter === 'today' ? 'All' : 'today'}" type="button">Open Today</button>` : '');
      sortOpts = [['default', 'Sort: Count'], ['rarity', 'Sort: Rarity'], ['name', 'Sort: Name']];
      items = pool
        .filter((m) => !state.invOwnedOnly || m.count > 0)
        .filter((m) => state.invFilter === 'All' || (m.type_text || '').includes(state.invFilter) || m.category === state.invFilter)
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
      if (s === 'weapons') {
        const owner = it.equipped_char_key ? charByKey[it.equipped_char_key] : null;
        return `<button class="inv-card${isSel ? ' is-selected' : ''}" data-id="${esc(id)}" type="button">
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
        return `<button class="inv-card${isSel ? ' is-selected' : ''}" data-id="${esc(id)}" type="button">
          <div class="inv-card-art r${it.rarity}">
            <span class="inv-card-ref">${it.total_cv.toFixed(0)} CV</span>
            ${owner ? `<span class="inv-card-owner" title="${esc(owner.name)}"><img src="${esc(owner.icon_url)}" alt="${esc(owner.name)}" /></span>` : ''}
            <img src="${esc(it.icon_url)}" alt="${esc(it.set_name)}" loading="lazy" />
            <div class="inv-card-stars">${stars(it.rarity)}</div>
          </div>
          <div class="inv-card-label">+${it.level}</div>
        </button>`;
      }
      return `<button class="inv-card${isSel ? ' is-selected' : ''}${it.count === 0 ? ' is-zero' : ''}" data-id="${esc(id)}" type="button" title="${esc(it.name)}">
        <div class="inv-card-art r${it.rarity || 1}">
          <img src="${esc(it.icon_url)}" alt="${esc(it.name)}" loading="lazy" />
          <div class="inv-card-stars">${stars(it.rarity || 1)}</div>
        </div>
        <div class="inv-card-label">${Number(it.count || 0).toLocaleString()}</div>
      </button>`;
    }).join('');

    $('inv-grid').querySelectorAll('.inv-card').forEach((btn) => btn.addEventListener('click', () => {
      state.invSelectedId = btn.dataset.id;
      renderInventoryScreen();
    }));

    const detail = $('inv-detail');
    if (!selected) { detail.innerHTML = ''; return; }
    if (s === 'weapons') detail.innerHTML = renderWeaponDetailCard(selected, true);
    else if (s === 'artifacts') detail.innerHTML = renderArtifactDetailCard(selected, true);
    else detail.innerHTML = renderMaterialDetailCard(selected);

    detail.querySelectorAll('[data-jump-char]').forEach((b) => b.addEventListener('click', () => selectCharacter(b.dataset.jumpChar, s === 'weapons' ? 'weapons' : 'artifacts')));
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
      grid.innerHTML = `<div class="cmp-col">${renderWeaponDetailCard(wA, false)}</div><div class="cmp-col">${renderWeaponDetailCard(wB, false)}</div>`;
    } else {
      const aA = dA.artifacts.find((a) => a.id === state.cmpItemA);
      const aB = dB.artifacts.find((a) => a.id === state.cmpItemB);
      if (!aA || !aB) { grid.innerHTML = ''; return; }
      grid.innerHTML = `<div class="cmp-col">${renderArtifactDetailCard(aA, false)}</div><div class="cmp-col">${renderArtifactDetailCard(aB, false)}</div>`;
    }
  }

  // ==================== MAIN RENDER & EVENTS ====================
  function render() {
    if (state.screen === 'characters') renderCharactersScreen();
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
    renderCharactersScreen();
  }

  function bindEvents() {
    $('account-select').addEventListener('change', async (e) => {
      state.account = e.target.value;
      const url = new URL(location.href);
      url.searchParams.set('account', state.account);
      history.replaceState(null, '', url);
      await loadAccountData(state.account);
      state.charKey = null;
      state.invSelectedId = null;
      render();
    });

    document.querySelectorAll('button[data-screen]').forEach((b) => b.addEventListener('click', () => setScreen(b.dataset.screen)));
    document.querySelectorAll('.char-menu-btn').forEach((b) => b.addEventListener('click', () => { state.charTab = b.dataset.ctab; renderCharactersScreen(); }));
    $('btn-char-prev-key').addEventListener('click', () => stepChar(-1));
    $('btn-char-next-key').addEventListener('click', () => stepChar(1));
    $('btn-arrow-prev').addEventListener('click', () => stepChar(-1));
    $('btn-arrow-next').addEventListener('click', () => stepChar(1));
    $('btn-tab-prev').addEventListener('click', () => stepCharTab(-1));
    $('btn-tab-next').addEventListener('click', () => stepCharTab(1));
    $('char-search').addEventListener('input', (e) => { state.charSearch = e.target.value; renderCharactersScreen(); });
    $('inv-search').addEventListener('input', (e) => { state.invSearch = e.target.value; renderInventoryScreen(); });
    $('inv-sort').addEventListener('change', (e) => { state.invSort = e.target.value; renderInventoryScreen(); });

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
      if (e.key === 'Escape') { $('modal-details').hidden = true; $('modal-compare').hidden = true; return; }
      if (!$('modal-compare').hidden || !$('modal-details').hidden) return;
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
    state.account = (reqAcct && accountsMeta.accounts.some((a) => a.slug === reqAcct)) ? reqAcct : accountsMeta.default_account;
    renderAccountSelect();
    await loadAccountData(state.account);
    bindEvents();
    const reqScreen = params.get('screen');
    if (reqScreen && ['characters', 'weapons', 'artifacts', 'devitems', 'materials'].includes(reqScreen)) setScreen(reqScreen);
    else render();
  }

  init().catch((err) => {
    console.error('Failed to initialize In-Game Archive:', err);
    $('hud-breadcrumb').textContent = 'Load Error';
    $('hud-sub').textContent = String(err.message || err);
  });
})();

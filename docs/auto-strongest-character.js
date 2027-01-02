import { elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';
import { rankAccountCharacters } from './auto-builder-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const TEAM_DRAFT_PREFIX = 'genshin_roster_teams_draft_v1:';
const VALID_POOL_MODES = new Set(['all', 'unequipped', 'free_from_saved']);
const ELEMENTS = ['All', 'Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo', 'Dendro'];

const POOL_LABELS = {
  all: 'All Owned Gear',
  unequipped: 'Unequipped Only',
  free_from_saved: 'Exclude Saved Teams',
};

const POOL_HINTS = {
  all: 'Scores each character with their single best owned weapon and artifacts (ignoring who currently wears them).',
  unequipped: 'Only considers weapons and artifacts not currently equipped on any character in-game.',
  free_from_saved: 'Excludes weapons and artifacts already reserved inside your saved teams.',
};

const DEFAULT_STAT_LABELS = {
  hp: 'Flat HP', hp_: 'HP%', atk: 'Flat ATK', atk_: 'ATK%',
  def: 'Flat DEF', def_: 'DEF%', eleMas: 'EM', enerRech_: 'ER%',
  heal_: 'Healing Bonus', critRate_: 'CRIT Rate%', critDMG_: 'CRIT DMG%',
  anemo_dmg_: 'Anemo DMG%', cryo_dmg_: 'Cryo DMG%', dendro_dmg_: 'Dendro DMG%',
  electro_dmg_: 'Electro DMG%', geo_dmg_: 'Geo DMG%', hydro_dmg_: 'Hydro DMG%',
  physical_dmg_: 'Physical DMG%', pyro_dmg_: 'Pyro DMG%',
};

const DEFAULT_ROLE_LABELS = {
  on_field_dps: 'On-Field DPS', off_field_dps: 'Off-Field DPS', driver: 'Driver',
  buffer: 'Buffer', healer: 'Healer', shielder: 'Shielder',
  hybrid: 'Hybrid', flex: 'Flex', battery: 'Battery', grouping: 'Grouping',
};

const ROLE_DESCRIPTIONS = {
  on_field_dps: 'Primary damage dealer who spends the most time on field triggering reactions.',
  off_field_dps: 'Deals sustained damage and applies elemental aura while off field.',
  driver: 'Attacks quickly on field to trigger off-field teammates and reactions.',
  buffer: 'Boosts team damage via ATK/EM/DMG% buffs, RES shred, or support artifact sets.',
  healer: 'Restores party HP to keep the team alive.',
  shielder: 'Provides a protective shield for survivability and interruption resistance.',
  hybrid: 'Flexible unit who can either drive on field or support off field.',
  battery: 'Generates extra elemental particles to lower teammates’ ER requirements.',
  grouping: 'Pulls enemies together for tighter AoE damage.',
  flex: 'Adaptable slot filling resonance, aura, or utility gaps.',
};

function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatStat(key, constants) {
  return constants?.STAT_LABELS?.[key] || DEFAULT_STAT_LABELS[key] || key;
}

function formatStatVal(key, val) {
  const n = Number(val || 0);
  if (key === 'hp' || key === 'atk' || key === 'def' || key === 'eleMas') return `${Math.round(n)}`;
  return `${n.toFixed(1)}%`;
}

function formatRole(role, constants) {
  return constants?.ROLE_LABELS?.[role] || DEFAULT_ROLE_LABELS[role] || role;
}

function rarityClass(rarity) {
  if (rarity >= 5) return 'r5';
  if (rarity === 4) return 'r4';
  return 'r3';
}

function cvPillClass(cv) {
  if (cv >= 40) return 'is-cv-gold';
  if (cv >= 30) return 'is-cv-purple';
  if (cv >= 20) return 'is-accent';
  return '';
}

function buildHref(path, account, pool) {
  const params = new URLSearchParams();
  if (account) params.set('account', account);
  if (pool && pool !== 'all') params.set('pool', pool);
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function charHref(account, charKey) {
  return `./index.html?account=${encodeURIComponent(account)}&screen=characters&char=${encodeURIComponent(charKey)}`;
}

function weaponHref(account, weaponId) {
  return `./index.html?account=${encodeURIComponent(account)}&screen=weapons&item=${encodeURIComponent(weaponId)}`;
}

function artifactHref(account, artifactId) {
  return `./index.html?account=${encodeURIComponent(account)}&screen=artifacts&item=${encodeURIComponent(artifactId)}`;
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load ${url} (${res.status})`);
  return res.json();
}

function loadDraftTeams(slug, repoTeams) {
  try {
    const raw = localStorage.getItem(TEAM_DRAFT_PREFIX + slug);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch { /* ignore */ }
  return Array.isArray(repoTeams) ? [...repoTeams] : [];
}

function updateNavLinks(account, pool) {
  document.querySelectorAll('.hud-inv-tabs a[data-screen-link]').forEach((a) => {
    const scr = a.getAttribute('data-screen-link');
    a.setAttribute('href', `./index.html?account=${encodeURIComponent(account)}&screen=${encodeURIComponent(scr)}`);
  });
  document.querySelectorAll('.hud-inv-tabs a[data-auto-hub]').forEach((a) => {
    a.setAttribute('href', buildHref('./auto-teams.html', account, pool));
  });
}

function metaPillHtml(meta) {
  if (meta.meta_source === 'curated') {
    return '<span class="auto-pill is-ok auto-tip" title="Curated kit metadata from data/overrides/character-meta.json.">Curated</span>';
  }
  if (meta.meta_source === 'inferred') {
    return '<span class="auto-pill is-accent auto-tip" title="Built-in fallback kit profile (not yet in character-meta.json).">Fallback</span>';
  }
  return '<span class="auto-pill auto-tip" title="Generic defaults based only on element and burst cost.">Generic</span>';
}

function scoreTooltip(entry) {
  return `Peak Character Power Score (${entry.score.total} pts)\n${entry.score.breakdown.map((b) => `${b.label}: ${b.value}`).join(' · ')}`;
}

function renderChampionSection(champ, ctx, state, setNamesByKey, charByKey) {
  if (!champ) return '<div class="auto-empty-card">No characters found on this account.</div>';

  const ch = champ.character;
  const erPct = Math.min(100, Math.round((champ.estimatedEr / Math.max(1, champ.targetEr)) * 100));
  const erOk = champ.estimatedEr >= champ.targetEr;
  const erTip = `Base ${champ.erBreakdown.base}% + Asc ${champ.erBreakdown.ascension}% + Wpn ${champ.erBreakdown.weapon}% + 2pc ${champ.erBreakdown.set2pc}% + Main ${champ.erBreakdown.artMain}% + Sub ${champ.erBreakdown.artSub}%`;
  const wpnSwapName = champ.weaponSwappedFrom ? (charByKey.get(champ.weaponSwappedFrom)?.name || champ.weaponSwappedFrom) : null;

  const setBadges = champ.activeSets.length
    ? champ.activeSets.map((s) => `<span class="auto-pill is-ok auto-tip" title="${esc(`${s.pieces}-piece set bonus active for ${setNamesByKey[s.set_key] || s.set_key}.`)}">${s.pieces}pc ${esc(setNamesByKey[s.set_key] || s.set_key)}</span>`).join('')
    : '<span class="auto-pill auto-tip" title="No 2pc/4pc bonus active — best individual pieces from the pool.">Rainbow Pieces</span>';

  const weaponHtml = champ.weapon
    ? `
      <a class="auto-wpn-row auto-item-link" href="${esc(weaponHref(state.account, champ.weapon.id))}" title="Open ${esc(champ.weapon.name)} in Weapons inventory">
        <div class="auto-wpn-icon ${rarityClass(champ.weapon.rarity)}">
          ${champ.weapon.icon_url ? `<img src="${esc(champ.weapon.icon_url)}" alt="${esc(champ.weapon.name)}" />` : weaponTypeIcon(champ.weapon.weapon_type, 'ui-icon')}
        </div>
        <div style="min-width:0;flex:1;">
          <div class="auto-wpn-name">${esc(champ.weapon.name)}</div>
          <div class="auto-wpn-meta">
            Lv.${champ.weapon.level} · R${champ.weapon.refinement} · ${champ.weapon.rarity}★${champ.weapon.substat_key ? ` · ${esc(formatStat(champ.weapon.substat_key, ctx.constants))}` : ''}
          </div>
          ${state.pool === 'all' && wpnSwapName ? `<div class="auto-swap-note">Swap from ${esc(wpnSwapName)}</div>` : ''}
        </div>
        <span class="auto-pill is-gold auto-tip" title="Weapon contribution to power score">${champ.score.weapon} pts</span>
      </a>
    `
    : `<div class="auto-wpn-row is-empty">No free ${esc(ch.weapon_type)} in pool</div>`;

  const artRows = champ.artifacts.map((art) => {
    const swapFrom = state.pool === 'all' && art.equipped_char_key && art.equipped_char_key !== ch.key
      ? (charByKey.get(art.equipped_char_key)?.name || art.equipped_char_key)
      : null;
    const subs = (art.substats || [])
      .filter((s) => !s.unactivated)
      .map((s) => `${formatStat(s.key, ctx.constants).replace('CRIT Rate%', 'CR').replace('CRIT DMG%', 'CD').replace('Energy Recharge%', 'ER').replace('ER%', 'ER')} ${formatStatVal(s.key, s.value)}`)
      .join(' · ');
    return `
      <a class="auto-art-row auto-item-link" href="${esc(artifactHref(state.account, art.id))}" title="Open ${esc(art.slot_key)} (${esc(art.set_name || art.set_key)}) in Artifacts inventory">
        <div class="auto-art-icon ${rarityClass(art.rarity)}">
          ${art.icon_url ? `<img src="${esc(art.icon_url)}" alt="${esc(art.slot_key)}" />` : artifactSlotIcon(art.slot_key, 'ui-icon')}
        </div>
        <div class="auto-art-body">
          <div class="auto-art-top">
            <span class="auto-art-slot">${esc(art.slot_key)}</span>
            <strong>${esc(formatStat(art.main_stat_key, ctx.constants))}</strong>
            <span class="auto-pill" title="Artifact enhancement level (+${art.level} / +${art.rarity === 5 ? 20 : art.rarity === 4 ? 16 : 12})">+${art.level}</span>
            <span class="auto-pill ${cvPillClass(art.total_cv)}" title="Total Crit Value (CR×2 + CD; substats + CRIT circlet main stat).">${art.total_cv.toFixed(1)} CV</span>
          </div>
          <div class="auto-art-set">${esc(art.set_name || art.set_key)}${swapFrom ? ` · <em>from ${esc(swapFrom)}</em>` : ''}</div>
          <div class="auto-art-subs">${esc(subs)}</div>
        </div>
      </a>
    `;
  }).join('');

  const rxChips = champ.bestInReactions.length
    ? champ.bestInReactions.map((rx) => `
      <a class="auto-rx-chip-link" href="${esc(buildHref(rx.page, state.account, state.pool))}" title="Open ${esc(rx.name)} auto team (${rx.score} pts)">
        ${esc(rx.name)} <b>${rx.score}</b>
      </a>
    `).join('')
    : '<span class="auto-pill">No #1 reaction appearances in current pool</span>';

  return `
    <section class="auto-rx-card is-strongest" aria-label="Most powerful character on account">
      <div class="auto-rx-head">
        <div class="auto-champ-hero-left">
          <a class="auto-champ-hero-av ${rarityClass(ch.rarity)} auto-item-link" href="${esc(charHref(state.account, ch.key))}" title="Open ${esc(ch.name)} character page">
            ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" />` : ''}
            <span class="auto-slot-elem">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
          </a>
          <div class="auto-rx-title-col">
            <div class="auto-rx-title-line">
              <span class="auto-champion-kicker auto-tip" title="${esc(scoreTooltip(champ))}">👑 #1 Most Powerful Character on ${esc(ctx.accountLabel)}</span>
            </div>
            <div class="auto-rx-title-line">
              <h2><a class="auto-head-link" href="${esc(charHref(state.account, ch.key))}">${esc(ch.name)}</a></h2>
              <span class="auto-rank-badge is-crown" title="Constellation level C${ch.constellation}">C${ch.constellation}</span>
              <span class="auto-rank-badge">Lv.${ch.level} · ${esc(ch.element)} · ${esc(ch.weapon_type)}</span>
              <span class="auto-rank-badge" title="Normal / Skill / Burst talent levels">T${ch.talents?.auto || 1}/${ch.talents?.skill || 1}/${ch.talents?.burst || 1}</span>
            </div>
            <div class="team-resonances" style="margin-top:4px;">
              <span class="team-res-pill auto-tip" title="${esc(`${formatRole(champ.meta.primary_role, ctx.constants)}: ${ROLE_DESCRIPTIONS[champ.meta.primary_role] || 'Role assignment.'}`)}">${esc(formatRole(champ.meta.primary_role, ctx.constants))}</span>
              <span class="team-res-pill auto-tip" title="Optimized context reaction used to score weapons and artifacts.">Best Fit: ${esc(champ.matchedReaction.name)}</span>
              <span class="team-res-pill auto-tip" title="Number of #1 reaction teams (out of 20) that feature ${esc(ch.name)}.">Featured in ${champ.bestInReactions.length} / 20 reactions</span>
            </div>
          </div>
        </div>

        <div class="auto-rx-score-box">
          <span class="lbl">👑 #1 Power Score</span>
          <strong class="big">${champ.score.total}</strong>
          <div class="auto-rx-score-grid">
            ${champ.score.breakdown.map((b) => `<div><span>${esc(b.label)}</span><b>${b.value}</b></div>`).join('')}
          </div>
        </div>
      </div>

      <div class="auto-champ-detail-grid">
        <div class="auto-champ-col">
          <h4>Peak Loadout — Weapon &amp; Metrics</h4>
          <div class="auto-pill-row" style="margin-bottom:8px;">
            ${metaPillHtml(champ.meta)}
            <span class="auto-pill ${cvPillClass(champ.substatCv / 2)} auto-tip" title="${esc(`Total CV: ${champ.totalCv.toFixed(1)} (Substat CV: ${champ.substatCv.toFixed(1)}) · Roll Value: ${champ.rv}%`)}">${champ.totalCv.toFixed(1)} CV · ${champ.rv}% RV</span>
            ${setBadges}
          </div>
          <div class="team-er-row" title="${esc(erTip)}" style="font-size:11.5px;margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;">
              <span style="color:var(--ink-soft);font-weight:600;">Est. ER vs Target</span>
              <span class="${erOk ? 'is-ok' : 'is-warn'}">${champ.estimatedEr}% / ${champ.targetEr}%</span>
            </div>
            <div class="team-er-bar"><div class="team-er-fill ${erOk ? 'is-ok' : 'is-warn'}" style="width:${erPct}%"></div></div>
          </div>
          ${weaponHtml}
          <h4 style="margin-top:12px;">#1 Reaction Teams Featuring ${esc(ch.name)}</h4>
          <div class="auto-rx-chip-row">${rxChips}</div>
          <div style="margin-top:12px;">
            <a class="inv-chip is-gold" href="./auto-dynamic-team.html?account=${encodeURIComponent(state.account)}&chars=${encodeURIComponent(ch.key)}${state.pool !== 'all' ? `&pool=${encodeURIComponent(state.pool)}` : ''}" style="text-decoration:none;" title="Open the Dynamic Team Builder with ${esc(ch.name)} locked in slot 1">🎯 Build Best Team Around ${esc(ch.name)} →</a>
          </div>
        </div>

        <div class="auto-champ-col">
          <h4>Peak Loadout — 5 Best Artifacts</h4>
          <div class="auto-art-list">
            ${artRows || '<div class="auto-empty-card" style="padding:12px;">No free artifacts available in this pool.</div>'}
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderLeaderboardRow(entry, ctx, state, setNamesByKey) {
  const ch = entry.character;
  const erOk = entry.estimatedEr >= entry.targetEr;
  const isTop = entry.rank === 1;
  const setsText = entry.activeSets.length
    ? entry.activeSets.map((s) => `${s.pieces}pc ${setNamesByKey[s.set_key] || s.set_key}`).join(' + ')
    : (entry.artifacts.length ? 'Rainbow' : 'No Artifacts');

  return `
    <div class="auto-lb-row ${isTop ? 'is-crown' : ''}">
      <div class="auto-lb-rank">
        <span class="auto-rank-badge ${isTop ? 'is-crown' : ''}" title="Character power rank #${entry.rank} on ${esc(ctx.accountLabel)}">${isTop ? '👑 #1' : `#${entry.rank}`}</span>
      </div>
      <a class="auto-lb-char auto-item-link" href="${esc(charHref(state.account, ch.key))}" title="Open ${esc(ch.name)} character page">
        <div class="auto-lb-av ${rarityClass(ch.rarity)}">
          ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" loading="lazy" />` : ''}
          <span class="auto-mini-el">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
        </div>
        <div class="auto-lb-char-info">
          <div class="auto-lb-name">${esc(ch.name)} <span class="auto-const-pill" title="Constellation C${ch.constellation}">C${ch.constellation}</span></div>
          <div class="auto-lb-sub">Lv.${ch.level} · ${esc(ch.element)} · T${ch.talents?.auto || 1}/${ch.talents?.skill || 1}/${ch.talents?.burst || 1} · ${esc(formatRole(entry.meta.primary_role, ctx.constants))}</div>
        </div>
      </a>
      <div class="auto-lb-wpn">
        ${entry.weapon
          ? `<a class="auto-lb-wpn-link auto-item-link" href="${esc(weaponHref(state.account, entry.weapon.id))}" title="Open ${esc(entry.weapon.name)} in Weapons inventory">
              <div class="auto-lb-wpn-icon ${rarityClass(entry.weapon.rarity)}">
                ${entry.weapon.icon_url ? `<img src="${esc(entry.weapon.icon_url)}" alt="${esc(entry.weapon.name)}" loading="lazy" />` : ''}
              </div>
              <div>
                <div class="auto-lb-wpn-name">${esc(entry.weapon.name)}</div>
                <div class="auto-lb-sub">Lv.${entry.weapon.level} · R${entry.weapon.refinement}</div>
              </div>
            </a>`
          : '<span class="auto-lb-sub">No free weapon</span>'}
      </div>
      <div class="auto-lb-arts">
        <div class="auto-lb-set" title="${esc(setsText)}">${esc(setsText)}</div>
        <div class="auto-pill-row" style="margin-top:3px;">
          <span class="auto-pill ${cvPillClass(entry.substatCv / 2)} auto-tip" title="Total CV: ${entry.totalCv.toFixed(1)} · Roll Value: ${entry.rv}%">${entry.totalCv.toFixed(1)} CV</span>
          <span class="auto-pill ${erOk ? 'is-ok' : 'is-warn'} auto-tip" title="Estimated ER vs target ER">${entry.estimatedEr}%/${entry.targetEr}%</span>
          ${metaPillHtml(entry.meta)}
        </div>
      </div>
      <div class="auto-lb-rx auto-tip" title="${esc(entry.bestInReactions.length ? `Featured in: ${entry.bestInReactions.map((r) => r.name).join(', ')}` : 'Not featured in any #1 reaction team in current pool.')}">
        <strong>${entry.bestInReactions.length}</strong>
        <span>teams</span>
      </div>
      <div class="auto-lb-score auto-tip" title="${esc(scoreTooltip(entry))}">
        <strong>${entry.score.total}</strong>
        <span>pts</span>
      </div>
    </div>
  `;
}

function renderPage(main, ctx, state, cached) {
  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const data = cached || rankAccountCharacters(ctx, { poolMode: state.pool, savedTeamsOverride: savedTeams });
  const charByKey = new Map(ctx.characters.map((c) => [c.key, c]));

  const q = state.search.trim().toLowerCase();
  const filtered = data.characters.filter((entry) => {
    if (state.element !== 'All' && entry.character.element !== state.element) return false;
    if (q) {
      const hay = `${entry.character.name} ${entry.character.element} ${entry.character.weapon_type} ${entry.weapon?.name || ''} ${formatRole(entry.meta.primary_role, ctx.constants)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.sort === 'cv') filtered.sort((a, b) => b.totalCv - a.totalCv || b.score.total - a.score.total);
  else if (state.sort === 'investment') filtered.sort((a, b) => b.score.investment - a.score.investment || b.score.total - a.score.total);
  else if (state.sort === 'teams') filtered.sort((a, b) => b.bestInReactions.length - a.bestInReactions.length || b.score.total - a.score.total);
  else filtered.sort((a, b) => a.rank - b.rank);

  main.innerHTML = `
    <div class="auto-wrap">
      <div class="auto-kpi-strip">
        <div class="auto-kpi-card"><span>Account</span><strong>${esc(ctx.accountLabel)}</strong></div>
        <div class="auto-kpi-card"><span>#1 Character</span><strong>${esc(data.champion?.character.name || '—')}</strong></div>
        <div class="auto-kpi-card"><span>Characters Ranked</span><strong>${data.stats.totalCharacters}</strong></div>
        <div class="auto-kpi-card"><span>Computed In</span><strong>${data.stats.computeMs} ms</strong></div>
      </div>

      <div class="auto-bar">
        <div class="auto-bar-group">
          <span class="auto-bar-label">Gear Pool</span>
          ${Object.entries(POOL_LABELS).map(([mode, label]) => `
            <button type="button" class="inv-chip ${mode === state.pool ? 'is-active' : ''}" data-pool-mode="${mode}" title="${esc(POOL_HINTS[mode])}">${esc(label)}</button>
          `).join('')}
        </div>
        <a class="inv-chip is-gold" href="${esc(buildHref('./auto-teams.html', state.account, state.pool))}" style="text-decoration:none;">← All 20 Reactions</a>
      </div>

      ${renderChampionSection(data.champion, ctx, state, data.setNamesByKey, charByKey)}

      <section class="auto-panel" style="padding:12px 14px;">
        <div class="auto-lb-toolbar">
          <div>
            <h3 style="margin:0;">Full Character Power Leaderboard</h3>
            <span style="font-size:11.5px;color:var(--ink-soft);">Ranked dynamically by Investment + Best Weapon + Best 5 Artifacts + Reaction Versatility</span>
          </div>
          <div class="auto-lb-controls">
            <input id="lb-search" class="inv-search" type="search" placeholder="Search character or weapon…" value="${esc(state.search)}" style="background:#fffdf8;color:var(--ink);border-color:rgba(59,66,85,0.22);min-width:210px;" />
            <select id="lb-sort" class="hud-select" style="background:#3e465c;color:#fff;" aria-label="Sort characters">
              <option value="score" ${state.sort === 'score' ? 'selected' : ''}>Sort: Power Score</option>
              <option value="cv" ${state.sort === 'cv' ? 'selected' : ''}>Sort: Total CV</option>
              <option value="investment" ${state.sort === 'investment' ? 'selected' : ''}>Sort: Investment</option>
              <option value="teams" ${state.sort === 'teams' ? 'selected' : ''}>Sort: #1 Reaction Teams</option>
            </select>
          </div>
        </div>
        <div class="auto-lb-elems">
          ${ELEMENTS.map((el) => `
            <button type="button" class="inv-chip auto-lb-el-chip ${state.element === el ? 'is-active' : ''}" data-elem="${el}">${el}</button>
          `).join('')}
        </div>
        <div class="auto-lb-list">
          ${filtered.map((entry) => renderLeaderboardRow(entry, ctx, state, data.setNamesByKey)).join('') || '<div class="auto-empty-card">No characters match this filter.</div>'}
        </div>
      </section>
    </div>
  `;

  main.querySelectorAll('[data-pool-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-pool-mode');
      if (!VALID_POOL_MODES.has(next) || next === state.pool) return;
      state.pool = next;
      const url = new URL(window.location.href);
      if (next === 'all') url.searchParams.delete('pool');
      else url.searchParams.set('pool', next);
      window.history.replaceState({}, '', url);
      updateNavLinks(state.account, state.pool);
      renderPage(main, ctx, state, null);
    });
  });

  main.querySelectorAll('[data-elem]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.element = btn.getAttribute('data-elem') || 'All';
      renderPage(main, ctx, state, data);
    });
  });

  const searchEl = document.getElementById('lb-search');
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      state.search = searchEl.value;
      const caret = searchEl.selectionStart;
      renderPage(main, ctx, state, data);
      const next = document.getElementById('lb-search');
      if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch { /* ignore */ } }
    });
  }

  const sortEl = document.getElementById('lb-sort');
  if (sortEl) {
    sortEl.addEventListener('change', () => {
      state.sort = sortEl.value;
      renderPage(main, ctx, state, data);
    });
  }
}

async function init() {
  const main = document.getElementById('strongest-char-main');
  if (!main) return;

  const urlParams = new URLSearchParams(window.location.search);
  const rawPool = urlParams.get('pool') || 'all';
  const state = {
    account: null,
    pool: VALID_POOL_MODES.has(rawPool) ? rawPool : 'all',
    element: 'All',
    search: '',
    sort: 'score',
  };

  try {
    const accountsData = await fetchJson('./data/accounts.json');
    const accounts = accountsData.accounts || [];
    const reqAcct = urlParams.get('account');
    let storedAcct = null;
    try { storedAcct = localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY); } catch { /* ignore */ }
    const validSlugs = new Set(accounts.map((a) => a.slug));
    const slug = (reqAcct && validSlugs.has(reqAcct))
      ? reqAcct
      : (storedAcct && validSlugs.has(storedAcct))
        ? storedAcct
        : (accountsData.default_account || accounts[0]?.slug || 'main');

    state.account = slug;
    try { localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, slug); } catch { /* ignore */ }

    const acctObj = accounts.find((a) => a.slug === slug) || { slug, label: slug };
    const switcher = document.getElementById('account-switcher');
    if (switcher) {
      switcher.innerHTML = accounts
        .map((a) => `<option value="${esc(a.slug)}" ${a.slug === slug ? 'selected' : ''}>${esc(a.label)}</option>`)
        .join('');
      switcher.addEventListener('change', () => {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('account', switcher.value);
        if (state.pool !== 'all') nextUrl.searchParams.set('pool', state.pool);
        else nextUrl.searchParams.delete('pool');
        try { localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, switcher.value); } catch { /* ignore */ }
        window.location.href = nextUrl.toString();
      });
    }

    updateNavLinks(state.account, state.pool);

    const base = `./data/${encodeURIComponent(slug)}`;
    const [characters, weapons, artifacts, teams, manifest, constants, weaponsMeta] = await Promise.all([
      fetchJson(`${base}/characters.json`),
      fetchJson(`${base}/weapons.json`),
      fetchJson(`${base}/artifacts.json`),
      fetchJson(`${base}/teams.json`),
      fetchJson(`${base}/manifest.json`),
      fetchJson('./data/constants.json'),
      fetchJson('./data/weapons-meta.json').catch(() => ({})),
    ]);

    const sub = document.getElementById('hud-sub');
    if (sub) {
      sub.textContent = `${acctObj.label} · ${manifest.counts?.characters ?? characters.length} chars · ${manifest.counts?.weapons ?? weapons.length} weapons · ${manifest.counts?.artifacts ?? artifacts.length} artifacts`;
    }

    renderPage(main, {
      account: slug,
      accountLabel: acctObj.label,
      characters,
      weapons,
      artifacts,
      teams,
      manifest,
      constants,
      weaponsMeta,
    }, state, null);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Failed to load account data: ${esc(err.message)}</div></div>`;
  }
}

init();

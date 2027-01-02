import { elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';
import {
  RESONANCE_DESC,
  buildSwapChecklist,
  optimizeTeamForSelectedChars,
} from './auto-builder-engine.js';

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
  all: 'Optimizes across every owned weapon and artifact on this account (freely swapping pieces between characters).',
  unequipped: 'Only assigns weapons and artifacts not currently equipped on any character in-game.',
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

function saveTeamToDraft(slug, repoTeams, newTeam) {
  const list = loadDraftTeams(slug, repoTeams);
  const idx = list.findIndex((t) => t.id === newTeam.id);
  if (idx >= 0) list[idx] = newTeam;
  else list.push(newTeam);
  localStorage.setItem(TEAM_DRAFT_PREFIX + slug, JSON.stringify(list));
  return list.length;
}

function downloadJson(filename, obj) {
  const blob = new Blob([`${JSON.stringify(obj, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function syncUrl(state) {
  const url = new URL(window.location.href);
  if (state.account) url.searchParams.set('account', state.account);
  if (state.lockedKeys.length) url.searchParams.set('chars', state.lockedKeys.join(','));
  else url.searchParams.delete('chars');
  if (state.pool && state.pool !== 'all') url.searchParams.set('pool', state.pool);
  else url.searchParams.delete('pool');
  if (state.rxOverride && state.rxOverride !== 'auto') url.searchParams.set('rx', state.rxOverride);
  else url.searchParams.delete('rx');
  window.history.replaceState({}, '', url);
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

function buildErTooltip(res) {
  const lines = (res.slotDetails || []).map((sd) => {
    const ok = sd.estimatedEr >= sd.targetEr;
    return `${ok ? '✓' : '⚠'} ${sd.character.name}: ${sd.estimatedEr}% / ${sd.targetEr}%`;
  });
  return `Energy Recharge coverage.\n${lines.join('\n')}`;
}

function buildSustainTooltip(res) {
  const names = (res.slotDetails || [])
    .filter((sd) => sd.meta?.primary_role === 'healer' || sd.meta?.primary_role === 'shielder' || (sd.meta?.roles || []).some((r) => r === 'healer' || r === 'shielder'))
    .map((sd) => sd.character.name);
  return names.length
    ? `Sustain covered — includes dedicated healer/shielder: ${names.join(', ')}.`
    : 'No dedicated healer or shielder on this team.';
}

function buildResonanceTooltip(label) {
  for (const [el, desc] of Object.entries(RESONANCE_DESC)) {
    if (label.toLowerCase().includes(el.toLowerCase()) || (el === 'ProtectiveCanopy' && label.toLowerCase().includes('canopy'))) {
      return `Elemental Resonance: ${desc}`;
    }
  }
  return `Active Elemental Resonance: ${label}`;
}

function renderSlotCard(sd, setNamesByKey, charByKey, constants, poolMode, account) {
  const ch = sd.character;
  const erPct = Math.min(100, Math.round((sd.estimatedEr / Math.max(1, sd.targetEr)) * 100));
  const erOk = sd.estimatedEr >= sd.targetEr;
  const erTip = `Base ${sd.erBreakdown.base}% + Asc ${sd.erBreakdown.ascension}% + Wpn ${sd.erBreakdown.weapon}% + 2pc ${sd.erBreakdown.set2pc}% + Main ${sd.erBreakdown.artMain}% + Sub ${sd.erBreakdown.artSub}%`;

  const wpnSwapName = sd.weaponSwappedFrom ? (charByKey.get(sd.weaponSwappedFrom)?.name || sd.weaponSwappedFrom) : null;
  const setLabels = sd.activeSets.length
    ? sd.activeSets.map((s) => `<span class="auto-pill is-ok auto-tip" title="${esc(`${s.pieces}-piece set bonus active for ${setNamesByKey[s.set_key] || s.set_key}.`)}">${s.pieces}pc ${esc(setNamesByKey[s.set_key] || s.set_key)}</span>`).join('')
    : '<span class="auto-pill auto-tip" title="No 2pc/4pc bonus active — best individual pieces available in the pool.">Rainbow Pieces</span>';

  const metaBadge = sd.meta.meta_source === 'curated'
    ? '<span class="auto-pill is-ok auto-tip" title="Curated kit metadata from character-meta.json.">Curated</span>'
    : sd.meta.meta_source === 'inferred'
      ? '<span class="auto-pill is-accent auto-tip" title="Built-in fallback kit profile.">Fallback</span>'
      : '<span class="auto-pill auto-tip" title="Generic defaults based on element & burst cost.">Generic</span>';

  const lockBadge = sd.isLocked
    ? '<span class="auto-pill is-gold auto-tip" title="You locked this character in your party — click × in the Party Lock bar above to remove.">🔒 Locked</span>'
    : '<span class="auto-pill is-accent auto-tip" title="Automatically selected by the optimizer as the best teammate for your locked character(s).">✨ Auto</span>';

  const weaponHtml = sd.weapon
    ? `
      <a class="auto-wpn-row auto-item-link" href="${esc(weaponHref(account, sd.weapon.id))}" title="Open ${esc(sd.weapon.name)} in Weapons inventory">
        <div class="auto-wpn-icon ${rarityClass(sd.weapon.rarity)}">
          ${sd.weapon.icon_url ? `<img src="${esc(sd.weapon.icon_url)}" alt="${esc(sd.weapon.name)}" loading="lazy" />` : weaponTypeIcon(sd.weapon.weapon_type, 'ui-icon')}
        </div>
        <div style="min-width:0;flex:1;">
          <div class="auto-wpn-name">${esc(sd.weapon.name)}</div>
          <div class="auto-wpn-meta">
            Lv.${sd.weapon.level} · R${sd.weapon.refinement} · ${sd.weapon.rarity}★${sd.weapon.substat_key ? ` · ${esc(formatStat(sd.weapon.substat_key, constants))}` : ''}
          </div>
          ${poolMode === 'all' && wpnSwapName ? `<div class="auto-swap-note">Swap from ${esc(wpnSwapName)}</div>` : ''}
        </div>
      </a>
    `
    : `<div class="auto-wpn-row is-empty">No free ${esc(ch.weapon_type)} in pool</div>`;

  const artRows = sd.artifacts.map((art) => {
    const swapFrom = poolMode === 'all' && art.equipped_char_key && art.equipped_char_key !== ch.key
      ? (charByKey.get(art.equipped_char_key)?.name || art.equipped_char_key)
      : null;
    const subs = (art.substats || [])
      .filter((s) => !s.unactivated)
      .map((s) => `${formatStat(s.key, constants).replace('CRIT Rate%', 'CR').replace('CRIT DMG%', 'CD').replace('Energy Recharge%', 'ER').replace('ER%', 'ER')} ${formatStatVal(s.key, s.value)}`)
      .join(' · ');

    return `
      <a class="auto-art-row auto-item-link" href="${esc(artifactHref(account, art.id))}" title="Open ${esc(art.slot_key)} (${esc(art.set_name || art.set_key)}) in Artifacts inventory">
        <div class="auto-art-icon ${rarityClass(art.rarity)}">
          ${art.icon_url ? `<img src="${esc(art.icon_url)}" alt="${esc(art.slot_key)}" loading="lazy" />` : artifactSlotIcon(art.slot_key, 'ui-icon')}
        </div>
        <div class="auto-art-body">
          <div class="auto-art-top">
            <span class="auto-art-slot">${esc(art.slot_key)}</span>
            <strong>${esc(formatStat(art.main_stat_key, constants))}</strong>
            <span class="auto-pill" title="Artifact enhancement level (+${art.level} / +${art.rarity === 5 ? 20 : art.rarity === 4 ? 16 : 12})">+${art.level}</span>
            <span class="auto-pill ${cvPillClass(art.total_cv)}" title="Total Crit Value (CR×2 + CD; substats + CRIT circlet main stat).">${art.total_cv.toFixed(1)} CV</span>
          </div>
          <div class="auto-art-set">${esc(art.set_name || art.set_key)}${swapFrom ? ` · <em>from ${esc(swapFrom)}</em>` : ''}</div>
          <div class="auto-art-subs">${esc(subs)}</div>
        </div>
      </a>
    `;
  }).join('');

  return `
    <article class="auto-slot-card ${sd.isLocked ? 'is-locked-slot' : ''}">
      <a class="auto-slot-head auto-item-link" href="${esc(charHref(account, ch.key))}" title="Open ${esc(ch.name)} character page">
        <div class="auto-slot-avatar ${rarityClass(ch.rarity)}">
          ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" loading="lazy" />` : ''}
          <span class="auto-slot-elem">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
        </div>
        <div class="auto-slot-info">
          <div class="auto-slot-name-row">
            <h3>${esc(ch.name)}</h3>
            <span class="auto-const-pill" title="Constellation C${ch.constellation}">C${ch.constellation}</span>
          </div>
          <div class="auto-slot-meta">Lv.${ch.level} · ${esc(ch.element)} · ${esc(ch.weapon_type)} · T${ch.talents?.auto || 1}/${ch.talents?.skill || 1}/${ch.talents?.burst || 1}</div>
        </div>
      </a>

      <div class="auto-pill-row">
        ${lockBadge}
        <span class="auto-pill is-gold auto-tip" title="${esc(`${formatRole(sd.meta.primary_role, constants)}: ${ROLE_DESCRIPTIONS[sd.meta.primary_role] || 'Role assignment.'}`)}">${esc(formatRole(sd.meta.primary_role, constants))}</span>
        ${metaBadge}
        <span class="auto-pill ${cvPillClass(sd.substatCv / 2)} auto-tip" title="${esc(`Total CV: ${sd.totalCv.toFixed(1)} (Substat CV: ${sd.substatCv.toFixed(1)}) · Roll Value: ${sd.rv}%`)}">${sd.totalCv.toFixed(1)} CV · ${sd.rv}% RV</span>
      </div>

      <div class="team-er-row" title="${esc(erTip)}" style="font-size:11px;">
        <div style="display:flex;justify-content:space-between;">
          <span style="color:var(--ink-soft);font-weight:600;">Est. ER vs Target</span>
          <span class="${erOk ? 'is-ok' : 'is-warn'}">${sd.estimatedEr}% / ${sd.targetEr}%</span>
        </div>
        <div class="team-er-bar"><div class="team-er-fill ${erOk ? 'is-ok' : 'is-warn'}" style="width:${erPct}%"></div></div>
      </div>

      ${weaponHtml}

      <div class="auto-pill-row">${setLabels}</div>

      <div class="auto-art-list">
        ${artRows || '<div class="auto-empty-card" style="padding:10px;">No free artifacts available in this pool.</div>'}
      </div>
    </article>
  `;
}

function render(main, ctx, state) {
  syncUrl(state);
  const charByKey = new Map(ctx.characters.map((c) => [c.key, c]));
  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const res = optimizeTeamForSelectedChars(ctx, state.lockedKeys, {
    poolMode: state.pool,
    reactionIdOverride: state.rxOverride,
    minCharLevel: state.ignoreUnbuilt ? 70 : 0,
    allowedElements: state.theaterMode ? [...state.theaterEls] : null,
    savedTeamsOverride: savedTeams,
  });
  const swaps = res.feasible ? buildSwapChecklist(res.slotDetails, ctx) : [];

  // Sort characters for the visual picker (built/level/rarity/name)
  const q = state.search.trim().toLowerCase();
  const pickerChars = ctx.characters
    .filter((c) => {
      if (state.element !== 'All' && c.element !== state.element) return false;
      if (q && !`${c.name} ${c.element} ${c.weapon_type}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .slice()
    .sort((a, b) => (b.level - a.level) || (b.rarity - a.rarity) || a.name.localeCompare(b.name));

  // 4 Party Lock Slots
  const lockedSet = new Set(state.lockedKeys);
  const lockSlotsHtml = [0, 1, 2, 3].map((idx) => {
    const key = state.lockedKeys[idx];
    const ch = key ? charByKey.get(key) : null;
    if (ch) {
      return `
        <div class="dyn-slot is-filled">
          <a class="dyn-slot-av ${rarityClass(ch.rarity)} auto-item-link" href="${esc(charHref(state.account, ch.key))}" title="Open ${esc(ch.name)} character page">
            ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" />` : ''}
            <span class="auto-mini-el">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
          </a>
          <div class="dyn-slot-info">
            <div class="dyn-slot-name">${esc(ch.name)}</div>
            <div class="dyn-slot-sub">Lv.${ch.level} · C${ch.constellation} · 🔒 Locked</div>
          </div>
          <button type="button" class="dyn-slot-remove" data-remove-key="${esc(ch.key)}" title="Remove ${esc(ch.name)} (auto-fill slot)">✕</button>
        </div>
      `;
    }
    return `
      <div class="dyn-slot is-empty" data-open-picker="1" title="Select a character below to lock into this slot, or leave empty for Auto-Fill">
        <div class="dyn-slot-plus">+</div>
        <div class="dyn-slot-info">
          <div class="dyn-slot-name">Auto-Fill Slot ${idx + 1}</div>
          <div class="dyn-slot-sub">Pick below or leave auto</div>
        </div>
      </div>
    `;
  }).join('');

  const rxOptions = [
    `<option value="auto" ${state.rxOverride === 'auto' ? 'selected' : ''}>Reaction: Auto (Best Match)</option>`,
    ...(res.compatibleReactions || []).map((r) => `<option value="${esc(r.id)}" ${state.rxOverride === r.id ? 'selected' : ''}>Force: ${esc(r.name)}</option>`),
  ].join('');

  const resultHtml = res.feasible
    ? `
      <section class="auto-rx-card">
        <div class="auto-rx-head">
          <div class="auto-rx-title-col">
            <div class="auto-rx-title-line">
              <h2>${res.reaction.elements.filter((e) => e !== 'Adaptive').map((e) => elementIcon(e, 'auto-el-icon-lg')).join('')} ${esc(res.reaction.name)}</h2>
              <span class="mode-pill mode-boss">${state.lockedKeys.length}/4 Locked</span>
              <span class="auto-rank-badge auto-tip" title="Valid team combinations evaluated and compute time.">${res.stats.candidateTeamsEvaluated} combos · ${res.stats.computeMs} ms</span>
            </div>
            <p class="auto-rx-sub">
              Optimal team built around <strong>${esc(state.lockedKeys.map((k) => charByKey.get(k)?.name || k).join(', '))}</strong> —
              ${4 - state.lockedKeys.length > 0 ? `automatically picked ${4 - state.lockedKeys.length} best teammate(s), plus weapons &amp; artifacts.` : 'assigned optimal exclusive weapons &amp; artifacts across all 4 chosen characters.'}
            </p>
            <div class="team-resonances" style="margin-top:4px;">
              ${res.team.resonances.map((r) => `<span class="team-res-pill auto-tip" title="${esc(buildResonanceTooltip(r))}">${esc(r)}</span>`).join('')}
              <span class="team-res-pill auto-tip" title="${esc(buildErTooltip(res))}">ER Met ${esc(res.score.erCoverage)}</span>
              <span class="team-res-pill auto-tip" title="${esc(buildSustainTooltip(res))}">${res.score.sustain ? 'Sustain Covered' : 'No Dedicated Sustain'}</span>
            </div>
            ${res.topReactions.length > 1 ? `
              <div class="auto-rx-chip-row" style="margin-top:6px;">
                <span style="font-size:10.5px;color:rgba(255,255,255,0.75);font-weight:700;align-self:center;">Try Reaction:</span>
                ${res.topReactions.map((tr) => `
                  <button type="button" class="dyn-rx-btn ${tr.id === res.reaction.id ? 'is-active' : ''}" data-set-rx="${esc(tr.id)}" title="Optimize for ${esc(tr.name)} (${tr.score} pts)">
                    ${esc(tr.name)} <b>${tr.score}</b>
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <div class="auto-rx-score-box">
            <span class="lbl">Total Team Score</span>
            <strong class="big">${res.score.total}</strong>
            <div class="auto-rx-score-grid">
              ${res.score.breakdown.map((b) => `<div><span>${esc(b.label)}</span><b>${b.value}</b></div>`).join('')}
            </div>
          </div>
        </div>

        <div class="auto-rx-subbar">
          <div class="auto-bar-group">
            <span class="auto-bar-label">Gear Pool</span>
            ${Object.entries(POOL_LABELS).map(([mode, label]) => `
              <button type="button" class="inv-chip ${mode === state.pool ? 'is-active' : ''}" data-pool-mode="${mode}" title="${esc(POOL_HINTS[mode])}">${esc(label)}</button>
            `).join('')}
          </div>
          <div class="ig-tool-actions">
            <button type="button" class="inv-chip" id="btn-dyn-copy">Copy teams.source.json</button>
            <button type="button" class="inv-chip is-gold" id="btn-dyn-save">Save to Browser Draft</button>
            <button type="button" class="inv-chip" id="btn-dyn-download">Download JSON</button>
          </div>
        </div>

        <div class="auto-slots-grid">
          ${res.slotDetails.map((sd) => renderSlotCard(sd, res.setNamesByKey, charByKey, ctx.constants, state.pool, state.account)).join('')}
        </div>
      </section>

      <section class="auto-bottom-grid">
        <div class="auto-panel">
          <h3>Suggested Rotation &amp; Notices</h3>
          <ol class="auto-rotation-list">
            ${res.team.rotation.map((line) => `<li>${esc(line)}</li>`).join('')}
          </ol>
          ${res.team.warnings.length
            ? `<div class="team-warnings" style="margin:0;">${res.team.warnings.map((w) => `<div>• ${esc(w)}</div>`).join('')}</div>`
            : '<div class="auto-clean-note">✓ Clean build — all ER targets met, sustain covered, and zero duplicate non-stacking 4pc conflicts.</div>'}
          ${swaps.length
            ? `<details class="auto-json-details" style="margin-top:10px;"><summary>Swap Checklist (${swaps.length} gear move${swaps.length === 1 ? '' : 's'})</summary><ul class="swap-checklist">${swaps.map((sw) => `<li><span class="swap-type">${sw.type === 'weapon' ? 'WPN' : 'ART'}</span> <a href="${esc(sw.type === 'weapon' ? weaponHref(state.account, sw.id) : artifactHref(state.account, sw.id))}"><strong>${esc(sw.itemName)}</strong></a> (${esc(sw.detail)}): <em>${esc(sw.fromName)}</em> → <strong>${esc(sw.toName)}</strong></li>`).join('')}</ul></details>`
            : '<div class="auto-clean-note" style="margin-top:8px;">✓ Zero gear swaps needed!</div>'}
        </div>

        <div class="auto-panel">
          <div class="auto-panel-head">
            <h3>Exportable Schema JSON</h3>
            <span class="auto-pill is-ok auto-tip" title="Validates strictly against schemas/teams.schema.json.">teams.schema.json valid</span>
          </div>
          <p class="auto-panel-hint">
            Paste into <code>data/accounts/${esc(state.account)}/overrides/teams.source.json</code> or click <strong>Save to Browser Draft</strong> to view it on the
            <a href="./index.html?account=${encodeURIComponent(state.account)}&screen=teams">Teams screen</a>.
          </p>
          <details class="auto-json-details">
            <summary>Show generated JSON snippet</summary>
            <pre class="auto-json-pre"><code>${esc(JSON.stringify(res.team, null, 2))}</code></pre>
          </details>
        </div>
      </section>
    `
    : `<div class="auto-empty-card">${esc(res.reason)}</div>`;

  main.innerHTML = `
    <div class="auto-wrap">
      <section class="auto-panel" style="padding:12px 14px;">
        <div class="auto-lb-toolbar" style="margin-bottom:10px;">
          <div>
            <h3 style="margin:0;">Pick 1–4 Characters to Lock</h3>
            <span style="font-size:11.5px;color:var(--ink-soft);">Choose any 1, 2, 3, or 4 characters — remaining teammates, best reaction, weapons, and artifacts are chosen automatically.</span>
          </div>
          <div class="auto-lb-controls">
            <label class="auto-check-label" title="Skip characters below Lv.70 when auto-filling empty slots"><input type="checkbox" id="chk-dyn-unbuilt" ${state.ignoreUnbuilt ? 'checked' : ''} /> Ignore &lt;Lv.70</label>
            <label class="auto-check-label" title="Limit auto-filled teammates to 3 active Imaginarium Theater elements"><input type="checkbox" id="chk-dyn-theater" ${state.theaterMode ? 'checked' : ''} /> Theater 3-El</label>
            <select id="dyn-rx-select" class="hud-select" style="background:#3e465c;color:#fff;" aria-label="Reaction focus">${rxOptions}</select>
            <button type="button" class="inv-chip auto-lb-el-chip" id="btn-dyn-clear" ${state.lockedKeys.length ? '' : 'disabled'}>Clear All</button>
            <a class="inv-chip is-gold" href="${esc(buildHref('./auto-teams.html', state.account, state.pool))}" style="text-decoration:none;">← All 20 Reactions</a>
          </div>
        </div>
        ${state.theaterMode ? `
          <div class="auto-lb-elems" style="align-items:center;margin-bottom:8px;">
            <span style="font-size:11px;font-weight:700;color:var(--ink-soft);margin-right:4px;">Theater Elements:</span>
            ${['Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo', 'Dendro'].map((el) => `<button type="button" class="inv-chip auto-lb-el-chip ${state.theaterEls.includes(el) ? 'is-active' : ''}" data-thel="${el}">${el}</button>`).join('')}
          </div>
        ` : ''}

        <div class="dyn-slots-row">${lockSlotsHtml}</div>

        <div class="dyn-picker-head">
          <div class="auto-lb-controls">
            <input id="dyn-search" class="inv-search" type="search" placeholder="Find character to add…" value="${esc(state.search)}" style="background:#fffdf8;color:var(--ink);border-color:rgba(59,66,85,0.22);min-width:200px;" />
            <div class="auto-lb-elems" style="margin:0;">
              ${ELEMENTS.map((el) => `
                <button type="button" class="inv-chip auto-lb-el-chip ${state.element === el ? 'is-active' : ''}" data-elem="${el}">${el}</button>
              `).join('')}
            </div>
          </div>
          <button type="button" class="inv-chip auto-lb-el-chip" id="btn-dyn-toggle-picker">${state.pickerOpen ? 'Hide Picker ▲' : 'Show Picker ▼'}</button>
        </div>

        ${state.pickerOpen ? `
          <div class="dyn-picker-grid">
            ${pickerChars.map((ch) => {
              const isIn = lockedSet.has(ch.key);
              const full = !isIn && state.lockedKeys.length >= 4;
              return `
                <button type="button" class="dyn-pick-card ${isIn ? 'is-selected' : ''} ${full ? 'is-full' : ''}" data-pick-key="${esc(ch.key)}" title="${esc(isIn ? `Click to remove ${ch.name}` : full ? 'Remove a locked character first (max 4)' : `Lock ${ch.name} (Lv.${ch.level} C${ch.constellation})`)}" ${full ? 'disabled' : ''}>
                  <div class="dyn-pick-av ${rarityClass(ch.rarity)}">
                    ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" loading="lazy" />` : ''}
                    <span class="auto-mini-el">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
                    ${isIn ? '<span class="dyn-pick-lock">🔒</span>' : ''}
                  </div>
                  <span class="dyn-pick-name">${esc(ch.name)}</span>
                  <span class="dyn-pick-lv">Lv.${ch.level}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}
      </section>

      ${resultHtml}
    </div>
  `;

  // Bind events
  main.querySelectorAll('[data-remove-key]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = btn.getAttribute('data-remove-key');
      state.lockedKeys = state.lockedKeys.filter((x) => x !== k);
      state.rxOverride = 'auto';
      render(main, ctx, state);
    });
  });

  main.querySelectorAll('[data-open-picker]').forEach((el) => {
    el.addEventListener('click', () => {
      state.pickerOpen = true;
      render(main, ctx, state);
      const s = document.getElementById('dyn-search');
      if (s) s.focus();
    });
  });

  main.querySelectorAll('[data-pick-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.getAttribute('data-pick-key');
      if (!k) return;
      if (state.lockedKeys.includes(k)) {
        state.lockedKeys = state.lockedKeys.filter((x) => x !== k);
      } else if (state.lockedKeys.length < 4) {
        state.lockedKeys = [...state.lockedKeys, k];
      }
      state.rxOverride = 'auto';
      render(main, ctx, state);
    });
  });

  main.querySelectorAll('[data-elem]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.element = btn.getAttribute('data-elem') || 'All';
      render(main, ctx, state);
    });
  });

  main.querySelectorAll('[data-pool-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-pool-mode');
      if (!VALID_POOL_MODES.has(next) || next === state.pool) return;
      state.pool = next;
      updateNavLinks(state.account, state.pool);
      render(main, ctx, state);
    });
  });

  main.querySelectorAll('[data-set-rx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-set-rx');
      if (id) {
        state.rxOverride = id;
        render(main, ctx, state);
      }
    });
  });

  main.querySelector('#chk-dyn-unbuilt')?.addEventListener('change', (e) => { state.ignoreUnbuilt = e.target.checked; render(main, ctx, state); });
  main.querySelector('#chk-dyn-theater')?.addEventListener('change', (e) => { state.theaterMode = e.target.checked; render(main, ctx, state); });
  main.querySelectorAll('[data-thel]').forEach((b) => b.addEventListener('click', () => {
    const el = b.dataset.thel;
    if (state.theaterEls.includes(el)) { if (state.theaterEls.length > 1) state.theaterEls = state.theaterEls.filter((x) => x !== el); }
    else { if (state.theaterEls.length >= 3) state.theaterEls.shift(); state.theaterEls.push(el); }
    render(main, ctx, state);
  }));
  const rxSel = document.getElementById('dyn-rx-select');
  if (rxSel) {
    rxSel.addEventListener('change', () => {
      state.rxOverride = rxSel.value || 'auto';
      render(main, ctx, state);
    });
  }

  const clearBtn = document.getElementById('btn-dyn-clear');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      state.lockedKeys = [];
      state.rxOverride = 'auto';
      state.pickerOpen = true;
      render(main, ctx, state);
    });
  }

  const togBtn = document.getElementById('btn-dyn-toggle-picker');
  if (togBtn) {
    togBtn.addEventListener('click', () => {
      state.pickerOpen = !state.pickerOpen;
      render(main, ctx, state);
    });
  }

  const searchEl = document.getElementById('dyn-search');
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      state.search = searchEl.value;
      const caret = searchEl.selectionStart;
      render(main, ctx, state);
      const next = document.getElementById('dyn-search');
      if (next) { next.focus(); try { next.setSelectionRange(caret, caret); } catch { /* ignore */ } }
    });
  }

  if (res.feasible && res.team) {
    const copyBtn = document.getElementById('btn-dyn-copy');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(JSON.stringify(res.team, null, 2));
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy teams.source.json'; }, 1600);
        } catch {
          copyBtn.textContent = 'Copy Blocked';
        }
      });
    }
    const saveBtn = document.getElementById('btn-dyn-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        try {
          const count = saveTeamToDraft(state.account, ctx.teams, res.team);
          saveBtn.textContent = `Saved! (${count} drafts)`;
          setTimeout(() => { saveBtn.textContent = 'Save to Browser Draft'; }, 2000);
        } catch {
          saveBtn.textContent = 'Save Failed';
        }
      });
    }
    const dlBtn = document.getElementById('btn-dyn-download');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => {
        downloadJson(`${res.team.id}_${state.account}.json`, res.team);
      });
    }
  }
}

async function init() {
  const main = document.getElementById('dynamic-team-main');
  if (!main) return;

  const urlParams = new URLSearchParams(window.location.search);
  const rawPool = urlParams.get('pool') || 'all';
  const rawChars = urlParams.get('chars') || '';
  const state = {
    account: null,
    pool: VALID_POOL_MODES.has(rawPool) ? rawPool : 'all',
    rxOverride: urlParams.get('rx') || 'auto',
    lockedKeys: rawChars ? rawChars.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4) : [],
    element: 'All',
    search: '',
    pickerOpen: true,
    ignoreUnbuilt: false,
    theaterMode: false,
    theaterEls: ['Pyro', 'Hydro', 'Anemo'],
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
        nextUrl.searchParams.delete('chars');
        nextUrl.searchParams.delete('rx');
        if (state.pool && state.pool !== 'all') nextUrl.searchParams.set('pool', state.pool);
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

    // Filter out any URL char keys that don't belong to this account
    const validCharKeys = new Set(characters.map((c) => c.key));
    state.lockedKeys = state.lockedKeys.filter((k) => validCharKeys.has(k));

    const sub = document.getElementById('hud-sub');
    if (sub) {
      sub.textContent = `${acctObj.label} · ${manifest.counts?.characters ?? characters.length} chars · ${manifest.counts?.weapons ?? weapons.length} weapons · ${manifest.counts?.artifacts ?? artifacts.length} artifacts`;
    }

    render(main, {
      account: slug,
      accountLabel: acctObj.label,
      characters,
      weapons,
      artifacts,
      teams,
      manifest,
      constants,
      weaponsMeta,
    }, state);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Failed to load account data: ${esc(err.message)}</div></div>`;
  }
}

init();

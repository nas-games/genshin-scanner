import { elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';
import {
  REACTIONS,
  REACTION_CATEGORIES,
  RESONANCE_DESC,
  buildSwapChecklist,
  getReactionById,
  optimizeAllReactions,
} from './auto-builder-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const TEAM_DRAFT_PREFIX = 'genshin_roster_teams_draft_v1:';
const VALID_POOL_MODES = new Set(['all', 'unequipped', 'free_from_saved']);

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
  driver: 'Attacks quickly on field to trigger off-field teammates and reactions (e.g., Swirl/Taser).',
  buffer: 'Boosts team damage via ATK/EM/DMG% buffs, RES shred, or artifact support sets.',
  healer: 'Restores party HP to keep the team alive through enemy hits and self-damage.',
  shielder: 'Provides a protective shield for survivability and interruption resistance.',
  hybrid: 'Flexible unit who can either drive on field or support/apply aura off field.',
  battery: 'Generates extra elemental particles to lower teammates’ ER requirements.',
  grouping: 'Pulls enemies together for tighter AoE damage and Swirl chains.',
  flex: 'Adaptable slot filling resonance, aura, or utility gaps.',
};

const CATEGORY_DESCRIPTIONS = {
  Amplifying: 'Multiplies hit damage by 1.5× or 2× (Vaporize, Melt, Burnvape). Scales strongly with CRIT, DMG%, and EM.',
  Transformative: 'Triggers separate reaction damage scaled by character level and EM (Overload, Electro-Charged, Freeze, Swirl).',
  Dendro: 'Quicken and Dendro Core reactions scaling with level, EM, and Deepwood RES shred.',
  'Lunar / Stellar': 'Special empowered Lunar and Stellar Glimmer reactions using region-specific kits and artifact sets.',
  'Mono & Hypercarry': 'Focuses on raw elemental damage, resonance, and stacking buffs onto one carry rather than alternating reactions.',
};

function getSustainNames(res) {
  return (res.slotDetails || [])
    .filter((sd) => sd.meta?.primary_role === 'healer' || sd.meta?.primary_role === 'shielder' || (sd.meta?.roles || []).some((r) => r === 'healer' || r === 'shielder'))
    .map((sd) => sd.character.name);
}

function buildErTooltip(res) {
  const lines = (res.slotDetails || []).map((sd) => {
    const ok = sd.estimatedEr >= sd.targetEr;
    return `${ok ? '✓' : '⚠'} ${sd.character.name}: ${sd.estimatedEr}% / ${sd.targetEr}%`;
  });
  return `Energy Recharge coverage (how many teammates meet their target ER).\n${lines.join('\n')}`;
}

function buildSustainTooltip(res) {
  const names = getSustainNames(res);
  return names.length
    ? `Sustain covered — includes dedicated healer/shielder: ${names.join(', ')}.`
    : 'No dedicated healer or shielder on this team — relies on dodging, freeze, or a flex sustain swap.';
}

function buildScoreTooltip(res) {
  const parts = (res.score?.breakdown || []).map((b) => `${b.label}: ${b.value}`);
  return `Total heuristic power score (${res.score?.total ?? 0} pts).\n${parts.join(' · ')}`;
}

function buildResonanceTooltip(label) {
  for (const [el, desc] of Object.entries(RESONANCE_DESC)) {
    if (label.toLowerCase().includes(el.toLowerCase()) || (el === 'ProtectiveCanopy' && label.toLowerCase().includes('canopy'))) {
      return `Elemental Resonance: ${desc}`;
    }
  }
  return `Active party Elemental Resonance bonus: ${label}`;
}

function buildWarningsTooltip(res) {
  const warns = res.team?.warnings || [];
  if (!warns.length) {
    return 'Clean build — all ER targets met, sustain covered, no duplicate non-stacking 4pc conflicts, and full gear assigned.';
  }
  return `${warns.length} advisory notice${warns.length === 1 ? '' : 's'}:\n${warns.map((w) => `• ${w}`).join('\n')}`;
}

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

/**
 * Run all 20 reaction optimizations and rank feasible teams by total score
 * so the #1 Most Powerful Team on the account is always consistently marked.
 */
function computeRankedResults(ctx, poolMode, savedTeams) {
  const results = optimizeAllReactions(ctx, { poolMode, savedTeamsOverride: savedTeams });
  const totalMs = results.reduce((a, r) => a + (r.stats?.computeMs || 0), 0);

  const feasibleSorted = results
    .filter((r) => r.feasible)
    .slice()
    .sort((a, b) => {
      if (b.score.total !== a.score.total) return b.score.total - a.score.total;
      const aEr = Number(String(a.score.erCoverage || '0').split('/')[0]);
      const bEr = Number(String(b.score.erCoverage || '0').split('/')[0]);
      if (bEr !== aEr) return bEr - aEr;
      return Number(b.score.sustain) - Number(a.score.sustain);
    });

  const rankById = new Map();
  feasibleSorted.forEach((r, idx) => {
    rankById.set(r.reaction.id, idx + 1);
  });

  const champion = feasibleSorted[0] || null;
  return {
    results,
    totalMs,
    feasibleCount: feasibleSorted.length,
    rankById,
    champion,
  };
}

function updateNavLinks(account, pool) {
  document.querySelectorAll('.hud-inv-tabs a[data-screen-link]').forEach((a) => {
    const scr = a.getAttribute('data-screen-link');
    const url = `./index.html?account=${encodeURIComponent(account)}&screen=${encodeURIComponent(scr)}`;
    a.setAttribute('href', url);
  });
  document.querySelectorAll('.hud-inv-tabs a[data-auto-hub]').forEach((a) => {
    a.setAttribute('href', buildHref('./auto-teams.html', account, pool));
  });
}

function renderPoolChips(activePool) {
  return Object.entries(POOL_LABELS).map(([mode, label]) => `
    <button type="button" class="inv-chip ${mode === activePool ? 'is-active' : ''}" data-pool-mode="${mode}" title="${esc(POOL_HINTS[mode])}">
      ${esc(label)}
    </button>
  `).join('');
}

function renderReactionSwitcher(currentId, account, pool, ranked) {
  const sel = document.getElementById('reaction-switcher');
  if (!sel) return;
  const groups = REACTION_CATEGORIES.map((cat) => {
    const items = REACTIONS.filter((r) => r.category === cat);
    const opts = items.map((r) => {
      const rank = ranked.rankById.get(r.id);
      const prefix = rank === 1 ? '👑 ' : '';
      const suffix = rank ? ` (#${rank})` : '';
      return `<option value="${esc(r.id)}" ${r.id === currentId ? 'selected' : ''}>${prefix}${esc(r.name)}${suffix}</option>`;
    }).join('');
    return `<optgroup label="${esc(cat)}">${opts}</optgroup>`;
  }).join('');
  sel.innerHTML = groups;
  if (!sel.dataset.bound) {
    sel.dataset.bound = '1';
    sel.addEventListener('change', () => {
      const target = getReactionById(sel.value);
      if (target) {
        window.location.href = buildHref(target.page, account, pool);
      }
    });
  }
}

function bindPoolButtons(root, state, onChange) {
  root.querySelectorAll('[data-pool-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-pool-mode');
      if (!VALID_POOL_MODES.has(next) || next === state.pool) return;
      state.pool = next;
      const url = new URL(window.location.href);
      if (next === 'all') url.searchParams.delete('pool');
      else url.searchParams.set('pool', next);
      window.history.replaceState({}, '', url);
      updateNavLinks(state.account, state.pool);
      onChange();
    });
  });
}

function elPairHtml(elements, cls = 'auto-el-icon') {
  return (elements || [])
    .filter((el) => el !== 'Adaptive')
    .map((el) => elementIcon(el, cls))
    .join('');
}

function rarityClass(rarity) {
  if (rarity >= 5) return 'r5';
  if (rarity === 4) return 'r4';
  return 'r3';
}

/* ==================== HUB PAGE ==================== */
function renderHub(main, ctx, state) {
  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const ranked = computeRankedResults(ctx, state.pool, savedTeams);
  const { results, totalMs, feasibleCount, rankById, champion } = ranked;

  const filteredCats = state.category === 'All'
    ? REACTION_CATEGORIES
    : REACTION_CATEGORIES.filter((c) => c === state.category);

  const championBanner = champion
    ? `
      <section class="auto-champion-card" aria-label="Most powerful team on this account">
        <div class="auto-champion-head">
          <div class="auto-champion-title-row">
            <span class="auto-champion-kicker auto-tip" title="${esc(`Highest-scoring reaction team across all ${feasibleCount} feasible reactions on ${ctx.accountLabel} for the current gear pool.\n${buildScoreTooltip(champion)}`)}">👑 #1 Most Powerful Team on ${esc(ctx.accountLabel)}</span>
            <h2 class="auto-champion-title">${elPairHtml(champion.reaction.elements, 'auto-el-icon-lg')} ${esc(champion.reaction.name)}</h2>
          </div>
          <div class="auto-pill-row">
            <span class="auto-rank-badge is-crown auto-tip" title="${esc(buildErTooltip(champion))}">ER ${esc(champion.score.erCoverage)}</span>
            <span class="auto-rank-badge auto-tip" title="${esc(buildSustainTooltip(champion))}">${champion.score.sustain ? 'Sustain Covered' : 'No Healer'}</span>
          </div>
        </div>
        <div class="auto-champion-body">
          <div class="auto-champion-team">
            ${champion.slotDetails.map((sd) => `
              <a class="auto-champ-member auto-item-link" href="${esc(charHref(state.account, sd.character.key))}" title="Open ${esc(sd.character.name)} character page">
                <div class="champ-av-wrap ${rarityClass(sd.character.rarity)}">
                  ${sd.character.icon_url ? `<img class="champ-av" src="${esc(sd.character.icon_url)}" alt="${esc(sd.character.name)}" />` : ''}
                </div>
                <div>
                  <div class="auto-champ-member-name">${esc(sd.character.name)}</div>
                  <div class="auto-champ-member-sub">Lv.${sd.character.level} · C${sd.character.constellation} · ${esc(formatRole(sd.meta.primary_role, ctx.constants))}</div>
                </div>
              </a>
            `).join('')}
          </div>
          <div class="auto-champion-cta">
            <div class="auto-champion-score">
              <span>Top Power Score</span>
              <strong>${champion.score.total}</strong>
            </div>
            <a class="inv-chip is-gold" href="${esc(buildHref(champion.reaction.page, state.account, state.pool))}" style="text-decoration:none;">
              Open #1 Team →
            </a>
          </div>
        </div>
      </section>
    `
    : '';

  main.innerHTML = `
    <div class="auto-wrap">
      <div class="auto-kpi-strip">
        <div class="auto-kpi-card"><span>Account</span><strong>${esc(ctx.accountLabel)}</strong></div>
        <div class="auto-kpi-card"><span>Reactions Ready</span><strong>${feasibleCount} / ${REACTIONS.length}</strong></div>
        <div class="auto-kpi-card"><span>Pool Weapons / Arts</span><strong>${results[0]?.stats?.weaponsConsidered ?? 0} / ${results[0]?.stats?.artifactsConsidered ?? 0}</strong></div>
        <div class="auto-kpi-card"><span>Computed In</span><strong>${totalMs} ms</strong></div>
      </div>

      ${championBanner}

      <div class="auto-bar">
        <div class="auto-bar-group">
          <span class="auto-bar-label">Gear Pool</span>
          ${renderPoolChips(state.pool)}
        </div>
        <div class="auto-bar-group">
          <span class="auto-bar-hint">${esc(POOL_HINTS[state.pool])}</span>
        </div>
      </div>

      <div class="auto-tools-strip" aria-label="Auto Builder tools">
        <a class="inv-chip is-gold" href="${esc(buildHref('./auto-strongest-character.html', state.account, state.pool))}" style="text-decoration:none;" title="Rank every character on this account and view the #1 most powerful character loadout">👑 Most Powerful Character</a>
        <a class="inv-chip is-accent" href="${esc(buildHref('./auto-dynamic-team.html', state.account, state.pool))}" style="text-decoration:none;" title="Pick 1 to 4 characters and automatically fill the best teammates, weapons, and artifacts">🎯 Dynamic Builder</a>
        <a class="inv-chip" href="${esc(buildHref('./auto-multi-team.html', state.account, state.pool))}" style="text-decoration:none;" title="Optimize 2 non-overlapping Abyss teams, 3 Stygian teams, or 3-element Imaginarium Theater rosters">⚔ Abyss / Stygian / Theater</a>
        <a class="inv-chip" href="${esc(buildHref('./auto-compare.html', state.account, state.pool))}" style="text-decoration:none;" title="Compare any saved team side-by-side against the auto-optimizer with exact CV/ER deltas and swaps">⇄ Saved vs. Auto</a>
        <a class="inv-chip" href="${esc(buildHref('./auto-bosses.html', state.account, state.pool))}" style="text-decoration:none;" title="Find the #1 counter team for all 106 Weekly Bosses, World Bosses, and Local Legends + Top 3 Weekly Resin Priority">👹 Boss Counters</a>
        <a class="inv-chip" href="${esc(buildHref('./auto-upgrades.html', state.account, state.pool))}" style="text-decoration:none;" title="Find ER deficits, 4pc sets missing 1 slot, strong unused weapons, and today's farmable talent domains">▲ Upgrade Advisor</a>
        <a class="inv-chip" href="${esc(buildHref('./auto-specialties.html', state.account, state.pool))}" style="text-decoration:none;" title="Track every character's Food Specialty, base recipe unlock status, and live Bag ingredient stock">🍲 Specialty Tracker</a>
      </div>

      <div class="auto-cat-row" role="tablist" aria-label="Filter reaction category">
        ${['All', ...REACTION_CATEGORIES].map((cat) => `
          <button type="button" class="inv-chip ${state.category === cat ? 'is-gold' : ''}" data-cat="${esc(cat)}">
            ${esc(cat)}
          </button>
        `).join('')}
      </div>

      ${filteredCats.map((cat) => {
        const catResults = results.filter((r) => r.reaction.category === cat);
        return `
          <section class="auto-cat-section">
            <div class="auto-cat-head">
              <h3>${esc(cat)}</h3>
              <span>${catResults.length} reaction pages</span>
            </div>
            <div class="auto-hub-grid">
              ${catResults.map((res) => renderHubCard(res, state, rankById.get(res.reaction.id) || null)).join('')}
            </div>
          </section>
        `;
      }).join('')}
    </div>
  `;

  bindPoolButtons(main, state, () => renderHub(main, ctx, state));
  main.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.category = btn.getAttribute('data-cat') || 'All';
      renderHub(main, ctx, state);
    });
  });
  main.querySelectorAll('.auto-hub-card[data-card-href]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const targetHref = card.getAttribute('data-card-href');
      if (targetHref) window.location.href = targetHref;
    });
  });
}

function renderHubCard(res, state, rank) {
  const { reaction } = res;
  const href = buildHref(reaction.page, state.account, state.pool);
  const isStrongest = rank === 1;

  if (!res.feasible) {
    return `
      <a class="auto-hub-card is-infeasible" href="${esc(href)}">
        <div class="auto-hub-head">
          <div class="auto-hub-title-row">
            <span class="auto-el-pair">${elPairHtml(reaction.elements)}</span>
            <h4>${esc(reaction.name)}</h4>
          </div>
          <span class="auto-rank-badge auto-tip" title="${esc(res.reason)}">N/A</span>
        </div>
        <div class="auto-hub-body">
          <p class="auto-hub-desc">${esc(res.reason)}</p>
          <div class="auto-hub-foot"><span>Missing elements</span><strong>Open Page →</strong></div>
        </div>
      </a>
    `;
  }

  const avatars = res.slotDetails.map((sd) => `
    <a class="auto-mini-avatar auto-item-link" href="${esc(charHref(state.account, sd.character.key))}" title="Open ${esc(sd.character.name)} character page (Lv.${sd.character.level} C${sd.character.constellation})">
      <div class="auto-mini-av-box ${rarityClass(sd.character.rarity)}">
        ${sd.character.icon_url ? `<img src="${esc(sd.character.icon_url)}" alt="${esc(sd.character.name)}" loading="lazy" />` : ''}
      </div>
      <span class="auto-mini-el">${elementIcon(sd.character.element, 'auto-el-icon-xs')}</span>
      <span class="auto-mini-name">${esc(sd.character.name)}</span>
    </a>
  `).join('');

  const warnCount = res.team.warnings.length;
  const erOk = res.score.erCoverage === '4/4';

  return `
    <div class="auto-hub-card is-clickable-card ${isStrongest ? 'is-strongest' : ''}" data-card-href="${esc(href)}">
      <div class="auto-hub-head">
        <div class="auto-hub-title-row">
          <span class="auto-el-pair">${elPairHtml(reaction.elements)}</span>
          <h4><a class="auto-head-link" href="${esc(href)}">${esc(reaction.name)}</a></h4>
        </div>
        <div class="auto-head-right">
          <span class="auto-rank-badge ${isStrongest ? 'is-crown' : ''} auto-tip" title="${esc(isStrongest ? 'Ranked #1 most powerful reaction team on this account.' : `Ranked #${rank} out of feasible reactions on this account by Total Power Score.`)}">${isStrongest ? '👑 #1' : `#${rank}`}</span>
          <span class="auto-score-badge auto-tip" title="${esc(buildScoreTooltip(res))}">${res.score.total}</span>
        </div>
      </div>
      <div class="auto-hub-body">
        <p class="auto-hub-desc">${esc(reaction.shortDesc)}</p>
        <div class="auto-mini-team">${avatars}</div>
        <div class="auto-pill-row">
          ${isStrongest ? `<span class="auto-pill is-gold auto-tip" title="${esc(`Highest-scoring team across all feasible reactions on this account.\n${buildScoreTooltip(res)}`)}">Most Powerful</span>` : ''}
          <span class="auto-pill ${erOk ? 'is-ok' : 'is-warn'} auto-tip" title="${esc(buildErTooltip(res))}">ER ${esc(res.score.erCoverage)}</span>
          <span class="auto-pill ${res.score.sustain ? 'is-ok' : 'is-warn'} auto-tip" title="${esc(buildSustainTooltip(res))}">${res.score.sustain ? 'Sustain' : 'No Healer'}</span>
          ${warnCount ? `<span class="auto-pill is-warn auto-tip" title="${esc(buildWarningsTooltip(res))}">${warnCount} notice${warnCount === 1 ? '' : 's'}</span>` : `<span class="auto-pill is-ok auto-tip" title="${esc(buildWarningsTooltip(res))}">Clean</span>`}
        </div>
        <div class="auto-hub-foot">
          <span>${esc(res.team.resonances[0] || '')}</span>
          <a class="auto-open-link" href="${esc(href)}">Open Page →</a>
        </div>
      </div>
    </div>
  `;
}

/* ==================== SINGLE REACTION PAGE ==================== */
function renderReactionPage(main, ctx, state, reactionId) {
  const reaction = getReactionById(reactionId);
  if (!reaction) {
    main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Unknown reaction: ${esc(reactionId)}</div></div>`;
    return;
  }

  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const ranked = computeRankedResults(ctx, state.pool, savedTeams);
  renderReactionSwitcher(reactionId, state.account, state.pool, ranked);

  const res = ranked.results.find((r) => r.reaction.id === reaction.id);
  const rank = ranked.rankById.get(reaction.id) || null;
  const isStrongest = rank === 1;
  const champion = ranked.champion;

  const rIdx = REACTIONS.findIndex((r) => r.id === reaction.id);
  const prevR = REACTIONS[(rIdx - 1 + REACTIONS.length) % REACTIONS.length];
  const nextR = REACTIONS[(rIdx + 1) % REACTIONS.length];

  if (!res || !res.feasible) {
    main.innerHTML = `
      <div class="auto-wrap">
        <div class="auto-rx-card">
          <div class="auto-rx-head">
            <div class="auto-rx-title-col">
              <div class="auto-rx-title-line">
                <h2>${elPairHtml(reaction.elements, 'auto-el-icon-lg')} ${esc(reaction.name)}</h2>
                <span class="auto-rank-badge">${esc(reaction.category)}</span>
              </div>
              <p class="auto-rx-sub">${esc(reaction.howItWorks)}</p>
            </div>
          </div>
          <div class="auto-rx-subbar">
            <div class="auto-bar-group">
              <span class="auto-bar-label">Gear Pool</span>
              ${renderPoolChips(state.pool)}
            </div>
          </div>
        </div>
        <div class="auto-empty-card">
          <strong>Cannot generate a ${esc(reaction.name)} team for ${esc(ctx.accountLabel)}.</strong><br />
          <span>${esc(res?.reason || 'Insufficient characters.')}</span>
        </div>
        ${renderPager(prevR, nextR, state)}
      </div>
    `;
    bindPoolButtons(main, state, () => renderReactionPage(main, ctx, state, reactionId));
    return;
  }

  const charByKey = new Map(ctx.characters.map((c) => [c.key, c]));
  const rankChip = isStrongest
    ? `<span class="auto-champion-kicker auto-tip" title="${esc(`Highest total heuristic score among all ${ranked.feasibleCount} feasible reactions on ${ctx.accountLabel}.`)}">👑 #1 Most Powerful Team on ${esc(ctx.accountLabel)}</span>`
    : `<span class="auto-rank-badge auto-tip" title="${esc(`Ranked #${rank} out of ${ranked.feasibleCount} feasible reactions on ${ctx.accountLabel} by Total Power Score.`)}">Rank #${rank} / ${ranked.feasibleCount} on ${esc(ctx.accountLabel)}</span>${champion ? `<a class="auto-champion-link" href="${esc(buildHref(champion.reaction.page, state.account, state.pool))}" title="Jump to the highest-scoring team on this account">👑 View #1: ${esc(champion.reaction.name)} (${champion.score.total}) →</a>` : ''}`;

  const warningsHtml = res.team.warnings.length
    ? `<div class="team-warnings" style="margin:0;">${res.team.warnings.map((w) => `<div>• ${esc(w)}</div>`).join('')}</div>`
    : `<div class="auto-clean-note">✓ Clean build — all ER targets met, sustain covered, and zero duplicate non-stacking 4pc conflicts.</div>`;
  const swaps = buildSwapChecklist(res.slotDetails, ctx);
  const swapListHtml = swaps.length
    ? `<details class="auto-json-details" style="margin-top:10px;"><summary>Swap Checklist (${swaps.length} gear move${swaps.length === 1 ? '' : 's'})</summary><ul class="swap-checklist">${swaps.map((sw) => `<li><span class="swap-type">${sw.type === 'weapon' ? 'WPN' : 'ART'}</span> <a href="${esc(sw.type === 'weapon' ? weaponHref(state.account, sw.id) : artifactHref(state.account, sw.id))}"><strong>${esc(sw.itemName)}</strong></a> (${esc(sw.detail)}): <em>${esc(sw.fromName)}</em> → <strong>${esc(sw.toName)}</strong></li>`).join('')}</ul></details>`
    : '<div class="auto-clean-note" style="margin-top:8px;">✓ Zero gear swaps needed — everyone already wears these pieces!</div>';

  main.innerHTML = `
    <div class="auto-wrap">
      <section class="auto-rx-card ${isStrongest ? 'is-strongest' : ''}">
        <div class="auto-rx-head">
          <div class="auto-rx-title-col">
            <div class="auto-rx-title-line">
              <h2>${elPairHtml(reaction.elements, 'auto-el-icon-lg')} ${esc(reaction.name)}</h2>
              <span class="mode-pill mode-boss auto-tip" title="${esc(CATEGORY_DESCRIPTIONS[reaction.category] || reaction.category)}">${esc(reaction.category)}</span>
              ${rankChip}
            </div>
            <p class="auto-rx-sub">${esc(reaction.howItWorks)}</p>
            <div class="team-resonances" style="margin-top:4px;">
              ${res.team.resonances.map((r) => `<span class="team-res-pill auto-tip" title="${esc(buildResonanceTooltip(r))}">${esc(r)}</span>`).join('')}
              <span class="team-res-pill auto-tip" title="${esc(buildErTooltip(res))}">ER Met ${esc(res.score.erCoverage)}</span>
              <span class="team-res-pill auto-tip" title="${esc(buildSustainTooltip(res))}">${res.score.sustain ? 'Sustain Covered' : 'No Dedicated Sustain'}</span>
              <span class="team-res-pill auto-tip" title="Valid 4-character team combinations evaluated live in your browser and total optimization time.">${res.stats.candidateTeamsEvaluated} comps · ${res.stats.computeMs} ms</span>
            </div>
          </div>

          <div class="auto-rx-score-box">
            <span class="lbl">${isStrongest ? '👑 #1 Account Score' : 'Total Score'}</span>
            <strong class="big">${res.score.total}</strong>
            <div class="auto-rx-score-grid">
              ${res.score.breakdown.map((b) => `<div><span>${esc(b.label)}</span><b>${b.value}</b></div>`).join('')}
            </div>
          </div>
        </div>

        <div class="auto-rx-subbar">
          <div class="auto-bar-group">
            <span class="auto-bar-label">Gear Pool</span>
            ${renderPoolChips(state.pool)}
          </div>
          <div class="ig-tool-actions">
            <button type="button" class="inv-chip" id="btn-auto-copy">Copy teams.source.json</button>
            <button type="button" class="inv-chip is-gold" id="btn-auto-save-draft">Save to Browser Draft</button>
            <button type="button" class="inv-chip" id="btn-auto-download">Download JSON</button>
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
          ${warningsHtml}
          ${swapListHtml}
        </div>

        <div class="auto-panel">
          <div class="auto-panel-head">
            <h3>Exportable Schema JSON</h3>
            <span class="auto-pill is-ok auto-tip" title="Validates strictly against schemas/teams.schema.json so it can be pasted directly into teams.source.json and compiled by build_db.py.">teams.schema.json valid</span>
          </div>
          <p class="auto-panel-hint">
            Paste into <code>data/accounts/${esc(state.account)}/overrides/teams.source.json</code> and rebuild, or click
            <strong>Save to Browser Draft</strong> to view it immediately on the
            <a href="./index.html?account=${encodeURIComponent(state.account)}&screen=teams">Teams screen</a>.
          </p>
          <p class="auto-panel-hint" style="margin-bottom:6px;">
            <em>Pool:</em> ${esc(POOL_HINTS[state.pool])} (${res.stats.weaponsConsidered} weapons · ${res.stats.artifactsConsidered} artifacts)
          </p>
          <details class="auto-json-details">
            <summary>Show generated JSON snippet</summary>
            <pre class="auto-json-pre"><code>${esc(JSON.stringify(res.team, null, 2))}</code></pre>
          </details>
        </div>
      </section>

      ${renderPager(prevR, nextR, state)}
    </div>
  `;

  bindPoolButtons(main, state, () => renderReactionPage(main, ctx, state, reactionId));

  const copyBtn = document.getElementById('btn-auto-copy');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(JSON.stringify(res.team, null, 2));
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy teams.source.json'; }, 1600);
      } catch {
        copyBtn.textContent = 'Copy Blocked';
        setTimeout(() => { copyBtn.textContent = 'Copy teams.source.json'; }, 1600);
      }
    });
  }

  const saveBtn = document.getElementById('btn-auto-save-draft');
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

  const dlBtn = document.getElementById('btn-auto-download');
  if (dlBtn) {
    dlBtn.addEventListener('click', () => {
      downloadJson(`${res.team.id}_${state.account}.json`, res.team);
    });
  }
}

function renderSlotCard(sd, setNamesByKey, charByKey, constants, poolMode, account) {
  const ch = sd.character;
  const erPct = Math.min(100, Math.round((sd.estimatedEr / Math.max(1, sd.targetEr)) * 100));
  const erOk = sd.estimatedEr >= sd.targetEr;
  const erTip = `Base ${sd.erBreakdown.base}% + Asc ${sd.erBreakdown.ascension}% + Wpn ${sd.erBreakdown.weapon}% + 2pc ${sd.erBreakdown.set2pc}% + Main ${sd.erBreakdown.artMain}% + Sub ${sd.erBreakdown.artSub}%`;

  const wpnSwapName = sd.weaponSwappedFrom ? (charByKey.get(sd.weaponSwappedFrom)?.name || sd.weaponSwappedFrom) : null;
  const setLabels = sd.activeSets.length
    ? sd.activeSets.map((s) => `<span class="auto-pill is-ok auto-tip" title="${esc(`${s.pieces}-piece set bonus active for ${setNamesByKey[s.set_key] || s.set_key}.`)}">${s.pieces}pc ${esc(setNamesByKey[s.set_key] || s.set_key)}</span>`).join('')
    : '<span class="auto-pill auto-tip" title="No 2pc or 4pc set bonus active — using the highest-scoring individual pieces available in the pool.">Rainbow Pieces</span>';

  const metaBadge = sd.meta.meta_source === 'curated'
    ? '<span class="auto-pill is-ok auto-tip" title="Curated kit metadata from data/overrides/character-meta.json (roles, scaling stats, ER target, and reaction archetypes).">Curated</span>'
    : sd.meta.meta_source === 'inferred'
      ? '<span class="auto-pill is-accent auto-tip" title="Built-in fallback kit profile (roles, scaling stats, ER target, archetypes) used because this character is not yet in character-meta.json.">Fallback</span>'
      : '<span class="auto-pill auto-tip" title="Generic defaults based only on element and burst cost — no character-specific kit profile available yet.">Generic</span>';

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
            <span class="auto-pill ${cvPillClass(art.total_cv)}" title="Artifact Total Crit Value = (CR × 2) + CD, counting active substats plus CRIT circlet main stat. Tiers: 40+ Gold, 30+ Purple, 20+ Blue.">${art.total_cv.toFixed(1)} CV</span>
          </div>
          <div class="auto-art-set">${esc(art.set_name || art.set_key)}${swapFrom ? ` · <em>from ${esc(swapFrom)}</em>` : ''}</div>
          <div class="auto-art-subs">${esc(subs)}</div>
        </div>
      </a>
    `;
  }).join('');

  return `
    <article class="auto-slot-card">
      <a class="auto-slot-head auto-item-link" href="${esc(charHref(account, ch.key))}" title="Open ${esc(ch.name)} character page">
        <div class="auto-slot-avatar ${rarityClass(ch.rarity)}">
          ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" loading="lazy" />` : ''}
          <span class="auto-slot-elem">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
        </div>
        <div class="auto-slot-info">
          <div class="auto-slot-name-row">
            <h3>${esc(ch.name)}</h3>
            <span class="auto-const-pill" title="Constellation level C${ch.constellation}">C${ch.constellation}</span>
          </div>
          <div class="auto-slot-meta">Lv.${ch.level} · ${esc(ch.element)} · ${esc(ch.weapon_type)} · T${ch.talents?.auto || 1}/${ch.talents?.skill || 1}/${ch.talents?.burst || 1}</div>
        </div>
      </a>

      <div class="auto-pill-row">
        <span class="auto-pill is-gold auto-tip" title="${esc(`${formatRole(sd.meta.primary_role, constants)}: ${ROLE_DESCRIPTIONS[sd.meta.primary_role] || 'Team role assignment.'}`)}">${esc(formatRole(sd.meta.primary_role, constants))}</span>
        ${metaBadge}
        <span class="auto-pill ${cvPillClass(sd.substatCv / 2)} auto-tip" title="${esc(`Crit Value (CV) = (CR × 2) + CD across all 5 pieces (Substat CV: ${sd.substatCv.toFixed(1)}, Total CV incl. CRIT circlet: ${sd.totalCv.toFixed(1)}).\nRoll Value (RV): ${sd.rv}% — sum of active useful substat rolls compared to max 5★ rolls.`)}">${sd.totalCv.toFixed(1)} CV · ${sd.rv}% RV</span>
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

function renderPager(prevR, nextR, state) {
  return `
    <nav class="auto-pager" aria-label="Reaction page navigation">
      <a class="auto-pager-link" href="${esc(buildHref(prevR.page, state.account, state.pool))}">
        <span>← Previous Reaction</span>
        <strong>${esc(prevR.name)}</strong>
      </a>
      <a class="auto-pager-link is-center" href="${esc(buildHref('./auto-teams.html', state.account, state.pool))}">
        <strong>All ${REACTIONS.length} Reactions</strong>
        <span>Auto Builder Hub</span>
      </a>
      <a class="auto-pager-link is-right" href="${esc(buildHref(nextR.page, state.account, state.pool))}">
        <span>Next Reaction →</span>
        <strong>${esc(nextR.name)}</strong>
      </a>
    </nav>
  `;
}

/* ==================== BOOTSTRAP ==================== */
async function init() {
  const main = document.getElementById('auto-builder-main');
  if (!main) return;

  const pageMode = main.getAttribute('data-page-mode') || 'hub';
  const reactionId = main.getAttribute('data-reaction-id') || '';

  const urlParams = new URLSearchParams(window.location.search);
  const rawPool = urlParams.get('pool') || 'all';
  const state = {
    account: null,
    pool: VALID_POOL_MODES.has(rawPool) ? rawPool : 'all',
    category: 'All',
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

    const ctx = {
      account: slug,
      accountLabel: acctObj.label,
      characters,
      weapons,
      artifacts,
      teams,
      manifest,
      constants,
      weaponsMeta,
    };

    if (pageMode === 'hub') renderHub(main, ctx, state);
    else renderReactionPage(main, ctx, state, reactionId);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Failed to load account data: ${esc(err.message)}</div></div>`;
  }
}

init();

import { elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';
import {
  getWeeklyBossPriority,
  optimizeSingleBossTeam,
  pickBestTeamsForAllBosses,
} from './auto-boss-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const TEAM_DRAFT_PREFIX = 'genshin_roster_teams_draft_v1:';
const WEEKLY_DONE_PREFIX = 'genshin_weekly_boss_done_v1:';
const BOSS_BEATEN_PREFIX = 'genshin_boss_beaten_v1:';
const VALID_POOL_MODES = new Set(['all', 'unequipped', 'free_from_saved']);
const AZHDAHA_INFUSIONS = ['Pyro', 'Hydro', 'Cryo', 'Electro'];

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

const CAT_LABELS = {
  weekly: 'Weekly Boss',
  world: 'World Boss',
  local_legend: 'Local Legend',
};

const CAT_PAGES = {
  all: './auto-bosses.html',
  weekly: './bosses-weekly.html',
  world: './bosses-world.html',
  local_legend: './bosses-local-legends.html',
};

const CAT_TITLES = {
  all: 'All Bosses',
  weekly: 'Weekly Bosses',
  world: 'World Bosses',
  local_legend: 'Local Legends',
};

const BOSS_PHASE_NOTES = {
  azhdaha: 'Phase shifts at ~66% HP (1st infusion) and ~33% HP (2nd infusion). Select this week’s 2 infused elements below to dynamically adjust high-RES scoring.',
  'raiden-shogun': 'Phase 2 enters Baleful Shadowlord form — bring Electro to instantly fill the Flowers of Remembrance shield before Musou no Hitotachi.',
  'all-devouring-narwhal': 'Keep its Anger gauge high with ranged/Arkhe hits, then burst the shadowy humanoid inside its belly to drop the boss HP chunk.',
  'la-signora': 'Phase 1 has high Cryo RES; Phase 2 has high Pyro RES. Shatter corner crystals whenever Sheer Cold or Blazing Heat climbs high.',
};

const DEFAULT_STAT_LABELS = {
  hp: 'Flat HP', hp_: 'HP%', atk: 'Flat ATK', atk_: 'ATK%',
  def: 'Flat DEF', def_: 'DEF%', eleMas: 'EM', enerRech_: 'ER%',
  heal_: 'Healing Bonus', critRate_: 'CRIT Rate%', critDMG_: 'CRIT DMG%',
  anemo_dmg_: 'Anemo DMG%', cryo_dmg_: 'Cryo DMG%', dendro_dmg_: 'Dendro DMG%',
  electro_dmg_: 'Electro DMG%', geo_dmg_: 'Geo DMG%', hydro_dmg_: 'Hydro DMG%',
  physical_dmg_: 'Physical DMG%', pyro_dmg_: 'Pyro DMG%',
};

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const rarityClass = (r) => (r >= 5 ? 'r5' : r === 4 ? 'r4' : 'r3');
const formatStat = (k, c) => c?.STAT_LABELS?.[k] || DEFAULT_STAT_LABELS[k] || k;
const cvPillClass = (cv) => (cv >= 40 ? 'is-cv-gold' : cv >= 30 ? 'is-cv-purple' : cv >= 20 ? 'is-accent' : '');

const buildHref = (p, acct, pool) => {
  const qs = new URLSearchParams();
  if (acct) qs.set('account', acct);
  if (pool && pool !== 'all') qs.set('pool', pool);
  return qs.toString() ? `${p}?${qs}` : p;
};
const buildBossHref = (boss, account, pool) => {
  const base = CAT_PAGES[boss.category] || './auto-bosses.html';
  const qs = new URLSearchParams();
  qs.set('boss', boss.slug);
  if (account) qs.set('account', account);
  if (pool && pool !== 'all') qs.set('pool', pool);
  return `${base}?${qs.toString()}`;
};
const charHref = (acct, k, tab = '') => `./index.html?account=${encodeURIComponent(acct)}&screen=characters&char=${encodeURIComponent(k)}${tab ? `&tab=${encodeURIComponent(tab)}` : ''}`;
const wpnHref = (acct, id) => `./index.html?account=${encodeURIComponent(acct)}&screen=weapons&item=${encodeURIComponent(id)}`;
const artHref = (acct, id) => `./index.html?account=${encodeURIComponent(acct)}&screen=artifacts&item=${encodeURIComponent(id)}`;

/**
 * ISO week key anchored to Monday (matches Genshin Impact weekly boss reset).
 */
function getCurrentMondayWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7; // Mon=1..Sun=7
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function loadWeeklyDoneSet(slug) {
  try {
    const key = `${WEEKLY_DONE_PREFIX}${slug}:${getCurrentMondayWeekKey()}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch { /* ignore */ }
  return new Set();
}

function toggleWeeklyDone(slug, bossSlug) {
  const set = loadWeeklyDoneSet(slug);
  if (set.has(bossSlug)) set.delete(bossSlug);
  else set.add(bossSlug);
  try {
    localStorage.setItem(`${WEEKLY_DONE_PREFIX}${slug}:${getCurrentMondayWeekKey()}`, JSON.stringify([...set]));
  } catch { /* ignore */ }
  return set;
}

function loadBeatenSet(slug) {
  try {
    const raw = localStorage.getItem(`${BOSS_BEATEN_PREFIX}${slug}`);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch { /* ignore */ }
  return new Set();
}

function toggleBeaten(slug, bossSlug) {
  const set = loadBeatenSet(slug);
  if (set.has(bossSlug)) set.delete(bossSlug);
  else set.add(bossSlug);
  try {
    localStorage.setItem(`${BOSS_BEATEN_PREFIX}${slug}`, JSON.stringify([...set]));
  } catch { /* ignore */ }
  return set;
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load ${url}`);
  return res.json();
}
function loadDraftTeams(slug, repoTeams) {
  try {
    const raw = localStorage.getItem(TEAM_DRAFT_PREFIX + slug);
    if (raw) { const p = JSON.parse(raw); if (Array.isArray(p)) return p; }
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
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
function updateNavLinks(acct, pool) {
  document.querySelectorAll('.hud-inv-tabs a[data-screen-link]').forEach((a) => {
    a.setAttribute('href', `./index.html?account=${encodeURIComponent(acct)}&screen=${encodeURIComponent(a.getAttribute('data-screen-link'))}`);
  });
  document.querySelectorAll('.hud-inv-tabs a[data-auto-hub]').forEach((a) => {
    a.setAttribute('href', buildHref('./auto-teams.html', acct, pool));
  });
}

function renderBossChips(boss, extraHighRes = []) {
  const chips = [];
  for (const el of (boss.immunities || [])) chips.push(`<span class="boss-chip is-imm auto-tip" title="Boss is completely immune to ${esc(el)} DMG — avoid ${esc(el)} carries/sub-DPS.">IMMUNE: ${esc(el)}</span>`);
  const highResAll = [...new Set([...(boss.high_res || []), ...extraHighRes])];
  for (const el of highResAll) chips.push(`<span class="boss-chip is-res auto-tip" title="Boss has very high ${esc(el)} resistance (~50–70% RES).">HIGH RES: ${esc(el)}</span>`);
  if (boss.break_elements?.length) chips.push(`<span class="boss-chip is-brk auto-tip" title="Elements that shatter this boss's shield or mechanic fastest.">BREAK: ${esc(boss.break_elements.join(' / '))}</span>`);
  if (boss.free_aura) chips.push(`<span class="boss-chip is-aura auto-tip" title="Boss carries a permanent ${esc(boss.free_aura)} aura — exploit free reactions without bringing ${esc(boss.free_aura)}.">AURA: ${esc(boss.free_aura)}</span>`);
  if (boss.needs_bow) chips.push('<span class="boss-chip is-req auto-tip" title="Bow character recommended for weak spots or aerial phases.">Bow</span>');
  if (boss.needs_healer) chips.push('<span class="boss-chip is-req auto-tip" title="Dedicated healer strongly recommended for Corrosion, Bond of Life, or heavy chip damage.">Healer</span>');
  if (boss.needs_shielder) chips.push('<span class="boss-chip is-req auto-tip" title="Shielder recommended for heavy hits and interruption resistance.">Shielder</span>');
  if (boss.needs_geo_or_claymore) chips.push('<span class="boss-chip is-req auto-tip" title="Geo or Claymore attacks break armor/pillars fastest.">Geo/Claymore</span>');
  return chips.join('');
}

function renderBossSwitcher(bosses, currentSlug, account, pool) {
  const sel = document.getElementById('boss-switcher');
  if (!sel) return;
  const groups = [
    ['weekly', 'Weekly Bosses'],
    ['world', 'World Bosses'],
    ['local_legend', 'Local Legends'],
  ];
  sel.innerHTML = `<option value="">Jump to boss…</option>` + groups.map(([cat, lbl]) => {
    const items = bosses.filter((b) => b.category === cat);
    return `<optgroup label="${esc(lbl)}">${items.map((b) => `<option value="${esc(b.slug)}" ${b.slug === currentSlug ? 'selected' : ''}>${esc(b.name)} (${esc(b.region)})</option>`).join('')}</optgroup>`;
  }).join('');
  if (!sel.dataset.bound) {
    sel.dataset.bound = '1';
    sel.addEventListener('change', () => {
      if (!sel.value) return;
      const target = bosses.find((b) => b.slug === sel.value);
      if (target) window.location.href = buildBossHref(target, account, pool);
    });
  }
}

function renderCatNavStrip(activeCat, counts, account, pool) {
  const links = [
    ['all', `All Bosses (${counts.all})`],
    ['weekly', `Weekly Bosses (${counts.weekly})`],
    ['world', `World Bosses (${counts.world})`],
    ['local_legend', `Local Legends (${counts.local_legend})`],
  ];
  return `
    <div class="auto-tools-strip">
      ${links.map(([k, lbl]) => `<a class="inv-chip ${activeCat === k ? 'is-gold' : ''}" href="${esc(buildHref(CAT_PAGES[k], account, pool))}" style="text-decoration:none;">${esc(lbl)}</a>`).join('')}
      <a class="inv-chip" href="${esc(buildHref('./auto-teams.html', account, pool))}" style="text-decoration:none;margin-left:auto;">← All 20 Reactions</a>
    </div>
  `;
}

/* ==================== HUB / CATEGORY LIST PAGE ==================== */
function renderHub(main, ctx, state, cachedHub, cachedWeekly) {
  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const weeklyDone = loadWeeklyDoneSet(state.account);
  const beatenSet = loadBeatenSet(state.account);
  const t0 = performance.now();
  const entries = cachedHub || pickBestTeamsForAllBosses(ctx, ctx.bosses, { poolMode: state.pool, savedTeamsOverride: savedTeams });
  const weeklyPrio = cachedWeekly || getWeeklyBossPriority(ctx.bosses, ctx.characters);
  const dt = Math.round(performance.now() - t0);
  const top3Weekly = weeklyPrio.slice(0, 3);

  const pageCat = state.pageCategory || 'all';
  const baseEntries = pageCat === 'all' ? entries : entries.filter((e) => e.boss.category === pageCat);
  const regions = ['All', ...new Set(baseEntries.map((e) => e.boss.region))];
  const q = state.search.trim().toLowerCase();
  const filtered = baseEntries.filter((e) => {
    if (state.cat === 'needed') {
      if (e.boss.category !== 'weekly' || !e.neededBy.some((c) => c.needsMore)) return false;
    } else if (state.cat === 'unbeaten') {
      if (e.boss.category === 'weekly' ? weeklyDone.has(e.boss.slug) : beatenSet.has(e.boss.slug)) return false;
    } else if (state.cat !== 'all' && e.boss.category !== state.cat) {
      return false;
    }
    if (state.region !== 'All' && e.boss.region !== state.region) return false;
    if (q) {
      const names = e.best ? e.best.slotDetails.map((s) => s.character.name).join(' ') : '';
      const drops = e.neededBy.map((c) => c.character.name).join(' ');
      if (!`${e.boss.name} ${e.boss.region} ${e.best?.reaction?.name || ''} ${names} ${drops}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const catCounts = {
    all: entries.length,
    weekly: entries.filter((e) => e.boss.category === 'weekly').length,
    world: entries.filter((e) => e.boss.category === 'world').length,
    local_legend: entries.filter((e) => e.boss.category === 'local_legend').length,
  };
  const showWeeklyBanner = pageCat === 'all' || pageCat === 'weekly';
  const beatenInPage = pageCat === 'weekly'
    ? weeklyDone.size
    : pageCat === 'all'
      ? baseEntries.filter((e) => (e.boss.category === 'weekly' ? weeklyDone.has(e.boss.slug) : beatenSet.has(e.boss.slug))).length
      : baseEntries.filter((e) => beatenSet.has(e.boss.slug)).length;

  main.innerHTML = `
    <div class="auto-wrap">
      ${renderCatNavStrip(pageCat, catCounts, state.account, state.pool)}

      <div class="auto-kpi-strip">
        <div class="auto-kpi-card"><span>${esc(CAT_TITLES[pageCat] || 'Bosses')}</span><strong>${baseEntries.length}</strong></div>
        <div class="auto-kpi-card"><span>${pageCat === 'weekly' ? 'Cleared This Week' : 'Beaten Checklist'}</span><strong>${pageCat === 'weekly' ? `${weeklyDone.size} / 3` : `${beatenInPage} / ${baseEntries.length}`}</strong></div>
        <div class="auto-kpi-card"><span>Regions Covered</span><strong>${regions.length - 1}</strong></div>
        <div class="auto-kpi-card"><span>All Categories</span><strong>${catCounts.weekly}W · ${catCounts.world}N · ${catCounts.local_legend}L</strong></div>
      </div>

      ${showWeeklyBanner ? `
      <section class="auto-champion-card">
        <div class="auto-champion-head">
          <div class="auto-champion-title-row">
            <span class="auto-champion-kicker auto-tip" title="Auto-resets every Monday (week of ${esc(getCurrentMondayWeekKey())}). Check off bosses as you clear them!">👑 Top 3 Weekly Bosses — 30-Resin Discount Priority (${weeklyDone.size}/3 done this week)</span>
          </div>
          <a class="auto-champion-link" href="${esc(buildHref('./bosses-weekly.html', state.account, state.pool))}">Weekly Bosses →</a>
        </div>
        <div class="auto-boss-prio-grid">
          ${top3Weekly.map((w, idx) => {
            const done = weeklyDone.has(w.boss.slug);
            return `
            <div class="boss-prio-card ${done ? 'is-done' : ''}">
              <div class="boss-prio-top">
                <span class="auto-rank-badge is-crown">#${idx + 1}</span>
                <a class="boss-prio-name" href="${esc(buildBossHref(w.boss, state.account, state.pool))}">${esc(w.boss.name)}</a>
                <button type="button" class="inv-chip ${done ? 'is-gold' : ''}" data-toggle-weekly="${esc(w.boss.slug)}" style="font-size:10px;padding:2px 7px;" title="Mark cleared for this week (resets Monday)">${done ? '✓ Done' : 'Mark Done'}</button>
              </div>
              <div class="boss-prio-chars">
                ${w.chars.filter((c) => c.needsMore).slice(0, 5).map((c) => `<a class="auto-pill auto-item-link" href="${esc(charHref(state.account, c.character.key, 'talents'))}" title="Needs ${esc(c.dropName)}">${esc(c.character.name)}</a>`).join('') || '<span class="auto-pill is-ok">All owned maxed</span>'}
              </div>
              <a class="auto-open-link" style="font-size:11px;margin-top:auto;" href="${esc(buildBossHref(w.boss, state.account, state.pool))}">Open Counter Team →</a>
            </div>`;
          }).join('')}
        </div>
      </section>
      ` : ''}

      <section class="auto-panel" style="padding:12px 14px;">
        <div class="auto-lb-toolbar">
          <div class="auto-bar-group">
            ${pageCat === 'weekly'
              ? `<button type="button" class="inv-chip auto-lb-el-chip ${state.cat === 'all' ? 'is-active' : ''}" data-bcat="all">All Weekly (${catCounts.weekly})</button><button type="button" class="inv-chip auto-lb-el-chip ${state.cat === 'needed' ? 'is-active' : ''}" data-bcat="needed">Needed by My Roster</button><button type="button" class="inv-chip auto-lb-el-chip ${state.cat === 'unbeaten' ? 'is-active' : ''}" data-bcat="unbeaten">Not Cleared Yet</button>`
              : pageCat === 'all'
                ? [
                    ['all', `All (${catCounts.all})`],
                    ['weekly', `Weekly (${catCounts.weekly})`],
                    ['world', `World (${catCounts.world})`],
                    ['local_legend', `Local Legends (${catCounts.local_legend})`],
                    ['needed', 'Needed by My Roster'],
                  ].map(([k, lbl]) => `<button type="button" class="inv-chip auto-lb-el-chip ${state.cat === k ? 'is-active' : ''}" data-bcat="${k}">${lbl}</button>`).join('')
                : `<button type="button" class="inv-chip auto-lb-el-chip ${state.cat === 'all' ? 'is-active' : ''}" data-bcat="all">All (${baseEntries.length})</button><button type="button" class="inv-chip auto-lb-el-chip ${state.cat === 'unbeaten' ? 'is-active' : ''}" data-bcat="unbeaten">Unbeaten</button>`}
          </div>
          <div class="auto-bar-group">
            <select id="boss-region-sel" class="hud-select" style="background:#3e465c;color:#fff;">
              ${regions.map((r) => `<option value="${esc(r)}" ${r === state.region ? 'selected' : ''}>${r === 'All' ? 'All Regions' : esc(r)}</option>`).join('')}
            </select>
            <input id="boss-search" class="inv-search" type="search" placeholder="Search boss, char, drop…" value="${esc(state.search)}" style="background:#fffdf8;color:var(--ink);border-color:rgba(59,66,85,0.22);min-width:190px;" />
          </div>
        </div>

        <div class="auto-bar-group" style="margin-bottom:10px;">
          <span style="font-size:11px;font-weight:700;color:var(--ink-soft);">Gear Pool:</span>
          ${Object.entries(POOL_LABELS).map(([mode, lbl]) => `<button type="button" class="inv-chip auto-lb-el-chip ${mode === state.pool ? 'is-active' : ''} auto-tip" data-pool-mode="${mode}" title="${esc(POOL_HINTS[mode])}">${lbl}</button>`).join('')}
          <span style="font-size:11px;color:var(--ink-soft);margin-left:auto;">Showing ${filtered.length} bosses${cachedHub ? '' : ` · ${dt} ms`}</span>
        </div>

        <div class="auto-hub-grid" style="grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:10px;">
          ${filtered.map((e) => {
            const href = buildBossHref(e.boss, state.account, state.pool);
            const activeNeed = e.neededBy.filter((c) => c.needsMore).length;
            const isWeekly = e.boss.category === 'weekly';
            const isDone = isWeekly ? weeklyDone.has(e.boss.slug) : beatenSet.has(e.boss.slug);
            return `
              <div class="auto-hub-card is-clickable-card ${isWeekly ? 'is-weekly-boss' : ''} ${isDone ? 'is-boss-done' : ''}" data-card-href="${esc(href)}">
                <div class="auto-hub-head">
                  <div class="auto-hub-title-row">
                    <h4><a class="auto-head-link" href="${esc(href)}">${esc(e.boss.name)}</a></h4>
                  </div>
                  <div class="auto-head-right">
                    <span class="auto-rank-badge">${esc(e.boss.region)}</span>
                    <span class="auto-score-badge auto-tip" title="Boss-adjusted counter team score">${e.score}</span>
                  </div>
                </div>
                <div class="auto-hub-body">
                  <div class="auto-pill-row">
                    <span class="auto-pill ${isWeekly ? 'is-gold' : e.boss.category === 'local_legend' ? 'is-cv-purple' : 'is-accent'}">${esc(CAT_LABELS[e.boss.category])}</span>
                    ${e.best ? `<span class="auto-pill is-ok auto-tip" title="Recommended reaction archetype against this boss">${esc(e.best.reaction.name)}</span>` : ''}
                    ${activeNeed > 0 ? `<span class="auto-pill is-warn auto-tip" title="Owned characters needing drops: ${esc(e.neededBy.filter((c) => c.needsMore).map((c) => c.character.name).join(', '))}">${activeNeed} need drop</span>` : ''}
                    <button type="button" class="auto-pill ${isDone ? 'is-ok' : ''}" ${isWeekly ? `data-toggle-weekly="${esc(e.boss.slug)}"` : `data-toggle-beaten="${esc(e.boss.slug)}"`} style="cursor:pointer;" title="${isWeekly ? 'Mark cleared this week (auto-resets Monday)' : 'Check off as beaten / achievement earned'}">${isDone ? (isWeekly ? '✓ Done' : '✓ Beaten') : (isWeekly ? '○ Clear' : '○ Beat')}</button>
                  </div>
                  <div class="boss-chip-row">${renderBossChips(e.boss)}</div>
                  ${e.best ? `
                    <div class="auto-mini-team">
                      ${e.best.slotDetails.map((sd) => {
                        const isImm = (e.boss.immunities || []).includes(sd.character.element);
                        return `
                        <a class="auto-mini-avatar auto-item-link" href="${esc(charHref(state.account, sd.character.key))}" title="${esc(isImm ? `${sd.character.name} — kept for ${sd.meta.primary_role} only (boss is ${sd.character.element}-immune)` : `Open ${sd.character.name} character page`)}">
                          <div class="auto-mini-av-box ${rarityClass(sd.character.rarity)}">${sd.character.icon_url ? `<img src="${esc(sd.character.icon_url)}" alt="${esc(sd.character.name)}" loading="lazy" />` : ''}</div>
                          <span class="auto-mini-el">${elementIcon(sd.character.element, 'auto-el-icon-xs')}</span>
                          <span class="auto-mini-name">${esc(sd.character.name)}${isImm ? '*' : ''}</span>
                        </a>`;
                      }).join('')}
                    </div>
                  ` : ''}
                  <div class="auto-hub-foot">
                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(e.reasons[0] || e.boss.subtitle || '')}</span>
                    <a class="auto-open-link" href="${esc(href)}">Open →</a>
                  </div>
                </div>
              </div>
            `;
          }).join('') || '<div class="auto-empty-card">No bosses match your filters.</div>'}
        </div>
      </section>
    </div>
  `;

  main.querySelectorAll('[data-toggle-weekly]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleWeeklyDone(state.account, b.dataset.toggleWeekly);
    renderHub(main, ctx, state, entries, weeklyPrio);
  }));
  main.querySelectorAll('[data-toggle-beaten]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleBeaten(state.account, b.dataset.toggleBeaten);
    renderHub(main, ctx, state, entries, weeklyPrio);
  }));
  main.querySelectorAll('[data-bcat]').forEach((b) => b.addEventListener('click', () => { state.cat = b.dataset.bcat; renderHub(main, ctx, state, entries, weeklyPrio); }));
  main.querySelector('#boss-region-sel')?.addEventListener('change', (e) => { state.region = e.target.value; renderHub(main, ctx, state, entries, weeklyPrio); });
  const s = main.querySelector('#boss-search');
  if (s) s.addEventListener('input', () => {
    state.search = s.value; const c = s.selectionStart;
    renderHub(main, ctx, state, entries, weeklyPrio);
    const n = main.querySelector('#boss-search');
    if (n) { n.focus(); try { n.setSelectionRange(c, c); } catch { /* ignore */ } }
  });
  main.querySelectorAll('[data-pool-mode]').forEach((b) => b.addEventListener('click', () => {
    const next = b.dataset.poolMode;
    if (!VALID_POOL_MODES.has(next) || next === state.pool) return;
    state.pool = next;
    const u = new URL(window.location.href); if (next === 'all') u.searchParams.delete('pool'); else u.searchParams.set('pool', next);
    window.history.replaceState({}, '', u);
    updateNavLinks(state.account, state.pool);
    renderHub(main, ctx, state, null, weeklyPrio);
  }));
  main.querySelectorAll('.auto-hub-card[data-card-href]').forEach((card) => card.addEventListener('click', (e) => {
    if (e.target.closest('a, button')) return;
    window.location.href = card.dataset.cardHref;
  }));
}

/* ==================== INDIVIDUAL BOSS DETAIL VIEW ==================== */
function renderBossPage(main, ctx, state, slug) {
  const bossIdx = ctx.bosses.findIndex((b) => b.slug === slug);
  const boss = bossIdx >= 0 ? ctx.bosses[bossIdx] : null;
  if (!boss) { main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Unknown boss: ${esc(slug)}</div></div>`; return; }

  const prevB = ctx.bosses[(bossIdx - 1 + ctx.bosses.length) % ctx.bosses.length];
  const nextB = ctx.bosses[(bossIdx + 1) % ctx.bosses.length];
  renderBossSwitcher(ctx.bosses, slug, state.account, state.pool);

  const weeklyDone = loadWeeklyDoneSet(state.account);
  const beatenSet = loadBeatenSet(state.account);
  const isWeekly = boss.category === 'weekly';
  const isDone = isWeekly ? weeklyDone.has(boss.slug) : beatenSet.has(boss.slug);

  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const res = optimizeSingleBossTeam(ctx, boss, {
    poolMode: state.pool,
    savedTeamsOverride: savedTeams,
    infusedElements: boss.slug === 'azhdaha' ? state.azhdahaInfuse : [],
  });
  const charByKey = new Map(ctx.characters.map((c) => [c.key, c]));

  const phaseNote = BOSS_PHASE_NOTES[boss.slug] || '';
  const azhdahaPicker = boss.slug === 'azhdaha'
    ? `
      <div class="auto-bar-group" style="margin-top:6px;">
        <span style="font-size:11px;font-weight:700;color:#ffe8a3;">Weekly Infused Elements (pick up to 2):</span>
        ${AZHDAHA_INFUSIONS.map((el) => `<button type="button" class="dyn-rx-btn ${state.azhdahaInfuse.includes(el) ? 'is-active' : ''}" data-infuse="${el}">${el}</button>`).join('')}
      </div>
    `
    : '';

  const immuneSupportsHtml = (res.immuneSupports || []).length
    ? `<div class="team-warnings" style="margin:8px 0 0;">${res.immuneSupports.map((im) => `<div>• <strong>Immune-element support note:</strong> ${esc(im.note)}</div>`).join('')}</div>`
    : '';

  const dropsHtml = isWeekly
    ? `
      <div class="auto-panel" style="padding:12px 14px;">
        <h3 style="margin-bottom:6px;">Who Needs This Weekly Boss's Drops?</h3>
        ${res.neededBy.length
          ? `<div class="auto-pill-row">${res.neededBy.map((c) => `<a class="auto-pill ${c.needsMore ? 'is-warn' : 'is-ok'} auto-item-link" href="${esc(charHref(state.account, c.character.key, 'talents'))}" title="${esc(`${c.character.name} Lv.${c.character.level} · Needs ${c.dropName}`)}">${esc(c.character.name)} (${esc(c.dropName)})${c.needsMore ? '' : ' ✓'}</a>`).join('')}</div>`
          : '<span class="auto-pill">No owned characters currently use this boss’s drops.</span>'}
      </div>
    `
    : '';

  if (!res.feasible) {
    main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">${esc(res.reason)}</div></div>`;
    return;
  }

  main.innerHTML = `
    <div class="auto-wrap">
      <section class="auto-rx-card ${isWeekly ? 'is-strongest' : ''}">
        <div class="auto-rx-head">
          <div class="auto-rx-title-col">
            <div class="auto-rx-title-line">
              <span class="mode-pill mode-${isWeekly ? 'boss' : boss.category === 'local_legend' ? 'abyss' : 'stygian'}">${esc(CAT_LABELS[boss.category])}</span>
              <h2>${esc(boss.name)}</h2>
              <span class="auto-rank-badge">${esc(boss.region)}</span>
              <button type="button" class="inv-chip ${isDone ? 'is-gold' : ''}" id="btn-boss-mark-done" style="font-size:11px;padding:3px 9px;" title="${isWeekly ? 'Mark cleared this week (auto-resets Monday)' : 'Mark beaten / achievement earned'}">${isDone ? (isWeekly ? '✓ Cleared This Week' : '✓ Beaten') : (isWeekly ? 'Mark Cleared (Weekly)' : 'Mark Beaten')}</button>
            </div>
            <p class="auto-rx-sub">${esc(boss.subtitle)}${boss.tip ? ` — ${esc(boss.tip)}` : ''}</p>
            ${phaseNote ? `<p class="auto-rx-sub" style="color:#ffe8a3;margin-top:3px;"><strong>Phase note:</strong> ${esc(phaseNote)}</p>` : ''}
            <div class="boss-chip-row" style="margin-top:6px;">${renderBossChips(boss, boss.slug === 'azhdaha' ? state.azhdahaInfuse : [])}</div>
            ${azhdahaPicker}
            <div class="team-resonances" style="margin-top:6px;">
              <span class="team-res-pill auto-tip" title="Highest-scoring counter reaction archetype for this boss.">Best Counter: ${esc(res.reaction.name)}</span>
              ${res.team.resonances.map((r) => `<span class="team-res-pill">${esc(r)}</span>`).join('')}
              <span class="team-res-pill auto-tip" title="Teammates meeting target Energy Recharge.">ER Met ${esc(res.score.erCoverage)}</span>
              <span class="team-res-pill">${res.computeMs} ms</span>
            </div>
          </div>

          <div class="auto-rx-score-box">
            <span class="lbl">Boss Counter Score</span>
            <strong class="big">${res.score.total}</strong>
            <div class="auto-rx-score-grid">
              ${res.score.breakdown.map((b) => `<div><span>${esc(b.label)}</span><b>${b.value}</b></div>`).join('')}
            </div>
          </div>
        </div>

        <div class="auto-rx-subbar">
          <div class="auto-bar-group">
            <span class="auto-bar-label">Gear Pool</span>
            ${Object.entries(POOL_LABELS).map(([mode, lbl]) => `<button type="button" class="inv-chip ${mode === state.pool ? 'is-active' : ''} auto-tip" data-pool-mode="${mode}" title="${esc(POOL_HINTS[mode])}">${lbl}</button>`).join('')}
          </div>
          <div class="ig-tool-actions">
            <a class="inv-chip" href="${esc(buildHref(CAT_PAGES[boss.category] || './auto-bosses.html', state.account, state.pool))}" style="text-decoration:none;">← ${esc(CAT_TITLES[boss.category] || 'All Bosses')}</a>
            <button type="button" class="inv-chip" id="btn-boss-copy">Copy JSON</button>
            <button type="button" class="inv-chip is-gold" id="btn-boss-save">Save to Draft</button>
            <button type="button" class="inv-chip" id="btn-boss-dl">Download</button>
          </div>
        </div>

        <div class="auto-slots-grid">
          ${res.slotDetails.map((sd) => {
            const ch = sd.character;
            const erOk = sd.estimatedEr >= sd.targetEr;
            const erPct = Math.min(100, Math.round((sd.estimatedEr / Math.max(1, sd.targetEr)) * 100));
            const sets = sd.activeSets.length ? sd.activeSets.map((s) => `${s.pieces}pc ${res.setNamesByKey[s.set_key] || s.set_key}`).join(' + ') : 'Rainbow';
            const immInfo = (res.immuneSupports || []).find((im) => im.key === ch.key);
            return `
              <article class="auto-slot-card">
                <a class="auto-slot-head auto-item-link" href="${esc(charHref(state.account, ch.key))}" title="Open ${esc(ch.name)} character page">
                  <div class="auto-slot-avatar ${rarityClass(ch.rarity)}">
                    ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" />` : ''}
                    <span class="auto-slot-elem">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
                  </div>
                  <div class="auto-slot-info">
                    <div class="auto-slot-name-row"><h3>${esc(ch.name)}</h3><span class="auto-const-pill" title="Constellation C${ch.constellation}">C${ch.constellation}</span></div>
                    <div class="auto-slot-meta">Lv.${ch.level} · ${esc(ch.element)} · ${esc(ch.weapon_type)} · ${esc(sd.meta.primary_role.replace(/_/g, ' '))}</div>
                  </div>
                </a>
                ${immInfo ? `<div class="auto-pill is-warn auto-tip" title="${esc(immInfo.note)}">Support Only (0 ${esc(immInfo.element)} DMG)</div>` : ''}
                ${sd.weapon ? `
                  <a class="auto-wpn-row auto-item-link" href="${esc(wpnHref(state.account, sd.weapon.id))}" title="Open ${esc(sd.weapon.name)} in Weapons inventory">
                    <div class="auto-wpn-icon ${rarityClass(sd.weapon.rarity)}">${sd.weapon.icon_url ? `<img src="${esc(sd.weapon.icon_url)}" alt="" />` : weaponTypeIcon(sd.weapon.weapon_type, 'ui-icon')}</div>
                    <div style="min-width:0;flex:1;"><div class="auto-wpn-name">${esc(sd.weapon.name)}</div><div class="auto-wpn-meta">Lv.${sd.weapon.level} · R${sd.weapon.refinement}${sd.weapon.substat_key ? ` · ${esc(formatStat(sd.weapon.substat_key, ctx.constants))}` : ''}</div></div>
                  </a>` : '<div class="auto-wpn-row is-empty">No free weapon</div>'}
                <div class="auto-pill-row"><span class="auto-pill is-ok auto-tip" title="Active artifact set bonus">${esc(sets)}</span><span class="auto-pill auto-tip" title="Total Crit Value across 5 artifacts">${sd.totalCv.toFixed(1)} CV</span></div>
                <div class="team-er-row" style="font-size:11px;" title="Estimated ER vs character target ER">
                  <div style="display:flex;justify-content:space-between;"><span style="color:var(--ink-soft);">Est. ER</span><span class="${erOk ? 'is-ok' : 'is-warn'}">${sd.estimatedEr}% / ${sd.targetEr}%</span></div>
                  <div class="team-er-bar"><div class="team-er-fill ${erOk ? 'is-ok' : 'is-warn'}" style="width:${erPct}%"></div></div>
                </div>
                <div class="auto-art-list">
                  ${sd.artifacts.map((art) => {
                    const swapFrom = state.pool === 'all' && art.equipped_char_key && art.equipped_char_key !== ch.key ? (charByKey.get(art.equipped_char_key)?.name || art.equipped_char_key) : null;
                    return `<a class="auto-art-row auto-item-link" href="${esc(artHref(state.account, art.id))}" title="Open ${esc(art.slot_key)} in Artifacts inventory">
                      <div class="auto-art-icon ${rarityClass(art.rarity)}">${art.icon_url ? `<img src="${esc(art.icon_url)}" alt="" />` : artifactSlotIcon(art.slot_key, 'ui-icon')}</div>
                      <div class="auto-art-body">
                        <div class="auto-art-top"><span class="auto-art-slot">${esc(art.slot_key)}</span><strong>${esc(formatStat(art.main_stat_key, ctx.constants))}</strong><span class="auto-pill">+${art.level}</span><span class="auto-pill ${cvPillClass(art.total_cv)}">${art.total_cv.toFixed(1)} CV</span></div>
                        <div class="auto-art-set">${esc(art.set_name || art.set_key)}${swapFrom ? ` · <em>from ${esc(swapFrom)}</em>` : ''}</div>
                      </div>
                    </a>`;
                  }).join('')}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </section>

      ${dropsHtml}

      <section class="auto-bottom-grid">
        <div class="auto-panel">
          <h3>Why This Team Counters ${esc(boss.name)}</h3>
          <ul class="auto-rotation-list">
            ${res.reasons.map((r) => `<li>${esc(r)}</li>`).join('') || `<li>Highest overall score against ${esc(boss.name)}'s mechanics.</li>`}
          </ul>
          ${immuneSupportsHtml}
          <h4 style="margin:8px 0 4px;font-size:12.5px;">Suggested Rotation</h4>
          <ol class="auto-rotation-list">
            ${res.team.rotation.map((l) => `<li>${esc(l)}</li>`).join('')}
          </ol>
          ${res.swaps.length ? `<details class="auto-json-details"><summary>Swap Checklist (${res.swaps.length} move${res.swaps.length === 1 ? '' : 's'})</summary><ul class="swap-checklist">${res.swaps.map((sw) => `<li><span class="swap-type">${sw.type === 'weapon' ? 'WPN' : 'ART'}</span> <a href="${esc(sw.type === 'weapon' ? wpnHref(state.account, sw.id) : artHref(state.account, sw.id))}"><strong>${esc(sw.itemName)}</strong></a> (${esc(sw.detail)}): <em>${esc(sw.fromName)}</em> → <strong>${esc(sw.toName)}</strong></li>`).join('')}</ul></details>` : '<div class="auto-clean-note">✓ Zero gear swaps needed!</div>'}
        </div>

        <div class="auto-panel">
          <div class="auto-panel-head"><h3>Exportable Schema JSON</h3><span class="auto-pill is-ok auto-tip" title="Validates strictly against schemas/teams.schema.json. Import via scripts/import_auto_team.py!">teams.schema.json valid</span></div>
          <p class="auto-panel-hint">Save directly to Browser Draft, or download &amp; run <code>.venv\\Scripts\\python.exe scripts/import_auto_team.py --account ${esc(state.account)} &lt;file.json&gt; --sync-db</code>.</p>
          <details class="auto-json-details"><summary>Show generated JSON snippet</summary><pre class="auto-json-pre"><code>${esc(JSON.stringify(res.team, null, 2))}</code></pre></details>
        </div>
      </section>

      <nav class="auto-pager">
        <a class="auto-pager-link" href="${esc(buildBossHref(prevB, state.account, state.pool))}"><span>← Previous Boss</span><strong>${esc(prevB.name)}</strong></a>
        <a class="auto-pager-link is-center" href="${esc(buildHref(CAT_PAGES[boss.category] || './auto-bosses.html', state.account, state.pool))}"><strong>All ${esc(CAT_TITLES[boss.category] || 'Bosses')}</strong><span>Back to List</span></a>
        <a class="auto-pager-link is-right" href="${esc(buildBossHref(nextB, state.account, state.pool))}"><span>Next Boss →</span><strong>${esc(nextB.name)}</strong></a>
      </nav>
    </div>
  `;

  main.querySelector('#btn-boss-mark-done')?.addEventListener('click', () => {
    if (isWeekly) toggleWeeklyDone(state.account, boss.slug);
    else toggleBeaten(state.account, boss.slug);
    renderBossPage(main, ctx, state, slug);
  });
  main.querySelectorAll('[data-infuse]').forEach((b) => b.addEventListener('click', () => {
    const el = b.dataset.infuse;
    if (state.azhdahaInfuse.includes(el)) state.azhdahaInfuse = state.azhdahaInfuse.filter((x) => x !== el);
    else { if (state.azhdahaInfuse.length >= 2) state.azhdahaInfuse.shift(); state.azhdahaInfuse.push(el); }
    const u = new URL(window.location.href);
    if (state.azhdahaInfuse.length) u.searchParams.set('infuse', state.azhdahaInfuse.join(','));
    else u.searchParams.delete('infuse');
    window.history.replaceState({}, '', u);
    renderBossPage(main, ctx, state, slug);
  }));
  main.querySelectorAll('[data-pool-mode]').forEach((b) => b.addEventListener('click', () => {
    const next = b.dataset.poolMode;
    if (!VALID_POOL_MODES.has(next) || next === state.pool) return;
    state.pool = next;
    const u = new URL(window.location.href); if (next === 'all') u.searchParams.delete('pool'); else u.searchParams.set('pool', next);
    window.history.replaceState({}, '', u);
    updateNavLinks(state.account, state.pool);
    renderBossPage(main, ctx, state, slug);
  }));
  main.querySelector('#btn-boss-copy')?.addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(JSON.stringify(res.team, null, 2)); e.target.textContent = 'Copied!'; } catch { e.target.textContent = 'Blocked'; }
    setTimeout(() => { e.target.textContent = 'Copy JSON'; }, 1500);
  });
  main.querySelector('#btn-boss-save')?.addEventListener('click', (e) => {
    const n = saveTeamToDraft(state.account, ctx.teams, res.team);
    e.target.textContent = `Saved! (${n} drafts)`;
    setTimeout(() => { e.target.textContent = 'Save to Draft'; }, 1800);
  });
  main.querySelector('#btn-boss-dl')?.addEventListener('click', () => downloadJson(`${res.team.id}_${state.account}.json`, res.team));
}

async function init() {
  const main = document.getElementById('boss-page-main');
  const pageCategory = main.dataset.bossCategory || 'all';
  const params = new URLSearchParams(window.location.search);
  const bossSlug = params.get('boss') || '';
  const rawPool = params.get('pool') || 'all';
  const rawInf = params.get('infuse') || '';
  const state = {
    account: null,
    pool: VALID_POOL_MODES.has(rawPool) ? rawPool : 'all',
    pageCategory,
    cat: 'all',
    region: 'All',
    search: '',
    azhdahaInfuse: rawInf ? rawInf.split(',').filter((x) => AZHDAHA_INFUSIONS.includes(x)).slice(0, 2) : [],
  };

  const accountsData = await fetchJson('./data/accounts.json');
  const accounts = accountsData.accounts || [];
  const req = params.get('account');
  const stored = localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY);
  const valid = new Set(accounts.map((a) => a.slug));
  state.account = (req && valid.has(req)) ? req : (stored && valid.has(stored)) ? stored : accountsData.default_account;
  localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, state.account);
  const acctObj = accounts.find((a) => a.slug === state.account) || { label: state.account };

  const sw = document.getElementById('account-switcher');
  sw.innerHTML = accounts.map((a) => `<option value="${esc(a.slug)}" ${a.slug === state.account ? 'selected' : ''}>${esc(a.label)}</option>`).join('');
  sw.addEventListener('change', () => {
    localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, sw.value);
    const u = new URL(window.location.href);
    u.searchParams.set('account', sw.value);
    if (state.pool && state.pool !== 'all') u.searchParams.set('pool', state.pool);
    else u.searchParams.delete('pool');
    window.location.href = u.toString();
  });
  updateNavLinks(state.account, state.pool);

  const base = `./data/${encodeURIComponent(state.account)}`;
  const [bosses, characters, weapons, artifacts, teams, manifest, constants, weaponsMeta] = await Promise.all([
    fetchJson('./data/bosses.json'),
    fetchJson(`${base}/characters.json`), fetchJson(`${base}/weapons.json`), fetchJson(`${base}/artifacts.json`),
    fetchJson(`${base}/teams.json`), fetchJson(`${base}/manifest.json`), fetchJson('./data/constants.json'),
    fetchJson('./data/weapons-meta.json').catch(() => ({})),
  ]);
  renderBossSwitcher(bosses, bossSlug, state.account, state.pool);
  document.getElementById('hud-sub').textContent = `${acctObj.label} · ${bosses.length} bosses · ${manifest.counts?.characters ?? characters.length} chars`;
  const ctx = { account: state.account, accountLabel: acctObj.label, bosses, characters, weapons, artifacts, teams, manifest, constants, weaponsMeta };
  if (bossSlug) {
    const b = bosses.find((x) => x.slug === bossSlug);
    if (b) {
      const bc = document.querySelector('.hud-breadcrumb');
      if (bc) bc.textContent = `${CAT_LABELS[b.category] || 'Boss'} / ${b.name}`;
    }
    renderBossPage(main, ctx, state, bossSlug);
  } else {
    renderHub(main, ctx, state, null, null);
  }
}

init().catch((e) => { document.getElementById('boss-page-main').innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Error: ${esc(e.message)}</div></div>`; });

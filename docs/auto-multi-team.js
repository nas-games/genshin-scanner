import { elementIcon } from './icons.js';
import {
  REACTIONS,
  optimizeNonOverlappingTeams,
} from './auto-builder-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const TEAM_DRAFT_PREFIX = 'genshin_roster_teams_draft_v1:';
const THEATER_ELEMENTS = ['Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo', 'Dendro'];

const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const rarityClass = (r) => (r >= 5 ? 'r5' : r === 4 ? 'r4' : 'r3');
const buildHref = (p, acct, pool) => {
  const qs = new URLSearchParams();
  if (acct) qs.set('account', acct);
  if (pool && pool !== 'all') qs.set('pool', pool);
  return qs.toString() ? `${p}?${qs}` : p;
};
const charHref = (acct, k) => `./index.html?account=${encodeURIComponent(acct)}&screen=characters&char=${encodeURIComponent(k)}`;
const wpnHref = (acct, id) => `./index.html?account=${encodeURIComponent(acct)}&screen=weapons&item=${encodeURIComponent(id)}`;
const artHref = (acct, id) => `./index.html?account=${encodeURIComponent(acct)}&screen=artifacts&item=${encodeURIComponent(id)}`;

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load ${url}`);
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

function saveTeamsToDraft(slug, repoTeams, newTeams) {
  const list = loadDraftTeams(slug, repoTeams);
  for (const nt of newTeams) {
    const idx = list.findIndex((t) => t.id === nt.id);
    if (idx >= 0) list[idx] = nt;
    else list.push(nt);
  }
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

function renderSwapList(swaps, account) {
  if (!swaps || !swaps.length) return '<div class="auto-clean-note">✓ Zero gear swaps needed — everyone already holds these pieces!</div>';
  return `
    <details class="auto-json-details" style="margin-top:8px;">
      <summary>Swap Checklist (${swaps.length} move${swaps.length === 1 ? '' : 's'})</summary>
      <ul class="swap-checklist">
        ${swaps.map((sw) => {
          const href = sw.type === 'weapon' ? wpnHref(account, sw.id) : artHref(account, sw.id);
          return `<li><span class="swap-type">${sw.type === 'weapon' ? 'WPN' : 'ART'}</span> <a href="${esc(href)}"><strong>${esc(sw.itemName)}</strong></a> (${esc(sw.detail)}): <em>${esc(sw.fromName)}</em> → <strong>${esc(sw.toName)}</strong></li>`;
        }).join('')}
      </ul>
    </details>
  `;
}

function renderTeamBlock(t, ctx, state) {
  const setNames = t.setNamesByKey || {};
  return `
    <section class="auto-rx-card">
      <div class="auto-rx-head">
        <div class="auto-rx-title-col">
          <div class="auto-rx-title-line">
            <span class="mode-pill mode-${t.team.mode === 'stygian' ? 'stygian' : 'abyss'}">${esc(t.label)}</span>
            <h2>${esc(t.reaction.name)}</h2>
            <span class="auto-rank-badge auto-tip" title="Zero overlap with sibling teams">${t.score.total} pts</span>
          </div>
          <div class="team-resonances" style="margin-top:4px;">
            ${t.team.resonances.map((r) => `<span class="team-res-pill">${esc(r)}</span>`).join('')}
            <span class="team-res-pill">ER Met ${esc(t.score.erCoverage)}</span>
            <span class="team-res-pill">${t.score.sustain ? 'Sustain Covered' : 'No Healer'}</span>
          </div>
        </div>
        <a class="auto-champion-link" href="${esc(buildHref(t.reaction.page, state.account, state.pool))}">Open ${esc(t.reaction.name)} Page →</a>
      </div>

      <div class="auto-slots-grid">
        ${t.slotDetails.map((sd) => {
          const ch = sd.character;
          const erOk = sd.estimatedEr >= sd.targetEr;
          const erPct = Math.min(100, Math.round((sd.estimatedEr / Math.max(1, sd.targetEr)) * 100));
          const sets = sd.activeSets.length ? sd.activeSets.map((s) => `${s.pieces}pc ${setNames[s.set_key] || s.set_key}`).join(' + ') : 'Rainbow';
          return `
            <article class="auto-slot-card">
              <a class="auto-slot-head auto-item-link" href="${esc(charHref(state.account, ch.key))}" title="Open ${esc(ch.name)} character page">
                <div class="auto-slot-avatar ${rarityClass(ch.rarity)}">
                  ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="${esc(ch.name)}" loading="lazy" />` : ''}
                  <span class="auto-slot-elem">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
                </div>
                <div class="auto-slot-info">
                  <div class="auto-slot-name-row"><h3>${esc(ch.name)}</h3><span class="auto-const-pill">C${ch.constellation}</span></div>
                  <div class="auto-slot-meta">Lv.${ch.level} · ${esc(ch.element)} · ${esc(sd.meta.primary_role.replace(/_/g, ' '))}</div>
                </div>
              </a>
              ${sd.weapon ? `
                <a class="auto-wpn-row auto-item-link" href="${esc(wpnHref(state.account, sd.weapon.id))}" title="Open ${esc(sd.weapon.name)} in Weapons inventory">
                  <div class="auto-wpn-icon ${rarityClass(sd.weapon.rarity)}">${sd.weapon.icon_url ? `<img src="${esc(sd.weapon.icon_url)}" alt="" />` : ''}</div>
                  <div style="min-width:0;flex:1;"><div class="auto-wpn-name">${esc(sd.weapon.name)}</div><div class="auto-wpn-meta">Lv.${sd.weapon.level} · R${sd.weapon.refinement}</div></div>
                </a>` : '<div class="auto-wpn-row is-empty">No free weapon</div>'}
              <div class="auto-pill-row">
                <span class="auto-pill is-ok">${esc(sets)}</span>
                <span class="auto-pill">${sd.totalCv.toFixed(1)} CV</span>
              </div>
              <div class="team-er-row" style="font-size:11px;">
                <div style="display:flex;justify-content:space-between;"><span style="color:var(--ink-soft);">Est. ER</span><span class="${erOk ? 'is-ok' : 'is-warn'}">${sd.estimatedEr}% / ${sd.targetEr}%</span></div>
                <div class="team-er-bar"><div class="team-er-fill ${erOk ? 'is-ok' : 'is-warn'}" style="width:${erPct}%"></div></div>
              </div>
              <div class="auto-art-list">
                ${sd.artifacts.map((a) => `
                  <a class="auto-art-row auto-item-link" href="${esc(artHref(state.account, a.id))}" style="padding:3px 6px;" title="Open ${esc(a.slot_key)} in Artifacts inventory">
                    <span class="auto-art-slot" style="width:44px;">${esc(a.slot_key)}</span>
                    <strong style="font-size:10.5px;flex:1;">${esc(a.main_stat_key)}</strong>
                    <span class="auto-pill">+${a.level}</span>
                    <span class="auto-pill">${Number(a.total_cv || 0).toFixed(0)} CV</span>
                  </a>
                `).join('')}
              </div>
            </article>
          `;
        }).join('')}
      </div>
      <div style="padding:0 14px 12px;">${renderSwapList(t.swaps, state.account)}</div>
    </section>
  `;
}

function render(main, ctx, state) {
  const savedTeams = loadDraftTeams(state.account, ctx.teams);
  const count = state.mode === 'stygian' ? 3 : 2;
  const rxIds = [];
  if (state.rx1 !== 'auto') rxIds[0] = state.rx1;
  if (state.rx2 !== 'auto') rxIds[1] = state.rx2;
  if (count === 3 && state.rx3 !== 'auto') rxIds[2] = state.rx3;

  const result = optimizeNonOverlappingTeams(ctx, count, {
    poolMode: state.pool,
    excludeCharKeys: [...state.excluded],
    minCharLevel: state.ignoreUnbuilt ? 70 : 0,
    allowedElements: state.mode === 'theater' ? [...state.theaterEls] : null,
    reactionIds: rxIds,
    savedTeamsOverride: savedTeams,
  });

  const rxOpts = (val) => `<option value="auto" ${val === 'auto' ? 'selected' : ''}>Auto (Best)</option>` +
    REACTIONS.map((r) => `<option value="${esc(r.id)}" ${val === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('');

  main.innerHTML = `
    <div class="auto-wrap">
      <div class="auto-kpi-strip">
        <div class="auto-kpi-card auto-tip" title="Active multi-team solver mode."><span>Mode</span><strong>${state.mode === 'abyss' ? 'Abyss Pair (2)' : state.mode === 'stygian' ? 'Stygian Trio (3)' : 'Theater (2)'}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Sum of heuristic power scores across all generated teams."><span>Combined Score</span><strong>${result.totalScore}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Verifies zero shared characters, weapons, or artifacts across all generated teams."><span>Overlap Check</span><strong style="color:${result.overlapCheck.clean ? '#8ef5b4' : '#ffb3b3'}">${result.overlapCheck.clean ? '0 Overlaps ✓' : 'Overlap!'}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Client-side compute time."><span>Computed In</span><strong>${result.computeMs} ms</strong></div>
      </div>

      <section class="auto-panel" style="padding:12px 14px;">
        <div class="auto-lb-toolbar">
          <div class="auto-bar-group">
            <button type="button" class="inv-chip auto-lb-el-chip ${state.mode === 'abyss' ? 'is-active' : ''}" data-mmode="abyss">Spiral Abyss Pair (2)</button>
            <button type="button" class="inv-chip auto-lb-el-chip ${state.mode === 'stygian' ? 'is-active' : ''}" data-mmode="stygian">Stygian Trio (3)</button>
            <button type="button" class="inv-chip auto-lb-el-chip ${state.mode === 'theater' ? 'is-active' : ''}" data-mmode="theater">Imaginarium Theater</button>
          </div>
          <div class="auto-bar-group">
            <label class="auto-check-label"><input type="checkbox" id="chk-ignore-unbuilt" ${state.ignoreUnbuilt ? 'checked' : ''} /> Ignore Unbuilt (&lt;Lv.70)</label>
            <button type="button" class="inv-chip auto-lb-el-chip" id="btn-toggle-excl">Exclude Chars (${state.excluded.size})</button>
            <a class="inv-chip is-gold" href="${esc(buildHref('./auto-teams.html', state.account, state.pool))}" style="text-decoration:none;">← All 20 Reactions</a>
          </div>
        </div>

        ${state.mode === 'theater' ? `
          <div class="auto-lb-elems" style="align-items:center;margin-top:4px;">
            <span style="font-size:11px;font-weight:700;color:var(--ink-soft);margin-right:4px;">Active 3 Theater Elements:</span>
            ${THEATER_ELEMENTS.map((el) => `<button type="button" class="inv-chip auto-lb-el-chip ${state.theaterEls.includes(el) ? 'is-active' : ''}" data-thel="${el}">${el}</button>`).join('')}
          </div>
        ` : ''}

        <div class="auto-bar-group" style="margin-top:6px;">
          <span style="font-size:11px;font-weight:700;color:var(--ink-soft);">Team Reactions:</span>
          <select id="sel-rx1" class="hud-select" style="background:#3e465c;color:#fff;">${rxOpts(state.rx1)}</select>
          <select id="sel-rx2" class="hud-select" style="background:#3e465c;color:#fff;">${rxOpts(state.rx2)}</select>
          ${count === 3 ? `<select id="sel-rx3" class="hud-select" style="background:#3e465c;color:#fff;">${rxOpts(state.rx3)}</select>` : ''}
          ${result.feasible ? `
            <button type="button" class="inv-chip is-gold" id="btn-save-all">Save All to Draft</button>
            <button type="button" class="inv-chip auto-lb-el-chip" id="btn-dl-all">Download JSON</button>
          ` : ''}
        </div>

        ${state.exclOpen ? `
          <div class="dyn-picker-grid" style="margin-top:10px;max-height:190px;">
            ${[...ctx.characters].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).map((ch) => {
              const ex = state.excluded.has(ch.key);
              return `<button type="button" class="dyn-pick-card ${ex ? 'is-selected' : ''}" data-ex-key="${esc(ch.key)}" title="${esc(ex ? `Include ${ch.name}` : `Exclude ${ch.name}`)}">
                <div class="dyn-pick-av ${rarityClass(ch.rarity)}">${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="" />` : ''}${ex ? '<span class="dyn-pick-lock">🚫</span>' : ''}</div>
                <span class="dyn-pick-name">${esc(ch.name)}</span>
              </button>`;
            }).join('')}
          </div>
        ` : ''}
      </section>

      ${result.feasible ? result.teams.map((t) => renderTeamBlock(t, ctx, state)).join('') : `<div class="auto-empty-card">${esc(result.reason)}</div>`}
    </div>
  `;

  main.querySelectorAll('[data-mmode]').forEach((b) => b.addEventListener('click', () => { state.mode = b.dataset.mmode; render(main, ctx, state); }));
  main.querySelectorAll('[data-thel]').forEach((b) => b.addEventListener('click', () => {
    const el = b.dataset.thel;
    if (state.theaterEls.includes(el)) { if (state.theaterEls.length > 1) state.theaterEls = state.theaterEls.filter((x) => x !== el); }
    else { if (state.theaterEls.length >= 3) state.theaterEls.shift(); state.theaterEls.push(el); }
    render(main, ctx, state);
  }));
  main.querySelector('#chk-ignore-unbuilt')?.addEventListener('change', (e) => { state.ignoreUnbuilt = e.target.checked; render(main, ctx, state); });
  main.querySelector('#btn-toggle-excl')?.addEventListener('click', () => { state.exclOpen = !state.exclOpen; render(main, ctx, state); });
  main.querySelectorAll('[data-ex-key]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.exKey;
    if (state.excluded.has(k)) state.excluded.delete(k); else state.excluded.add(k);
    render(main, ctx, state);
  }));
  main.querySelector('#sel-rx1')?.addEventListener('change', (e) => { state.rx1 = e.target.value; render(main, ctx, state); });
  main.querySelector('#sel-rx2')?.addEventListener('change', (e) => { state.rx2 = e.target.value; render(main, ctx, state); });
  main.querySelector('#sel-rx3')?.addEventListener('change', (e) => { state.rx3 = e.target.value; render(main, ctx, state); });
  main.querySelector('#btn-save-all')?.addEventListener('click', (e) => {
    const n = saveTeamsToDraft(state.account, ctx.teams, result.teams.map((t) => t.team));
    e.target.textContent = `Saved! (${n} drafts)`;
    setTimeout(() => { e.target.textContent = 'Save All to Draft'; }, 1800);
  });
  main.querySelector('#btn-dl-all')?.addEventListener('click', () => {
    downloadJson(`${state.mode}_auto_teams_${state.account}.json`, result.teams.map((t) => t.team));
  });
}

async function init() {
  const main = document.getElementById('multi-team-main');
  const params = new URLSearchParams(window.location.search);
  const state = {
    account: null,
    pool: params.get('pool') || 'all',
    mode: params.get('mode') || 'abyss',
    theaterEls: ['Pyro', 'Hydro', 'Anemo'],
    ignoreUnbuilt: false,
    excluded: new Set(),
    exclOpen: false,
    rx1: 'auto', rx2: 'auto', rx3: 'auto',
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
    const u = new URL(window.location.href); u.searchParams.set('account', sw.value); window.location.href = u.toString();
  });
  updateNavLinks(state.account, state.pool);

  const base = `./data/${encodeURIComponent(state.account)}`;
  const [characters, weapons, artifacts, teams, manifest, constants, weaponsMeta] = await Promise.all([
    fetchJson(`${base}/characters.json`), fetchJson(`${base}/weapons.json`), fetchJson(`${base}/artifacts.json`),
    fetchJson(`${base}/teams.json`), fetchJson(`${base}/manifest.json`), fetchJson('./data/constants.json'),
    fetchJson('./data/weapons-meta.json').catch(() => ({})),
  ]);
  document.getElementById('hud-sub').textContent = `${acctObj.label} · ${manifest.counts?.characters ?? characters.length} chars · ${manifest.counts?.weapons ?? weapons.length} weapons · ${manifest.counts?.artifacts ?? artifacts.length} artifacts`;
  render(main, { account: state.account, accountLabel: acctObj.label, characters, weapons, artifacts, teams, manifest, constants, weaponsMeta }, state);
}

init().catch((e) => { document.getElementById('multi-team-main').innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Error: ${esc(e.message)}</div></div>`; });

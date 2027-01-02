import { elementIcon } from './icons.js';
import { compareSavedVsAuto } from './auto-builder-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const TEAM_DRAFT_PREFIX = 'genshin_roster_teams_draft_v1:';
const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const fmtDelta = (n, suffix = '') => `${n > 0 ? '+' : ''}${n}${suffix}`;
const deltaCls = (n) => (n > 0 ? 'is-ok' : n < 0 ? 'is-warn' : '');
const rarityClass = (r) => (r >= 5 ? 'r5' : r === 4 ? 'r4' : 'r3');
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
    if (raw) { const p = JSON.parse(raw); if (Array.isArray(p)) return p; }
  } catch { /* ignore */ }
  return Array.isArray(repoTeams) ? [...repoTeams] : [];
}
function updateNavLinks(acct) {
  document.querySelectorAll('.hud-inv-tabs a[data-screen-link]').forEach((a) => {
    a.setAttribute('href', `./index.html?account=${encodeURIComponent(acct)}&screen=${encodeURIComponent(a.getAttribute('data-screen-link'))}`);
  });
  document.querySelectorAll('.hud-inv-tabs a[data-auto-hub]').forEach((a) => {
    a.setAttribute('href', `./auto-teams.html?account=${encodeURIComponent(acct)}`);
  });
}

function renderSideColumn(title, badge, slotDetails, setNames, account) {
  return `
    <div class="auto-panel" style="padding:12px;">
      <div class="auto-panel-head"><h3>${esc(title)}</h3><span class="auto-pill is-gold">${esc(badge)}</span></div>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
        ${slotDetails.map((sd) => {
          const ch = sd.character;
          const sets = sd.activeSets.length ? sd.activeSets.map((s) => `${s.pieces}pc ${setNames[s.set_key] || s.set_key}`).join(' + ') : 'Rainbow';
          const erOk = sd.estimatedEr >= sd.targetEr;
          return `
            <div class="cmp-slot-box">
              <div style="display:flex;align-items:center;gap:8px;">
                <a class="auto-lb-av ${rarityClass(ch.rarity)} auto-item-link" href="${esc(charHref(account, ch.key))}">
                  ${ch.icon_url ? `<img src="${esc(ch.icon_url)}" alt="" />` : ''}
                  <span class="auto-mini-el">${elementIcon(ch.element, 'auto-el-icon-xs')}</span>
                </a>
                <div style="flex:1;min-width:0;">
                  <div style="font-weight:800;font-size:13px;">${esc(ch.name)} <span class="auto-const-pill">C${ch.constellation}</span></div>
                  <div style="font-size:11px;color:var(--ink-soft);">Lv.${ch.level} · ${esc(sets)}</div>
                </div>
                <div style="text-align:right;font-size:11px;">
                  <div><strong>${Number(sd.totalCv || 0).toFixed(1)} CV</strong></div>
                  <div class="${erOk ? 'is-ok' : 'is-warn'}" style="font-weight:700;">ER ${sd.estimatedEr}%/${sd.targetEr}%</div>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
                ${sd.weapon ? `<a class="auto-pill auto-item-link" href="${esc(wpnHref(account, sd.weapon.id))}">${esc(sd.weapon.name)} R${sd.weapon.refinement}</a>` : '<span class="auto-pill">No Weapon</span>'}
                ${(sd.artifacts || []).map((a) => `<a class="auto-pill auto-item-link" href="${esc(artHref(account, a.id))}">${esc(a.slot_key)} +${a.level}</a>`).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

function render(main, ctx, state) {
  const allTeams = loadDraftTeams(state.account, ctx.teams);
  if (!allTeams.length) {
    main.innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">No saved teams found on <strong>${esc(ctx.accountLabel)}</strong> yet. Save a team from the Teams screen or Auto Builder first, then compare it here!</div></div>`;
    return;
  }
  if (!state.teamId || !allTeams.some((t) => t.id === state.teamId)) state.teamId = allTeams[0].id;
  const savedTeam = allTeams.find((t) => t.id === state.teamId);
  const cmp = compareSavedVsAuto(ctx, savedTeam, { poolMode: 'all', savedTeamsOverride: allTeams });
  const auto = cmp.autoSame;

  main.innerHTML = `
    <div class="auto-wrap">
      <div class="auto-bar">
        <div class="auto-bar-group">
          <span class="auto-bar-label">Saved Team</span>
          <select id="cmp-team-select" class="hud-select">
            ${allTeams.map((t) => `<option value="${esc(t.id)}" ${t.id === state.teamId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
          </select>
        </div>
        <a class="inv-chip is-gold" href="./auto-teams.html?account=${encodeURIComponent(state.account)}" style="text-decoration:none;">← All 20 Reactions</a>
      </div>

      ${auto ? `
        <div class="auto-kpi-strip">
          <div class="auto-kpi-card auto-tip" title="Total heuristic score of your currently assigned gear vs. the optimizer's best loadout for the same 4 characters."><span>Saved Score → Auto</span><strong>${cmp.saved.total} → ${auto.score.total}</strong></div>
          <div class="auto-kpi-card auto-tip" title="Score improvement gained by applying the Swap Checklist below."><span>Score Delta</span><strong class="${deltaCls(auto.deltaScore)}">${fmtDelta(auto.deltaScore)} pts</strong></div>
          <div class="auto-kpi-card auto-tip" title="Change in combined Crit Value across all 4 characters (20 artifacts)."><span>Total CV Delta</span><strong class="${deltaCls(auto.deltaCv)}">${fmtDelta(auto.deltaCv)} CV</strong></div>
          <div class="auto-kpi-card auto-tip" title="Change in how many teammates meet their target Energy Recharge."><span>ER Met Delta</span><strong class="${deltaCls(auto.deltaErMet)}">${cmp.saved.erMet}/4 → ${auto.erMet}/4</strong></div>
        </div>

        <div class="auto-bottom-grid">
          ${renderSideColumn('Current Saved Loadout', `${cmp.saved.total} pts · ${cmp.saved.totalCv} CV`, cmp.saved.slotDetails, cmp.setNamesByKey, state.account)}
          ${renderSideColumn('Auto-Optimized (Same 4 Chars)', `${auto.score.total} pts · ${auto.totalCv} CV`, auto.slotDetails, cmp.setNamesByKey, state.account)}
        </div>

        <section class="auto-panel">
          <h3>Swap Checklist (${auto.swaps.length} Gear Move${auto.swaps.length === 1 ? '' : 's'})</h3>
          ${auto.swaps.length ? `
            <ul class="swap-checklist">
              ${auto.swaps.map((sw) => `<li><span class="swap-type">${sw.type === 'weapon' ? 'WPN' : 'ART'}</span> <a href="${esc(sw.type === 'weapon' ? wpnHref(state.account, sw.id) : artHref(state.account, sw.id))}"><strong>${esc(sw.itemName)}</strong></a> (${esc(sw.detail)}): <em>${esc(sw.fromName)}</em> → <strong>${esc(sw.toName)}</strong></li>`).join('')}
            </ul>
          ` : '<div class="auto-clean-note">✓ Your saved team is already wearing the optimal pieces!</div>'}
        </section>
      ` : ''}

      ${cmp.autoBestRx ? `
        <section class="auto-panel">
          <div class="auto-panel-head">
            <h3>Best Possible ${esc(cmp.reaction.name)} Team (All Roster)</h3>
            <a class="inv-chip is-gold" href="${esc(cmp.reaction.page)}?account=${encodeURIComponent(state.account)}" style="text-decoration:none;">Open ${esc(cmp.reaction.name)} →</a>
          </div>
          <p class="auto-panel-hint">
            Score: <strong>${cmp.autoBestRx.score.total}</strong> (${fmtDelta(cmp.autoBestRx.deltaScore)} vs your saved team) —
            ${esc(cmp.autoBestRx.slotDetails.map((s) => s.character.name).join(' · '))}
          </p>
        </section>
      ` : ''}
    </div>
  `;

  main.querySelector('#cmp-team-select')?.addEventListener('change', (e) => {
    state.teamId = e.target.value;
    render(main, ctx, state);
  });
}

async function init() {
  const main = document.getElementById('compare-main');
  const params = new URLSearchParams(window.location.search);
  const state = { account: null, teamId: params.get('team') || null };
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
    const u = new URL(window.location.href); u.searchParams.set('account', sw.value); u.searchParams.delete('team'); window.location.href = u.toString();
  });
  updateNavLinks(state.account);

  const base = `./data/${encodeURIComponent(state.account)}`;
  const [characters, weapons, artifacts, teams, manifest, constants, weaponsMeta] = await Promise.all([
    fetchJson(`${base}/characters.json`), fetchJson(`${base}/weapons.json`), fetchJson(`${base}/artifacts.json`),
    fetchJson(`${base}/teams.json`), fetchJson(`${base}/manifest.json`), fetchJson('./data/constants.json'),
    fetchJson('./data/weapons-meta.json').catch(() => ({})),
  ]);
  document.getElementById('hud-sub').textContent = `${acctObj.label} · ${teams.length} saved teams`;
  render(main, { account: state.account, accountLabel: acctObj.label, characters, weapons, artifacts, teams, manifest, constants, weaponsMeta }, state);
}

init().catch((e) => { document.getElementById('compare-main').innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Error: ${esc(e.message)}</div></div>`; });

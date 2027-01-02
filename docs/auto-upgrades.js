import { elementIcon } from './icons.js';
import { analyzeUpgradePriorities } from './auto-builder-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const rarityClass = (r) => (r >= 5 ? 'r5' : r === 4 ? 'r4' : 'r3');
const charHref = (acct, k) => `./index.html?account=${encodeURIComponent(acct)}&screen=characters&char=${encodeURIComponent(k)}`;
const wpnHref = (acct, id) => `./index.html?account=${encodeURIComponent(acct)}&screen=weapons&item=${encodeURIComponent(id)}`;
const artHref = (acct, id) => `./index.html?account=${encodeURIComponent(acct)}&screen=artifacts&item=${encodeURIComponent(id)}`;

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load ${url}`);
  return res.json();
}
function updateNavLinks(acct) {
  document.querySelectorAll('.hud-inv-tabs a[data-screen-link]').forEach((a) => {
    a.setAttribute('href', `./index.html?account=${encodeURIComponent(acct)}&screen=${encodeURIComponent(a.getAttribute('data-screen-link'))}`);
  });
  document.querySelectorAll('.hud-inv-tabs a[data-auto-hub]').forEach((a) => {
    a.setAttribute('href', `./auto-teams.html?account=${encodeURIComponent(acct)}`);
  });
}

function render(main, ctx) {
  const upg = analyzeUpgradePriorities(ctx);
  main.innerHTML = `
    <div class="auto-wrap">
      <div class="auto-kpi-strip">
        <div class="auto-kpi-card auto-tip" title="Built characters (Lv.70+) whose talent book domain is open today (${esc(upg.todayName)})."><span>Farm Today (${esc(upg.todayName)})</span><strong>${upg.farmToday.length} chars</strong></div>
        <div class="auto-kpi-card auto-tip" title="Built characters whose estimated Energy Recharge is below their target ER."><span>ER Deficits</span><strong>${upg.erDeficits.length}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Artifact sets where you own 3 of 4 unique slots — just 1 piece completes the 4pc bonus!"><span>4pc Missing 1 Piece</span><strong>${upg.missingOnePieceSets.length} sets</strong></div>
        <div class="auto-kpi-card auto-tip" title="5★ or Lv.70+ weapons currently unequipped in your inventory."><span>Strong Unused Weapons</span><strong>${upg.unusedWeapons.length}</strong></div>
      </div>

      <div class="auto-bar">
        <span class="auto-bar-hint">Actionable highest-impact upgrades scanned live from <strong>${esc(ctx.accountLabel)}</strong>'s current roster, weapons, and artifacts.</span>
        <a class="inv-chip is-gold" href="./auto-teams.html?account=${encodeURIComponent(ctx.account)}" style="text-decoration:none;">← All 20 Reactions</a>
      </div>

      <div class="auto-bottom-grid">
        <section class="auto-panel">
          <h3>Today's Farmable Talent Domains (${esc(upg.todayName)})</h3>
          ${upg.farmToday.length ? `<div class="upg-list">
            ${upg.farmToday.map((f) => `
              <a class="upg-row auto-item-link" href="${esc(charHref(ctx.account, f.character.key))}&tab=talents">
                <div class="auto-lb-av ${rarityClass(f.character.rarity)}">${f.character.icon_url ? `<img src="${esc(f.character.icon_url)}" alt="" />` : ''}<span class="auto-mini-el">${elementIcon(f.character.element, 'auto-el-icon-xs')}</span></div>
                <div style="flex:1;min-width:0;">
                  <div class="upg-title">${esc(f.character.name)} <span class="auto-pill">T${f.talents.auto || 1}/${f.talents.skill || 1}/${f.talents.burst || 1}</span></div>
                  <div class="upg-sub">${esc(f.bookSeries)} Books · ${esc(f.domainName || '')}</div>
                </div>
              </a>
            `).join('')}
          </div>` : '<div class="auto-clean-note">No built characters need talent books open today.</div>'}
        </section>

        <section class="auto-panel">
          <h3>Strong Unequipped Weapons</h3>
          ${upg.unusedWeapons.length ? `<div class="upg-list">
            ${upg.unusedWeapons.map((w) => `
              <a class="upg-row auto-item-link" href="${esc(wpnHref(ctx.account, w.id))}">
                <div class="auto-lb-wpn-icon ${rarityClass(w.rarity)}" style="width:40px;height:40px;">${w.icon_url ? `<img src="${esc(w.icon_url)}" alt="" />` : ''}</div>
                <div style="flex:1;min-width:0;">
                  <div class="upg-title">${esc(w.name)} <span class="auto-pill is-gold">${w.rarity}★ R${w.refinement}</span></div>
                  <div class="upg-sub">Lv.${w.level} · ${esc(w.weapon_type)}${w.substat_key ? ` · ${esc(w.substat_key)}` : ''}</div>
                </div>
              </a>
            `).join('')}
          </div>` : '<div class="auto-clean-note">All high-level/5★ weapons are currently equipped!</div>'}
        </section>

        <section class="auto-panel">
          <h3>ER Below Target (Equipped Chars Lv.70+)</h3>
          ${upg.erDeficits.length ? `<div class="upg-list">
            ${upg.erDeficits.map((e) => `
              <a class="upg-row auto-item-link" href="${esc(charHref(ctx.account, e.character.key))}">
                <div class="auto-lb-av ${rarityClass(e.character.rarity)}">${e.character.icon_url ? `<img src="${esc(e.character.icon_url)}" alt="" />` : ''}</div>
                <div style="flex:1;min-width:0;">
                  <div class="upg-title">${esc(e.character.name)} <span class="auto-pill is-warn">-${e.deficit}% ER</span></div>
                  <div class="upg-sub">Est. ${e.estimatedEr}% / Target ${e.targetEr}%${e.weapon ? ` · ${esc(e.weapon.name)}` : ''}</div>
                </div>
              </a>
            `).join('')}
          </div>` : '<div class="auto-clean-note">Every equipped built character meets their target ER!</div>'}
        </section>

        <section class="auto-panel">
          <h3>4pc Sets Missing Just 1 Slot</h3>
          ${upg.missingOnePieceSets.length ? `<div class="upg-list">
            ${upg.missingOnePieceSets.map((s) => `
              <div class="upg-row">
                <div style="flex:1;min-width:0;">
                  <div class="upg-title">${esc(s.setName)}</div>
                  <div class="upg-sub">Own: ${esc(s.ownedSlots.join(', '))} · <strong>Missing: ${esc(s.missingSlots.join(' / '))}</strong></div>
                </div>
                <span class="auto-pill is-accent">3 / 4 slots</span>
              </div>
            `).join('')}
          </div>` : '<div class="auto-clean-note">No 3-of-4 incomplete sets detected.</div>'}
        </section>
      </div>

      <section class="auto-panel">
        <h3>Under-Leveled Artifacts on Built Characters (${upg.lowLevelArts.length})</h3>
        ${upg.lowLevelArts.length ? `<div class="auto-hub-grid" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px;">
          ${upg.lowLevelArts.map((it) => `
            <a class="upg-row auto-item-link" href="${esc(artHref(ctx.account, it.artifact.id))}">
              <div class="auto-art-icon ${rarityClass(it.artifact.rarity)}">${it.artifact.icon_url ? `<img src="${esc(it.artifact.icon_url)}" alt="" />` : ''}</div>
              <div style="flex:1;min-width:0;">
                <div class="upg-title">${esc(it.character.name)} · ${esc(it.artifact.slot_key)} <span class="auto-pill is-warn">+${it.artifact.level}/+${it.maxLv}</span></div>
                <div class="upg-sub">${esc(it.artifact.set_name)} · ${esc(it.artifact.main_stat_key)}</div>
              </div>
            </a>
          `).join('')}
        </div>` : '<div class="auto-clean-note">All equipped artifacts on built characters are maxed (or near max)!</div>'}
      </section>
    </div>
  `;
}

async function init() {
  const main = document.getElementById('upgrades-main');
  const params = new URLSearchParams(window.location.search);
  const accountsData = await fetchJson('./data/accounts.json');
  const accounts = accountsData.accounts || [];
  const req = params.get('account');
  const stored = localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY);
  const valid = new Set(accounts.map((a) => a.slug));
  const account = (req && valid.has(req)) ? req : (stored && valid.has(stored)) ? stored : accountsData.default_account;
  localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, account);
  const acctObj = accounts.find((a) => a.slug === account) || { label: account };

  const sw = document.getElementById('account-switcher');
  sw.innerHTML = accounts.map((a) => `<option value="${esc(a.slug)}" ${a.slug === account ? 'selected' : ''}>${esc(a.label)}</option>`).join('');
  sw.addEventListener('change', () => {
    localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, sw.value);
    const u = new URL(window.location.href); u.searchParams.set('account', sw.value); window.location.href = u.toString();
  });
  updateNavLinks(account);

  const base = `./data/${encodeURIComponent(account)}`;
  const [characters, weapons, artifacts, teams, manifest, constants] = await Promise.all([
    fetchJson(`${base}/characters.json`), fetchJson(`${base}/weapons.json`), fetchJson(`${base}/artifacts.json`),
    fetchJson(`${base}/teams.json`), fetchJson(`${base}/manifest.json`), fetchJson('./data/constants.json'),
  ]);
  document.getElementById('hud-sub').textContent = `${acctObj.label} · ${characters.length} chars · ${weapons.length} weapons · ${artifacts.length} artifacts`;
  render(main, { account, accountLabel: acctObj.label, characters, weapons, artifacts, teams, manifest, constants });
}

init().catch((e) => { document.getElementById('upgrades-main').innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Error: ${esc(e.message)}</div></div>`; });

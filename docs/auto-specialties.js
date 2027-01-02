import { elementIcon } from './icons.js';
import { analyzeSpecialtyCooking } from './auto-builder-engine.js';

const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const esc = (v) => String(v ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const stripQuotes = (s) => String(s || '').replace(/^"+|"+$/g, '');
const rarityClass = (r) => (r >= 5 ? 'r5' : r === 4 ? 'r4' : 'r3');
const charHref = (acct, k) => `./index.html?account=${encodeURIComponent(acct)}&screen=characters&char=${encodeURIComponent(k)}`;
const foodHref = (acct, k) => `./index.html?account=${encodeURIComponent(acct)}&screen=recipes&item=${encodeURIComponent(k)}`;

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

function render(main, ctx, state, cached) {
  const data = cached || analyzeSpecialtyCooking(ctx);
  const q = state.search.trim().toLowerCase();
  const rows = data.rows.filter((r) => {
    if (state.filter === 'cookable' && !r.canCookNow) return false;
    if (state.filter === 'unlocked' && !r.recipe.unlocked) return false;
    if (state.filter === 'locked' && r.recipe.unlocked) return false;
    if (state.filter === 'mastered' && !r.recipe.mastered) return false;
    if (q) {
      const hay = `${r.character.name} ${r.specialty.name} ${r.recipe.name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  main.innerHTML = `
    <div class="auto-wrap">
      <div class="auto-kpi-strip">
        <div class="auto-kpi-card auto-tip" title="Owned characters who have a unique Food Specialty dish."><span>Total Specialties</span><strong>${data.counts.total}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Unlocked base recipes where your Bag currently holds enough ingredients to cook at least 1 dish."><span>Can Cook Now</span><strong style="color:#8ef5b4;">${data.counts.canCookNow}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Base recipes already unlocked on this account."><span>Recipe Unlocked</span><strong>${data.counts.unlocked}</strong></div>
        <div class="auto-kpi-card auto-tip" title="Base recipes not yet unlocked on this account."><span>Recipe Locked</span><strong style="color:#ffb3b3;">${data.counts.locked}</strong></div>
      </div>

      <section class="auto-panel" style="padding:12px 14px;">
        <div class="auto-lb-toolbar">
          <div class="auto-bar-group">
            ${[
              ['all', `All (${data.counts.total})`],
              ['cookable', `Can Cook Now (${data.counts.canCookNow})`],
              ['unlocked', `Unlocked (${data.counts.unlocked})`],
              ['mastered', `Mastered (${data.counts.mastered})`],
              ['locked', `Locked (${data.counts.locked})`],
            ].map(([k, lbl]) => `<button type="button" class="inv-chip auto-lb-el-chip ${state.filter === k ? 'is-active' : ''}" data-sf="${k}">${lbl}</button>`).join('')}
          </div>
          <div class="auto-bar-group">
            <input id="spec-search" class="inv-search" type="search" placeholder="Search character or dish…" value="${esc(state.search)}" style="background:#fffdf8;color:var(--ink);border-color:rgba(59,66,85,0.22);min-width:200px;" />
            <a class="inv-chip is-gold" href="./auto-teams.html?account=${encodeURIComponent(ctx.account)}" style="text-decoration:none;">← All 20 Reactions</a>
          </div>
        </div>

        <div class="auto-hub-grid" style="grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:10px;">
          ${rows.map((r) => {
            const rName = stripQuotes(r.recipe.name);
            const spName = stripQuotes(r.specialty.name);
            const badge = r.canCookNow
              ? `<span class="auto-pill is-ok">Can Cook ×${r.maxCookable}</span>`
              : r.recipe.mastered
                ? '<span class="auto-pill is-gold">Mastered</span>'
                : r.recipe.unlocked
                  ? '<span class="auto-pill is-warn">Missing Mats</span>'
                  : '<span class="auto-pill">Locked</span>';
            return `
              <article class="spec-track-card">
                <div class="spec-track-top">
                  <a class="auto-art-icon ${rarityClass(r.recipe.rarity || 1)} auto-item-link" style="width:48px;height:48px;flex-basis:48px;" href="${esc(foodHref(ctx.account, r.recipe.key))}" title="Inspect &quot;${esc(rName)}&quot; in Food Inventory">
                    <img src="${esc(r.specialty.icon_url || r.recipe.icon_url)}" alt="${esc(spName)}" loading="lazy" />
                  </a>
                  <div style="flex:1;min-width:0;">
                    <div class="upg-title">${esc(spName)}</div>
                    <div class="upg-sub">Cook <strong>"${esc(rName)}"</strong> with <a href="${esc(charHref(ctx.account, r.character.key))}" style="color:#8c6218;font-weight:700;text-decoration:none;">${esc(r.character.name)}</a> ${elementIcon(r.character.element, 'auto-el-icon-xs')}</div>
                  </div>
                  ${badge}
                </div>
                <div class="auto-pill-row" style="margin-top:6px;">
                  ${r.ingredients.map((i) => `<span class="auto-pill ${i.ok === true ? 'is-ok' : i.ok === false ? 'is-warn' : ''}">${esc(i.name)} ${i.owned !== null ? `${i.owned}/${i.req}` : `×${i.req}`}</span>`).join('')}
                </div>
                <div class="auto-hub-foot" style="margin-top:8px;">
                  <span>${r.recipe.unlocked ? `Prof ${r.recipe.proficiency || 0}/${r.recipe.max_proficiency || 0}` : 'Unlock recipe first'}</span>
                  <a class="auto-open-link" href="${esc(foodHref(ctx.account, r.recipe.key))}">Inspect Recipe →</a>
                </div>
              </article>
            `;
          }).join('') || '<div class="auto-empty-card">No specialties match your current filter.</div>'}
        </div>
      </section>
    </div>
  `;

  main.querySelectorAll('[data-sf]').forEach((b) => b.addEventListener('click', () => { state.filter = b.dataset.sf; render(main, ctx, state, data); }));
  const s = main.querySelector('#spec-search');
  if (s) s.addEventListener('input', () => {
    state.search = s.value;
    const c = s.selectionStart;
    render(main, ctx, state, data);
    const n = main.querySelector('#spec-search');
    if (n) { n.focus(); try { n.setSelectionRange(c, c); } catch { /* ignore */ } }
  });
}

async function init() {
  const main = document.getElementById('specialties-main');
  const params = new URLSearchParams(window.location.search);
  const state = { filter: 'all', search: '' };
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
  const [characters, recipes, materials, manifest] = await Promise.all([
    fetchJson(`${base}/characters.json`), fetchJson(`${base}/recipes.json`),
    fetchJson(`${base}/materials.json`), fetchJson(`${base}/manifest.json`),
  ]);
  document.getElementById('hud-sub').textContent = `${acctObj.label} · ${recipes.length} recipes · ${manifest.counts?.materials_owned_types ?? 0} bag items`;
  render(main, { account, accountLabel: acctObj.label, characters, recipes, materials, manifest }, state, null);
}

init().catch((e) => { document.getElementById('specialties-main').innerHTML = `<div class="auto-wrap"><div class="auto-empty-card">Error: ${esc(e.message)}</div></div>`; });

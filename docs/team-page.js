import { uiIcon, elementIcon, weaponTypeIcon, artifactSlotIcon } from './icons.js';

const THEME_STORAGE_KEY = 'teyvat_archive_theme_v1';
const ACTIVE_ACCOUNT_STORAGE_KEY = 'teyvat_archive_active_account_v1';
const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];

const DEFAULT_STAT_LABELS = {
  hp: 'Flat HP',
  hp_: 'HP%',
  atk: 'Flat ATK',
  atk_: 'ATK%',
  def: 'Flat DEF',
  def_: 'DEF%',
  eleMas: 'EM',
  enerRech_: 'ER%',
  heal_: 'Healing Bonus',
  critRate_: 'CRIT Rate%',
  critDMG_: 'CRIT DMG%',
  anemo_dmg_: 'Anemo DMG%',
  cryo_dmg_: 'Cryo DMG%',
  dendro_dmg_: 'Dendro DMG%',
  electro_dmg_: 'Electro DMG%',
  geo_dmg_: 'Geo DMG%',
  hydro_dmg_: 'Hydro DMG%',
  physical_dmg_: 'Physical DMG%',
  pyro_dmg_: 'Pyro DMG%',
};

const DEFAULT_ROLE_LABELS = {
  on_field_dps: 'On-Field DPS',
  off_field_dps: 'Off-Field DPS',
  driver: 'Driver',
  buffer: 'Buffer',
  healer: 'Healer',
  shielder: 'Shielder',
  hybrid: 'Hybrid',
  flex: 'Flex',
  battery: 'Battery',
  grouping: 'Grouping',
};

const DEFAULT_WEAPON_ER_MAX = {
  FavoniusSword: 61.3,
  SacrificialSword: 61.3,
  FavoniusWarbow: 61.3,
  SacrificialBow: 30.6,
  SacrificialFragments: 22.1,
  TheCatch: 45.9,
  FavoniusLance: 30.6,
  FavoniusGreatsword: 61.3,
  FavoniusCodex: 45.9,
  EngulfingLightning: 55.1,
  SkywardBlade: 55.1,
  SkywardPride: 36.8,
  SkywardSpine: 36.8,
  ElegyForTheEnd: 55.1,
  FesteringDesire: 45.9,
  FleuveCendreFerryman: 45.9,
  TamayurateiNoOhanashi: 30.6,
};

const DEFAULT_CHAR_ER_ASCENSION_MAX = {
  Bennett: 26.7,
  RaidenShogun: 32.0,
  Venti: 32.0,
  Mona: 32.0,
  YunJin: 26.7,
  Alyosha: 26.7,
};

const DEFAULT_ER_2PC_SETS = [
  'EmblemOfSeveredFate',
  'SilkenMoonsSerenade',
  'TheExile',
  'Scholar',
];

let STAT_LABELS = { ...DEFAULT_STAT_LABELS };
let ROLE_LABELS = { ...DEFAULT_ROLE_LABELS };
let WEAPON_ER_MAX = { ...DEFAULT_WEAPON_ER_MAX };
let CHAR_ER_ASCENSION_MAX = { ...DEFAULT_CHAR_ER_ASCENSION_MAX };
let ER_2PC_SETS = new Set(DEFAULT_ER_2PC_SETS);

function applyConstants(raw) {
  if (!raw || typeof raw !== 'object') return;
  if (Array.isArray(raw.ER_2PC_SETS)) {
    ER_2PC_SETS = new Set(raw.ER_2PC_SETS);
  }
  if (raw.STAT_LABELS && typeof raw.STAT_LABELS === 'object') {
    STAT_LABELS = { ...DEFAULT_STAT_LABELS, ...raw.STAT_LABELS };
  }
  if (raw.ROLE_LABELS && typeof raw.ROLE_LABELS === 'object') {
    ROLE_LABELS = { ...DEFAULT_ROLE_LABELS, ...raw.ROLE_LABELS };
  }
  if (raw.WEAPON_ER_MAX && typeof raw.WEAPON_ER_MAX === 'object') {
    WEAPON_ER_MAX = { ...DEFAULT_WEAPON_ER_MAX, ...raw.WEAPON_ER_MAX };
  }
  if (raw.CHAR_ER_ASCENSION_MAX && typeof raw.CHAR_ER_ASCENSION_MAX === 'object') {
    CHAR_ER_ASCENSION_MAX = { ...DEFAULT_CHAR_ER_ASCENSION_MAX, ...raw.CHAR_ER_ASCENSION_MAX };
  }
}

const TEAM_PAGE_LINKS = {
  team_stellar_swirl_peak: './stellar-swirl.html',
  team_stellar_swirl_shield: './stellar-swirl.html#shield-variant',
  team_varesa_peak: './team-varesa.html',
  team_abyss_12_1: './team-vaporize.html',
  team_abyss_12_2: './team-overload.html',
  team_peak_lunar_bloom: './team-lunar-bloom.html',
  team_peak_stellar_conduct: './team-stellar-conduct.html',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatStatKey(key) {
  return STAT_LABELS[key] || key;
}

function formatStatValue(key, value) {
  const num = Number(value);
  if (key === 'hp' || key === 'atk' || key === 'def' || key === 'eleMas') {
    return `${Math.round(num)}`;
  }
  return `${num.toFixed(1)}%`;
}

function formatRole(role) {
  return ROLE_LABELS[role] || role;
}

function getCvTierClass(cv) {
  if (cv >= 40) return 'pill-gold';
  if (cv >= 30) return 'pill-purple';
  if (cv >= 20) return 'pill-accent';
  return 'pill-muted';
}

function getMaxWeaponLevel(wpn) {
  return (wpn?.rarity || 4) <= 2 ? 70 : 90;
}

function getMaxArtifactLevel(art) {
  const r = art?.rarity || 5;
  if (r >= 5) return 20;
  if (r === 4) return 16;
  if (r === 3) return 12;
  return 4;
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#f1ede4' : '#070b14');
  const icon = document.getElementById('theme-toggle-icon');
  if (icon) icon.innerHTML = next === 'light' ? uiIcon('moon') : uiIcon('sun');
  localStorage.setItem(THEME_STORAGE_KEY, next);
}

function initTheme() {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') {
    applyTheme(saved);
    return;
  }
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  applyTheme(prefersLight ? 'light' : 'dark');
}

function makeAvatar(iconUrl, name, rarity = 0) {
  const initials = escapeHtml(
    String(name || '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
  );
  const rarityClass = rarity >= 4 ? `rarity-bg-${rarity}` : '';
  if (!iconUrl) {
    return `<div class="avatar-wrap ${rarityClass}"><span class="avatar-fallback">${initials}</span></div>`;
  }
  return `
    <div class="avatar-wrap ${rarityClass}">
      <img src="${escapeHtml(iconUrl)}" alt="${escapeHtml(name)}" loading="lazy"
           onerror="this.style.display='none';this.nextElementSibling.style.display='block';" />
      <span class="avatar-fallback" style="display:none">${initials}</span>
    </div>
  `;
}

function estimateSlotEr(slot, ctx) {
  let er = 100.0;
  const ch = ctx.charsByKey.get(slot.char_key);
  if (ch && CHAR_ER_ASCENSION_MAX[ch.key]) {
    er += CHAR_ER_ASCENSION_MAX[ch.key] * (Math.min(ch.ascension || 0, 6) / 6.0);
  }
  const wpn = slot.assigned_weapon_id ? ctx.weaponsById.get(slot.assigned_weapon_id) : null;
  if (wpn && wpn.substat_key === 'enerRech_' && WEAPON_ER_MAX[wpn.key]) {
    const maxLv = wpn.rarity <= 2 ? 70 : 90;
    er += WEAPON_ER_MAX[wpn.key] * Math.min((wpn.level || 0) / maxLv, 1.0);
  }
  const setCounts = new Map();
  for (const aid of slot.assigned_artifact_ids || []) {
    const art = ctx.artifactsById.get(aid);
    if (!art) continue;
    setCounts.set(art.set_key, (setCounts.get(art.set_key) || 0) + 1);
    if (art.main_stat_key === 'enerRech_') {
      er += art.rarity >= 5
        ? 51.8 * (Math.min(art.level || 0, 20) / 20.0)
        : 38.7 * (Math.min(art.level || 0, 16) / 16.0);
    }
    for (const sub of art.substats || []) {
      if (!sub.unactivated && sub.key === 'enerRech_') {
        er += Number(sub.value || 0);
      }
    }
  }
  for (const [setKey, cnt] of setCounts.entries()) {
    if (cnt >= 2 && ER_2PC_SETS.has(setKey)) {
      er += 20.0;
    }
  }
  return Math.round(er * 10) / 10;
}

function summarizeActiveSets(arts) {
  const counts = new Map();
  const names = new Map();
  for (const a of arts) {
    counts.set(a.set_key, (counts.get(a.set_key) || 0) + 1);
    names.set(a.set_key, a.set_name);
  }
  const active = [];
  for (const [key, cnt] of counts.entries()) {
    if (cnt >= 4) active.push(`4pc ${names.get(key)}`);
    else if (cnt >= 2) active.push(`2pc ${names.get(key)}`);
  }
  return active.length ? active.join(' + ') : 'Mixed / Rainbow';
}

function computeTeamStats(team, ctx) {
  let subCv = 0;
  let totalCv = 0;
  let talentSum = 0;
  let talentCount = 0;
  const swaps = [];

  for (const slot of team.slots || []) {
    const ch = ctx.charsByKey.get(slot.char_key);
    const charName = ch?.name || slot.char_key;
    if (ch?.talents) {
      talentSum += (ch.talents.auto || 0) + (ch.talents.skill || 0) + (ch.talents.burst || 0);
      talentCount += 3;
    }
    const wpn = slot.assigned_weapon_id ? ctx.weaponsById.get(slot.assigned_weapon_id) : null;
    if (wpn && wpn.equipped_char_key !== slot.char_key) {
      const maxWpnLv = getMaxWeaponLevel(wpn);
      const wpnLvHtml = wpn.level < maxWpnLv
        ? `<span class="text-danger">Lv.${wpn.level} → Assumed Lv.${maxWpnLv}</span>`
        : `Lv.${wpn.level}`;
      swaps.push({
        kind: 'Weapon',
        itemHtml: `${escapeHtml(wpn.name)} (R${wpn.refinement} ${wpnLvHtml})`,
        fromChar: wpn.equipped_char_key ? (ctx.charsByKey.get(wpn.equipped_char_key)?.name || wpn.equipped_char_key) : 'Bag (Unequipped)',
        toChar: charName,
      });
    }
    for (const aid of slot.assigned_artifact_ids || []) {
      const art = ctx.artifactsById.get(aid);
      if (!art) continue;
      subCv += Number(art.substat_cv || 0);
      totalCv += Number(art.total_cv || 0);
      if (art.equipped_char_key !== slot.char_key) {
        const maxArtLv = getMaxArtifactLevel(art);
        const artLvHtml = art.level < maxArtLv
          ? `<span class="text-danger">+${art.level} → +${maxArtLv}</span>`
          : `+${art.level}`;
        swaps.push({
          kind: `Artifact (${art.slot_key})`,
          itemHtml: `${escapeHtml(art.set_name)} · ${escapeHtml(formatStatKey(art.main_stat_key))} (${artLvHtml}, ${art.substat_cv.toFixed(1)} CV)`,
          fromChar: art.equipped_char_key ? (ctx.charsByKey.get(art.equipped_char_key)?.name || art.equipped_char_key) : 'Bag (Unequipped)',
          toChar: charName,
        });
      }
    }
  }

  return {
    subCv: Math.round(subCv * 10) / 10,
    totalCv: Math.round(totalCv * 10) / 10,
    avgTalent: talentCount ? (talentSum / talentCount).toFixed(1) : '—',
    swaps,
  };
}

function renderSlotCard(slot, ctx) {
  const ch = ctx.charsByKey.get(slot.char_key);
  const wpn = slot.assigned_weapon_id ? ctx.weaponsById.get(slot.assigned_weapon_id) : null;
  const arts = (slot.assigned_artifact_ids || [])
    .map((id) => ctx.artifactsById.get(id))
    .filter(Boolean)
    .sort((a, b) => SLOT_ORDER.indexOf(a.slot_key) - SLOT_ORDER.indexOf(b.slot_key));

  const subCv = arts.reduce((acc, a) => acc + Number(a.substat_cv || 0), 0);
  const totalCv = arts.reduce((acc, a) => acc + Number(a.total_cv || 0), 0);
  const estEr = estimateSlotEr(slot, ctx);
  const erTarget = slot.target_er != null ? Number(slot.target_er) : null;
  const erShortfall = erTarget != null && estEr < erTarget;
  const erPct = erTarget ? Math.min(100, Math.round((estEr / erTarget) * 100)) : 100;
  const wpnReequipped = wpn && wpn.equipped_char_key !== slot.char_key;
  const wpnPrevOwner = wpn?.equipped_char_key
    ? (ctx.charsByKey.get(wpn.equipped_char_key)?.name || wpn.equipped_char_key)
    : 'Bag';

  return `
    <article class="showcase-slot-card el-border-${escapeHtml(ch?.element || 'Adaptive')}">
      <div class="slot-head">
        ${makeAvatar(ch?.icon_url, ch?.name || slot.char_key, ch?.rarity || 0)}
        <div class="card-title-block">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="font-size:1.03rem;">${escapeHtml(ch?.name || slot.char_key)}</strong>
            <span class="pill pill-gold">C${ch?.constellation ?? 0}</span>
            <span class="pill pill-muted">Lv.${ch?.level ?? 90}</span>
          </div>
          <div class="card-subtitle">
            <span class="pill el-${escapeHtml(ch?.element || 'Adaptive')}">${elementIcon(ch?.element || 'Adaptive')}${escapeHtml(ch?.element || '?')}</span>
            <span class="pill pill-accent">${escapeHtml(formatRole(slot.role))}</span>
            ${ch?.talents ? `<span class="pill pill-muted">Talents ${ch.talents.auto}/${ch.talents.skill}/${ch.talents.burst}</span>` : ''}
          </div>
        </div>
      </div>

      <div class="pill-row">
        <span class="pill ${getCvTierClass(subCv / 5)}">Sub CV ${subCv.toFixed(1)} · Total CV ${totalCv.toFixed(1)}</span>
        <span class="pill pill-muted">Set: ${escapeHtml(summarizeActiveSets(arts))}</span>
      </div>

      <div>
        <div class="pill-row" style="margin-bottom:5px;">
          <span class="pill pill-muted">Est. ER ${estEr.toFixed(1)}%</span>
          ${erTarget != null ? `<span class="pill ${erShortfall ? 'pill-warn' : 'pill-success'}">Target ${erTarget}%</span>` : ''}
        </div>
        ${erTarget != null ? `<div class="progress-track"><div class="progress-fill ${erShortfall ? 'is-warn' : ''}" style="width:${erPct}%"></div></div>` : ''}
      </div>

      ${
        wpn
          ? `<div class="showcase-weapon-box">
              ${wpn.icon_url ? `<img class="rarity-bg-${wpn.rarity}" src="${escapeHtml(wpn.icon_url)}" alt="${escapeHtml(wpn.name)}" loading="lazy" />` : ''}
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${escapeHtml(wpn.name)}</strong>
                  <span class="pill pill-gold">${wpn.rarity}★ R${wpn.refinement}</span>
                  ${(() => {
                    const maxWpnLv = getMaxWeaponLevel(wpn);
                    const isLow = wpn.level < maxWpnLv;
                    return `<span class="pill ${isLow ? 'pill-danger' : 'pill-muted'}">${isLow ? `Lv.${wpn.level} → Assumed Lv.${maxWpnLv}` : `Lv.${wpn.level}`}</span>`;
                  })()}
                </div>
                <div class="notes-text">
                  ${weaponTypeIcon(wpn.weapon_type)} ${escapeHtml(wpn.weapon_type)} · Substat: ${escapeHtml(formatStatKey(wpn.substat_key || '—'))}
                  ${wpnReequipped ? ` · <span class="pill pill-warn" style="margin-left:4px;">Re-equipped from ${escapeHtml(wpnPrevOwner)}</span>` : ''}
                </div>
              </div>
            </div>`
          : ''
      }

      <div class="showcase-art-list">
        ${arts
          .map((a) => {
            const moved = a.equipped_char_key !== slot.char_key;
            const prevOwner = a.equipped_char_key
              ? (ctx.charsByKey.get(a.equipped_char_key)?.name || a.equipped_char_key)
              : 'Bag';
            return `
              <div class="showcase-art-item">
                <div class="showcase-art-head">
                  ${a.icon_url ? `<img class="rarity-bg-${a.rarity}" src="${escapeHtml(a.icon_url)}" alt="${escapeHtml(a.set_name)}" loading="lazy" />` : ''}
                  <div style="min-width:0;flex:1;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                      ${(() => {
                        const maxArtLv = getMaxArtifactLevel(a);
                        const lvHtml = a.level < maxArtLv
                          ? `<span class="text-danger">(+${a.level} → +${maxArtLv})</span>`
                          : `(+${a.level})`;
                        return `<strong style="font-size:0.81rem;">${artifactSlotIcon(a.slot_key)} ${escapeHtml(a.set_name)} ${lvHtml}</strong>`;
                      })()}
                      <span class="pill ${getCvTierClass(a.substat_cv)}">CV ${a.substat_cv.toFixed(1)}</span>
                    </div>
                    <div class="notes-text">
                      Main: <strong>${escapeHtml(formatStatKey(a.main_stat_key))}</strong>
                      ${moved ? ` · <span class="pill pill-warn">Moved from ${escapeHtml(prevOwner)}</span>` : ''}
                    </div>
                  </div>
                </div>
                <div class="showcase-art-subs">
                  ${(a.substats || [])
                    .filter((s) => !s.unactivated)
                    .map((s) => {
                      const isCrit = s.key === 'critRate_' || s.key === 'critDMG_';
                      return `<span class="sub-chip ${isCrit ? 'is-crit' : ''}">${escapeHtml(formatStatKey(s.key))} +${escapeHtml(formatStatValue(s.key, s.value))}</span>`;
                    })
                    .join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      ${slot.slot_notes ? `<p class="notes-text">${escapeHtml(slot.slot_notes)}</p>` : ''}
    </article>
  `;
}

function buildUrlWithAccount(rawHref, slug) {
  if (!rawHref) return rawHref;
  try {
    const u = new URL(rawHref, location.href);
    if (slug) {
      u.searchParams.set('account', slug);
    } else {
      u.searchParams.delete('account');
    }
    const pathname = rawHref.split(/[?#]/)[0];
    return `${pathname}${u.search}${u.hash}`;
  } catch {
    return rawHref;
  }
}

function syncAccountUrl(slug) {
  const url = new URL(location.href);
  if (slug) {
    url.searchParams.set('account', slug);
  } else {
    url.searchParams.delete('account');
  }
  history.replaceState(null, '', `${url.pathname}${url.search}${location.hash}`);
}

function resolveInitialAccountSlug(registry) {
  const accounts = Array.isArray(registry?.accounts) ? registry.accounts : [];
  const validSlugs = new Set(accounts.map((a) => a.slug));
  const paramSlug = new URLSearchParams(location.search).get('account')?.trim() || '';
  if (paramSlug && (!validSlugs.size || validSlugs.has(paramSlug))) {
    return paramSlug;
  }
  const storedSlug = localStorage.getItem(ACTIVE_ACCOUNT_STORAGE_KEY)?.trim() || '';
  if (storedSlug && (!validSlugs.size || validSlugs.has(storedSlug))) {
    return storedSlug;
  }
  if (registry?.default_account && (!validSlugs.size || validSlugs.has(registry.default_account))) {
    return registry.default_account;
  }
  return accounts[0]?.slug || 'main';
}

function populateAccountSwitcher(registry, activeSlug) {
  const switcher = document.getElementById('account-switcher');
  const accounts = Array.isArray(registry?.accounts) ? registry.accounts : [];
  if (switcher) {
    if (!accounts.length) {
      switcher.innerHTML = `<option value="${escapeHtml(activeSlug)}">${escapeHtml(activeSlug)}</option>`;
      switcher.disabled = true;
    } else {
      switcher.disabled = false;
      switcher.innerHTML = accounts
        .map((acc) => {
          const serverPart = acc.server ? ` (${acc.server})` : '';
          const emptyPart = acc.has_scan === false ? ' [Empty]' : '';
          return `<option value="${escapeHtml(acc.slug)}">${escapeHtml(`${acc.label}${serverPart}${emptyPart}`)}</option>`;
        })
        .join('');
      switcher.value = activeSlug;
    }
  }
  document.querySelectorAll('.tab-nav a.tab-btn').forEach((link) => {
    const baseHref = link.dataset.baseHref || link.getAttribute('href') || '';
    if (!link.dataset.baseHref) link.dataset.baseHref = baseHref;
    if (baseHref) {
      link.setAttribute('href', buildUrlWithAccount(baseHref, activeSlug));
    }
  });
}

function renderEmptyAccountOnboarding(mainEl, ctx) {
  const label = ctx.accountMeta?.label || ctx.accountSlug;
  const serverNote = ctx.accountMeta?.server ? ` (${ctx.accountMeta.server})` : '';
  const archiveHref = buildUrlWithAccount('./index.html', ctx.accountSlug);
  mainEl.innerHTML = `
    <div class="onboarding-banner" role="status">
      <h2 class="onboarding-banner-title">No Scan Data or Saved Teams Yet for ${escapeHtml(label)}${escapeHtml(serverNote)}</h2>
      <p>This account profile has no scanned characters or saved team compositions yet. Switch accounts in the header or scan this account to populate showcase builds:</p>
      <pre>python scripts/genshin_scanner.py scan --account ${escapeHtml(ctx.accountSlug)} --sync-db</pre>
      <div class="pill-row" style="margin-top:4px;">
        <a class="btn btn-sm btn-secondary" href="${escapeHtml(archiveHref)}">Open Archive View</a>
      </div>
    </div>
  `;
}

function renderSingleTeamPage(mainEl, ctx) {
  if (ctx.characters.length === 0 || ctx.teams.length === 0) {
    renderEmptyAccountOnboarding(mainEl, ctx);
    return;
  }
  const teamId = mainEl.dataset.teamId;
  const variantId = mainEl.dataset.variantId || null;
  const team = ctx.teamsById.get(teamId);
  if (!team) {
    const hubHref = buildUrlWithAccount('./recommended-teams.html', ctx.accountSlug);
    const builderHref = buildUrlWithAccount('./index.html#teams', ctx.accountSlug);
    mainEl.innerHTML = `
      <div class="onboarding-banner" role="status">
        <h2 class="onboarding-banner-title">Team <code>${escapeHtml(teamId)}</code> Not Configured on ${escapeHtml(ctx.accountMeta?.label || ctx.accountSlug)}</h2>
        <p>This showcase team ID is not present in <code>data/accounts/${escapeHtml(ctx.accountSlug)}/overrides/teams.source.json</code>. You can build custom teams in the Team Builder or browse available teams for this account.</p>
        <div class="pill-row" style="margin-top:4px;">
          <a class="btn btn-sm btn-secondary" href="${escapeHtml(hubHref)}">All Best Teams</a>
          <a class="btn btn-sm btn-primary" href="${escapeHtml(builderHref)}">Open in Team Builder</a>
        </div>
      </div>
    `;
    return;
  }

  let pageMeta = {};
  const metaEl = document.getElementById('team-page-meta');
  if (metaEl) {
    try {
      pageMeta = JSON.parse(metaEl.textContent || '{}');
    } catch {
      pageMeta = {};
    }
  }

  const stats = computeTeamStats(team, ctx);
  const warnings = team.warnings || [];
  const variantTeam = variantId ? ctx.teamsById.get(variantId) : null;

  let html = `
    <section class="showcase-hero">
      <div class="showcase-hero-top">
        <div>
          <div class="pill-row" style="margin-bottom:8px;">
            <span class="pill pill-gold">${uiIcon('sparkle')} ${escapeHtml(team.archetype)}</span>
            <span class="pill pill-accent">${escapeHtml(team.mode.toUpperCase())}</span>
            ${(team.resonances || []).map((r) => `<span class="pill pill-success">${escapeHtml(r)}</span>`).join('')}
            <span class="pill ${warnings.length ? 'pill-warn' : 'pill-success'}">
              ${warnings.length ? `${warnings.length} Advisory Note(s)` : '✓ 0 Integrity Errors · 0 ER/Set Warnings'}
            </span>
          </div>
          <h2>${escapeHtml(pageMeta.headline || team.name)}</h2>
          <p class="showcase-subtitle">${escapeHtml(pageMeta.subtitle || team.notes)}</p>
        </div>
        <div class="pill-row">
          <a class="btn btn-sm btn-secondary" href="${escapeHtml(buildUrlWithAccount('./recommended-teams.html', ctx.accountSlug))}">All Best Teams</a>
          <a class="btn btn-sm btn-primary" href="${escapeHtml(buildUrlWithAccount('./index.html#teams', ctx.accountSlug))}">Open in Team Builder</a>
        </div>
      </div>

      <div class="kpi-strip" style="margin-bottom:0;">
        <div class="kpi-card"><span class="kpi-label">Team Substat CV</span><strong class="kpi-value">${stats.subCv.toFixed(1)}</strong></div>
        <div class="kpi-card"><span class="kpi-label">Team Total CV</span><strong class="kpi-value">${stats.totalCv.toFixed(1)}</strong></div>
        <div class="kpi-card"><span class="kpi-label">Avg Talent Level</span><strong class="kpi-value">${stats.avgTalent}</strong></div>
        <div class="kpi-card"><span class="kpi-label">Gear Re-Equips</span><strong class="kpi-value">${stats.swaps.length}</strong></div>
      </div>
    </section>
  `;

  if (Array.isArray(pageMeta.synergies) && pageMeta.synergies.length) {
    html += `
      <section class="showcase-panel">
        <h3>${uiIcon('teams')} Why This Composition Maximizes Output</h3>
        <div class="synergy-grid">
          ${pageMeta.synergies
            .map(
              (item) => `
                <div class="synergy-item">
                  <strong>${escapeHtml(item.title)}</strong>
                  <p>${escapeHtml(item.detail)}</p>
                </div>
              `
            )
            .join('')}
        </div>
      </section>
    `;
  }

  html += `
    <section class="showcase-slots-grid">
      ${(team.slots || []).map((slot) => renderSlotCard(slot, ctx)).join('')}
    </section>
  `;

  if ((team.rotation || []).length) {
    html += `
      <section class="showcase-panel">
        <h3>${uiIcon('arrowRight')} Optimal Rotation</h3>
        <div class="rotation-steps" style="margin-top:0;">
          ${team.rotation.map((step, i) => `<span class="pill pill-accent">${i + 1}. ${escapeHtml(step)}</span>`).join('')}
        </div>
        ${team.notes ? `<p class="notes-text">${escapeHtml(team.notes)}</p>` : ''}
      </section>
    `;
  }

  html += `
    <section class="showcase-panel">
      <h3>${uiIcon('sync')} In-Game Re-Equip Checklist (vs. Current GOOD v3 Export)</h3>
      ${
        stats.swaps.length
          ? `<div class="swap-table-wrap">
              <table class="swap-table">
                <thead>
                  <tr><th>Type</th><th>Item</th><th>Currently Equipped On</th><th>Equip Onto</th></tr>
                </thead>
                <tbody>
                  ${stats.swaps
                    .map(
                      (s) => `
                        <tr>
                          <td><span class="pill pill-muted">${escapeHtml(s.kind)}</span></td>
                          <td><strong>${s.itemHtml}</strong></td>
                          <td>${escapeHtml(s.fromChar)}</td>
                          <td><span class="pill pill-gold">${escapeHtml(s.toChar)}</span></td>
                        </tr>
                      `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
          : `<p class="notes-text">All weapons and artifacts in this team are already equipped on their target characters.</p>`
      }
    </section>
  `;

  if (variantTeam) {
    const vStats = computeTeamStats(variantTeam, ctx);
    html += `
      <section id="shield-variant" class="showcase-panel">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h3>${uiIcon('star')} Comfort Variant: ${escapeHtml(variantTeam.name)}</h3>
            <p class="notes-text">${escapeHtml(variantTeam.notes)}</p>
          </div>
          <span class="pill pill-muted">Team Sub CV ${vStats.subCv.toFixed(1)} · Total CV ${vStats.totalCv.toFixed(1)}</span>
        </div>
        <div class="showcase-slots-grid" style="margin-bottom:0;">
          ${(variantTeam.slots || []).map((slot) => renderSlotCard(slot, ctx)).join('')}
        </div>
      </section>
    `;
  }

  mainEl.innerHTML = html;
}

function renderRecommendedHub(mainEl, ctx) {
  if (ctx.characters.length === 0 || ctx.teams.length === 0) {
    renderEmptyAccountOnboarding(mainEl, ctx);
    return;
  }
  const order = [
    'team_stellar_swirl_peak',
    'team_varesa_peak',
    'team_abyss_12_1',
    'team_abyss_12_2',
    'team_peak_lunar_bloom',
    'team_peak_stellar_conduct',
    'team_stellar_swirl_shield',
  ];
  const ordered = order.map((id) => ctx.teamsById.get(id)).filter(Boolean);
  const orderedIds = new Set(ordered.map((t) => t.id));
  const teams = [...ordered, ...ctx.teams.filter((t) => !orderedIds.has(t.id))];
  const totalWarnings = teams.reduce((acc, t) => acc + (t.warnings?.length || 0), 0);

  const html = `
    <section class="showcase-hero">
      <div class="showcase-hero-top">
        <div>
          <div class="pill-row" style="margin-bottom:8px;">
            <span class="pill pill-gold">${uiIcon('sparkle')} Account-Wide Roster &amp; Gear Optimization</span>
            <span class="pill pill-success">✓ ${teams.length} Validated Teams · ${totalWarnings} Warnings</span>
          </div>
          <h2>Recommended Most Powerful Teams</h2>
          <p class="showcase-subtitle">
            Every team below is compiled strictly from your ${ctx.characters.length} owned characters, ${ctx.weapons.length} weapons,
            and ${ctx.artifacts.length} artifacts—with optimal weapon and artifact re-equips validated against JSON Schema and ER targets.
          </p>
        </div>
        <div class="pill-row">
          <a class="btn btn-sm btn-primary" href="${escapeHtml(buildUrlWithAccount('./stellar-swirl.html', ctx.accountSlug))}">Featured: Stellar Swirl</a>
          <a class="btn btn-sm btn-secondary" href="${escapeHtml(buildUrlWithAccount('./index.html#teams', ctx.accountSlug))}">Edit in Team Builder</a>
        </div>
      </div>
    </section>

    <section class="hub-grid">
      ${teams
        .map((team) => {
          const stats = computeTeamStats(team, ctx);
          const href = buildUrlWithAccount(TEAM_PAGE_LINKS[team.id] || './index.html#teams', ctx.accountSlug);
          const isFeatured = team.id === 'team_stellar_swirl_peak';
          return `
            <article class="hub-card ${isFeatured ? 'is-featured' : ''}">
              <div style="display:grid;gap:10px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
                  <div class="pill-row">
                    <span class="pill ${isFeatured ? 'pill-gold' : 'pill-accent'}">${escapeHtml(team.archetype)}</span>
                    <span class="pill pill-muted">${escapeHtml(team.mode.toUpperCase())}</span>
                    ${team.abyss_pair_id ? `<span class="pill pill-purple">Abyss Pair: ${escapeHtml(team.abyss_pair_id)}</span>` : ''}
                  </div>
                  <span class="pill ${getCvTierClass(stats.subCv / 20)}">CV ${stats.subCv.toFixed(1)} / ${stats.totalCv.toFixed(1)}</span>
                </div>

                <div>
                  <h3 style="margin:0;font-family:var(--font-display);font-size:1.12rem;">${escapeHtml(team.name)}</h3>
                  <p class="notes-text" style="margin-top:4px;">${escapeHtml(team.notes)}</p>
                </div>

                <div class="pill-row">
                  ${(team.resonances || []).map((r) => `<span class="pill pill-success">${escapeHtml(r)}</span>`).join('')}
                </div>

                <div class="hub-roster-strip">
                  ${(team.slots || [])
                    .map((slot) => {
                      const ch = ctx.charsByKey.get(slot.char_key);
                      const wpn = slot.assigned_weapon_id ? ctx.weaponsById.get(slot.assigned_weapon_id) : null;
                      return `
                        <div class="hub-member-mini">
                          ${ch?.icon_url ? `<img class="rarity-bg-${ch.rarity}" src="${escapeHtml(ch.icon_url)}" alt="${escapeHtml(ch.name)}" loading="lazy" />` : ''}
                          <strong>${escapeHtml(ch?.name || slot.char_key)}</strong>
                          <span class="notes-text">C${ch?.constellation ?? 0} · ${escapeHtml(formatRole(slot.role))}</span>
                          <span class="notes-text" style="font-size:0.68rem;">${escapeHtml(wpn?.name || '—')}</span>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>

              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:6px;border-top:1px solid var(--border);">
                <span class="notes-text">${stats.swaps.length} re-equip(s) from current scan</span>
                <a class="btn btn-sm ${isFeatured ? 'btn-primary' : 'btn-secondary'}" href="${escapeHtml(href)}">View Full Build Page →</a>
              </div>
            </article>
          `;
        })
        .join('')}
    </section>
  `;

  mainEl.innerHTML = html;
}

async function loadTeamPageAccount(slug, registry, mainEl, summaryEl) {
  const accounts = Array.isArray(registry?.accounts) ? registry.accounts : [];
  const accountMeta = accounts.find((a) => a.slug === slug) || null;
  const baseDir = registry ? `./data/${encodeURIComponent(slug)}` : './data';

  try {
    const [characters, weapons, artifacts, teams, manifest] = await Promise.all([
      fetch(`${baseDir}/characters.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`characters.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/weapons.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`weapons.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/artifacts.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`artifacts.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/teams.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`teams.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch(`${baseDir}/manifest.json`, { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`manifest.json HTTP ${r.status}`);
        return r.json();
      }),
    ]);

    const ctx = {
      accountSlug: slug,
      accountMeta,
      characters,
      weapons,
      artifacts,
      teams,
      manifest,
      charsByKey: new Map(characters.map((c) => [c.key, c])),
      weaponsById: new Map(weapons.map((w) => [w.id, w])),
      artifactsById: new Map(artifacts.map((a) => [a.id, a])),
      teamsById: new Map(teams.map((t) => [t.id, t])),
    };

    if (summaryEl && manifest?.counts) {
      const c = manifest.counts;
      const acctPrefix = accountMeta
        ? `${accountMeta.label}${accountMeta.server ? ` (${accountMeta.server})` : ''}${accountMeta.uid_public && accountMeta.uid ? ` · UID ${accountMeta.uid}` : ''} · `
        : '';
      const builtPart = manifest.built_at ? ` · Built ${new Date(manifest.built_at).toLocaleString()}` : '';
      summaryEl.textContent = `${acctPrefix}${c.characters} Characters · ${c.weapons} Weapons · ${c.artifacts} Artifacts · ${c.teams} Teams${builtPart}`;
    }

    if (mainEl.dataset.pageMode === 'hub') {
      renderRecommendedHub(mainEl, ctx);
    } else {
      renderSingleTeamPage(mainEl, ctx);
    }
  } catch (err) {
    mainEl.innerHTML = `<div class="error-banner" role="alert">Failed to load compiled data for '${escapeHtml(slug)}': ${escapeHtml(err.message)}</div>`;
  }
}

async function boot() {
  initTheme();
  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme;
    applyTheme(current === 'light' ? 'dark' : 'light');
  });

  const mainEl = document.getElementById('team-showcase-main');
  const summaryEl = document.getElementById('manifest-summary');
  if (!mainEl) return;

  const [constants, registry] = await Promise.all([
    fetch('./data/constants.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch('./data/accounts.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  if (constants) applyConstants(constants);

  let activeSlug = resolveInitialAccountSlug(registry);
  localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, activeSlug);
  if (registry) syncAccountUrl(activeSlug);
  populateAccountSwitcher(registry, activeSlug);

  document.getElementById('account-switcher')?.addEventListener('change', async (e) => {
    const nextSlug = e.target.value;
    if (!nextSlug || nextSlug === activeSlug) return;
    activeSlug = nextSlug;
    localStorage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, nextSlug);
    syncAccountUrl(nextSlug);
    populateAccountSwitcher(registry, nextSlug);
    await loadTeamPageAccount(nextSlug, registry, mainEl, summaryEl);
  });

  await loadTeamPageAccount(activeSlug, registry, mainEl, summaryEl);
}

boot();

/* In-Game Archive Tools — Artifact RV%, Recipe Mastery Planner, Team Builder & Pity Logger */
(() => {
  'use strict';

  const TEAM_DRAFT_PREFIX = 'genshin_roster_teams_draft_v1:';
  const PITY_DRAFT_PREFIX = 'genshin_pity_draft_v1:';
  const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];
  const THEATER_ELEMENTS = ['Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo', 'Dendro'];
  const ROLE_OPTIONS = ['on_field_dps', 'off_field_dps', 'driver', 'buffer', 'healer', 'shielder', 'hybrid', 'battery', 'grouping', 'flex'];
  const MAX_5STAR_ROLL = {
    critRate_: 3.89,
    critDMG_: 7.77,
    atk_: 5.83,
    hp_: 5.83,
    def_: 7.29,
    enerRech_: 6.48,
    eleMas: 23.31,
  };
  const SCALING_TO_SUB = { ATK: 'atk_', HP: 'hp_', DEF: 'def_', EM: 'eleMas', ER: 'enerRech_' };
  const PITY_HARD_5 = { character: 90, weapon: 80, chronicled: 90, standard: 90 };
  const PITY_SOFT_5 = { character: 74, weapon: 63, chronicled: 74, standard: 74 };
  const DEFAULT_NON_STACKING = new Set([
    'NoblesseOblige', 'DeepwoodMemories', 'TenacityOfTheMillelith',
    'ScrollOfTheHeroOfCinderCity', 'Instructor',
  ]);
  const DEFAULT_ER_2PC = new Set([
    'EmblemOfSeveredFate', 'EmpyreanSojourn', 'SilkenMoonsSerenade', 'TheExile', 'Scholar',
  ]);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const deepClone = (x) => JSON.parse(JSON.stringify(x));
  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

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

  /* ==================== 1. ARTIFACT RV% ==================== */
  function getCharRvUsefulStats(ch) {
    const useful = new Set(['critRate_', 'critDMG_']);
    if (!ch) return useful;
    for (const sc of (ch.team_meta?.scaling_stats || [])) {
      if (SCALING_TO_SUB[sc]) useful.add(SCALING_TO_SUB[sc]);
    }
    if ((ch.team_meta?.default_er_target || 100) >= 120) useful.add('enerRech_');
    return useful;
  }

  function computeArtifactRv(art, ch) {
    if (!art || !ch) return 0;
    const useful = getCharRvUsefulStats(ch);
    let rolls = 0;
    for (const sub of (art.substats || [])) {
      if (sub.unactivated || !useful.has(sub.key)) continue;
      const maxRoll = MAX_5STAR_ROLL[sub.key];
      if (maxRoll) rolls += Number(sub.value) / maxRoll;
    }
    return Math.round(rolls * 100);
  }

  /* ==================== 2. RECIPE MASTERY PLANNER ==================== */
  function computeMasteryIngredientTotals(data) {
    const unmastered = (data.recipes || []).filter((r) => r.unlocked && !r.mastered);
    const totals = new Map();
    for (const r of unmastered) {
      const remaining = Math.max(0, Number(r.max_proficiency || 0) - Number(r.proficiency || 0));
      if (remaining <= 0) continue;
      for (const ing of (r.ingredients || [])) {
        const key = ing.key || ing.name;
        const need = Number(ing.count || 0) * remaining;
        if (!need) continue;
        const cur = totals.get(key) || { key, name: ing.name || key, needed: 0 };
        cur.needed += need;
        totals.set(key, cur);
      }
    }
    return {
      dishCount: unmastered.length,
      items: [...totals.values()].sort((a, b) => b.needed - a.needed || a.name.localeCompare(b.name)),
    };
  }

  function renderRecipesPlanner(el, data, opts) {
    if (!el) return;
    if (!opts.open) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const plan = computeMasteryIngredientTotals(data);
    if (!plan.dishCount) {
      el.innerHTML = '<div class="ig-tool-head"><strong>Mastery Ingredient Planner</strong><span class="ig-tool-pill is-ok">All unlocked recipes mastered!</span></div>';
      return;
    }
    const hasBag = Boolean(data.manifest?.materials_scanned);
    const items = opts.expanded ? plan.items : plan.items.slice(0, 12);
    el.innerHTML = `
      <div class="ig-tool-head">
        <div>
          <strong>Mastery Ingredient Planner</strong>
          <span class="ig-tool-sub">${plan.dishCount} unmastered dishes · ${plan.items.length} ingredients${hasBag ? ' · vs Bag stock' : ''}</span>
        </div>
        <div class="ig-tool-actions">
          <button class="inv-chip" id="ig-copy-shopping" type="button">Copy List</button>
          <button class="inv-chip" id="ig-toggle-shopping" type="button">${opts.expanded ? 'Top 12' : `All (${plan.items.length})`}</button>
        </div>
      </div>
      <div class="ig-planner-grid">
        ${items.map((it) => {
          const mat = data.materialsByKey.get(it.key) || data.materialsByName.get(String(it.name).toLowerCase());
          const bag = hasBag ? Number(mat?.count || 0) : null;
          const ok = bag !== null && bag >= it.needed;
          return `<div class="ig-planner-item"><span>${esc(it.name)}</span><span class="ig-tool-pill ${bag === null ? '' : (ok ? 'is-ok' : 'is-warn')}">${bag === null ? `×${it.needed}` : `${bag.toLocaleString()}/${it.needed.toLocaleString()}`}</span></div>`;
        }).join('')}
      </div>
    `;
    const copyBtn = el.querySelector('#ig-copy-shopping');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        const text = plan.items.map((it) => `${it.name} x${it.needed}`).join('\n');
        try {
          await navigator.clipboard.writeText(text);
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy List'; }, 1400);
        } catch {
          copyBtn.textContent = 'Blocked';
        }
      });
    }
    const togBtn = el.querySelector('#ig-toggle-shopping');
    if (togBtn) togBtn.addEventListener('click', () => opts.onToggleExpanded());
  }

  /* ==================== 3. TEAM BUILDER & THEATER CHECKER ==================== */
  function loadDraftTeams(slug, repoTeams) {
    try {
      const raw = localStorage.getItem(TEAM_DRAFT_PREFIX + slug);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return { teams: parsed, isDraft: true };
      }
    } catch { /* ignore */ }
    return { teams: deepClone(repoTeams || []), isDraft: false };
  }

  function saveDraftTeams(slug, teams) {
    localStorage.setItem(TEAM_DRAFT_PREFIX + slug, JSON.stringify(teams));
  }

  function clearDraftTeams(slug) {
    localStorage.removeItem(TEAM_DRAFT_PREFIX + slug);
  }

  function computeTeamResonances(slots, data) {
    if ((slots || []).length < 4) return [];
    const counts = {};
    for (const s of slots) {
      const ch = data.charactersByKey.get(s.char_key);
      if (ch && ch.element) counts[ch.element] = (counts[ch.element] || 0) + 1;
    }
    const res = [];
    for (const [el, cnt] of Object.entries(counts)) {
      if (cnt >= 2 && el !== 'Adaptive') res.push(`${el} Resonance`);
    }
    return res.length ? res : ['Protective Canopy'];
  }

  function analyzeTeam(team, allTeams, data, constants, getArtifactMainVal, getWeaponExactStats) {
    const slots = team.slots || [];
    const nonStacking = new Set((constants && constants.NON_STACKING_4PC_SETS) || DEFAULT_NON_STACKING);
    const er2pc = new Set((constants && constants.ER_2PC_SETS) || DEFAULT_ER_2PC);
    const errors = [];
    const warnings = [];
    const seenC = new Set();
    const seenW = new Set();
    const seenA = new Set();
    const support4pc = {};
    const onField = [];

    for (const s of slots) {
      if (!s.char_key || !data.charactersByKey.has(s.char_key)) errors.push(`Slot ${s.slot_index}: unknown char '${s.char_key}'`);
      else if (seenC.has(s.char_key)) errors.push(`Duplicate character: ${s.char_key}`);
      seenC.add(s.char_key);

      if (s.role === 'on_field_dps') onField.push(s.char_key);
      if (s.assigned_weapon_id) {
        if (seenW.has(s.assigned_weapon_id)) errors.push(`Duplicate weapon assigned`);
        seenW.add(s.assigned_weapon_id);
      }

      const sets = {};
      let er = 100;
      const wpn = s.assigned_weapon_id ? data.weaponsById.get(s.assigned_weapon_id) : null;
      const ws = wpn ? getWeaponExactStats(wpn) : null;
      if (ws && ws.subKey === 'enerRech_') er += ws.subNum;
      for (const aid of (s.assigned_artifact_ids || [])) {
        if (seenA.has(aid)) errors.push(`Duplicate artifact assigned`);
        seenA.add(aid);
        const a = data.artifactsById.get(aid);
        if (!a) continue;
        sets[a.set_key] = (sets[a.set_key] || 0) + 1;
        if (a.main_stat_key === 'enerRech_') er += getArtifactMainVal(a);
        for (const sub of (a.substats || [])) {
          if (!sub.unactivated && sub.key === 'enerRech_') er += Number(sub.value || 0);
        }
      }
      for (const [sk, cnt] of Object.entries(sets)) {
        if (cnt >= 2 && er2pc.has(sk)) er += 20;
        if (cnt >= 4 && nonStacking.has(sk)) {
          support4pc[sk] = support4pc[sk] || [];
          support4pc[sk].push(s.char_key);
        }
      }
      if (s.target_er && (wpn || (s.assigned_artifact_ids || []).length) && er < Number(s.target_er)) {
        warnings.push(`Slot ${s.slot_index} (${s.char_key}): ER ${er.toFixed(1)}% < target ${s.target_er}%`);
      }
    }

    for (const [sk, users] of Object.entries(support4pc)) {
      if (users.length > 1) warnings.push(`Duplicate non-stacking 4pc ${sk}: ${users.join(', ')}`);
    }
    if (onField.length > 1) warnings.push(`Multiple on-field DPS: ${onField.join(', ')}`);

    if (team.abyss_pair_id) {
      for (const other of (allTeams || [])) {
        if (other.id === team.id || other.abyss_pair_id !== team.abyss_pair_id) continue;
        const sharedC = slots.map((s) => s.char_key).filter((k) => (other.slots || []).some((os) => os.char_key === k));
        if (sharedC.length) warnings.push(`Abyss conflict w/ "${other.name}": ${sharedC.join(', ')}`);
      }
    }
    return { resonances: computeTeamResonances(slots, data), errors, warnings };
  }

  function exportTeamsJson(slug, teams) {
    const clean = (teams || []).map((t) => ({
      id: t.id,
      name: t.name,
      mode: t.mode || 'boss',
      abyss_pair_id: t.abyss_pair_id || null,
      archetype: t.archetype || 'Custom',
      slots: (t.slots || []).map((s, idx) => {
        const out = {
          slot_index: idx + 1,
          char_key: s.char_key,
          role: s.role || 'flex',
          target_er: s.target_er ?? null,
          assigned_weapon_id: s.assigned_weapon_id || null,
          artifact_set_goal: s.artifact_set_goal || [],
          assigned_artifact_ids: s.assigned_artifact_ids || [],
        };
        if (s.slot_notes) out.slot_notes = s.slot_notes;
        return out;
      }),
      rotation: t.rotation || [],
      notes: t.notes || '',
    }));
    downloadJson(`teams.source.${slug}.json`, clean);
  }

  function renderTheaterChecker(el, data, opts) {
    if (!el) return;
    if (!opts.open) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const sel = new Set(opts.elements);
    const eligible = data.characters
      .filter((c) => c.level >= 70 && (sel.has(c.element) || c.element === 'Adaptive'))
      .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
    const built = eligible.filter((c) => c.build_status === 'built').length;
    const status = eligible.length >= 22 ? ['Visionary Ready', 'is-ok'] : (eligible.length >= 16 ? ['Hard Ready', 'is-ok'] : [`Need ${16 - eligible.length} more`, 'is-warn']);
    el.innerHTML = `
      <div class="ig-tool-head">
        <div>
          <strong>Imaginarium Theater Readiness</strong>
          <span class="ig-tool-sub">${eligible.length} Lv.70+ eligible (${built} built) · Hard 16+ · Visionary 22+</span>
        </div>
        <div class="ig-tool-actions">
          ${THEATER_ELEMENTS.map((e) => `<button class="inv-chip${sel.has(e) ? ' is-active' : ''}" data-th-el="${e}" type="button">${e}</button>`).join('')}
          <span class="ig-tool-pill ${status[1]}">${status[0]}</span>
        </div>
      </div>
      <div class="ig-pill-wrap">
        ${eligible.map((c) => `<span class="ig-tool-pill${c.build_status === 'built' ? ' is-ok' : ''}">${esc(c.name)} Lv.${c.level}</span>`).join('')}
      </div>
    `;
    el.querySelectorAll('[data-th-el]').forEach((b) => b.addEventListener('click', () => opts.onToggleElement(b.dataset.thEl)));
  }

  function openTeamEditorModal(modalEl, bodyEl, team, data, callbacks) {
    if (!modalEl || !bodyEl || !team) return;
    const charOpts = [...data.characters].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
    const wpnOpts = [...data.weapons].sort((a, b) => b.rarity - a.rarity || b.level - a.level);
    const setNames = [...new Map(data.artifacts.map((a) => [a.set_key, a.set_name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));

    const renderBody = () => {
      bodyEl.innerHTML = `
        <div class="ig-form-grid">
          <label><span>Team Name</span><input id="te-name" class="ig-input" type="text" value="${esc(team.name || '')}" /></label>
          <label><span>Mode</span><select id="te-mode" class="ig-input">${['boss', 'abyss', 'stygian'].map((m) => `<option value="${m}"${team.mode === m ? ' selected' : ''}>${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>
          <label><span>Archetype</span><input id="te-arch" class="ig-input" type="text" value="${esc(team.archetype || '')}" /></label>
          <label><span>Conflict Group</span><input id="te-pair" class="ig-input" type="text" placeholder="e.g. abyss_floor_12" value="${esc(team.abyss_pair_id || '')}" /></label>
        </div>
        <div class="ig-slots-editor">
          ${(team.slots || []).map((s, idx) => `
            <div class="ig-slot-edit-card">
              <div class="ig-slot-edit-head">
                <strong>Slot ${idx + 1}</strong>
                <div>
                  <button class="inv-chip" data-sync="${idx}" type="button">Sync Gear</button>
                  ${team.slots.length > 1 ? `<button class="inv-chip is-danger" data-rm="${idx}" type="button">Remove</button>` : ''}
                </div>
              </div>
              <div class="ig-form-grid">
                <label><span>Character</span><select class="ig-input" data-sc="${idx}">${charOpts.map((c) => `<option value="${esc(c.key)}"${s.char_key === c.key ? ' selected' : ''}>${esc(c.name)} (Lv.${c.level})</option>`).join('')}</select></label>
                <label><span>Role</span><select class="ig-input" data-sr="${idx}">${ROLE_OPTIONS.map((r) => `<option value="${r}"${s.role === r ? ' selected' : ''}>${r.replace(/_/g, ' ')}</option>`).join('')}</select></label>
                <label><span>Target ER%</span><input class="ig-input" data-ser="${idx}" type="number" min="100" max="350" value="${s.target_er ?? ''}" /></label>
                <label><span>Weapon</span><select class="ig-input" data-sw="${idx}"><option value="">None</option>${wpnOpts.map((w) => `<option value="${esc(w.id)}"${s.assigned_weapon_id === w.id ? ' selected' : ''}>${esc(w.name)} Lv.${w.level} R${w.refinement}</option>`).join('')}</select></label>
                <label><span>Set Goal</span><select class="ig-input" data-sg="${idx}"><option value="">Flexible</option>${setNames.map(([k, n]) => `<option value="${esc(k)}"${(s.artifact_set_goal || [])[0] === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
                <label><span>Slot Note</span><input class="ig-input" data-sn="${idx}" type="text" value="${esc(s.slot_notes || '')}" /></label>
              </div>
            </div>
          `).join('')}
        </div>
        <div class="ig-form-grid" style="margin-top:10px">
          <label><span>Rotation (one step per line)</span><textarea id="te-rot" class="ig-input" rows="3">${esc((team.rotation || []).join('\n'))}</textarea></label>
          <label><span>Notes</span><textarea id="te-notes" class="ig-input" rows="3">${esc(team.notes || '')}</textarea></label>
        </div>
        <div class="ig-modal-footer">
          ${team.slots.length < 4 ? '<button id="te-add-slot" class="hud-pill-btn" type="button">+ Add Slot</button>' : '<span></span>'}
          <button id="te-save" class="bottom-cta" type="button" style="height:34px;padding:0 18px">Done</button>
        </div>
      `;

      const commit = () => callbacks.onChange();
      bodyEl.querySelector('#te-name').addEventListener('input', (e) => { team.name = e.target.value || 'Untitled Team'; commit(); });
      bodyEl.querySelector('#te-mode').addEventListener('change', (e) => { team.mode = e.target.value; commit(); });
      bodyEl.querySelector('#te-arch').addEventListener('input', (e) => { team.archetype = e.target.value || 'Custom'; commit(); });
      bodyEl.querySelector('#te-pair').addEventListener('input', (e) => { team.abyss_pair_id = e.target.value.trim() || null; commit(); });
      bodyEl.querySelector('#te-rot').addEventListener('input', (e) => { team.rotation = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); commit(); });
      bodyEl.querySelector('#te-notes').addEventListener('input', (e) => { team.notes = e.target.value; commit(); });

      bodyEl.querySelectorAll('[data-sc]').forEach((el) => el.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.sc);
        const ck = e.target.value;
        const ch = data.charactersByKey.get(ck);
        team.slots[idx].char_key = ck;
        if (ch) {
          team.slots[idx].assigned_weapon_id = ch.equipped_weapon_id || null;
          team.slots[idx].assigned_artifact_ids = data.artifacts.filter((a) => a.equipped_char_key === ck).map((a) => a.id);
        }
        commit();
        renderBody();
      }));
      bodyEl.querySelectorAll('[data-sr]').forEach((el) => el.addEventListener('change', (e) => { team.slots[Number(e.target.dataset.sr)].role = e.target.value; commit(); }));
      bodyEl.querySelectorAll('[data-ser]').forEach((el) => el.addEventListener('input', (e) => { const v = e.target.value.trim(); team.slots[Number(e.target.dataset.ser)].target_er = v === '' ? null : Number(v); commit(); }));
      bodyEl.querySelectorAll('[data-sw]').forEach((el) => el.addEventListener('change', (e) => { team.slots[Number(e.target.dataset.sw)].assigned_weapon_id = e.target.value || null; commit(); }));
      bodyEl.querySelectorAll('[data-sg]').forEach((el) => el.addEventListener('change', (e) => { team.slots[Number(e.target.dataset.sg)].artifact_set_goal = e.target.value ? [e.target.value] : []; commit(); }));
      bodyEl.querySelectorAll('[data-sn]').forEach((el) => el.addEventListener('input', (e) => { team.slots[Number(e.target.dataset.sn)].slot_notes = e.target.value; commit(); }));
      bodyEl.querySelectorAll('[data-sync]').forEach((el) => el.addEventListener('click', () => {
        const s = team.slots[Number(el.dataset.sync)];
        const ch = data.charactersByKey.get(s.char_key);
        if (ch) {
          s.assigned_weapon_id = ch.equipped_weapon_id || null;
          s.assigned_artifact_ids = data.artifacts.filter((a) => a.equipped_char_key === ch.key).map((a) => a.id);
          commit();
          renderBody();
        }
      }));
      bodyEl.querySelectorAll('[data-rm]').forEach((el) => el.addEventListener('click', () => {
        team.slots.splice(Number(el.dataset.rm), 1);
        team.slots.forEach((s, i) => { s.slot_index = i + 1; });
        commit();
        renderBody();
      }));
      const addSlot = bodyEl.querySelector('#te-add-slot');
      if (addSlot) addSlot.addEventListener('click', () => {
        const used = new Set(team.slots.map((s) => s.char_key));
        const next = charOpts.find((c) => !used.has(c.key)) || charOpts[0];
        if (!next) return;
        team.slots.push({
          slot_index: team.slots.length + 1,
          char_key: next.key,
          role: 'flex',
          target_er: next.team_meta?.default_er_target || 140,
          assigned_weapon_id: next.equipped_weapon_id || null,
          artifact_set_goal: [],
          assigned_artifact_ids: data.artifacts.filter((a) => a.equipped_char_key === next.key).map((a) => a.id),
          slot_notes: '',
        });
        commit();
        renderBody();
      });
      bodyEl.querySelector('#te-save').addEventListener('click', () => { modalEl.hidden = true; callbacks.onClose(); });
    };

    renderBody();
    modalEl.hidden = false;
  }

  /* ==================== 4. PITY LOGGER & PLANNER ==================== */
  function normalizePityState(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const b = src.banners || {};
    const r = src.resources || {};
    return {
      banners: {
        character: {
          pity_5: clampNum(b.character?.pity_5, 0, 89),
          pity_4: clampNum(b.character?.pity_4, 0, 9),
          guaranteed_featured_5: Boolean(b.character?.guaranteed_featured_5),
          guaranteed_featured_4: Boolean(b.character?.guaranteed_featured_4),
          radiance_counter: clampNum(b.character?.radiance_counter, 0, 3),
        },
        weapon: {
          pity_5: clampNum(b.weapon?.pity_5, 0, 79),
          pity_4: clampNum(b.weapon?.pity_4, 0, 9),
          guaranteed_featured_5: Boolean(b.weapon?.guaranteed_featured_5),
          guaranteed_featured_4: Boolean(b.weapon?.guaranteed_featured_4),
          fate_points: clampNum(b.weapon?.fate_points, 0, 1),
          fate_target_key: b.weapon?.fate_target_key || null,
        },
        chronicled: {
          pity_5: clampNum(b.chronicled?.pity_5, 0, 89),
          pity_4: clampNum(b.chronicled?.pity_4, 0, 9),
          fate_points: clampNum(b.chronicled?.fate_points, 0, 1),
          fate_target_key: b.chronicled?.fate_target_key || null,
        },
        standard: {
          pity_5: clampNum(b.standard?.pity_5, 0, 89),
          pity_4: clampNum(b.standard?.pity_4, 0, 9),
        },
      },
      resources: {
        primogems: Math.max(0, Math.floor(Number(r.primogems) || 0)),
        intertwined_fate: Math.max(0, Math.floor(Number(r.intertwined_fate) || 0)),
        acquaint_fate: Math.max(0, Math.floor(Number(r.acquaint_fate) || 0)),
        starglitter: Math.max(0, Math.floor(Number(r.starglitter) || 0)),
      },
      history: Array.isArray(src.history) ? deepClone(src.history) : [],
    };
  }

  function loadDraftPity(slug, repoPity) {
    try {
      const raw = localStorage.getItem(PITY_DRAFT_PREFIX + slug);
      if (raw) return { pity: normalizePityState(JSON.parse(raw)), isDraft: true };
    } catch { /* ignore */ }
    return { pity: normalizePityState(repoPity), isDraft: false };
  }

  function saveDraftPity(slug, pity) {
    localStorage.setItem(PITY_DRAFT_PREFIX + slug, JSON.stringify(normalizePityState(pity)));
  }

  function clearDraftPity(slug) {
    localStorage.removeItem(PITY_DRAFT_PREFIX + slug);
  }

  function singlePullFiveRate(bannerKey, currentPity) {
    const nextPull = currentPity + 1;
    if (bannerKey === 'weapon') {
      if (nextPull >= 80) return 1.0;
      if (nextPull < 63) return 0.007;
      return Math.min(1.0, 0.007 + (nextPull - 62) * 0.07);
    }
    if (nextPull >= 90) return 1.0;
    if (nextPull < 74) return 0.006;
    return Math.min(1.0, 0.006 + (nextPull - 73) * 0.06);
  }

  function computeAnyFiveChance(bannerKey, currentPity, pulls) {
    if (pulls <= 0) return 0;
    const hard = PITY_HARD_5[bannerKey] || 90;
    let surv = 1.0;
    for (let i = 0; i < pulls; i += 1) {
      surv *= 1 - singlePullFiveRate(bannerKey, Math.min(hard - 1, currentPity + i));
      if (surv <= 1e-9) return 1.0;
    }
    return Math.max(0, Math.min(1, 1 - surv));
  }

  function computeTargetFiveChance(bannerKey, bState, pulls) {
    if (pulls <= 0) return 0;
    if (bannerKey === 'standard') return computeAnyFiveChance('standard', bState.pity_5, pulls);
    let dp = new Map();
    if (bannerKey === 'character') dp.set(`${bState.pity_5}|${bState.guaranteed_featured_5 ? 1 : 0}|${bState.radiance_counter || 0}`, 1.0);
    else if (bannerKey === 'weapon') dp.set(`${bState.pity_5}|${bState.guaranteed_featured_5 ? 1 : 0}|${bState.fate_points || 0}`, 1.0);
    else dp.set(`${bState.pity_5}|0|${bState.fate_points || 0}`, 1.0);
    let win = 0;
    const add = (m, k, v) => { if (v > 1e-12) m.set(k, (m.get(k) || 0) + v); };
    for (let s = 0; s < pulls; s += 1) {
      const next = new Map();
      for (const [key, prob] of dp.entries()) {
        const [pS, gS, eS] = key.split('|');
        const pity = Number(pS), guar = gS === '1', extra = Number(eS);
        const p5 = singlePullFiveRate(bannerKey, pity);
        if (p5 < 1) add(next, `${pity + 1}|${guar ? 1 : 0}|${extra}`, prob * (1 - p5));
        if (bannerKey === 'character') {
          if (guar || extra >= 3) win += prob * p5;
          else {
            const pW = extra === 2 ? 0.75 : extra === 1 ? 0.55 : 0.5;
            win += prob * p5 * pW;
            add(next, `0|1|${Math.min(3, extra + 1)}`, prob * p5 * (1 - pW));
          }
        } else if (bannerKey === 'weapon') {
          if (extra >= 1) win += prob * p5;
          else {
            const pW = guar ? 0.5 : 0.375;
            win += prob * p5 * pW;
            add(next, `0|${guar ? 0 : 1}|1`, prob * p5 * (1 - pW));
          }
        } else {
          if (extra >= 1) win += prob * p5;
          else {
            win += prob * p5 * 0.5;
            add(next, '0|0|1', prob * p5 * 0.5);
          }
        }
      }
      dp = next;
    }
    return Math.max(0, Math.min(1, win));
  }

  function computePitySummary(pity) {
    const r = pity.resources || {};
    const h = pity.history || [];
    const fives = h.filter((x) => Number(x.rarity) === 5);
    const charFives = fives.filter((x) => x.banner === 'character');
    const wins = charFives.filter((x) => x.outcome === 'won_50_50' || x.outcome === 'capturing_radiance').length;
    const losses = charFives.filter((x) => x.outcome === 'lost_50_50').length;
    const totalIntertwined = Number(r.intertwined_fate || 0) + Math.floor(Number(r.primogems || 0) / 160);
    const totalSg = Math.floor(Number(r.starglitter || 0) / 5);
    return {
      total_logged: h.length,
      five_star_count: fives.length,
      avg_5_pity: fives.length ? fives.reduce((a, x) => a + Number(x.pity || 0), 0) / fives.length : null,
      fifty_fifty_wins: wins,
      fifty_fifty_losses: losses,
      fifty_fifty_win_rate: (wins + losses) ? (wins / (wins + losses)) * 100 : null,
      total_intertwined_pulls: totalIntertwined,
      total_starglitter_pulls: totalSg,
    };
  }

  function enrichPityForRender(pity) {
    const out = normalizePityState(pity);
    for (const key of ['character', 'weapon', 'chronicled', 'standard']) {
      const b = out.banners[key];
      b.hard_pity_5 = PITY_HARD_5[key];
      b.soft_pity_5 = PITY_SOFT_5[key];
      b.next_5_rate = singlePullFiveRate(key, b.pity_5);
      if (key === 'character') b.next_5_status = b.guaranteed_featured_5 ? 'Guaranteed Featured' : (b.radiance_counter >= 3 ? 'Capturing Radiance' : '50/50');
      else if (key === 'weapon') b.next_5_status = b.fate_points >= 1 ? 'Guaranteed Path' : (b.guaranteed_featured_5 ? 'Featured 50/50' : '75/25');
      else if (key === 'chronicled') b.next_5_status = b.fate_points >= 1 ? 'Guaranteed Path' : '50/50';
      else b.next_5_status = 'Standard Pool';
    }
    out.summary = computePitySummary(out);
    return out;
  }

  function renderPityPlanner(el, pity, opts) {
    if (!el) return;
    if (!opts.open) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const sum = computePitySummary(pity);
    const defaultPulls = opts.banner === 'standard'
      ? Number(pity.resources.acquaint_fate || 0)
      : sum.total_intertwined_pulls + sum.total_starglitter_pulls;
    const pulls = opts.customPulls !== null ? Math.max(0, opts.customPulls) : defaultPulls;
    const bState = pity.banners[opts.banner];
    const anyPct = (computeAnyFiveChance(opts.banner, bState.pity_5, pulls) * 100).toFixed(1);
    const targetPct = (computeTargetFiveChance(opts.banner, bState, pulls) * 100).toFixed(1);
    el.innerHTML = `
      <div class="ig-tool-head">
        <div>
          <strong>Wish Probability Planner</strong>
          <span class="ig-tool-sub">Exact DP with soft pity, 50/50, guarantee, Capturing Radiance &amp; Fate Points</span>
        </div>
        <div class="ig-tool-actions">
          ${[['character', 'Character'], ['weapon', 'Weapon'], ['chronicled', 'Chronicled'], ['standard', 'Standard']].map(([k, l]) => `<button class="inv-chip${opts.banner === k ? ' is-active' : ''}" data-pp-b="${k}" type="button">${l}</button>`).join('')}
          <label class="ig-inline-num">Pulls <input id="ig-pp-pulls" class="ig-input" type="number" min="0" max="500" value="${pulls}" /></label>
        </div>
      </div>
      <div class="ig-planner-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="ig-planner-item"><span>Any 5★ in ${pulls} pulls</span><span class="ig-tool-pill is-ok">${anyPct}%</span></div>
        <div class="ig-planner-item"><span>Featured / Target 5★</span><span class="ig-tool-pill is-ok">${targetPct}%</span></div>
        <div class="ig-planner-item"><span>Current Pity</span><span class="ig-tool-pill">${bState.pity_5} / ${PITY_HARD_5[opts.banner]}</span></div>
      </div>
    `;
    el.querySelectorAll('[data-pp-b]').forEach((b) => b.addEventListener('click', () => opts.onBannerChange(b.dataset.ppB)));
    el.querySelector('#ig-pp-pulls').addEventListener('input', (e) => opts.onPullsChange(Number(e.target.value)));
  }

  function openPityLoggerModal(modalEl, bodyEl, pity, data, callbacks) {
    if (!modalEl || !bodyEl) return;
    bodyEl.innerHTML = `
      <div class="ig-form-grid">
        <label><span>Banner</span><select id="pl-banner" class="ig-input"><option value="character">Character Event</option><option value="weapon">Weapon Event</option><option value="chronicled">Chronicled Wish</option><option value="standard">Standard Wish</option></select></label>
        <label><span>Rarity</span><select id="pl-rarity" class="ig-input"><option value="5">5★</option><option value="4">4★</option></select></label>
        <label><span>Item Name</span><input id="pl-name" class="ig-input" type="text" placeholder="e.g. Mavuika" /></label>
        <label><span>Type</span><select id="pl-type" class="ig-input"><option value="character">Character</option><option value="weapon">Weapon</option></select></label>
        <label><span>Pity Count</span><input id="pl-pity" class="ig-input" type="number" min="1" max="90" value="${Math.max(1, (pity.banners.character.pity_5 || 0) + 1)}" /></label>
        <label><span>Outcome</span><select id="pl-outcome" class="ig-input"><option value="won_50_50">Won 50/50</option><option value="lost_50_50">Lost 50/50</option><option value="guaranteed">Guaranteed</option><option value="capturing_radiance">Capturing Radiance</option><option value="fate_path">Fate Point Target</option><option value="featured">Featured</option><option value="off_banner">Off-Banner</option><option value="standard">Standard</option></select></label>
        <label><span>Date</span><input id="pl-date" class="ig-input" type="date" value="${new Date().toISOString().slice(0, 10)}" /></label>
        <label><span>Notes</span><input id="pl-notes" class="ig-input" type="text" placeholder="Optional" /></label>
      </div>
      <div class="ig-modal-footer">
        <span></span>
        <button id="pl-save" class="bottom-cta" type="button" style="height:34px;padding:0 18px">Add Pull</button>
      </div>
    `;
    const bannerSel = bodyEl.querySelector('#pl-banner');
    const pityInp = bodyEl.querySelector('#pl-pity');
    const rarSel = bodyEl.querySelector('#pl-rarity');
    const syncDefaultPity = () => {
      const b = pity.banners[bannerSel.value];
      pityInp.value = String(Number(rarSel.value) === 5 ? (b.pity_5 || 0) + 1 : (b.pity_4 || 0) + 1);
    };
    bannerSel.addEventListener('change', syncDefaultPity);
    rarSel.addEventListener('change', syncDefaultPity);
    bodyEl.querySelector('#pl-save').addEventListener('click', () => {
      const name = bodyEl.querySelector('#pl-name').value.trim();
      if (!name) { bodyEl.querySelector('#pl-name').focus(); return; }
      const banner = bannerSel.value;
      const rarity = Number(rarSel.value);
      const outcome = bodyEl.querySelector('#pl-outcome').value;
      const pCount = clampNum(pityInp.value, 1, 90);
      const itemType = bodyEl.querySelector('#pl-type').value;
      const itemKey = name.replace(/[^A-Za-z0-9]/g, '');
      pity.history.unshift({
        id: `pull_${Date.now()}`,
        banner,
        item_key: itemKey,
        item_name: name,
        item_type: itemType,
        rarity,
        pity: pCount,
        outcome,
        date: bodyEl.querySelector('#pl-date').value || null,
        notes: bodyEl.querySelector('#pl-notes').value.trim(),
      });
      const bState = pity.banners[banner];
      if (rarity === 5) {
        bState.pity_5 = 0;
        if (banner === 'character') {
          if (outcome === 'lost_50_50') { bState.guaranteed_featured_5 = true; bState.radiance_counter = Math.min(3, (bState.radiance_counter || 0) + 1); }
          else if (outcome === 'capturing_radiance') { bState.guaranteed_featured_5 = false; bState.radiance_counter = 0; }
          else { bState.guaranteed_featured_5 = false; }
        } else if (banner === 'weapon' || banner === 'chronicled') {
          if (outcome === 'fate_path' || outcome === 'guaranteed') bState.fate_points = 0;
          else if (outcome === 'lost_50_50' || outcome === 'off_banner') bState.fate_points = 1;
        }
      } else {
        bState.pity_4 = 0;
        if (banner === 'character') bState.guaranteed_featured_4 = outcome === 'off_banner';
      }
      modalEl.hidden = true;
      callbacks.onSaved();
    });
    modalEl.hidden = false;
  }

  function exportPityJson(slug, pity) {
    const clean = normalizePityState(pity);
    clean.history = clean.history.map((h) => {
      const out = { id: h.id, banner: h.banner, item_key: h.item_key, item_name: h.item_name, item_type: h.item_type, rarity: h.rarity, pity: h.pity, outcome: h.outcome, date: h.date || null };
      if (h.notes) out.notes = h.notes;
      return out;
    });
    downloadJson(`pity.source.${slug}.json`, clean);
  }

  window.IngameTools = {
    SLOT_ORDER,
    computeArtifactRv,
    renderRecipesPlanner,
    loadDraftTeams,
    saveDraftTeams,
    clearDraftTeams,
    analyzeTeam,
    exportTeamsJson,
    renderTheaterChecker,
    openTeamEditorModal,
    normalizePityState,
    loadDraftPity,
    saveDraftPity,
    clearDraftPity,
    enrichPityForRender,
    renderPityPlanner,
    openPityLoggerModal,
    exportPityJson,
  };
})();

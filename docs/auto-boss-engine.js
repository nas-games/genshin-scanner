/**
 * Boss Counter Optimizer Engine — Pure ES Module
 *
 * Reuses `auto-builder-engine.js` to pick the #1 best counter team for every
 * Weekly Boss, World Boss, and Local Legend, factoring in elemental immunities,
 * high resistances, shield/ward breakers, bow/healer/shielder/Geo-Claymore needs,
 * permanent free aura, and weekly talent drop priority.
 */

import {
  REACTIONS,
  buildSwapChecklist,
  optimizeAllReactions,
  optimizeReactionTeam,
  resolveCharMeta,
} from './auto-builder-engine.js';

function getRoleFlags(slotDetails) {
  let hasHealer = false;
  let hasShielder = false;
  let hasBow = false;
  let hasGeoOrClaymore = false;
  const elements = new Set();
  const dpsElements = new Set();

  for (const sd of (slotDetails || [])) {
    const ch = sd.character;
    const meta = sd.meta || resolveCharMeta(ch);
    elements.add(ch.element);
    if (meta.primary_role === 'on_field_dps' || meta.primary_role === 'off_field_dps' || meta.primary_role === 'hybrid' || meta.primary_role === 'driver') {
      dpsElements.add(ch.element);
    }
    if (meta.primary_role === 'healer' || (meta.roles || []).includes('healer')) hasHealer = true;
    if (meta.primary_role === 'shielder' || (meta.roles || []).includes('shielder')) hasShielder = true;
    if (ch.weapon_type === 'Bow') hasBow = true;
    if (ch.element === 'Geo' || ch.weapon_type === 'Claymore') hasGeoOrClaymore = true;
  }

  return { hasHealer, hasShielder, hasBow, hasGeoOrClaymore, elements, dpsElements };
}

/**
 * Evaluate how well a candidate reaction team counters a specific boss.
 * Returns `{ adjustedScore, reasons[], immuneSupports[] }` so the UI can explain WHY it won.
 */
export function scoreTeamAgainstBoss(res, boss, options = {}) {
  if (!res || !res.feasible || !boss) return { adjustedScore: -Infinity, reasons: [], immuneSupports: [] };

  let delta = 0;
  const reasons = [];
  const immuneSupports = [];
  const flags = getRoleFlags(res.slotDetails);

  // Merge dynamic weekly infusions (e.g., Azhdaha's 2 infused elements)
  const extraHighRes = Array.isArray(options.infusedElements) ? options.infusedElements : [];
  const allHighRes = [...new Set([...(boss.high_res || []), ...extraHighRes])];

  // Preferred / anti reactions
  if ((boss.preferred_reactions || []).includes(res.reaction.id)) {
    delta += 95;
    reasons.push(`Strong reaction matchup (${res.reaction.name})`);
  }
  if ((boss.anti_reactions || []).includes(res.reaction.id)) {
    delta -= 180;
  }

  // Elemental immunities (huge penalty if a carry/sub-DPS matches an immune element!)
  for (const imm of (boss.immunities || [])) {
    const isFreeAura = boss.free_aura === imm;
    const isReqBreaker = (boss.break_elements || []).includes(imm);
    const immuneChars = res.slotDetails.filter((sd) => sd.character.element === imm);
    for (const sd of immuneChars) {
      const role = sd.meta?.primary_role;
      const isPureSupport = role === 'healer' || role === 'shielder' || role === 'buffer';
      if (isPureSupport) {
        const purpose = role === 'healer' ? 'healing' : role === 'shielder' ? 'shielding' : (isReqBreaker ? 'breaking shield' : 'buffing');
        immuneSupports.push({
          key: sd.character.key,
          name: sd.character.name,
          element: imm,
          role,
          note: `${sd.character.name} kept for ${purpose} only — deals 0 ${imm} DMG.`,
        });
      }
      if (isReqBreaker && isPureSupport) {
        continue;
      }
      if (isFreeAura && isPureSupport) continue;
      if (role === 'on_field_dps' || role === 'driver') {
        delta -= 320;
      } else if (role === 'off_field_dps' || role === 'hybrid') {
        delta -= 190;
      } else if (!isPureSupport) {
        delta -= 110;
      }
    }
    if (immuneChars.length === 0) {
      reasons.push(`Avoids ${imm} immunity`);
    }
  }

  // High elemental resistances (includes dynamic Azhdaha infusions)
  for (const hr of allHighRes) {
    const matchCount = res.slotDetails.filter((sd) => {
      const r = sd.meta?.primary_role;
      return sd.character.element === hr && (r === 'on_field_dps' || r === 'off_field_dps' || r === 'hybrid' || r === 'driver');
    }).length;
    if (matchCount > 0) delta -= matchCount * 85;
  }
  if (extraHighRes.length) {
    const dodged = extraHighRes.filter((el) => !res.slotDetails.some((sd) => sd.character.element === el && ['on_field_dps', 'off_field_dps', 'hybrid', 'driver'].includes(sd.meta?.primary_role)));
    if (dodged.length) reasons.push(`Avoids infused ${dodged.join(' & ')} RES`);
  }

  // Shield / ward break elements
  if (boss.break_elements && boss.break_elements.length) {
    const hits = boss.break_elements.filter((el) => flags.elements.has(el));
    if (hits.length > 0) {
      delta += Math.min(2, hits.length) * 48;
      reasons.push(`Breaks shield/ward with ${hits.join(' / ')}`);
    } else {
      delta -= 90;
    }
  }

  // Bow weak-spot / anti-air requirement
  if (boss.needs_bow) {
    if (flags.hasBow) {
      delta += 45;
      reasons.push('Includes Bow for weak spots / aerial phases');
    } else {
      delta -= 38;
    }
  }

  // Dedicated healer check (Corrosion, Bond of Life, Moonfly cocoon, etc.)
  if (boss.needs_healer) {
    if (flags.hasHealer) {
      delta += 52;
      reasons.push('Dedicated healer covers chip/status mechanics');
    } else {
      delta -= 75;
    }
  }

  // Shielder check
  if (boss.needs_shielder) {
    if (flags.hasShielder) {
      delta += 36;
      reasons.push('Shielder protects against stagger / heavy hits');
    } else {
      delta -= 20;
    }
  }

  // Geo / Claymore armor/pillar breaking
  if (boss.needs_geo_or_claymore) {
    if (flags.hasGeoOrClaymore) {
      delta += 44;
      reasons.push('Includes Geo/Claymore to break armor/pillars');
    } else {
      delta -= 45;
    }
  }

  // Free permanent aura bonus (e.g., Hydro Tulpa / Oceanid)
  if (boss.free_aura && !flags.elements.has(boss.free_aura)) {
    delta += 40;
    reasons.push(`Exploits boss's permanent ${boss.free_aura} aura`);
  }

  return {
    adjustedScore: Math.round(res.score.total + delta),
    delta: Math.round(delta),
    reasons,
    immuneSupports,
    flags,
  };
}

/**
 * Compute which owned characters need each weekly boss's talent drop.
 */
export function getCharsNeedingBossDrop(boss, characters) {
  if (!boss?.drops?.length) return [];
  const dropSet = new Set(boss.drops);
  return (characters || [])
    .filter((ch) => {
      const bd = ch.talent_upgrade?.boss_drop?.key;
      return bd && dropSet.has(bd);
    })
    .map((ch) => {
      const t = ch.talents || {};
      const avgTal = ((t.auto || 1) + (t.skill || 1) + (t.burst || 1)) / 3;
      const needsMore = Math.min(t.auto || 1, t.skill || 1, t.burst || 1) < 9 || Math.max(t.auto || 1, t.skill || 1, t.burst || 1) < 10;
      const priority = (ch.level >= 80 ? 3 : ch.level >= 60 ? 2 : 1) * (needsMore ? 1 : 0.25) * (10.5 - avgTal);
      return {
        character: ch,
        dropName: ch.talent_upgrade.boss_drop.name,
        dropKey: ch.talent_upgrade.boss_drop.key,
        needsMore,
        priority,
      };
    })
    .sort((a, b) => (b.needsMore - a.needsMore) || (b.character.level - a.character.level) || (b.priority - a.priority));
}

/**
 * Rank Weekly Bosses for the 3 discounted 30-resin runs each week.
 */
export function getWeeklyBossPriority(bosses, characters) {
  return (bosses || [])
    .filter((b) => b.category === 'weekly')
    .map((boss) => {
      const chars = getCharsNeedingBossDrop(boss, characters);
      const activeNeed = chars.filter((c) => c.needsMore && c.character.level >= 70);
      const score = activeNeed.reduce((s, c) => s + c.priority, 0) + chars.filter((c) => c.needsMore).length * 2;
      return {
        boss,
        chars,
        activeNeedCount: activeNeed.length,
        totalCharCount: chars.length,
        score: Math.round(score),
      };
    })
    .sort((a, b) => (b.activeNeedCount - a.activeNeedCount) || (b.score - a.score) || a.boss.name.localeCompare(b.boss.name));
}

/**
 * Fast hub evaluation: precompute the 20 reaction teams once, then pick the
 * #1 best counter team for every single boss (~50ms for 106 bosses!).
 */
export function pickBestTeamsForAllBosses(data, bosses, options = {}) {
  const poolMode = options.poolMode || 'all';
  const rxResults = options.reactionResults || optimizeAllReactions(data, {
    poolMode,
    savedTeamsOverride: options.savedTeamsOverride,
  });
  const feasibleRx = rxResults.filter((r) => r.feasible);

  return (bosses || []).map((boss) => {
    let best = null;
    for (const r of feasibleRx) {
      const check = scoreTeamAgainstBoss(r, boss);
      if (!best || check.adjustedScore > best.check.adjustedScore) {
        best = { res: r, check };
      }
    }
    const neededBy = boss.category === 'weekly' ? getCharsNeedingBossDrop(boss, data.characters) : [];
    return {
      boss,
      best: best?.res || null,
      score: best ? best.check.adjustedScore : 0,
      delta: best ? best.check.delta : 0,
      reasons: best ? best.check.reasons : [],
      neededBy,
    };
  });
}

/**
 * Deep single-boss optimization: filters out immune non-breaker characters and
 * evaluates boss-matched reactions with exclusive weapon & artifact assignment.
 */
export function optimizeSingleBossTeam(data, boss, options = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const poolMode = options.poolMode || 'all';
  const characters = data.characters || [];

  // Build strict immunity exclusion list (keep breaker elements if needed for mechanics)
  const hardExclude = new Set();
  const breakSet = new Set(boss.break_elements || []);
  for (const imm of (boss.immunities || [])) {
    if (breakSet.has(imm)) continue;
    for (const ch of characters) {
      if (ch.element === imm) {
        const meta = resolveCharMeta(ch);
        // Only exclude pure DPS/sub-DPS/driver unless it's strictly immune AND non-healer
        if (meta.primary_role !== 'healer' && meta.primary_role !== 'shielder') {
          hardExclude.add(ch.key);
        }
      }
    }
  }

  // Evaluate preferred reactions + any non-anti reactions
  const antiSet = new Set(boss.anti_reactions || []);
  const rxCandidates = REACTIONS.filter((r) => !antiSet.has(r.id));
  const toEvaluate = rxCandidates.length ? rxCandidates : REACTIONS;

  let best = null;
  for (const rx of toEvaluate) {
    const res = optimizeReactionTeam(data, rx, {
      poolMode,
      excludeCharKeys: hardExclude,
      savedTeamsOverride: options.savedTeamsOverride,
    });
    if (!res.feasible) continue;
    const check = scoreTeamAgainstBoss(res, boss, options);
    if (!best || check.adjustedScore > best.check.adjustedScore) {
      best = { res, check };
    }
  }

  // If immunity exclusion was too strict (tiny alt account), retry without hardExclude
  if (!best) {
    for (const rx of REACTIONS) {
      const res = optimizeReactionTeam(data, rx, {
        poolMode,
        savedTeamsOverride: options.savedTeamsOverride,
      });
      if (!res.feasible) continue;
      const check = scoreTeamAgainstBoss(res, boss, options);
      if (!best || check.adjustedScore > best.check.adjustedScore) {
        best = { res, check };
      }
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const neededBy = boss.category === 'weekly' ? getCharsNeedingBossDrop(boss, characters) : [];

  if (!best) {
    return {
      boss,
      feasible: false,
      reason: 'Could not form a valid 4-character team for this boss with the current account roster.',
      neededBy,
      computeMs: Math.max(1, Math.round(t1 - t0)),
    };
  }

  const team = {
    ...best.res.team,
    id: `team_boss_${boss.slug.replace(/[^a-z0-9]/g, '_').slice(0, 48)}`,
    name: `${boss.name} — ${best.res.reaction.name}: ${best.res.slotDetails.map((s) => s.character.name).join(' · ')}`,
    mode: 'boss',
    abyss_pair_id: null,
    notes: `Auto counter team for ${boss.name} (${boss.category}, ${boss.region}). Boss score: ${best.check.adjustedScore}.`,
  };

  return {
    boss,
    feasible: true,
    team,
    reaction: best.res.reaction,
    slotDetails: best.res.slotDetails,
    setNamesByKey: best.res.setNamesByKey,
    score: {
      total: best.check.adjustedScore,
      baseTeamScore: best.res.score.total,
      bossBonus: best.check.delta,
      erCoverage: best.res.score.erCoverage,
      sustain: best.res.score.sustain,
      breakdown: [
        { label: 'Base Team', value: best.res.score.total },
        { label: 'Boss Fit', value: `${best.check.delta >= 0 ? '+' : ''}${best.check.delta}` },
        { label: 'Weapons', value: best.res.score.weapons },
        { label: 'Artifacts', value: best.res.score.artifacts },
      ],
    },
    reasons: best.check.reasons,
    immuneSupports: best.check.immuneSupports || [],
    swaps: buildSwapChecklist(best.res.slotDetails, data),
    neededBy,
    computeMs: Math.max(1, Math.round(t1 - t0)),
  };
}

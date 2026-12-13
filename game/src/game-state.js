// Game state and turn flow: initiative queue, activations, actions, win/lose.
// Rendering and input live elsewhere; this module only changes the world.

import { MAPS, tileAt, manhattan } from './board-maps.js';
import { CLASSES, SQUAD_ORDER, makeUnit, resetUnitIds } from './unit-classes.js';
import { hitBreakdown, rollDamage, missReason } from './combat-rules.js';
import { reachableTiles, planEnemyActivation, unitAt } from './enemy-ai.js';
import { sfx } from './sound-synth.js';

export function seededRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createState() {
  return {
    mapIndex: 0, map: MAPS[0], units: [], queue: [], turnIndex: 0, round: 1,
    phase: 'title', hover: null, cursor: { x: 1, y: 1 }, targeting: null,
    previewId: null, log: [], floaters: [], particles: [], projectiles: [],
    rng: seededRng(20261213), busy: false, frozen: false, uiDirty: true,
    shake: 0, time: 0, undoSnapshot: null, stats: { shots: 0, hits: 0, lost: 0 },
    message: '',
  };
}

export function addLog(state, text, cls = '') {
  state.log.unshift({ text, cls });
  state.log = state.log.slice(0, 48);
  state.uiDirty = true;
}

export function addFloater(state, x, y, text, color = '#fff', big = false) {
  state.floaters.push({ x, y, text, color, big, t: 0, life: 1.5 });
}

export function burstParticles(state, x, y, color, count = 14, speed = 1) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 1.4) * speed;
    state.particles.push({
      x: x + 0.5, y: y + 0.5, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 0.6,
      t: 0, life: 0.5 + Math.random() * 0.6, color, size: 2 + Math.random() * 4,
    });
  }
}

export function startMission(state, mapIndex, seed = 20261213) {
  resetUnitIds();
  state.mapIndex = mapIndex;
  state.map = MAPS[mapIndex];
  state.rng = seededRng(seed + mapIndex * 7919);
  state.units = [];
  state.map.playerStarts.forEach(([x, y], i) => {
    state.units.push(makeUnit(SQUAD_ORDER[i], x, y));
  });
  state.map.enemyStarts.forEach(([cls, x, y], i) => {
    state.units.push(makeUnit(cls, x, y, i));
  });
  state.round = 1;
  state.phase = 'playing';
  state.log = [];
  state.floaters = []; state.particles = []; state.projectiles = [];
  state.stats = { shots: 0, hits: 0, lost: 0 };
  state.targeting = null; state.previewId = null; state.busy = false;
  addLog(state, `${state.map.shortName} — defeat all ${state.map.enemyStarts.length} Drowned Court units.`, 'gold');
  addLog(state, 'Units act in speed order. Blue = move, red = attack range.', 'dim');
  buildInitiative(state);
  beginActivation(state);
  state.uiDirty = true;
}

export function buildInitiative(state) {
  state.queue = state.units.filter((u) => u.alive)
    .sort((a, b) => CLASSES[b.classKey].speed - CLASSES[a.classKey].speed || a.id - b.id)
    .map((u) => u.id);
  state.turnIndex = 0;
}

export function currentUnit(state) {
  const id = state.queue[state.turnIndex];
  return state.units.find((u) => u.id === id) || null;
}

export function enemiesAlive(state) { return state.units.filter((u) => u.alive && u.side === 'enemy'); }
export function playersAlive(state) { return state.units.filter((u) => u.alive && u.side === 'player'); }

function beginActivation(state) {
  if (state.phase !== 'playing') return;
  let unit = currentUnit(state);
  while (unit && !unit.alive) {
    state.turnIndex++;
    if (state.turnIndex >= state.queue.length) { nextRound(state); return; }
    unit = currentUnit(state);
  }
  if (!unit) { nextRound(state); return; }
  const cls = CLASSES[unit.classKey];
  unit.ap = 2;
  unit.moveLeft = cls.move;
  unit.moved = false;
  unit.attacked = false;
  unit.dashed = false;
  unit.shieldwall = 0;
  unit.overwatch = false;
  for (const k of Object.keys(unit.cooldowns)) unit.cooldowns[k] = Math.max(0, unit.cooldowns[k] - 1);
  state.targeting = null;
  state.undoSnapshot = null;
  state.cursor = { x: unit.x, y: unit.y };
  if (unit.poison > 0) {
    unit.poison--;
    applyDamage(state, unit, 2, 'poison');
    addLog(state, `${unit.name} suffers 2 poison damage.`, 'bad');
    if (!unit.alive) { advanceTurn(state); return; }
  }
  const tile = tileAt(state.map, unit.x, unit.y);
  if (tile && tile.heals && unit.hp < unit.maxHp) {
    unit.hp = Math.min(unit.maxHp, unit.hp + tile.heals);
    addFloater(state, unit.x, unit.y, `+${tile.heals} tide pool`, '#5eead4');
    addLog(state, `${unit.name} recovers ${tile.heals} HP in the tide pool.`, 'good');
  }
  state.message = unit.side === 'player' ? `${unit.name} the ${cls.name} — your move` : `${unit.name} the ${cls.name} advances…`;
  state.uiDirty = true;
  if (unit.side === 'enemy' && !state.frozen) {
    state.busy = true;
    setTimeout(() => runEnemyActivation(state, unit), 650);
  }
}

function nextRound(state) {
  state.round++;
  addLog(state, `— Round ${state.round} —`, 'gold');
  buildInitiative(state);
  beginActivation(state);
}

export function endActivation(state) {
  if (state.phase !== 'playing' || state.busy) return;
  const unit = currentUnit(state);
  if (unit) addLog(state, `${unit.name} ends their activation.`, 'dim');
  advanceTurn(state);
}

function advanceTurn(state) {
  if (checkMissionEnd(state)) return;
  state.turnIndex++;
  if (state.turnIndex >= state.queue.length) nextRound(state);
  else beginActivation(state);
  state.uiDirty = true;
}

export function checkMissionEnd(state) {
  if (state.phase !== 'playing') return true;
  if (enemiesAlive(state).length === 0) {
    state.phase = state.mapIndex === 0 ? 'won' : 'campaign';
    sfx.victory();
    addLog(state, 'The Drowned Court shatters like glass!', 'gold');
    state.uiDirty = true;
    return true;
  }
  if (playersAlive(state).length === 0) {
    state.phase = 'lost';
    sfx.defeat();
    addLog(state, 'The tide takes the last of the squad…', 'bad');
    state.uiDirty = true;
    return true;
  }
  return false;
}

export function applyDamage(state, unit, amount, source = '') {
  unit.hp -= amount;
  unit.flash = 0.35;
  if (unit.hp <= 0 && unit.alive) {
    unit.hp = 0;
    unit.alive = false;
    if (unit.side === 'player') state.stats.lost++;
    burstParticles(state, unit.x, unit.y, unit.side === 'player' ? '#7dd3fc' : '#fca5a5', 26, 1.6);
    addFloater(state, unit.x, unit.y, 'SHATTERED', '#f2c14e', true);
    addLog(state, `${unit.name} the ${CLASSES[unit.classKey].name} is shattered${source ? ` by ${source}` : ''}!`, unit.side === 'player' ? 'bad' : 'good');
    sfx.death();
  }
  state.uiDirty = true;
}

export function performMove(state, unit, dest) {
  if (!unit.moved) {
    if (unit.ap < 1) return false;
    unit.ap -= 1;
    unit.moved = true;
    state.undoSnapshot = { unitId: unit.id, x: unit.x, y: unit.y, ap: unit.ap + 1, moveLeft: unit.moveLeft };
  }
  unit.moveLeft -= dest.cost;
  unit.animPath = dest.path.map((p) => ({ ...p }));
  if (dest.x !== unit.x) unit.facing = Math.sign(dest.x - unit.x);
  unit.x = dest.x; unit.y = dest.y;
  burstParticles(state, dest.x, dest.y, '#67e8f9', 10, 0.7);
  sfx.move();
  addLog(state, `${unit.name} moves to ${tileAt(state.map, dest.x, dest.y).name.toLowerCase()} (${unit.moveLeft} move left).`);
  state.uiDirty = true;
  if (unit.side === 'enemy') triggerOverwatch(state, unit);
  return true;
}

export function undoMove(state) {
  const snap = state.undoSnapshot;
  const unit = currentUnit(state);
  if (!snap || !unit || unit.id !== snap.unitId || unit.attacked) return;
  unit.x = snap.x; unit.y = snap.y; unit.drawX = snap.x; unit.drawY = snap.y;
  unit.ap = snap.ap; unit.moveLeft = snap.moveLeft; unit.moved = false;
  unit.animPath = [];
  state.undoSnapshot = null;
  addLog(state, `${unit.name} rethinks the move.`, 'dim');
  state.uiDirty = true;
}

function triggerOverwatch(state, mover) {
  for (const watcher of state.units) {
    if (!mover.alive) break;
    if (!watcher.alive || watcher.side !== 'player' || !watcher.overwatch) continue;
    const d = manhattan(watcher.x, watcher.y, mover.x, mover.y);
    const cls = CLASSES[watcher.classKey];
    if (d >= cls.minRange && d <= cls.range + 1) {
      watcher.overwatch = false;
      addLog(state, `Overwatch! ${watcher.name} looses a bolt at ${mover.name}.`, 'gold');
      resolveAttack(state, watcher, mover, { reaction: true });
    }
  }
}

export function resolveAttack(state, attacker, defender, opts = {}) {
  const cls = CLASSES[attacker.classKey];
  if (defender.x !== attacker.x) attacker.facing = Math.sign(defender.x - attacker.x);
  attacker.lunge = 0.28;
  attacker.lungeDx = Math.sign(defender.x - attacker.x);
  attacker.lungeDy = Math.sign(defender.y - attacker.y);
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (dist > 1) {
    state.projectiles.push({ x0: attacker.x + 0.5, y0: attacker.y + 0.5, x1: defender.x + 0.5, y1: defender.y + 0.5, t: 0, dur: 0.32, color: cls.color });
    sfx.shoot();
  }
  const breakdown = hitBreakdown(state, attacker, defender);
  const roll = Math.floor(state.rng() * 100) + 1;
  if (attacker.side === 'player') state.stats.shots++;
  if (roll > breakdown.chance) {
    const why = missReason(state, attacker, defender, breakdown);
    addFloater(state, defender.x, defender.y, `MISS — ${why}`, '#cbd5e1', true);
    addLog(state, `${attacker.name} attacks ${defender.name}: rolled ${roll} vs ${breakdown.chance}% — MISS (${why}).`, 'dim');
    sfx.miss();
    state.uiDirty = true;
    return false;
  }
  if (attacker.side === 'player') state.stats.hits++;
  let dmg = rollDamage(state, attacker, defender);
  if (opts.reaction) dmg = Math.max(1, dmg - 2);
  if (opts.counter) dmg = Math.ceil(dmg / 2);
  const crit = roll <= 10;
  if (crit) dmg += 3;
  addFloater(state, defender.x, defender.y, crit ? `CRIT −${dmg}` : `−${dmg}`, crit ? '#f2c14e' : '#fff', true);
  burstParticles(state, defender.x, defender.y, crit ? '#f2c14e' : '#e0f2fe', crit ? 24 : 14, crit ? 1.5 : 1);
  if (dmg >= 9) state.shake = 0.35;
  addLog(state, `${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' (critical!)' : ''} — rolled ${roll} vs ${breakdown.chance}%.`,
    attacker.side === 'player' ? 'good' : 'bad');
  if (crit) sfx.crit(); else sfx.hit();
  applyDamage(state, defender, dmg, attacker.name);

  // Class riders: poison, splash, pierce.
  if (defender.alive && attacker.classKey === 'hexer') {
    defender.poison = 2;
    addLog(state, `${defender.name} is poisoned (2/round).`, 'bad');
  }
  if (attacker.classKey === 'spitter') {
    for (const near of state.units) {
      if (near.alive && near.side !== attacker.side && near.id !== defender.id
        && manhattan(near.x, near.y, defender.x, defender.y) === 1) {
        addFloater(state, near.x, near.y, 'splash −2', '#a3e635');
        applyDamage(state, near, 2, 'acid splash');
      }
    }
  }
  if (attacker.classKey === 'lancer' && !opts.noPierce) {
    const dx = Math.sign(defender.x - attacker.x);
    const dy = Math.sign(defender.y - attacker.y);
    const behind = unitAt(state, defender.x + dx, defender.y + dy);
    if (behind && behind.side !== attacker.side) {
      addLog(state, `The lance pierces through to ${behind.name}!`, 'gold');
      addFloater(state, behind.x, behind.y, 'pierce −4', '#f2c14e');
      applyDamage(state, behind, 4, 'piercing thrust');
    }
  }
  // Melee counterattack.
  if (!opts.counter && !opts.reaction && defender.alive && dist === 1
    && CLASSES[defender.classKey].range >= 1 && state.rng() < 0.55) {
    addLog(state, `${defender.name} counterattacks!`, 'gold');
    setTimeout(() => { if (defender.alive && attacker.alive) resolveAttack(state, defender, attacker, { counter: true }); }, 380);
  }
  state.uiDirty = true;
  return true;
}

export function playerAttack(state, defender) {
  const unit = currentUnit(state);
  if (!unit || unit.side !== 'player' || unit.ap < 1 || state.busy) return false;
  unit.ap -= 1;
  unit.attacked = true;
  state.undoSnapshot = null;
  state.targeting = null;
  resolveAttack(state, unit, defender);
  checkMissionEnd(state);
  state.uiDirty = true;
  return true;
}

export function useAbility(state, abilityId, target = null) {
  const unit = currentUnit(state);
  if (!unit || unit.side !== 'player' || state.busy) return false;
  const cls = CLASSES[unit.classKey];
  const ability = cls.abilities.find((a) => a.id === abilityId);
  if (!ability || (unit.cooldowns[abilityId] || 0) > 0) return false;

  if (abilityId === 'shieldwall' || abilityId === 'overwatch') {
    if (unit.ap < 1) return false;
    unit.ap -= 1;
    unit.cooldowns[abilityId] = ability.cooldown + 1;
    if (abilityId === 'shieldwall') {
      unit.shieldwall = 1;
      burstParticles(state, unit.x, unit.y, '#7dd3fc', 18, 0.8);
      addFloater(state, unit.x, unit.y, 'SHIELDWALL', '#7dd3fc', true);
      addLog(state, `${unit.name} raises Shieldwall — adjacent allies −40% to be hit.`, 'good');
      sfx.shield();
    } else {
      unit.overwatch = true;
      addFloater(state, unit.x, unit.y, 'OVERWATCH', '#fb923c', true);
      addLog(state, `${unit.name} sets Overwatch — reaction shot on enemy movement.`, 'good');
      sfx.select();
    }
    state.targeting = null;
    state.uiDirty = true;
    return true;
  }
  if (abilityId === 'dash') {
    const free = unit.attacked && !unit.dashed;
    if (!free && unit.ap < 1) return false;
    if (!free) unit.ap -= 1;
    unit.dashed = true;
    unit.moveLeft += 3;
    unit.cooldowns.dash = ability.cooldown + 1;
    addFloater(state, unit.x, unit.y, 'DASH +3', '#c084fc', true);
    addLog(state, `${unit.name} dashes (+3 move${free ? ', free after attacking' : ''}).`, 'good');
    sfx.move();
    state.targeting = null;
    state.uiDirty = true;
    return true;
  }
  if (abilityId === 'pierce') {
    state.targeting = 'pierce';
    addLog(state, 'Piercing Thrust: click an enemy in a line — the lance hits the foe behind too.', 'dim');
    state.uiDirty = true;
    return true;
  }
  if (abilityId === 'mend' || abilityId === 'surge') {
    if (!target) { state.targeting = abilityId; state.uiDirty = true; return true; }
    if (unit.ap < 1) return false;
    unit.ap -= 1;
    unit.cooldowns[abilityId] = ability.cooldown + 1;
    state.targeting = null;
    state.undoSnapshot = null;
    if (abilityId === 'mend') {
      const healed = Math.min(7, target.maxHp - target.hp);
      target.hp += healed;
      burstParticles(state, target.x, target.y, '#5eead4', 20, 0.7);
      addFloater(state, target.x, target.y, `+${healed} HP`, '#5eead4', true);
      addLog(state, `${unit.name} mends ${target.name} for ${healed} HP.`, 'good');
      sfx.heal();
    } else {
      const dx = Math.sign(target.x - unit.x);
      const dy = Math.sign(target.y - unit.y);
      let pushed = 0;
      for (let step = 0; step < 2; step++) {
        const nx = target.x + dx; const ny = target.y + dy;
        const tile = tileAt(state.map, nx, ny);
        if (!tile || !tile.passable || unitAt(state, nx, ny)) break;
        target.x = nx; target.y = ny; pushed++;
      }
      target.animPath = [];
      burstParticles(state, target.x, target.y, '#67e8f9', 22, 1.2);
      if (pushed < 2) {
        addFloater(state, target.x, target.y, 'SLAM −3', '#f2c14e', true);
        addLog(state, `${unit.name}'s Surge slams ${target.name} into the reef for 3!`, 'good');
        applyDamage(state, target, 3, 'Surge slam');
      } else {
        addFloater(state, target.x, target.y, 'SURGE!', '#67e8f9', true);
        addLog(state, `${unit.name} surges ${target.name} back 2 tiles.`, 'good');
      }
      sfx.push();
      checkMissionEnd(state);
    }
    state.uiDirty = true;
    return true;
  }
  return false;
}

function runEnemyActivation(state, unit) {
  if (state.phase !== 'playing' || !unit.alive) { state.busy = false; advanceTurn(state); return; }
  const plan = planEnemyActivation(state, unit);
  const finish = () => {
    state.busy = false;
    if (!checkMissionEnd(state)) advanceTurn(state);
  };
  const act = () => {
    if (!unit.alive || state.phase !== 'playing') { finish(); return; }
    if (plan.useShieldwall) {
      unit.shieldwall = 1;
      addFloater(state, unit.x, unit.y, 'SHIELDWALL', '#94a3b8', true);
      addLog(state, `${unit.name} raises Shieldwall over the Court.`, 'bad');
      sfx.shield();
      setTimeout(finish, 550);
      return;
    }
    if (plan.targetId) {
      const target = state.units.find((u) => u.id === plan.targetId);
      if (target && target.alive) {
        unit.attacked = true;
        resolveAttack(state, unit, target);
      }
    } else {
      addLog(state, `${unit.name} repositions, hunting for an opening.`, 'dim');
    }
    state.uiDirty = true;
    setTimeout(finish, 700);
  };
  if (plan.moveTo) {
    performMove(state, unit, plan.moveTo);
    setTimeout(act, 620);
  } else {
    setTimeout(act, 350);
  }
}

export function reachableForCurrent(state) {
  const unit = currentUnit(state);
  if (!unit || unit.side !== 'player' || unit.moveLeft <= 0 || state.phase !== 'playing') return new Map();
  if (!unit.moved && unit.ap < 1) return new Map();
  return reachableTiles(state, unit, unit.moveLeft);
}

export function updateAnimations(state, dt) {
  state.time += dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt);
  for (const unit of state.units) {
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt);
    if (unit.lunge > 0) unit.lunge = Math.max(0, unit.lunge - dt);
    if (unit.animPath && unit.animPath.length) {
      const next = unit.animPath[0];
      const dx = next.x - unit.drawX;
      const dy = next.y - unit.drawY;
      const dist = Math.hypot(dx, dy);
      const step = dt * 5.2;
      if (dist <= step) {
        unit.drawX = next.x; unit.drawY = next.y;
        unit.animPath.shift();
        burstParticles(state, next.x, next.y, '#a5f3fc', 3, 0.4);
      } else {
        unit.drawX += (dx / dist) * step;
        unit.drawY += (dy / dist) * step;
      }
    } else {
      unit.drawX += (unit.x - unit.drawX) * Math.min(1, dt * 10);
      unit.drawY += (unit.y - unit.drawY) * Math.min(1, dt * 10);
    }
  }
  state.floaters = state.floaters.filter((f) => (f.t += dt) < f.life);
  state.projectiles = state.projectiles.filter((p) => (p.t += dt) < p.dur);
  for (const p of state.particles) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 1.6 * dt;
  }
  state.particles = state.particles.filter((p) => p.t < p.life);
}

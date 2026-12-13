// Boot, HUD rendering, overlay flow and deterministic screenshot staging.

import { MAPS, tileAt, manhattan } from './board-maps.js';
import { CLASSES } from './unit-classes.js';
import {
  createState, startMission, currentUnit, enemiesAlive, playersAlive,
  endActivation, undoMove, useAbility, addLog, addFloater, burstParticles,
  updateAnimations,
} from './game-state.js';
import { hitBreakdown, damagePreview, counterWarning, inWeaponRange } from './combat-rules.js';
import { drawBoard } from './render-board.js';
import { attachInput } from './input-controls.js';
import { ensureAudio, setMuted, isMuted } from './sound-synth.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const state = createState();
const $ = (id) => document.getElementById(id);

const hooks = {
  afterAction() { state.uiDirty = true; },
  toggleHelp() { $('help').classList.toggle('hidden'); },
  toggleMute() {
    ensureAudio();
    const muted = setMuted(!isMuted());
    $('btn-mute').textContent = muted ? '✕ Muted' : '♪ Sound';
  },
  restart() { startMission(state, state.mapIndex); hideOverlay(); },
  overlayAction() { overlayButton(); },
};

attachInput(canvas, state, hooks);
$('btn-help').addEventListener('click', hooks.toggleHelp);
$('help-close').addEventListener('click', hooks.toggleHelp);
$('btn-mute').addEventListener('click', hooks.toggleMute);
$('btn-restart').addEventListener('click', () => { ensureAudio(); hooks.restart(); });
$('btn-end').addEventListener('click', () => { ensureAudio(); endActivation(state); });
$('btn-undo').addEventListener('click', () => undoMove(state));
$('overlay-button').addEventListener('click', () => { ensureAudio(); overlayButton(); });

function hideOverlay() { $('overlay').classList.add('hidden'); }

function overlayButton() {
  if (state.phase === 'title') {
    state.phase = 'playing';
    hideOverlay();
    addLog(state, 'The tide is with you. Skirmisher Fen acts first — speed 9!', 'gold');
  } else if (state.phase === 'won') {
    startMission(state, 1);
    hideOverlay();
  } else if (state.phase === 'lost') {
    startMission(state, state.mapIndex);
    hideOverlay();
  } else if (state.phase === 'campaign') {
    startMission(state, 0);
    hideOverlay();
  }
  state.uiDirty = true;
}

function showOverlayForPhase() {
  const overlay = $('overlay');
  if (state.phase === 'playing') { hideOverlay(); return; }
  overlay.classList.remove('hidden');
  const accuracy = state.stats.shots > 0 ? Math.round(state.stats.hits / state.stats.shots * 100) : 100;
  const statsHtml = `
    <div class="stat-box"><b>${state.round}</b><span>ROUNDS · PAR ${state.map.par}</span></div>
    <div class="stat-box"><b>${playersAlive(state).length}/5</b><span>SQUAD STANDING</span></div>
    <div class="stat-box"><b>${accuracy}%</b><span>ACCURACY</span></div>`;
  if (state.phase === 'title') {
    overlay.style.background = '';
    $('overlay-kicker').textContent = 'THE FLOODED ARCHIPELAGO';
    $('overlay-title').textContent = 'Tideglass Tactics';
    $('overlay-text').textContent = `${state.map.intro} Five heroes, speed-order turns, cover, beacons and combined abilities — shatter the Drowned Court.`;
    $('overlay-stats').innerHTML = '';
    $('overlay-button').textContent = '▶ Begin Mission';
  } else if (state.phase === 'won') {
    overlay.style.background = 'rgba(3,20,29,0.45)';
    $('overlay-kicker').textContent = 'MISSION COMPLETE';
    $('overlay-title').textContent = 'Causeway Cleared!';
    $('overlay-text').textContent = 'The patrol shatters into glass and foam. Beyond the channel, the Beacon of the Ninth Tide still burns dark.';
    $('overlay-stats').innerHTML = statsHtml;
    $('overlay-button').textContent = '▶ Next Map: Beacon of the Ninth Tide';
  } else if (state.phase === 'campaign') {
    overlay.style.background = 'rgba(3,20,29,0.30)';
    $('overlay-kicker').textContent = 'CAMPAIGN VICTORY';
    $('overlay-title').textContent = 'The Ninth Tide Rises!';
    $('overlay-text').textContent = 'The beacon flares gold across the flooded archipelago. The Drowned Court is shattered, and the tidebound squad sails home as legends.';
    $('overlay-stats').innerHTML = statsHtml;
    $('overlay-button').textContent = '▶ Play Again';
  } else if (state.phase === 'lost') {
    overlay.style.background = 'rgba(20,4,10,0.55)';
    $('overlay-kicker').textContent = 'DEFEAT';
    $('overlay-title').textContent = 'Claimed by the Tide';
    $('overlay-text').textContent = 'The glass reefs close over the squad. Use cover, focus fire, and keep the Tidecaller alive — then try again.';
    $('overlay-stats').innerHTML = statsHtml;
    $('overlay-button').textContent = '↻ Retry Mission';
  }
}

function refreshHud() {
  state.uiDirty = false;
  const unit = currentUnit(state);
  $('mission-name').textContent = state.map.name;
  $('objective').textContent = `Defeat all ${state.map.enemyStarts.length} Drowned Court units — ${enemiesAlive(state).length} remain`;
  $('round-label').textContent = `Round ${state.round} · Par ${state.map.par}`;
  const banner = $('phase-banner');
  banner.textContent = state.phase === 'playing' ? state.message : '';
  banner.classList.toggle('enemy', Boolean(unit && unit.side === 'enemy'));

  // Initiative ribbon.
  $('initiative').innerHTML = state.queue.map((id, i) => {
    const u = state.units.find((x) => x.id === id);
    const cls = CLASSES[u.classKey];
    const classes = ['init-chip', u.side, i === state.turnIndex && state.phase === 'playing' ? 'current' : '',
      i < state.turnIndex ? 'done' : '', u.alive ? '' : 'dead'].join(' ');
    const arrow = i < state.queue.length - 1 ? '<span class="init-arrow">›</span>' : '';
    return `<div class="${classes}" title="${u.name} the ${cls.name} · speed ${cls.speed}">
      <div class="glyph" style="color:${cls.color}">${cls.glyph}</div>
      <div class="cname">${u.name}</div>
      <div class="hpmini"><i style="width:${Math.max(0, u.hp / u.maxHp * 100)}%"></i></div>
    </div>${arrow}`;
  }).join('');

  refreshUnitCard(unit);
  refreshPreview(unit);
  refreshAbilities(unit);
  $('btn-end').disabled = !(state.phase === 'playing' && unit && unit.side === 'player' && !state.busy);
  $('btn-undo').disabled = !state.undoSnapshot;
  $('log').innerHTML = state.log.map((e) => `<div class="${e.cls}">${e.text}</div>`).join('');
  showOverlayForPhase();
}

function refreshUnitCard(current) {
  const inspected = state.units.find((u) => u.id === state.inspectId && u.alive);
  const unit = (current && current.side === 'player') ? current : (inspected || current);
  if (!unit) { $('unit-card').innerHTML = ''; return; }
  const cls = CLASSES[unit.classKey];
  const tile = tileAt(state.map, unit.x, unit.y);
  const isCurrent = current && unit.id === current.id;
  const tags = [];
  if (unit.poison > 0) tags.push(`<span class="status-tag">☠ poison ${unit.poison}</span>`);
  if (unit.shieldwall > 0) tags.push('<span class="status-tag">⛨ shieldwall</span>');
  if (unit.overwatch) tags.push('<span class="status-tag">◎ overwatch</span>');
  $('unit-card').innerHTML = `
    <div class="uc-head">
      <div class="uc-glyph" style="color:${cls.color};border-color:${cls.color}">${cls.glyph}</div>
      <div><h2>${unit.name} · ${cls.name}</h2><p>${cls.blurb} · on ${tile.name.toLowerCase()}</p></div>
    </div>
    <div class="hpbar"><i style="width:${Math.max(0, unit.hp / unit.maxHp * 100)}%"></i><span>HP ${unit.hp} / ${unit.maxHp}</span></div>
    <div class="uc-stats">
      <span>Move ${isCurrent ? unit.moveLeft : cls.move}</span>
      <span>Range ${cls.minRange > 1 ? `${cls.minRange}–` : ''}${cls.range}${tile.highGround ? '+1' : ''}</span>
      <span>Damage ${cls.damage}–${cls.damage + 2}</span>
      <span>Speed ${cls.speed}</span>
      ${isCurrent && unit.side === 'player' ? `<span>AP <b class="ap-pip">${'●'.repeat(unit.ap)}${'○'.repeat(2 - unit.ap)}</b></span>` : ''}
      ${tags.join('')}
    </div>`;
}

function refreshPreview(current) {
  const box = $('preview');
  if (state.targeting === 'mend') {
    box.innerHTML = '<h3>MEND</h3><p class="hint">Click a <b style="color:#4ade80">green ally</b> within range 3 to heal <b>7 HP</b>. Healing the Warden lets Shieldwall hold the line another round.</p>';
    return;
  }
  if (state.targeting === 'surge') {
    box.innerHTML = '<h3>SURGE</h3><p class="hint">Click an <b style="color:#fbbf24">amber enemy</b> within range 3 to push it <b>2 tiles</b> — slam it into reef or deep water for +3 damage.</p>';
    return;
  }
  const target = state.units.find((u) => u.id === state.previewId && u.alive);
  if (!current || !target || target.side === current.side) {
    const hoverTile = state.hover ? tileAt(state.map, state.hover.x, state.hover.y) : null;
    box.innerHTML = `<h3>DAMAGE PREVIEW</h3><p class="hint">${hoverTile
      ? `<b>${hoverTile.name}</b>${hoverTile.cover ? ` — cover, −${hoverTile.cover}% to be hit` : ''}${hoverTile.highGround ? ' — +1 range, +15% hit from here' : ''}${hoverTile.heals ? ' — heals 2 HP at activation start' : ''}${hoverTile.passable ? '' : ' — impassable'}.`
      : 'Hover an enemy to see hit chance, cover and damage before you commit.'}
      <br>Blue tiles move · red tiles are weapon range · flank for +15%.</p>`;
    return;
  }
  const breakdown = hitBreakdown(state, current, target);
  const dmg = damagePreview(state, current, target);
  const counter = counterWarning(state, current, target);
  const inRange = inWeaponRange(state, current, target.x, target.y);
  const rows = breakdown.rows.map((r) => `<tr><td>${r.label}</td><td>${r.value > 0 ? '+' : ''}${r.value}%</td></tr>`).join('');
  box.innerHTML = `
    <h3>DAMAGE PREVIEW ${inRange ? '' : '· OUT OF RANGE'}</h3>
    <div class="vs">${current.name} → ${target.name} the ${CLASSES[target.classKey].name} <span style="color:#f87171">(${target.hp} HP)</span></div>
    <table>${rows}
      <tr class="total"><td>Hit chance</td><td>${breakdown.chance}%</td></tr>
      <tr><td>Damage${dmg.bonusLabel ? ` (${dmg.bonusLabel})` : ''}</td><td>${dmg.low}–${dmg.high}</td></tr>
      ${dmg.lethal ? '<tr><td class="lethal">☠ LETHAL — guaranteed kill on hit</td><td class="lethal">KILL</td></tr>'
        : dmg.maybeLethal ? '<tr><td class="lethal">☠ Possible kill on high roll</td><td class="lethal">MAYBE</td></tr>' : ''}
      ${state.targeting === 'pierce' ? '<tr><td>Pierce</td><td>+4 to foe behind</td></tr>' : ''}
      ${counter ? `<tr><td colspan="2" style="color:#fbbf24">⚠ ${counter}</td></tr>` : ''}
    </table>`;
}

function refreshAbilities(current) {
  const row = $('ability-row');
  if (!current || current.side !== 'player' || state.phase !== 'playing') {
    const label = state.phase === 'playing' ? 'Enemy activation…'
      : state.phase === 'title' ? 'Begin the mission' : 'Mission complete';
    row.innerHTML = `<button disabled>${label}</button>`;
    return;
  }
  const cls = CLASSES[current.classKey];
  row.innerHTML = '';
  for (const ability of cls.abilities) {
    const btn = document.createElement('button');
    const cd = current.cooldowns[ability.id] || 0;
    btn.innerHTML = `${ability.hotkey ? `[${ability.hotkey}] ` : ''}${ability.name}${cd ? ` (${cd})` : ''}<small>${ability.desc}</small>`;
    btn.disabled = cd > 0 || state.busy || (current.ap < 1 && !(ability.id === 'dash' && current.attacked));
    if (state.targeting === ability.id) btn.classList.add('armed');
    btn.addEventListener('click', () => { ensureAudio(); useAbility(state, ability.id); });
    row.appendChild(btn);
  }
  if (!cls.abilities.length) row.innerHTML = '<button disabled>No abilities</button>';
}

// --- Deterministic screenshot staging (?shot=cover|battle|ability|victory) ---
function place(classKey, x, y, hp) {
  const unit = state.units.find((u) => u.classKey === classKey && u.alive && !u.staged);
  unit.staged = true;
  unit.x = x; unit.y = y; unit.drawX = x; unit.drawY = y;
  if (hp != null) unit.hp = hp;
  return unit;
}

function setCurrent(unit) {
  state.queue = [...state.units].sort((a, b) =>
    CLASSES[b.classKey].speed - CLASSES[a.classKey].speed || a.id - b.id).map((u) => u.id);
  state.turnIndex = state.queue.indexOf(unit.id);
  const cls = CLASSES[unit.classKey];
  unit.ap = 2; unit.moveLeft = cls.move; unit.moved = false; unit.attacked = false;
  state.message = `${unit.name} the ${cls.name} — your move`;
  state.inspectId = unit.id;
}

function frozenFloater(x, y, text, color) {
  addFloater(state, x, y, text, color, true);
  const f = state.floaters[state.floaters.length - 1];
  f.t = 0.25; f.life = 9999;
}

function stageShot(kind) {
  state.frozen = true;
  if (kind === 'cover') {
    startMission(state, 0);
    const warden = place('warden', 4, 3, 19);
    place('lancer', 6, 3, 14);
    place('tidecaller', 2, 4, 13);
    place('skirmisher', 7, 6, 11);
    const arbalest = place('arbalest', 4, 4, 15);
    place('brute', 7, 3, 18);
    const hexer = place('hexer', 8, 3, 9);
    place('stalker', 7, 5, 16);
    place('bulwark', 9, 6, 24);
    place('spitter', 10, 4, 15);
    place('stalker', 9, 2, 10);
    warden.shieldwall = 1;
    state.round = 3;
    setCurrent(arbalest);
    state.previewId = hexer.id;
    state.hover = { x: hexer.x, y: hexer.y };
    state.cursor = { x: hexer.x, y: hexer.y };
    frozenFloater(7, 5, '−6 flank!', '#f2c14e');
    frozenFloater(2, 3, '+7 Mend', '#5eead4');
    state.log = [];
    addLog(state, 'Fen backstabs the Stalker for 9 — flanking +15%!', 'good');
    addLog(state, 'Isolde mends Mara for 7 HP.', 'good');
    addLog(state, 'Hexer Morla hides in reef cover (−25% to hit).', 'bad');
    addLog(state, 'Odette lines up a bolt: 55% vs reef cover, 8–10 damage.', 'gold');
  } else if (kind === 'battle') {
    startMission(state, 0);
    const warden = place('warden', 5, 3, 9);
    place('lancer', 6, 3, 17);
    const tidecaller = place('tidecaller', 3, 2, 16);
    place('skirmisher', 7, 2, 12);
    const arbalest = place('arbalest', 1, 7, 15);
    place('brute', 8, 3, 20);
    const hexer = place('hexer', 9, 1, 14);
    place('stalker', 7, 4, 16);
    place('bulwark', 8, 6, 28);
    place('spitter', 10, 7, 15);
    place('stalker', 9, 5, 10);
    arbalest.overwatch = true;
    state.round = 2;
    setCurrent(tidecaller);
    state.targeting = 'mend';
    state.previewId = hexer.id;
    state.hover = { x: warden.x, y: warden.y };
    state.cursor = { x: warden.x, y: warden.y };
    frozenFloater(5, 3, '−8 Brute hit!', '#fca5a5');
    frozenFloater(1, 7, 'OVERWATCH', '#fb923c');
    state.log = [];
    addLog(state, 'Brute Ghar smashes Mara for 8 — she holds at 9 HP!', 'bad');
    addLog(state, 'Odette climbs the beacon (+1 range) and sets Overwatch.', 'gold');
    addLog(state, 'Isolde prepares Mend — green allies can be healed 7 HP.', 'good');
  } else if (kind === 'ability') {
    startMission(state, 1);
    const warden = place('warden', 5, 4, 22);
    const lancer = place('lancer', 6, 4, 18);
    place('tidecaller', 3, 4, 14);
    place('skirmisher', 7, 5, 13);
    const arbalest = place('arbalest', 3, 6, 15);
    const brute = place('brute', 8, 4, 20);
    place('bulwark', 9, 4, 26);
    place('hexer', 10, 2, 14);
    place('stalker', 9, 5, 13);
    place('spitter', 10, 6, 15);
    place('stalker', 8, 7, 11);
    place('hexer', 11, 4, 8);
    warden.shieldwall = 1;
    arbalest.overwatch = true;
    state.round = 4;
    setCurrent(lancer);
    state.targeting = 'pierce';
    state.previewId = brute.id;
    state.hover = { x: brute.x, y: brute.y };
    state.cursor = { x: brute.x, y: brute.y };
    frozenFloater(5, 4, 'SHIELDWALL', '#7dd3fc');
    frozenFloater(3, 6, 'OVERWATCH', '#fb923c');
    state.log = [];
    addLog(state, 'Mara raises Shieldwall (−40% to hit allies).', 'good');
    addLog(state, 'Caspian on the beacon: pierce hits Brute AND Bulwark.', 'gold');
    addLog(state, 'Odette covers the south channel with Overwatch.', 'good');
  } else if (kind === 'victory') {
    startMission(state, 1);
    place('warden', 1, 2, 18);
    place('lancer', 10, 1, 12);
    place('tidecaller', 1, 6, 14);
    place('skirmisher', 10, 7, 9);
    const arbalest = place('arbalest', 4, 6, 15);
    arbalest.alive = false; arbalest.hp = 0;
    for (const enemy of state.units.filter((u) => u.side === 'enemy')) {
      enemy.alive = false; enemy.hp = 0;
    }
    state.round = 6;
    state.stats = { shots: 23, hits: 17, lost: 1 };
    state.phase = 'campaign';
    burstParticles(state, 10, 1, '#f2c14e', 30, 1.4);
    burstParticles(state, 1, 6, '#5eead4', 22, 1.1);
    for (const p of state.particles) p.t = 0.2;
    state.log = [];
    addLog(state, 'Caspian pierces the last Hexer — the Court shatters!', 'gold');
    addLog(state, 'The Beacon of the Ninth Tide blazes gold.', 'good');
    setCurrent(state.units.find((u) => u.classKey === 'lancer'));
    state.phase = 'campaign';
  }
  state.phase = kind === 'victory' ? 'campaign' : 'playing';
  state.uiDirty = true;
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot && ['cover', 'battle', 'ability', 'victory'].includes(shot)) {
  stageShot(shot);
} else {
  startMission(state, 0);
  state.phase = 'title';
  state.uiDirty = true;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.frozen) {
    state.time += 0.016;
  } else {
    updateAnimations(state, dt);
  }
  drawBoard(ctx, state);
  if (state.uiDirty) refreshHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

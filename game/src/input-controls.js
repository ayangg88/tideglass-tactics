// Mouse and keyboard controls. Translates gestures into game-state actions:
// click blue tile = move, click red enemy = attack, ability buttons arm targeting.

import { BOARD_W, BOARD_H, manhattan } from './board-maps.js';
import { CLASSES } from './unit-classes.js';
import {
  currentUnit, performMove, playerAttack, useAbility, endActivation,
  undoMove, reachableForCurrent, addLog,
} from './game-state.js';
import { unitAt } from './enemy-ai.js';
import { inWeaponRange } from './combat-rules.js';
import { tileFromEvent } from './render-board.js';
import { ensureAudio, sfx } from './sound-synth.js';

export function attachInput(canvas, state, hooks) {
  canvas.addEventListener('mousemove', (event) => {
    const tile = tileFromEvent(canvas, event);
    state.hover = tile;
    if (tile) {
      state.cursor = tile;
      const occupant = unitAt(state, tile.x, tile.y);
      const unit = currentUnit(state);
      state.previewId = occupant && unit && occupant.side !== unit.side ? occupant.id : state.previewId;
      if (occupant && occupant.side === 'player') state.inspectId = occupant.id;
    }
    state.uiDirty = true;
  });
  canvas.addEventListener('mouseleave', () => { state.hover = null; });
  canvas.addEventListener('click', (event) => {
    ensureAudio();
    const tile = tileFromEvent(canvas, event);
    if (tile) activateTile(state, tile.x, tile.y, hooks);
  });

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if (key === 'tab') {
      event.preventDefault();
      cyclePreview(state);
      return;
    }
    if (key === 'h') { hooks.toggleHelp(); return; }
    if (key === 'm') { hooks.toggleMute(); return; }
    if (key === 'r') { hooks.restart(); return; }
    if (state.phase !== 'playing') {
      if (key === 'enter' || key === ' ') hooks.overlayAction();
      return;
    }
    ensureAudio();
    const moves = {
      arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    };
    if (moves[key]) {
      event.preventDefault();
      const [dx, dy] = moves[key];
      state.cursor = {
        x: Math.max(0, Math.min(BOARD_W - 1, state.cursor.x + dx)),
        y: Math.max(0, Math.min(BOARD_H - 1, state.cursor.y + dy)),
      };
      state.hover = { ...state.cursor };
      const occupant = unitAt(state, state.cursor.x, state.cursor.y);
      const unit = currentUnit(state);
      if (occupant && unit && occupant.side !== unit.side) state.previewId = occupant.id;
      state.uiDirty = true;
    } else if (key === 'enter') {
      activateTile(state, state.cursor.x, state.cursor.y, hooks);
    } else if (key === ' ') {
      event.preventDefault();
      endActivation(state);
    } else if (key === 'escape') {
      state.targeting = null;
      state.uiDirty = true;
    } else if (['1', '2', '3'].includes(key)) {
      const unit = currentUnit(state);
      if (unit && unit.side === 'player') {
        const ability = CLASSES[unit.classKey].abilities[Number(key) - 1];
        if (ability) useAbility(state, ability.id);
      }
    }
  });
}

// Tab previews the next enemy (the active hero is fixed by the initiative order).
function cyclePreview(state) {
  const unit = currentUnit(state);
  if (!unit) return;
  const foes = state.units.filter((u) => u.alive && u.side !== unit.side);
  if (!foes.length) return;
  const idx = foes.findIndex((u) => u.id === state.previewId);
  const next = foes[(idx + 1) % foes.length];
  state.previewId = next.id;
  state.cursor = { x: next.x, y: next.y };
  state.hover = { x: next.x, y: next.y };
  sfx.select();
  state.uiDirty = true;
}

export function activateTile(state, x, y, hooks) {
  if (state.phase !== 'playing' || state.busy) return;
  const unit = currentUnit(state);
  if (!unit || unit.side !== 'player') return;
  const occupant = unitAt(state, x, y);

  if (state.targeting === 'mend') {
    if (occupant && occupant.side === 'player' && manhattan(unit.x, unit.y, x, y) <= 3) {
      useAbility(state, 'mend', occupant);
    } else { addLog(state, 'Mend: choose an ally within range 3.', 'dim'); }
    return;
  }
  if (state.targeting === 'surge') {
    if (occupant && occupant.side === 'enemy' && manhattan(unit.x, unit.y, x, y) <= 3) {
      useAbility(state, 'surge', occupant);
    } else { addLog(state, 'Surge: choose an enemy within range 3.', 'dim'); }
    return;
  }
  if (occupant && occupant.side === 'enemy') {
    state.previewId = occupant.id;
    if (unit.ap < 1) { addLog(state, `${unit.name} has no AP left — Space to end activation.`, 'dim'); return; }
    if (!inWeaponRange(state, unit, x, y)) {
      const cls = CLASSES[unit.classKey];
      const d = manhattan(unit.x, unit.y, x, y);
      addLog(state, d < cls.minRange
        ? `${occupant.name} is too close — ${cls.name} needs range ${cls.minRange}+.`
        : `${occupant.name} is out of range (${d} tiles). Move closer or end activation.`, 'dim');
      state.uiDirty = true;
      return;
    }
    playerAttack(state, occupant);
    hooks.afterAction();
    return;
  }
  if (occupant && occupant.side === 'player') {
    state.inspectId = occupant.id;
    sfx.select();
    state.uiDirty = true;
    return;
  }
  const reach = reachableForCurrent(state);
  const node = reach.get(y * BOARD_W + x);
  if (node) {
    performMove(state, unit, node);
    hooks.afterAction();
  } else if (unit.moveLeft <= 0) {
    addLog(state, `${unit.name} is out of movement. Attack, use an ability, or press Space.`, 'dim');
  }
}

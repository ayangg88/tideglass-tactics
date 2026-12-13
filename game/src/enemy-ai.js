// Movement pathfinding (BFS with terrain costs) and Drowned Court decision-making.
// The AI scores every reachable tile: can it hit someone, how hurt are they,
// is the tile in cover, is it flanking, how exposed is it afterwards?

import { BOARD_W, BOARD_H, tileAt, manhattan } from './board-maps.js';
import { CLASSES } from './unit-classes.js';
import { hitBreakdown, damagePreview, effectiveRange } from './combat-rules.js';

export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

// All tiles a unit can reach with `budget` movement points, with paths.
export function reachableTiles(state, unit, budget) {
  const key = (x, y) => y * BOARD_W + x;
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [] };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx; const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= BOARD_W || ny >= BOARD_H) continue;
      const tile = tileAt(state.map, nx, ny);
      if (!tile.passable) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.id !== unit.id) continue;
      const cost = cur.cost + tile.moveCost;
      if (cost > budget) continue;
      const prev = best.get(key(nx, ny));
      if (prev && prev.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(key(nx, ny), node);
      queue.push(node);
    }
  }
  best.delete(key(unit.x, unit.y));
  return best;
}

export function attackTilesFrom(state, unit, fromX = unit.x, fromY = unit.y) {
  const cls = CLASSES[unit.classKey];
  const tile = tileAt(state.map, fromX, fromY);
  const range = cls.range + (tile && tile.highGround ? 1 : 0);
  const tiles = [];
  for (let y = 0; y < BOARD_H; y++) {
    for (let x = 0; x < BOARD_W; x++) {
      const d = manhattan(fromX, fromY, x, y);
      if (d >= cls.minRange && d <= range) tiles.push({ x, y });
    }
  }
  return tiles;
}

function scoreTileForAttack(state, unit, tile, target) {
  const ghost = { ...unit, x: tile.x, y: tile.y };
  const { chance, flank } = hitBreakdown(state, ghost, target);
  const dmg = damagePreview(state, ghost, target);
  let score = chance * 0.6 + dmg.low * 4;
  if (dmg.lethal) score += 90;
  else if (dmg.maybeLethal) score += 35;
  score += (1 - target.hp / target.maxHp) * 45; // focus the wounded
  if (target.classKey === 'tidecaller' || target.classKey === 'arbalest') score += 12;
  if (flank) score += 18;
  const dest = tileAt(state.map, tile.x, tile.y);
  if (dest.cover) score += 17; // the Court loves reef and kelp
  if (dest.highGround) score += 14;
  if (dest.heals) score += 6;
  // Exposure: how many heroes could hit this tile next activation.
  const exposed = state.units.filter((u) => u.alive && u.side !== unit.side
    && manhattan(u.x, u.y, tile.x, tile.y) <= effectiveRange(state, u) + CLASSES[u.classKey].move).length;
  score -= exposed * 5;
  score -= tile.cost * 1.5;
  return score;
}

// Decide one enemy activation: optionally move, then attack the best target.
// Returns { moveTo, targetId } — either may be null.
export function planEnemyActivation(state, unit) {
  const cls = CLASSES[unit.classKey];
  const heroes = state.units.filter((u) => u.alive && u.side === 'player');
  if (!heroes.length) return { moveTo: null, targetId: null };
  const reach = reachableTiles(state, unit, cls.move);
  const candidates = [{ x: unit.x, y: unit.y, cost: 0, path: [] }, ...reach.values()];

  let best = null;
  for (const tile of candidates) {
    for (const target of heroes) {
      const d = manhattan(tile.x, tile.y, target.x, target.y);
      const destTile = tileAt(state.map, tile.x, tile.y);
      const range = cls.range + (destTile.highGround ? 1 : 0);
      if (d < cls.minRange || d > range) continue;
      const score = scoreTileForAttack(state, unit, tile, target);
      if (!best || score > best.score) best = { score, tile, target };
    }
  }
  if (best) {
    return {
      moveTo: best.tile.cost > 0 ? best.tile : null,
      targetId: best.target.id,
    };
  }
  // No shot available: advance toward the nearest hero, preferring cover.
  let bestAdvance = null;
  for (const tile of candidates) {
    const nearest = Math.min(...heroes.map((h) => manhattan(tile.x, tile.y, h.x, h.y)));
    const dest = tileAt(state.map, tile.x, tile.y);
    let score = -nearest * 10 - tile.cost;
    if (dest.cover) score += 7;
    if (dest.highGround) score += 5;
    if (!bestAdvance || score > bestAdvance.score) bestAdvance = { score, tile };
  }
  const useShield = unit.classKey === 'bulwark'
    && state.units.some((u) => u.alive && u.side === 'enemy' && u.id !== unit.id
      && manhattan(u.x, u.y, bestAdvance.tile.x, bestAdvance.tile.y) === 1);
  return {
    moveTo: bestAdvance.tile.cost > 0 ? bestAdvance.tile : null,
    targetId: null,
    useShieldwall: useShield,
  };
}

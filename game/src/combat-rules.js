// Pure combat maths: hit-chance breakdowns, damage, cover, flank, high ground.
// Everything here is deterministic given the seeded RNG in game-state.

import { CLASSES } from './unit-classes.js';
import { tileAt, manhattan } from './board-maps.js';

export function effectiveRange(state, unit) {
  const cls = CLASSES[unit.classKey];
  const tile = tileAt(state.map, unit.x, unit.y);
  return cls.range + (tile && tile.highGround ? 1 : 0);
}

export function inWeaponRange(state, attacker, tx, ty) {
  const cls = CLASSES[attacker.classKey];
  const d = manhattan(attacker.x, attacker.y, tx, ty);
  return d >= cls.minRange && d <= effectiveRange(state, attacker);
}

// Flanking: attacking across the defender's facing, or from the side while
// an ally of the attacker stands on the opposite side.
export function isFlanking(state, attacker, defender) {
  const dx = attacker.x - defender.x;
  if (dx !== 0 && Math.sign(dx) !== defender.facing) return true;
  const opposite = state.units.some((u) => u.alive && u.side === attacker.side && u.id !== attacker.id
    && Math.sign(u.x - defender.x) === -Math.sign(dx || 1)
    && manhattan(u.x, u.y, defender.x, defender.y) === 1);
  return dx === 0 && opposite;
}

export function shieldwallProtects(state, defender) {
  return state.units.some((u) => u.alive && u.id !== defender.id && u.side === defender.side
    && u.shieldwall > 0 && manhattan(u.x, u.y, defender.x, defender.y) === 1);
}

export function hitBreakdown(state, attacker, defender) {
  const rows = [{ label: 'Base accuracy', value: 80 }];
  const defTile = tileAt(state.map, defender.x, defender.y);
  const atkTile = tileAt(state.map, attacker.x, attacker.y);
  let coverReason = null;
  if (defTile && defTile.cover > 0) {
    rows.push({ label: `${defTile.name} cover`, value: -defTile.cover });
    coverReason = defTile.key === 'reef' ? 'reef cover' : 'kelp cover';
  }
  if (atkTile && atkTile.highGround) rows.push({ label: 'Beacon high ground', value: 15 });
  const flank = isFlanking(state, attacker, defender);
  if (flank) rows.push({ label: 'Flanking angle', value: 15 });
  if (shieldwallProtects(state, defender)) rows.push({ label: 'Shieldwall aura', value: -40 });
  const raw = rows.reduce((sum, r) => sum + r.value, 0);
  const chance = Math.max(15, Math.min(98, raw)); // never hopeless, never certain
  return { rows, chance, flank, coverReason };
}

export function damagePreview(state, attacker, defender) {
  const cls = CLASSES[attacker.classKey];
  const { flank } = hitBreakdown(state, attacker, defender);
  let bonus = 0;
  let bonusLabel = null;
  if (attacker.classKey === 'skirmisher' && flank) { bonus = 4; bonusLabel = 'Backstab +4'; }
  const low = cls.damage + bonus;
  const high = cls.damage + bonus + 2;
  return { low, high, bonus, bonusLabel, lethal: low >= defender.hp, maybeLethal: high >= defender.hp };
}

export function rollDamage(state, attacker, defender) {
  const { low, high } = damagePreview(state, attacker, defender);
  return low + Math.floor(state.rng() * (high - low + 1));
}

// Why a shot missed, in words the player can learn from.
export function missReason(state, attacker, defender, breakdown) {
  if (shieldwallProtects(state, defender)) return 'shieldwall';
  if (breakdown.coverReason) return breakdown.coverReason;
  const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (d >= 4) return 'long range';
  return 'dodged';
}

export function counterWarning(state, attacker, defender) {
  const cls = CLASSES[defender.classKey];
  if (cls.range < 1) return null;
  const d = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (d <= effectiveRange(state, defender) && d >= cls.minRange && defender.hp > 0) {
    return `Counterattack risk: ${defender.name} may strike back for ~${cls.damage}`;
  }
  return null;
}

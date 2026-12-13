// Class definitions for the tidebound squad and the Drowned Court.
// speed drives the initiative ribbon; range is Manhattan distance.

export const CLASSES = {
  warden: {
    key: 'warden', name: 'Warden', glyph: 'W', icon: 'shield', side: 'player',
    hp: 26, move: 3, range: 1, minRange: 1, damage: 7, speed: 4, color: '#38bdf8', dark: '#075985',
    blurb: 'Armoured anchor — Shieldwall protects allies',
    abilities: [{ id: 'shieldwall', name: 'Shieldwall', hotkey: '1', desc: 'Adjacent allies −40% to be hit', cooldown: 2 }],
  },
  lancer: {
    key: 'lancer', name: 'Lancer', glyph: 'L', icon: 'lance', side: 'player',
    hp: 20, move: 5, range: 2, minRange: 1, damage: 6, speed: 7, color: '#f2c14e', dark: '#92600a',
    blurb: 'Pierces two foes in a line',
    abilities: [{ id: 'pierce', name: 'Piercing Thrust', hotkey: '1', desc: 'Line attack hits 2 in a row', cooldown: 0 }],
  },
  tidecaller: {
    key: 'tidecaller', name: 'Tidecaller', glyph: 'T', icon: 'staff', side: 'player',
    hp: 16, move: 4, range: 3, minRange: 1, damage: 4, speed: 6, color: '#2dd4bf', dark: '#0f766e',
    blurb: 'Mends allies, shoves enemies',
    abilities: [
      { id: 'mend', name: 'Mend', hotkey: '1', desc: 'Heal an ally for 7 HP', cooldown: 1 },
      { id: 'surge', name: 'Surge', hotkey: '2', desc: 'Push an enemy 2 tiles', cooldown: 2 },
    ],
  },
  skirmisher: {
    key: 'skirmisher', name: 'Skirmisher', glyph: 'S', icon: 'daggers', side: 'player',
    hp: 17, move: 6, range: 1, minRange: 1, damage: 5, speed: 9, color: '#c084fc', dark: '#7e22ce',
    blurb: 'Backstab +4 · Dash after attacking',
    abilities: [{ id: 'dash', name: 'Dash', hotkey: '1', desc: '+3 move (free after attacking)', cooldown: 1 }],
  },
  arbalest: {
    key: 'arbalest', name: 'Arbalest', glyph: 'A', icon: 'crossbow', side: 'player',
    hp: 15, move: 3, range: 5, minRange: 2, damage: 8, speed: 5, color: '#fb923c', dark: '#9a3412',
    blurb: 'Long bolts · Overwatch shots',
    abilities: [{ id: 'overwatch', name: 'Overwatch', hotkey: '1', desc: 'Reaction shot on enemy move', cooldown: 2 }],
  },
  brute: {
    key: 'brute', name: 'Brute', glyph: 'B', icon: 'club', side: 'enemy',
    hp: 24, move: 4, range: 1, minRange: 1, damage: 8, speed: 3, color: '#ef4444', dark: '#7f1d1d',
    blurb: 'Drowned Court heavy',
    abilities: [],
  },
  hexer: {
    key: 'hexer', name: 'Hexer', glyph: 'H', icon: 'hex', side: 'enemy',
    hp: 14, move: 4, range: 3, minRange: 1, damage: 5, speed: 6, color: '#e879f9', dark: '#86198f',
    blurb: 'Poison bolts from range',
    abilities: [{ id: 'poison', name: 'Poison', hotkey: '', desc: 'Hits poison for 2/round', cooldown: 0 }],
  },
  stalker: {
    key: 'stalker', name: 'Stalker', glyph: 'K', icon: 'claws', side: 'enemy',
    hp: 16, move: 6, range: 1, minRange: 1, damage: 6, speed: 8, color: '#fb7185', dark: '#881337',
    blurb: 'Fast flanker of the Court',
    abilities: [],
  },
  bulwark: {
    key: 'bulwark', name: 'Bulwark', glyph: 'U', icon: 'tower', side: 'enemy',
    hp: 32, move: 3, range: 1, minRange: 1, damage: 6, speed: 2, color: '#94a3b8', dark: '#334155',
    blurb: 'A walking drowned gate',
    abilities: [{ id: 'shieldwall', name: 'Shieldwall', hotkey: '', desc: 'Adjacent allies −40% to be hit', cooldown: 2 }],
  },
  spitter: {
    key: 'spitter', name: 'Spitter', glyph: 'P', icon: 'spit', side: 'enemy',
    hp: 15, move: 4, range: 3, minRange: 2, damage: 5, speed: 5, color: '#84cc16', dark: '#3f6212',
    blurb: 'Splashing acid globes',
    abilities: [{ id: 'splash', name: 'Splash', hotkey: '', desc: 'Hits splash to neighbours', cooldown: 0 }],
  },
};

export const SQUAD_ORDER = ['warden', 'lancer', 'tidecaller', 'skirmisher', 'arbalest'];

const HERO_NAMES = { warden: 'Mara', lancer: 'Caspian', tidecaller: 'Isolde', skirmisher: 'Fen', arbalest: 'Odette' };
const COURT_NAMES = ['Vex', 'Morla', 'Silt', 'Ghar', 'Nixie', 'Umber', 'Thren'];

let nextUnitId = 1;

export function makeUnit(classKey, x, y, nameIndex = 0) {
  const cls = CLASSES[classKey];
  return {
    id: nextUnitId++,
    classKey,
    name: cls.side === 'player' ? HERO_NAMES[classKey] : COURT_NAMES[nameIndex % COURT_NAMES.length],
    side: cls.side,
    x, y,
    drawX: x, drawY: y,
    hp: cls.hp, maxHp: cls.hp,
    ap: 0,
    facing: cls.side === 'player' ? 1 : -1,
    poison: 0,
    shieldwall: 0,
    overwatch: false,
    dashed: false,
    cooldowns: {},
    alive: true,
    flash: 0,
    lunge: 0,
    lungeDx: 0, lungeDy: 0,
  };
}

export function resetUnitIds() { nextUnitId = 1; }

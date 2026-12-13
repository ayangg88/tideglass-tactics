// Terrain definitions and the two mission maps of the flooded archipelago.
// Legend chars: . shallows  R glass reef  K kelp  ~ deep channel  B beacon  P tide pool

export const BOARD_W = 12;
export const BOARD_H = 9;
export const TILE = 70;

export const TERRAIN = {
  '.': { key: 'shallows', name: 'Shallows', moveCost: 1, cover: 0, passable: true },
  R: { key: 'reef', name: 'Glass reef', moveCost: 1, cover: 25, passable: true },
  K: { key: 'kelp', name: 'Kelp forest', moveCost: 2, cover: 25, passable: true },
  '~': { key: 'deep', name: 'Deep channel', moveCost: 99, cover: 0, passable: false },
  B: { key: 'beacon', name: 'Beacon high ground', moveCost: 1, cover: 0, passable: true, highGround: true },
  P: { key: 'pool', name: 'Tide pool', moveCost: 1, cover: 0, passable: true, heals: 2 },
};

export const MAPS = [
  {
    id: 1,
    name: 'Mission 1 · The Sunken Causeway',
    shortName: 'The Sunken Causeway',
    par: 6,
    intro: 'The causeway drowned a century ago. Cross the glass reefs and break the Drowned Court patrol holding the far shore.',
    rows: [
      '..R..~~..K..',
      '.K...~~.R.B.',
      '...R.~~.....',
      '.P......R...',
      '.....~~..K..',
      '..K..~~.....',
      '....R....P..',
      '.B...~~.R.K.',
      '..R..~~.....',
    ],
    playerStarts: [[1, 1], [2, 3], [0, 4], [1, 6], [0, 7]],
    enemyStarts: [
      ['brute', 8, 2], ['hexer', 10, 1], ['stalker', 9, 4],
      ['bulwark', 8, 6], ['spitter', 10, 7], ['stalker', 7, 4],
    ],
  },
  {
    id: 2,
    name: 'Mission 2 · Beacon of the Ninth Tide',
    shortName: 'Beacon of the Ninth Tide',
    par: 7,
    intro: 'Light the ninth beacon. The Court has gathered its strongest dead around the plinth — take the high ground and hold it.',
    rows: [
      '.K..R....R..',
      '...~~..K..B.',
      '.R.~~.......',
      '....~~.R.K..',
      '.P....B.....',
      '..K.~~...R..',
      '....~~..P...',
      '.B..~~.K..R.',
      '..R....K....',
    ],
    playerStarts: [[0, 1], [1, 3], [0, 5], [2, 6], [1, 8]],
    enemyStarts: [
      ['bulwark', 7, 4], ['brute', 8, 3], ['hexer', 10, 2], ['stalker', 9, 5],
      ['spitter', 10, 6], ['stalker', 7, 7], ['hexer', 11, 4],
    ],
  },
];

export function tileAt(map, x, y) {
  if (x < 0 || y < 0 || x >= BOARD_W || y >= BOARD_H) return null;
  return TERRAIN[map.rows[y][x]];
}

export function tileCharAt(map, x, y) {
  if (x < 0 || y < 0 || x >= BOARD_W || y >= BOARD_H) return '~';
  return map.rows[y][x];
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

// Deterministic per-tile hash so terrain decoration is stable between frames.
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

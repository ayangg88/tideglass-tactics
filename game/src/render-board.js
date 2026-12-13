// Canvas rendering: terrain art, range overlays, unit silhouettes, effects.
// Everything is drawn in code — no images, no fonts beyond the system stack.

import { BOARD_W, BOARD_H, TILE, tileCharAt, tileHash } from './board-maps.js';
import { CLASSES } from './unit-classes.js';
import { currentUnit, reachableForCurrent } from './game-state.js';
import { attackTilesFrom, unitAt } from './enemy-ai.js';
import { inWeaponRange } from './combat-rules.js';

const px = (v) => v * TILE;

export function drawBoard(ctx, state) {
  ctx.save();
  ctx.clearRect(0, 0, BOARD_W * TILE, BOARD_H * TILE);
  if (state.shake > 0) {
    const s = state.shake * 14;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  for (let y = 0; y < BOARD_H; y++) {
    for (let x = 0; x < BOARD_W; x++) drawTerrainTile(ctx, state, x, y);
  }
  drawOverlays(ctx, state);
  drawGrid(ctx);
  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.drawY - b.drawY);
  for (const unit of sorted) drawUnit(ctx, state, unit);
  drawProjectiles(ctx, state);
  drawParticles(ctx, state);
  drawFloaters(ctx, state);
  ctx.restore();
  drawVignette(ctx);
}

function drawTerrainTile(ctx, state, x, y) {
  const ch = tileCharAt(state.map, x, y);
  const X = px(x); const Y = px(y);
  const h1 = tileHash(x, y, 1); const h2 = tileHash(x, y, 2); const h3 = tileHash(x, y, 3);
  const wave = Math.sin(state.time * 1.4 + x * 0.9 + y * 1.3) * 0.5 + 0.5;

  // Base water: shallows get lighter toward the top of the board.
  const grad = ctx.createLinearGradient(X, Y, X, Y + TILE);
  if (ch === '~') { grad.addColorStop(0, '#07304a'); grad.addColorStop(1, '#041e33'); }
  else if (ch === 'K') { grad.addColorStop(0, '#14635a'); grad.addColorStop(1, '#0c4a44'); }
  else if (ch === 'P') { grad.addColorStop(0, '#1a8a9e'); grad.addColorStop(1, '#12707f'); }
  else { grad.addColorStop(0, h1 > 0.5 ? '#1d7d9e' : '#1a7494'); grad.addColorStop(1, '#14617f'); }
  ctx.fillStyle = grad;
  ctx.fillRect(X, Y, TILE, TILE);

  // Sunlit caustic ripples on shallow water.
  if (ch !== '~') {
    ctx.strokeStyle = `rgba(190,242,255,${0.10 + wave * 0.10})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const ry = Y + 14 + i * 30 + h2 * 12;
      ctx.beginPath();
      ctx.moveTo(X + 6, ry);
      ctx.quadraticCurveTo(X + 24, ry - 5 - wave * 3, X + 42, ry);
      ctx.quadraticCurveTo(X + 54, ry + 4, X + 64, ry - 2);
      ctx.stroke();
    }
    // Sandy/glass flecks on the flooded floor.
    ctx.fillStyle = 'rgba(254,243,199,0.20)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(X + 10 + tileHash(x, y, 10 + i) * 50, Y + 10 + tileHash(x, y, 20 + i) * 50, 5 + h3 * 5, 2.4, h1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (ch === '~') {
    // Deep channel: dark trench with a faint current line.
    ctx.fillStyle = 'rgba(2,12,24,0.55)';
    ctx.beginPath();
    ctx.ellipse(X + 35, Y + 35, 30, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(125,211,252,${0.14 + wave * 0.12})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(X + 8, Y + 26 + h1 * 16);
    ctx.quadraticCurveTo(X + 35, Y + 18 + h2 * 20, X + 62, Y + 30 + h3 * 12);
    ctx.stroke();
    ctx.fillStyle = 'rgba(186,230,253,0.5)';
    ctx.font = '700 11px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('DEEP', X + 35, Y + 63);
  } else if (ch === 'R') {
    // Glass reef: pale crystal shards catching the light.
    for (let i = 0; i < 5; i++) {
      const sx = X + 10 + tileHash(x, y, 30 + i) * 48;
      const sy = Y + 34 + tileHash(x, y, 40 + i) * 26;
      const sh = 16 + tileHash(x, y, 50 + i) * 22;
      const lean = (tileHash(x, y, 60 + i) - 0.5) * 12;
      ctx.beginPath();
      ctx.moveTo(sx - 7, sy);
      ctx.lineTo(sx + lean, sy - sh);
      ctx.lineTo(sx + 8, sy);
      ctx.closePath();
      const shardGrad = ctx.createLinearGradient(sx, sy - sh, sx, sy);
      shardGrad.addColorStop(0, 'rgba(240,253,255,0.95)');
      shardGrad.addColorStop(1, 'rgba(125,211,252,0.55)');
      ctx.fillStyle = shardGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(224,242,254,0.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    drawCoverTag(ctx, X, Y, 'COVER');
  } else if (ch === 'K') {
    // Kelp forest: swaying green fronds with amber bulbs.
    for (let i = 0; i < 6; i++) {
      const kx = X + 9 + i * 10 + h1 * 4;
      const sway = Math.sin(state.time * 1.8 + x + i * 1.7) * 4;
      ctx.strokeStyle = i % 2 ? '#22c55e' : '#15803d';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(kx, Y + 64);
      ctx.quadraticCurveTo(kx - 6, Y + 40, kx + sway, Y + 14 + tileHash(x, y, 70 + i) * 14);
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(kx + sway * 0.6, Y + 34 + tileHash(x, y, 80 + i) * 16, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    drawCoverTag(ctx, X, Y, 'KELP');
  } else if (ch === 'B') {
    // Beacon high ground: golden plinth with a glowing flame.
    ctx.fillStyle = '#8a6a2f';
    ctx.beginPath(); ctx.ellipse(X + 35, Y + 50, 27, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9973f';
    ctx.beginPath(); ctx.ellipse(X + 35, Y + 44, 23, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8bc62';
    ctx.fillRect(X + 26, Y + 26, 18, 18);
    ctx.strokeStyle = '#7c5a10'; ctx.lineWidth = 1.5; ctx.strokeRect(X + 26, Y + 26, 18, 18);
    const flicker = 1 + Math.sin(state.time * 7 + x) * 0.14;
    const flame = ctx.createRadialGradient(X + 35, Y + 18, 2, X + 35, Y + 18, 20 * flicker);
    flame.addColorStop(0, 'rgba(255,240,180,0.95)');
    flame.addColorStop(0.45, 'rgba(251,191,36,0.75)');
    flame.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = flame;
    ctx.beginPath(); ctx.arc(X + 35, Y + 18, 20 * flicker, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff7d6';
    ctx.beginPath();
    ctx.moveTo(X + 35, Y + 6); ctx.quadraticCurveTo(X + 42, Y + 17, X + 35, Y + 25);
    ctx.quadraticCurveTo(X + 28, Y + 17, X + 35, Y + 6);
    ctx.fill();
    drawCoverTag(ctx, X, Y, '+RANGE');
  } else if (ch === 'P') {
    // Tide pool: luminous mint rings.
    for (let i = 0; i < 3; i++) {
      const r = 10 + i * 8 + wave * 2;
      ctx.strokeStyle = `rgba(94,234,212,${0.75 - i * 0.2})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(X + 35, Y + 36, r + 6, r * 0.72, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(204,251,241,0.85)';
    ctx.font = '900 15px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('+2', X + 35, Y + 41);
  }
}

function drawCoverTag(ctx, X, Y, text) {
  ctx.font = '800 9px system-ui';
  ctx.textAlign = 'left';
  const w = ctx.measureText(text).width + 8;
  ctx.fillStyle = 'rgba(3,20,29,0.62)';
  ctx.beginPath(); ctx.roundRect(X + 3, Y + 3, w, 13, 4); ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.fillText(text, X + 7, Y + 13);
}

function drawGrid(ctx) {
  ctx.strokeStyle = 'rgba(224,242,254,0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= BOARD_W; x++) {
    ctx.beginPath(); ctx.moveTo(px(x) + 0.5, 0); ctx.lineTo(px(x) + 0.5, BOARD_H * TILE); ctx.stroke();
  }
  for (let y = 0; y <= BOARD_H; y++) {
    ctx.beginPath(); ctx.moveTo(0, px(y) + 0.5); ctx.lineTo(BOARD_W * TILE, px(y) + 0.5); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(224,242,254,0.55)';
  ctx.font = '700 10px system-ui';
  ctx.textAlign = 'center';
  for (let x = 0; x < BOARD_W; x++) ctx.fillText(String.fromCharCode(65 + x), px(x) + 35, 12);
}

function tileOverlay(ctx, x, y, fill, stroke) {
  ctx.fillStyle = fill;
  ctx.fillRect(px(x) + 2, px(y) + 2, TILE - 4, TILE - 4);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(px(x) + 3, px(y) + 3, TILE - 6, TILE - 6);
  }
}

function drawOverlays(ctx, state) {
  const unit = currentUnit(state);
  // Auras first so they sit under everything else.
  for (const u of state.units) {
    if (!u.alive) continue;
    if (u.shieldwall > 0) {
      ctx.strokeStyle = 'rgba(125,211,252,0.9)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath(); ctx.arc(px(u.x) + 35, px(u.y) + 35, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        tileOverlay(ctx, u.x + dx, u.y + dy, 'rgba(56,189,248,0.16)', null);
      }
    }
    if (u.overwatch) {
      for (const t of attackTilesFrom(state, u)) {
        tileOverlay(ctx, t.x, t.y, 'rgba(251,146,60,0.24)', 'rgba(251,146,60,0.30)');
      }
      ctx.strokeStyle = 'rgba(251,146,60,0.95)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(px(u.x) + 35, px(u.y) + 35, 40, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (state.phase !== 'playing' || !unit) return;

  if (unit.side === 'player' && !state.busy) {
    // Red attack range (translucent — board stays readable underneath).
    if (unit.ap >= 1 && !state.targeting) {
      for (const t of attackTilesFrom(state, unit)) {
        const occupant = unitAt(state, t.x, t.y);
        if (occupant && occupant.side === 'enemy') {
          tileOverlay(ctx, t.x, t.y, 'rgba(239,68,68,0.42)', 'rgba(248,113,113,0.95)');
        } else if (!occupant) {
          tileOverlay(ctx, t.x, t.y, 'rgba(239,68,68,0.21)', 'rgba(248,113,113,0.28)');
        }
      }
    }
    // Blue move range.
    const reach = reachableForCurrent(state);
    for (const node of reach.values()) {
      tileOverlay(ctx, node.x, node.y, 'rgba(56,189,248,0.30)', 'rgba(125,211,252,0.55)');
      ctx.fillStyle = 'rgba(224,242,254,0.9)';
      ctx.beginPath(); ctx.arc(px(node.x) + 35, px(node.y) + 58, 3, 0, Math.PI * 2); ctx.fill();
    }
    // Ability targeting tiles.
    if (state.targeting === 'mend' || state.targeting === 'surge' || state.targeting === 'pierce') {
      const wantSide = state.targeting === 'mend' ? 'player' : 'enemy';
      const range = state.targeting === 'pierce' ? 2 : 3;
      const color = state.targeting === 'mend' ? '74,222,128' : '251,191,36';
      for (let y = 0; y < BOARD_H; y++) {
        for (let x = 0; x < BOARD_W; x++) {
          const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
          if (d >= 1 && d <= range) tileOverlay(ctx, x, y, `rgba(${color},0.34)`, `rgba(${color},0.45)`);
        }
      }
      for (const u of state.units) {
        if (u.alive && u.side === wantSide
          && Math.abs(u.x - unit.x) + Math.abs(u.y - unit.y) <= range) {
          tileOverlay(ctx, u.x, u.y, `rgba(${color},0.38)`, `rgba(${color},1)`);
        }
      }
      if (state.targeting === 'pierce' && state.hover) {
        const dx = Math.sign(state.hover.x - unit.x);
        const dy = Math.sign(state.hover.y - unit.y);
        if (dx || dy) {
          ctx.strokeStyle = 'rgba(242,193,78,0.95)';
          ctx.lineWidth = 5;
          ctx.setLineDash([9, 6]);
          ctx.beginPath();
          ctx.moveTo(px(unit.x) + 35, px(unit.y) + 35);
          ctx.lineTo(px(unit.x + dx * 3) + 35, px(unit.y + dy * 3) + 35);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }
    // Path preview dots to the hovered move tile.
    if (state.hover) {
      const node = reach.get(state.hover.y * BOARD_W + state.hover.x);
      if (node) {
        ctx.fillStyle = '#fff';
        const points = [{ x: unit.x, y: unit.y }, ...node.path];
        for (const p of points) {
          ctx.beginPath(); ctx.arc(px(p.x) + 35, px(p.y) + 35, 5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 2; ctx.stroke();
        }
        ctx.font = '900 13px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#082f49';
        const label = `${node.cost} move`;
        const w = ctx.measureText(label).width + 12;
        ctx.beginPath(); ctx.roundRect(px(node.x) + 35 - w / 2, px(node.y) + 4, w, 19, 6);
        ctx.fillStyle = 'rgba(224,242,254,0.95)'; ctx.fill();
        ctx.fillStyle = '#082f49';
        ctx.fillText(label, px(node.x) + 35, px(node.y) + 18);
      }
    }
  }
  // Hover + keyboard cursor.
  if (state.hover) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(px(state.hover.x) + 2, px(state.hover.y) + 2, TILE - 4, TILE - 4);
  }
  if (state.cursor && unit.side === 'player') {
    ctx.strokeStyle = 'rgba(242,193,78,0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(px(state.cursor.x) + 6, px(state.cursor.y) + 6, TILE - 12, TILE - 12);
    ctx.setLineDash([]);
  }
  // Preview target bracket.
  if (state.previewId) {
    const target = state.units.find((u) => u.id === state.previewId);
    if (target && target.alive) {
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 3.5;
      const X = px(target.x); const Y = px(target.y);
      for (const [cx, cy, sx, sy] of [[X + 4, Y + 4, 1, 1], [X + 66, Y + 4, -1, 1], [X + 4, Y + 66, 1, -1], [X + 66, Y + 66, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * 14, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + sy * 14);
        ctx.stroke();
      }
    }
  }
}

function drawUnit(ctx, state, unit) {
  const cls = CLASSES[unit.classKey];
  const unit0 = currentUnit(state);
  const isCurrent = unit0 && unit0.id === unit.id && state.phase === 'playing';
  let cx = px(unit.drawX) + 35;
  let cy = px(unit.drawY) + 38;
  if (unit.lunge > 0) {
    const k = Math.sin((0.28 - unit.lunge) / 0.28 * Math.PI) * 13;
    cx += unit.lungeDx * k; cy += unit.lungeDy * k;
  }
  const bob = Math.sin(state.time * 2.2 + unit.id * 1.7) * 1.6;

  // Selection ring.
  if (isCurrent) {
    const pulse = 30 + Math.sin(state.time * 5) * 3;
    ctx.strokeStyle = unit.side === 'player' ? '#f2c14e' : '#f87171';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(cx, cy + 16, pulse, pulse * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = unit.side === 'player' ? '#f2c14e' : '#f87171';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - 46); ctx.lineTo(cx + 8, cy - 46); ctx.lineTo(cx, cy - 35);
    ctx.closePath(); ctx.fill();
  }
  // Water shadow + ripple.
  ctx.fillStyle = 'rgba(2,20,32,0.45)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 17, 24, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(186,230,253,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(cx, cy + 17, 27 + Math.sin(state.time * 2 + unit.id) * 2, 10, 0, 0, Math.PI * 2); ctx.stroke();

  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(unit.facing, 1);
  drawSilhouette(ctx, unit, cls);
  ctx.restore();

  if (unit.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${unit.flash * 1.6})`;
    ctx.beginPath(); ctx.arc(cx, cy + bob, 25, 0, Math.PI * 2); ctx.fill();
  }

  // HP bar + AP pips.
  const barW = 50; const barX = cx - barW / 2; const barY = cy - 40;
  ctx.fillStyle = 'rgba(2,16,26,0.82)';
  ctx.beginPath(); ctx.roundRect(barX - 2, barY - 2, barW + 4, 13, 5); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = unit.side === 'player' ? (frac > 0.35 ? '#4ade80' : '#fbbf24') : '#f87171';
  if (frac > 0) { ctx.beginPath(); ctx.roundRect(barX, barY, barW * frac, 9, 4); ctx.fill(); }
  ctx.fillStyle = '#fff';
  ctx.font = '900 9.5px system-ui';
  ctx.textAlign = 'center';
  ctx.fillText(`${unit.hp}/${unit.maxHp}`, cx, barY + 8.5);
  if (unit.side === 'player' && isCurrent) {
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < unit.ap ? '#f2c14e' : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(cx - 8 + i * 16, barY - 8, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7c5a10'; ctx.lineWidth = 1.2; ctx.stroke();
    }
  }
  // Class initial badge.
  ctx.fillStyle = cls.dark;
  ctx.beginPath(); ctx.arc(cx + 21, cy + 15, 11, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = cls.color; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '900 12px system-ui';
  ctx.fillText(cls.glyph, cx + 21, cy + 19.5);
  // Status tags.
  const tags = [];
  if (unit.poison > 0) tags.push(['☠', '#a3e635']);
  if (unit.shieldwall > 0) tags.push(['⛨', '#7dd3fc']);
  if (unit.overwatch) tags.push(['◎', '#fb923c']);
  tags.forEach(([glyph, color], i) => {
    ctx.fillStyle = 'rgba(2,16,26,0.85)';
    ctx.beginPath(); ctx.arc(cx - 22, cy - 8 + i * 17, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.font = '900 11px system-ui';
    ctx.fillText(glyph, cx - 22, cy - 4 + i * 17);
  });
}

// Distinct top-down silhouettes per class, drawn facing +x.
function drawSilhouette(ctx, unit, cls) {
  const body = (w, h, color) => {
    const g = ctx.createRadialGradient(-6, -10, 4, 0, 0, 30);
    g.addColorStop(0, color);
    g.addColorStop(0.55, color);
    g.addColorStop(1, cls.dark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 2, w, h, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(2,20,32,0.75)'; ctx.lineWidth = 2; ctx.stroke();
  };
  const head = (r = 7.5, skin = '#f2c9a0') => {
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(2, -13, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(2,20,32,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
  };
  ctx.lineCap = 'round';
  switch (cls.icon) {
    case 'shield': {
      body(19, 20, cls.color); head(9);
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.moveTo(10, -18); ctx.lineTo(26, -12); ctx.lineTo(26, 8);
      ctx.quadraticCurveTo(26, 20, 16, 24); ctx.quadraticCurveTo(8, 18, 9, 4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(17, 2, 5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'lance': {
      body(16, 19, cls.color); head(8.5);
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.moveTo(-4, -22); ctx.lineTo(3, -30); ctx.lineTo(8, -21); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#92400e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-14, 14); ctx.lineTo(30, -14); ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.moveTo(30, -14); ctx.lineTo(42, -20); ctx.lineTo(33, -7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath(); ctx.moveTo(24, -10); ctx.lineTo(14, -2); ctx.lineTo(26, -3); ctx.closePath(); ctx.fill();
      break;
    }
    case 'staff': {
      body(15, 20, cls.color); head(8.5);
      ctx.strokeStyle = '#0f766e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(20, -24); ctx.stroke();
      ctx.strokeStyle = '#5eead4'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(21, -27, 8, Math.PI * 0.2, Math.PI * 1.7); ctx.stroke();
      ctx.fillStyle = '#99f6e4';
      ctx.beginPath(); ctx.arc(21, -27, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(94,234,212,0.8)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-16, 8); ctx.quadraticCurveTo(-6, 0, 4, 8); ctx.quadraticCurveTo(12, 14, 18, 8); ctx.stroke();
      break;
    }
    case 'daggers': {
      body(14, 17, cls.color); head(8);
      ctx.fillStyle = '#581c87';
      ctx.beginPath(); ctx.arc(1, -15, 9.5, Math.PI, Math.PI * 2); ctx.fill();
      for (const s of [-1, 1]) {
        ctx.strokeStyle = '#e9d5ff'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.moveTo(10, s * 12); ctx.lineTo(26, s * 20); ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(26, s * 20); ctx.lineTo(34, s * 25); ctx.lineTo(24, s * 14);
        ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'crossbow': {
      body(15, 18, cls.color); head(8.5);
      ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(30, 0); ctx.stroke();
      ctx.strokeStyle = '#9a3412'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(26, -18); ctx.quadraticCurveTo(34, 0, 26, 18); ctx.stroke();
      ctx.strokeStyle = '#e7e5e4'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(26, -18); ctx.lineTo(14, 0); ctx.lineTo(26, 18); ctx.stroke();
      ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(36, 0); ctx.stroke();
      break;
    }
    case 'club': {
      body(21, 22, cls.color); head(10, '#cbd5e1');
      ctx.strokeStyle = '#57534e'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(14, 10); ctx.lineTo(30, -16); ctx.stroke();
      ctx.fillStyle = '#78716c';
      ctx.beginPath(); ctx.arc(31, -18, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e7e5e4';
      for (const [sx, sy] of [[26, -24], [36, -22], [33, -11]]) {
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 3, sy - 6); ctx.lineTo(sx + 6, sy); ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'hex': {
      body(15, 20, cls.color);
      ctx.fillStyle = '#4a044e';
      ctx.beginPath();
      ctx.moveTo(-9, -8); ctx.quadraticCurveTo(0, -30, 12, -10); ctx.quadraticCurveTo(4, -2, -9, -8);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f0abfc';
      ctx.beginPath(); ctx.arc(3, -12, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(10, -12, 3.2, 0, Math.PI * 2); ctx.fill();
      const orb = ctx.createRadialGradient(22, -16, 1, 22, -16, 11);
      orb.addColorStop(0, '#fdf4ff'); orb.addColorStop(1, 'rgba(217,70,239,0.15)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.arc(22, -16, 11, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'claws': {
      body(14, 16, cls.color); head(8, '#e2e8f0');
      ctx.fillStyle = '#881337';
      ctx.beginPath(); ctx.moveTo(-6, -20); ctx.lineTo(0, -30); ctx.lineTo(5, -20); ctx.closePath(); ctx.fill();
      for (const s of [-1, 1]) {
        ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(12, s * (8 + i * 5));
          ctx.quadraticCurveTo(24, s * (10 + i * 6), 30, s * (16 + i * 5));
          ctx.stroke();
        }
      }
      break;
    }
    case 'tower': {
      ctx.fillStyle = cls.color;
      ctx.beginPath(); ctx.roundRect(-18, -20, 38, 42, 7); ctx.fill();
      const g = ctx.createLinearGradient(-18, -20, 20, 22);
      g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(15,23,42,0.45)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(-18, -20, 38, 42, 7); ctx.fill();
      ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(-18, -20, 38, 42, 7); ctx.stroke();
      ctx.fillStyle = '#475569';
      for (let i = 0; i < 3; i++) ctx.fillRect(-14 + i * 13, -27, 9, 9);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-8, -8, 6, 10); ctx.fillRect(6, -8, 6, 10);
      ctx.fillStyle = '#334155';
      ctx.beginPath(); ctx.arc(1, 10, 7, Math.PI, 0); ctx.fillRect(-6, 10, 14, 10); ctx.fill();
      break;
    }
    case 'spit': {
      body(17, 18, cls.color); head(9, '#d9f99d');
      ctx.fillStyle = '#65a30d';
      ctx.beginPath(); ctx.ellipse(14, 6, 13, 10, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3f6212'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#bef264';
      ctx.beginPath(); ctx.arc(24, -2, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(18, 12, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#365314'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(8, -16); ctx.quadraticCurveTo(16, -26, 24, -22); ctx.stroke();
      break;
    }
    default:
      body(16, 18, cls.color); head();
  }
}

function drawProjectiles(ctx, state) {
  for (const p of state.projectiles) {
    const k = p.t / p.dur;
    const x = px(p.x0 + (p.x1 - p.x0) * k);
    const y = px(p.y0 + (p.y1 - p.y0) * k) - Math.sin(k * Math.PI) * 34;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - (p.x1 - p.x0) * 9, y - (p.y1 - p.y0) * 9 + 5);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(px(p.x), px(p.y), p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, state) {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const rise = f.t * 34;
    const alpha = f.t < 0.15 ? f.t / 0.15 : Math.max(0, 1 - (f.t - 0.9) / 0.6);
    ctx.globalAlpha = Math.min(1, alpha + 0.25);
    ctx.font = f.big ? '900 19px system-ui' : '800 14px system-ui';
    const x = px(f.x) + 35; const y = px(f.y) + 8 - rise;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(2,16,26,0.9)';
    ctx.strokeText(f.text, x, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, x, y);
  }
  ctx.globalAlpha = 1;
}

function drawVignette(ctx) {
  const g = ctx.createRadialGradient(420, 315, 330, 420, 315, 640);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(1,10,18,0.38)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, BOARD_W * TILE, BOARD_H * TILE);
}

export function tileFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((event.clientX - rect.left) / rect.width * BOARD_W);
  const y = Math.floor((event.clientY - rect.top) / rect.height * BOARD_H);
  if (x < 0 || y < 0 || x >= BOARD_W || y >= BOARD_H) return null;
  return { x, y };
}

export { inWeaponRange };

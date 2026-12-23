import { isWallActive } from './geometry';
import type { BiomeId, Enemy, LevelDef, Phase, Vec2 } from './types';

function seededRng(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface BiomePalette {
  baseA: string;
  baseB: string;
  mortar: string;
  bevel: string;
  accent: string;
  decal: string;
  wallTop: string;
  wallFront: string;
  wallTrim: string;
  wallCap: string;
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  tundra: {
    baseA: '#182233',
    baseB: '#1d293d',
    mortar: 'rgba(8, 13, 24, 0.72)',
    bevel: 'rgba(186, 230, 253, 0.08)',
    accent: 'rgba(56, 189, 248, 0.22)',
    decal: 'rgba(224, 242, 254, 0.16)',
    wallTop: '#2c3d57',
    wallFront: '#1a2536',
    wallTrim: '#7dd3fc',
    wallCap: 'rgba(224, 242, 254, 0.65)',
  },
  chernobog: {
    baseA: '#231e24',
    baseB: '#292229',
    mortar: 'rgba(10, 8, 12, 0.78)',
    bevel: 'rgba(253, 224, 71, 0.06)',
    accent: 'rgba(245, 158, 11, 0.26)',
    decal: 'rgba(250, 204, 21, 0.20)',
    wallTop: '#3e353d',
    wallFront: '#221c22',
    wallTrim: '#f59e0b',
    wallCap: 'rgba(253, 224, 71, 0.35)',
  },
  sarkaz: {
    baseA: '#241517',
    baseB: '#2d1a1c',
    mortar: 'rgba(10, 4, 6, 0.84)',
    bevel: 'rgba(249, 115, 22, 0.09)',
    accent: 'rgba(192, 132, 252, 0.26)',
    decal: 'rgba(251, 146, 60, 0.24)',
    wallTop: '#472a28',
    wallFront: '#261414',
    wallTrim: '#f97316',
    wallCap: 'rgba(192, 132, 252, 0.5)',
  },
  glacier: {
    baseA: '#0f2537',
    baseB: '#142f44',
    mortar: 'rgba(4, 15, 28, 0.74)',
    bevel: 'rgba(165, 243, 252, 0.14)',
    accent: 'rgba(34, 211, 238, 0.3)',
    decal: 'rgba(165, 243, 252, 0.22)',
    wallTop: '#1f4e68',
    wallFront: '#0f2d40',
    wallTrim: '#22d3ee',
    wallCap: 'rgba(207, 250, 254, 0.78)',
  },
  citadel: {
    baseA: '#1c1524',
    baseB: '#23192c',
    mortar: 'rgba(8, 5, 12, 0.82)',
    bevel: 'rgba(245, 158, 11, 0.09)',
    accent: 'rgba(225, 29, 72, 0.28)',
    decal: 'rgba(245, 158, 11, 0.22)',
    wallTop: '#3a2942',
    wallFront: '#1f1526',
    wallTrim: '#f59e0b',
    wallCap: 'rgba(244, 63, 94, 0.45)',
  },
};

function drawHazardStripeRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorA: string,
  colorB: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = colorA;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = colorB;
  const step = 12;
  for (let i = -h; i < w + h; i += step * 2) {
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + step, y);
    ctx.lineTo(x + i + step - h, y + h);
    ctx.lineTo(x + i - h, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Pre-renders an entire textured architectural floor canvas for a level
 * (cached once per level load for silky 60fps performance on iPhone & Mac).
 */
export function buildLevelFloorCache(level: LevelDef): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = level.width;
  c.height = level.height;
  const ctx = c.getContext('2d')!;
  const pal = BIOME_PALETTES[level.biome];
  const rng = seededRng(`${level.id}-${level.biome}`);

  // Deep surround outside arena perimeter
  ctx.fillStyle = '#090b10';
  ctx.fillRect(0, 0, level.width, level.height);

  // Arena floor tile grid (56x56 Arknights tactical deployment tiles)
  const tile = 56;
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, 24, level.width - 48, level.height - 48);
  ctx.clip();

  for (let y = 24; y < level.height - 24; y += tile) {
    for (let x = 24; x < level.width - 24; x += tile) {
      const ix = Math.floor((x - 24) / tile);
      const iy = Math.floor((y - 24) / tile);
      ctx.fillStyle = (ix + iy) % 2 === 0 ? pal.baseA : pal.baseB;
      ctx.fillRect(x, y, tile, tile);

      // Subtle top/left tile bevel highlight
      ctx.strokeStyle = pal.bevel;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);

      // Mortar seam
      ctx.strokeStyle = pal.mortar;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(x, y, tile, tile);

      // Random industrial floor detailing
      const roll = rng();
      if (roll < 0.16) {
        // Subtle rivet / corner bracket
        ctx.fillStyle = pal.bevel;
        ctx.fillRect(x + 5, y + 5, 3, 3);
        ctx.fillRect(x + tile - 8, y + 5, 3, 3);
        ctx.fillRect(x + 5, y + tile - 8, 3, 3);
        ctx.fillRect(x + tile - 8, y + tile - 8, 3, 3);
      } else if (roll < 0.25 && level.biome === 'tundra') {
        // Drifted snow patch in tile corner
        ctx.fillStyle = 'rgba(224, 242, 254, 0.10)';
        ctx.beginPath();
        ctx.ellipse(
          x + 12 + rng() * 32,
          y + 12 + rng() * 32,
          12 + rng() * 14,
          7 + rng() * 9,
          rng() * Math.PI,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else if (roll < 0.26 && level.biome === 'chernobog') {
        // Scorch crack / grate
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 10, y + 12);
        ctx.lineTo(x + 28, y + 26);
        ctx.lineTo(x + 42, y + 22);
        ctx.stroke();
      } else if (roll < 0.28 && level.biome === 'sarkaz') {
        // Glowing volcanic basalt magma / purple Originium fissure
        ctx.strokeStyle = roll < 0.19 ? 'rgba(249, 115, 22, 0.34)' : 'rgba(192, 132, 252, 0.32)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(x + rng() * 14, y + 6);
        ctx.lineTo(x + 26 + (rng() - 0.5) * 14, y + 28);
        ctx.lineTo(x + 42 + rng() * 10, y + tile - 4);
        ctx.stroke();
      } else if (roll < 0.30 && level.biome === 'glacier') {
        // Crystalline cyan ice fracture lines
        ctx.strokeStyle = 'rgba(165, 243, 252, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 6, y + rng() * 18);
        ctx.lineTo(x + 30, y + 26 + (rng() - 0.5) * 12);
        ctx.lineTo(x + tile - 4, y + 40);
        ctx.moveTo(x + 30, y + 26);
        ctx.lineTo(x + 20, y + tile - 4);
        ctx.stroke();
      } else if (roll < 0.24 && level.biome === 'citadel') {
        // Glowing Originium floor vein inlay
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y + tile * 0.5);
        ctx.lineTo(x + tile * 0.38, y + tile * 0.5);
        ctx.lineTo(x + tile * 0.62, y + tile * 0.25);
        ctx.lineTo(x + tile, y + tile * 0.25);
        ctx.stroke();
      }
    }
  }

  // Painted Arknights tactical deployment markings & operation code stencil
  ctx.save();
  ctx.fillStyle = pal.decal;
  ctx.font = '800 54px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(level.code, 48, 42);
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${level.subtitle} // ${level.biome.toUpperCase()}`, 50, 102);
  ctx.restore();

  // Hazard strips beneath spawn pad & around gates
  drawHazardStripeRect(ctx, level.spawn.x - 42, level.spawn.y - 42, 84, 6, '#f59e0b', '#141418');
  drawHazardStripeRect(ctx, level.spawn.x - 42, level.spawn.y + 36, 84, 6, '#f59e0b', '#141418');
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(level.spawn.x - 42, level.spawn.y - 36, 84, 72);

  for (const w of level.walls) {
    if (w.kind === 'gate') {
      const gx = Math.min(w.x1, w.x2) - 10;
      const gy = Math.min(w.y1, w.y2) - 10;
      const gw = Math.abs(w.x2 - w.x1) + 20;
      const gh = Math.abs(w.y2 - w.y1) + 20;
      drawHazardStripeRect(ctx, gx, gy, gw, gh, 'rgba(245,158,11,0.28)', 'rgba(20,20,26,0.45)');
    }
  }

  // Soft ambient floor snowdrifts / ash piles / debris near border corners
  const pileCount = 12;
  for (let i = 0; i < pileCount; i++) {
    const px = 64 + rng() * (level.width - 128);
    const py = 64 + rng() * (level.height - 128);
    const rad = 18 + rng() * 34;
    const gr = ctx.createRadialGradient(px, py, 2, px, py, rad);
    if (level.biome === 'tundra') {
      gr.addColorStop(0, 'rgba(224, 242, 254, 0.14)');
      gr.addColorStop(1, 'rgba(224, 242, 254, 0)');
    } else if (level.biome === 'chernobog') {
      gr.addColorStop(0, 'rgba(245, 158, 11, 0.10)');
      gr.addColorStop(1, 'rgba(245, 158, 11, 0)');
    } else if (level.biome === 'sarkaz') {
      gr.addColorStop(0, i % 2 === 0 ? 'rgba(249, 115, 22, 0.15)' : 'rgba(168, 85, 247, 0.12)');
      gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else if (level.biome === 'glacier') {
      gr.addColorStop(0, 'rgba(34, 211, 238, 0.14)');
      gr.addColorStop(1, 'rgba(34, 211, 238, 0)');
    } else {
      gr.addColorStop(0, 'rgba(225, 29, 72, 0.12)');
      gr.addColorStop(1, 'rgba(225, 29, 72, 0)');
    }
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle decorative steel crates tucked near corners (non-blocking)
  const crateSpots = [
    { x: 42, y: 42 },
    { x: level.width - 70, y: 42 },
    { x: 42, y: level.height - 70 },
    { x: level.width - 70, y: level.height - 70 },
  ];
  for (const sp of crateSpots) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(sp.x + 3, sp.y + 4, 24, 22);
    ctx.fillStyle = pal.wallTop;
    ctx.fillRect(sp.x, sp.y, 24, 20);
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sp.x, sp.y, 24, 20);
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x + 24, sp.y + 20);
    ctx.stroke();
  }

  // Floor contact shadow around perimeter walls
  const edgeGlow = ctx.createRadialGradient(
    level.width * 0.5,
    level.height * 0.5,
    Math.min(level.width, level.height) * 0.25,
    level.width * 0.5,
    level.height * 0.5,
    Math.max(level.width, level.height) * 0.65,
  );
  edgeGlow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edgeGlow.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  ctx.fillStyle = edgeGlow;
  ctx.fillRect(24, 24, level.width - 48, level.height - 48);

  // Subtle floor grid overlay lines around active walls
  for (const w of level.walls) {
    if (!isWallActive(w as never) || w.kind !== 'solid') continue;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1 + 5);
    ctx.lineTo(w.x2, w.y2 + 5);
    ctx.stroke();
  }

  ctx.restore();
  return c;
}

/**
 * Draw articulated Arknights SD Chibi Talulah sprite with:
 * contact shadow, warm firelight glow, swaying Draco tail, billowing crimson-black coat,
 * flowing silver-white hair, curved black dragon horns, amber eyes, and Burning Sword!
 */
export function drawTalulahSprite(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  facing: number,
  time: number,
  moveSpeed: number,
  isDashing: boolean,
  castTimer: number,
  castPhase: Phase,
  inNullZone: boolean,
  hasShield: boolean,
  echoCloakActive: boolean,
): void {
  const dirX = Math.cos(facing) >= -0.15 ? 1 : -1;
  const moving = moveSpeed > 18;
  const bob = moving ? Math.abs(Math.sin(time * 13)) * 3.8 : Math.sin(time * 2.8) * 1.4;
  const stride = moving ? Math.sin(time * 13) * 4.5 : 0;
  const sway = Math.sin(time * 4.2) * 3.2;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Warm flickering sword firelight cast on the floor
  const flicker = 0.88 + 0.12 * Math.sin(time * 17.3);
  const fireColor = inNullZone
    ? 'rgba(167, 139, 250, 0.28)'
    : castPhase === -1 && castTimer > 0
      ? 'rgba(225, 29, 72, 0.36)'
      : 'rgba(245, 158, 11, 0.30)';
  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 145 * flicker);
  halo.addColorStop(0, fireColor);
  halo.addColorStop(0.45, inNullZone ? 'rgba(109, 40, 217, 0.08)' : 'rgba(245, 158, 11, 0.08)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 145 * flicker, 0, Math.PI * 2);
  ctx.fill();

  // Echo Cloak ring (Alina's bookmark)
  if (echoCloakActive) {
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Patriot's Aegis hex shield aura
  if (hasShield) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + time * 0.9;
      const px = Math.cos(a) * 24;
      const py = Math.sin(a) * 24 - 6;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Direction flip for SD character silhouette
  ctx.scale(dirX, 1);
  if (isDashing) {
    ctx.rotate(0.28);
    ctx.globalAlpha = 0.86;
  }

  // Swaying Draco tail with glowing ember tip
  ctx.save();
  ctx.strokeStyle = '#18141c';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, -5 - bob * 0.4);
  ctx.quadraticCurveTo(-18, -2 + sway, -24, -12 + sway * 1.3);
  ctx.stroke();
  ctx.fillStyle = '#f59e0b';
  ctx.shadowColor = '#e11d48';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(-24, -12 + sway * 1.3, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Flowing ash-silver hair & tattered crimson scarf ribbon behind her
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(-9, -22 - bob);
  ctx.quadraticCurveTo(-15 - sway * 0.4, -10 - bob, -13 - sway * 0.65, -2 - bob * 0.4);
  ctx.lineTo(8, -4 - bob * 0.4);
  ctx.lineTo(10, -22 - bob);
  ctx.closePath();
  ctx.fill();

  // Signature floating crimson-red ribbon from her coat collar
  ctx.save();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, -18 - bob);
  ctx.quadraticCurveTo(-16, -24 + sway * 0.6 - bob, -23 - sway * 0.4, -17 + sway - bob);
  ctx.stroke();
  ctx.restore();

  // Animated walking boots
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.roundRect(-6 - stride * 0.45, -3, 5.5, 7, 2);
  ctx.roundRect(1 + stride * 0.45, -3, 5.5, 7, 2);
  ctx.fill();

  // Official black aristocratic dress/coat with billowing red-lined tails
  ctx.fillStyle = '#14141c';
  ctx.beginPath();
  ctx.moveTo(-12 - sway * 0.3, -1 - bob * 0.3);
  ctx.lineTo(-7, -19 - bob);
  ctx.lineTo(7, -19 - bob);
  ctx.lineTo(11, -1 - bob * 0.3);
  ctx.lineTo(6, -4 - bob * 0.3);
  ctx.lineTo(2, -1 - bob * 0.3);
  ctx.lineTo(-4, -4 - bob * 0.3);
  ctx.closePath();
  ctx.fill();
  // Red inner coat lining
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-9, -2.5 - bob * 0.3);
  ctx.lineTo(-4.5, -18 - bob);
  ctx.moveTo(9, -2.5 - bob * 0.3);
  ctx.lineTo(4.5, -18 - bob);
  ctx.stroke();
  // Crisp white collared shirt & red/black ascot tie
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(-5, -19.5 - bob);
  ctx.lineTo(0, -13 - bob);
  ctx.lineTo(5, -19.5 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-1.8, -18.5 - bob);
  ctx.lineTo(1.8, -18.5 - bob);
  ctx.lineTo(2.4, -12.5 - bob);
  ctx.lineTo(0, -10.5 - bob);
  ctx.lineTo(-2.4, -12.5 - bob);
  ctx.closePath();
  ctx.fill();

  // SD Chibi Head (pale warm complexion)
  ctx.fillStyle = '#fcece4';
  ctx.beginPath();
  ctx.arc(0.5, -25 - bob, 10.2, 0, Math.PI * 2);
  ctx.fill();

  // Striking orange-amber Draco eyes
  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.ellipse(-2.5, -24.3 - bob, 1.9, 2.1, 0, 0, Math.PI * 2);
  ctx.ellipse(4.8, -24.3 - bob, 1.9, 2.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-2.1, -24.9 - bob, 0.85, 0, Math.PI * 2);
  ctx.arc(5.2, -24.9 - bob, 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Ash-silver hair with distinct face-framing side intakes
  ctx.fillStyle = '#e5e7eb';
  ctx.beginPath();
  ctx.arc(0, -27.5 - bob, 10.9, Math.PI * 0.9, Math.PI * 2.1);
  ctx.lineTo(10.8, -18.5 - bob); // right intake
  ctx.lineTo(7.4, -22.5 - bob);
  ctx.lineTo(5.8, -26.8 - bob);
  ctx.lineTo(2.2, -21.8 - bob);
  ctx.lineTo(-1.8, -27.2 - bob);
  ctx.lineTo(-5.8, -21.6 - bob);
  ctx.lineTo(-7.8, -23.0 - bob);
  ctx.lineTo(-10.8, -18.5 - bob); // left intake
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Sleek slender swept-back black Draco dragon horns (matching official silhouette!)
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.moveTo(-4.5, -33.5 - bob);
  ctx.lineTo(-11.5, -46.5 - bob);
  ctx.lineTo(-8.0, -34.0 - bob);
  ctx.closePath();
  ctx.moveTo(4.8, -33.5 - bob);
  ctx.lineTo(12.2, -46.5 - bob);
  ctx.lineTo(8.2, -34.0 - bob);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-9.2, -42.5 - bob);
  ctx.lineTo(-6.2, -34.5 - bob);
  ctx.moveTo(9.8, -42.5 - bob);
  ctx.lineTo(6.4, -34.5 - bob);
  ctx.stroke();

  // Ornate Originium Longsword (silver-black blade with crimson fuller)
  ctx.save();
  ctx.translate(9, -12 - bob);
  const swingProg = castTimer > 0 ? 1 - castTimer / 0.28 : 0;
  const swordAngle = castTimer > 0 ? -1.4 + swingProg * 2.9 : -0.35 + Math.sin(time * 3) * 0.08;
  ctx.rotate(swordAngle);
  const bladeColor = castPhase === -1 && castTimer > 0 ? '#f43f5e' : '#f59e0b';
  ctx.shadowColor = bladeColor;
  ctx.shadowBlur = castTimer > 0 ? 18 : 8;
  // Crossguard
  ctx.fillStyle = '#27272a';
  ctx.fillRect(-4.5, -2.5, 9, 2.8);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-1.5, -2.2, 3, 2.2);
  // Long straight metallic blade
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(-1.8, -2.5);
  ctx.lineTo(0, -28);
  ctx.lineTo(1.8, -2.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = bladeColor;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.lineTo(0, -24);
  ctx.stroke();
  ctx.restore();

  // Blazing crescent sword slash arc when casting
  if (castTimer > 0) {
    const sa = castTimer / 0.28;
    const arcColor = castPhase === -1 ? '#f43f5e' : '#fde047';
    ctx.save();
    ctx.strokeStyle = arcColor;
    ctx.globalAlpha = sa * 0.9;
    ctx.shadowColor = arcColor;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 5 * sa + 1;
    ctx.beginPath();
    ctx.arc(4, -14 - bob, 26, -1.2, 1.35);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draw articulated Arknights SD enemy sprites:
 *  - stalker: 乌萨斯重装巡逻兵 (Ursus Vanguard with gas-mask helm, riot shield & halberd)
 *  - resonator: 帝国炮术师 (Imperial Caster with rotating golden Arts seal & Originium staff)
 *  - lurker: 帝国利刃 (Emperor's Blade with Dominion dark mist & twin crimson blades)
 */
export function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  e: Enemy,
  time: number,
  visibility: number,
): void {
  const dirX = Math.cos(e.facing) >= 0 ? 1 : -1;
  const moving = Math.hypot(e.vel.x, e.vel.y) > 10;
  const bob = moving ? Math.abs(Math.sin(time * 10)) * 2.8 : Math.sin(time * 2.4) * 1.1;
  const isStunned = e.stunTimer > 0;
  const isDeaf = e.deafTimer > 0;

  ctx.save();
  ctx.translate(e.pos.x, e.pos.y);
  ctx.globalAlpha = Math.max(0.18, Math.min(1, visibility));

  // Ground contact shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(0, 4, e.radius + 1, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  if (e.kind === 'resonator') {
    // Rotating golden Originium Arts casting seal on the floor
    const chargePct = Math.max(0, Math.min(1, 1 - e.pulseTimer / e.pulseInterval));
    ctx.save();
    ctx.rotate(time * 0.9);
    ctx.strokeStyle = isStunned ? '#fde047' : `rgba(245, 158, 11, ${0.32 + chargePct * 0.6})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(0, 2, 24 + chargePct * 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (e.kind === 'lurker') {
    // Swirling black-crimson Dominion mist pooling around Emperor's Blade
    const mist = ctx.createRadialGradient(0, 2, 4, 0, 2, e.awake ? 42 : 28);
    mist.addColorStop(0, e.awake ? 'rgba(225, 29, 72, 0.36)' : 'rgba(15, 10, 20, 0.58)');
    mist.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.arc(0, 2, e.awake ? 42 : 28, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.scale(dirX, 1);

  if (e.kind === 'stalker') {
    // Ursus Vanguard Patrolman
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-7, -19 - bob, 14, 20);
    // Heavy coat shoulders
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(-10, -20 - bob, 20, 12, 3);
    ctx.fill();
    // Iron gas-mask helmet
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, -26 - bob, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Red visor slit
    ctx.fillStyle = isStunned ? '#fde047' : isDeaf ? '#a78bfa' : '#ef4444';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 8;
    ctx.fillRect(0, -27.5 - bob, 6.5, 2.8);
    ctx.shadowBlur = 0;
    // Steel riot shield with white tactical stripe
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(6, -21 - bob, 7, 20, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = e.state === 'alert' || e.state === 'chase' ? '#ef4444' : '#e2e8f0';
    ctx.fillRect(8, -14 - bob, 3, 7);
    // Halberd behind shoulder
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-7, -2 - bob);
    ctx.lineTo(-10, -34 - bob);
    ctx.stroke();
  } else if (e.kind === 'resonator') {
    // Imperial Arts Caster
    ctx.fillStyle = '#241b2f';
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(-7, -22 - bob);
    ctx.lineTo(7, -22 - bob);
    ctx.lineTo(10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    // Hooded head
    ctx.fillStyle = '#191224';
    ctx.beginPath();
    ctx.arc(0, -26 - bob, 8.8, 0, Math.PI * 2);
    ctx.fill();
    // Glowing caster eye dots
    ctx.fillStyle = isStunned ? '#fde047' : '#fbbf24';
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 9;
    ctx.fillRect(1, -27 - bob, 5, 2.2);
    // Floating amber Originium crystal staff
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(13, -29 - bob);
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(13, -37 - bob);
    ctx.lineTo(17, -30 - bob);
    ctx.lineTo(13, -25 - bob);
    ctx.lineTo(9, -30 - bob);
    ctx.closePath();
    ctx.fill();
  } else if (e.kind === 'hound') {
    // Originium War Hound fallback silhouette
    ctx.fillStyle = '#3f2e28';
    ctx.beginPath();
    ctx.ellipse(0, -10 - bob, 14, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5c3c2e';
    ctx.beginPath();
    ctx.arc(11, -15 - bob, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isStunned ? '#fde047' : '#fb923c';
    ctx.fillRect(13, -17 - bob, 3.5, 2.2);
  } else if (e.kind === 'sniper') {
    // Ursus Marksman fallback silhouette
    ctx.fillStyle = '#27272a';
    ctx.fillRect(-7, -22 - bob, 14, 22);
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(0, -27 - bob, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(1, -28 - bob, 5, 2.2);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-4, -14 - bob);
    ctx.lineTo(22, -14 - bob);
    ctx.stroke();
  } else if (e.kind === 'drone') {
    // Imperial Recon Drone fallback silhouette
    const hover = Math.sin(time * 6) * 5 - 24;
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, hover, 14, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, hover + 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (e.kind === 'boss_patriot') {
    // Patriot giant fallback silhouette
    ctx.fillStyle = '#271e1b';
    ctx.strokeStyle = e.phase === 2 ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-20, -48 - bob, 40, 48, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = e.phase === 2 ? '#fb7185' : '#fde047';
    ctx.fillRect(-6, -40 - bob, 14, 4);
  } else if (e.kind === 'boss_snake') {
    // Black Snake giant fallback silhouette
    ctx.fillStyle = '#160d18';
    ctx.strokeStyle = e.phase === 2 ? '#f43f5e' : '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(-14, -52 - bob);
    ctx.lineTo(14, -52 - bob);
    ctx.lineTo(22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-5, -42 - bob, 10, 3.5);
  } else {
    // Emperor's Blade (帝国利刃)
    ctx.fillStyle = '#0f0c14';
    ctx.beginPath();
    ctx.moveTo(-12, 1);
    ctx.lineTo(-9, -24 - bob);
    ctx.lineTo(9, -24 - bob);
    ctx.lineTo(12, 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = e.awake ? '#e11d48' : '#71717a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Tall imperial helm
    ctx.fillStyle = '#18141c';
    ctx.beginPath();
    ctx.roundRect(-7, -38 - bob, 14, 15, 4);
    ctx.fill();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Iconic crimson glowing T-visor
    ctx.fillStyle = isStunned ? '#fde047' : e.awake ? '#fb7185' : '#9f1239';
    ctx.shadowColor = '#e11d48';
    ctx.shadowBlur = e.awake ? 12 : 4;
    ctx.fillRect(-4, -32 - bob, 8, 2.5);
    ctx.fillRect(-1.2, -32 - bob, 2.4, 7);
    // Twin crimson blades flaring when awakened
    if (e.awake && !isStunned) {
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(9, -12 - bob);
      ctx.lineTo(23, -26 - bob);
      ctx.moveTo(-9, -12 - bob);
      ctx.lineTo(-21, -22 - bob);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Tactical status badge above enemy
  ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  if (isStunned) {
    ctx.fillStyle = '#fde047';
    ctx.fillText('⚡', 0, -45 - bob);
  } else if (isDeaf) {
    ctx.fillStyle = '#c4b5fd';
    ctx.fillText('∅', 0, -45 - bob);
  } else if (e.state === 'chase') {
    ctx.fillStyle = '#ef4444';
    ctx.fillText('!', 0, -45 - bob);
  } else if (e.state === 'alert') {
    ctx.fillStyle = '#f59e0b';
    ctx.fillText('?', 0, -45 - bob);
  }

  ctx.restore();
}

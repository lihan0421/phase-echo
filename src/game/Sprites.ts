import { isWallActive } from './geometry';
import type { BiomeId, Enemy, LevelDef, MapLight, MapProp, Phase, Vec2 } from './types';

export interface LevelSceneCache {
  floorCanvas: HTMLCanvasElement;
  margin: number;
  lights: MapLight[];
  props: MapProp[];
}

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

export const SCENE_MARGIN = 160;

/**
 * Builds a rich Hades-caliber × Arknights 2.5D chamber floor cache:
 * expanded outer chasm framing, elevated cliff parapet, multi-material floor tiles,
 * biome storytelling decals, imperial boss carpet, plus auto-placed dynamic lights & props.
 */
export function buildLevelScene(level: LevelDef): LevelSceneCache {
  const m = SCENE_MARGIN;
  const cw = level.width + m * 2;
  const ch = level.height + m * 2;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext('2d')!;
  const pal = BIOME_PALETTES[level.biome];
  const rng = seededRng(`${level.id}-${level.biome}`);
  const lights: MapLight[] = [];
  const props: MapProp[] = [];

  // 1) OUTER CHASM / ABYSS BACKDROP (Hades floating chamber framing)
  const chasmGrad = ctx.createLinearGradient(0, 0, cw, ch);
  if (level.biome === 'tundra') {
    chasmGrad.addColorStop(0, '#07111f');
    chasmGrad.addColorStop(0.5, '#0d1d33');
    chasmGrad.addColorStop(1, '#060c18');
  } else if (level.biome === 'chernobog') {
    chasmGrad.addColorStop(0, '#0e0a0e');
    chasmGrad.addColorStop(0.5, '#1c1211');
    chasmGrad.addColorStop(1, '#09070a');
  } else if (level.biome === 'sarkaz') {
    chasmGrad.addColorStop(0, '#18080a');
    chasmGrad.addColorStop(0.5, '#2a0f0e');
    chasmGrad.addColorStop(1, '#0f0507');
  } else if (level.biome === 'glacier') {
    chasmGrad.addColorStop(0, '#04121e');
    chasmGrad.addColorStop(0.5, '#0a293d');
    chasmGrad.addColorStop(1, '#030d16');
  } else {
    chasmGrad.addColorStop(0, '#090611');
    chasmGrad.addColorStop(0.5, '#160d24');
    chasmGrad.addColorStop(1, '#07050c');
  }
  ctx.fillStyle = chasmGrad;
  ctx.fillRect(0, 0, cw, ch);

  // Abyss environmental storytelling details outside the elevated platform
  ctx.save();
  if (level.biome === 'sarkaz') {
    // Glowing molten magma rivers threading through the abyss
    for (let i = 0; i < 6; i++) {
      const y = 60 + i * (ch / 6) + (rng() - 0.5) * 80;
      const g = ctx.createLinearGradient(0, y - 34, 0, y + 34);
      g.addColorStop(0, 'rgba(249, 115, 22, 0)');
      g.addColorStop(0.5, 'rgba(249, 115, 22, 0.28)');
      g.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 34, cw, 68);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= cw; x += 90) {
        ctx.lineTo(x, y + Math.sin(x * 0.015 + i * 2) * 18);
      }
      ctx.stroke();
    }
  } else if (level.biome === 'glacier') {
    // Shimmering aurora ribbons deep below the ice shelf
    for (let i = 0; i < 4; i++) {
      const y = 40 + rng() * ch;
      const g = ctx.createLinearGradient(0, y, cw, y + 120);
      g.addColorStop(0, 'rgba(34, 211, 238, 0)');
      g.addColorStop(0.45, 'rgba(34, 211, 238, 0.16)');
      g.addColorStop(0.75, 'rgba(167, 139, 250, 0.12)');
      g.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 40, cw, 110);
    }
  } else if (level.biome === 'chernobog') {
    // Shattered industrial steel girders jutting from smoke-filled chasm
    ctx.strokeStyle = 'rgba(63, 52, 58, 0.45)';
    ctx.lineWidth = 10;
    for (let i = 0; i < 12; i++) {
      const x1 = rng() * cw;
      const y1 = rng() * ch;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + (rng() - 0.5) * 180, y1 + (rng() - 0.5) * 120);
      ctx.stroke();
    }
    const fire = ctx.createRadialGradient(cw * 0.25, ch * 0.85, 20, cw * 0.25, ch * 0.85, 360);
    fire.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
    fire.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = fire;
    ctx.fillRect(0, 0, cw, ch);
  } else if (level.biome === 'citadel') {
    // Grand gothic support buttresses extending into the void
    ctx.fillStyle = 'rgba(28, 19, 36, 0.8)';
    for (let x = m + 60; x < m + level.width - 40; x += 150) {
      ctx.fillRect(x - 18, m + level.height, 36, 120);
      ctx.fillRect(x - 18, m - 120, 36, 120);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 18, m + level.height, 36, 120);
    }
  } else {
    // Tundra distant cliff ridges
    ctx.fillStyle = 'rgba(186, 230, 253, 0.05)';
    for (let i = 0; i < 18; i++) {
      const px = rng() * cw;
      const py = rng() * ch;
      ctx.beginPath();
      ctx.ellipse(px, py, 60 + rng() * 90, 20 + rng() * 35, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Translate origin into level world space
  ctx.save();
  ctx.translate(m, m);

  // 2) ELEVATED CHAMBER CLIFF DROP WALL (58px tall under south edge!)
  const cliffH = 58;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(10, 14, level.width, level.height + cliffH + 14);

  const cliffGrad = ctx.createLinearGradient(0, level.height - 20, 0, level.height + cliffH);
  cliffGrad.addColorStop(0, pal.wallTop);
  cliffGrad.addColorStop(0.28, pal.wallFront);
  cliffGrad.addColorStop(1, '#07080d');
  ctx.fillStyle = cliffGrad;
  ctx.fillRect(16, level.height - 22, level.width - 32, cliffH + 22);

  // Vertical structural ribs along the south cliff facade
  for (let x = 52; x < level.width - 40; x += 68) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(x, level.height - 18, 12, cliffH + 18);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(x + 12, level.height - 18, 2, cliffH + 12);
  }
  // Glowing abyss rim along the bottom edge of the platform
  ctx.fillStyle = pal.wallTrim;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(18, level.height - 20, level.width - 36, 3);
  ctx.globalAlpha = 1;

  // Heavy outer steel/stone parapet apron framing the arena
  ctx.fillStyle = pal.wallFront;
  ctx.fillRect(12, 12, level.width - 24, level.height - 24);
  ctx.strokeStyle = pal.wallCap;
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, level.width - 32, level.height - 32);

  // 3) MULTI-MATERIAL FLOOR DECK (Arknights Tactical Deployment Grid)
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

      // Subtle warm/cool panel variation
      const shade = rng();
      if (shade < 0.25) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      } else if (shade > 0.78) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.09)';
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      }

      // Micro-grain surface texture
      for (let g = 0; g < 6; g++) {
        ctx.fillStyle = g % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x + rng() * (tile - 3), y + rng() * (tile - 3), 2 + rng() * 3, 2);
      }

      // Crisp inner bevel highlight (top/left lit)
      ctx.strokeStyle = pal.bevel;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + tile - 1);
      ctx.lineTo(x + 1, y + 1);
      ctx.lineTo(x + tile - 1, y + 1);
      ctx.stroke();

      // Deep mortar seam
      ctx.strokeStyle = pal.mortar;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x, y, tile, tile);

      // Biome storytelling floor decals
      const roll = rng();
      if (roll < 0.16) {
        ctx.fillStyle = pal.bevel;
        ctx.fillRect(x + 5, y + 5, 3, 3);
        ctx.fillRect(x + tile - 8, y + 5, 3, 3);
        ctx.fillRect(x + 5, y + tile - 8, 3, 3);
        ctx.fillRect(x + tile - 8, y + tile - 8, 3, 3);
      } else if (roll < 0.27 && level.biome === 'tundra') {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.13)';
        ctx.beginPath();
        ctx.ellipse(x + 14 + rng() * 28, y + 14 + rng() * 28, 13 + rng() * 14, 7 + rng() * 9, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      } else if (roll < 0.28 && level.biome === 'chernobog') {
        if (roll < 0.21) {
          // Industrial under-lit furnace grate
          ctx.fillStyle = 'rgba(10, 8, 10, 0.72)';
          ctx.fillRect(x + 8, y + 8, tile - 16, tile - 16);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
          for (let gy = y + 12; gy < y + tile - 12; gy += 7) {
            ctx.fillRect(x + 12, gy, tile - 24, 2.5);
          }
        } else {
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x + 8, y + 10);
          ctx.lineTo(x + 28, y + 26);
          ctx.lineTo(x + 44, y + 20);
          ctx.stroke();
        }
      } else if (roll < 0.3 && level.biome === 'sarkaz') {
        ctx.strokeStyle = roll < 0.22 ? 'rgba(249, 115, 22, 0.45)' : 'rgba(192, 132, 252, 0.38)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + rng() * 14, y + 4);
        ctx.lineTo(x + 26 + (rng() - 0.5) * 14, y + 28);
        ctx.lineTo(x + 44 + rng() * 8, y + tile - 4);
        ctx.stroke();
      } else if (roll < 0.32 && level.biome === 'glacier') {
        ctx.strokeStyle = 'rgba(165, 243, 252, 0.34)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x + 6, y + rng() * 18);
        ctx.lineTo(x + 30, y + 26 + (rng() - 0.5) * 12);
        ctx.lineTo(x + tile - 4, y + 42);
        ctx.moveTo(x + 30, y + 26);
        ctx.lineTo(x + 18, y + tile - 4);
        ctx.stroke();
      } else if (roll < 0.28 && level.biome === 'citadel') {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y + tile * 0.5);
        ctx.lineTo(x + tile * 0.38, y + tile * 0.5);
        ctx.lineTo(x + tile * 0.62, y + tile * 0.25);
        ctx.lineTo(x + tile, y + tile * 0.25);
        ctx.stroke();
      }
    }
  }

  // Grand crimson imperial throne carpet leading toward Bosses in Sarkaz / Citadel Boss Arenas!
  if (level.objectiveType === 'boss') {
    const cy = level.height * 0.5;
    const carpetH = 92;
    ctx.fillStyle = level.biome === 'citadel' ? 'rgba(159, 18, 57, 0.34)' : 'rgba(124, 45, 18, 0.32)';
    ctx.fillRect(level.spawn.x - 10, cy - carpetH * 0.5, level.exit.x - level.spawn.x + 20, carpetH);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.52)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(level.spawn.x - 10, cy - carpetH * 0.5 + 4, level.exit.x - level.spawn.x + 20, carpetH - 8);
    // Ornamental central boss seal medallion
    ctx.save();
    ctx.translate(level.width * 0.5, cy);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.24)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, 140, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle floor directional tactical guide chevrons from spawn toward exit
  const guideAng = Math.atan2(level.exit.y - level.spawn.y, level.exit.x - level.spawn.x);
  ctx.save();
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.2;
  for (let i = 1; i <= 3; i++) {
    const gx = level.spawn.x + Math.cos(guideAng) * (58 + i * 34);
    const gy = level.spawn.y + Math.sin(guideAng) * (58 + i * 34);
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(guideAng);
    ctx.beginPath();
    ctx.moveTo(-6, -10);
    ctx.lineTo(6, 0);
    ctx.lineTo(-6, 10);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Painted Arknights tactical operation code stencil
  ctx.save();
  ctx.fillStyle = pal.decal;
  ctx.font = '800 58px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(level.code, 48, 40);
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`${level.subtitle} // ${level.biome.toUpperCase()}`, 50, 104);
  ctx.restore();

  // Reinforced deployment spawn pad
  drawHazardStripeRect(ctx, level.spawn.x - 42, level.spawn.y - 42, 84, 6, '#f59e0b', '#141418');
  drawHazardStripeRect(ctx, level.spawn.x - 42, level.spawn.y + 36, 84, 6, '#f59e0b', '#141418');
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(level.spawn.x - 42, level.spawn.y - 36, 84, 72);

  for (const w of level.walls) {
    if (w.kind === 'gate') {
      const gx = Math.min(w.x1, w.x2) - 10;
      const gy = Math.min(w.y1, w.y2) - 10;
      const gw = Math.abs(w.x2 - w.x1) + 20;
      const gh = Math.abs(w.y2 - w.y1) + 20;
      drawHazardStripeRect(ctx, gx, gy, gw, gh, 'rgba(245,158,11,0.34)', 'rgba(20,20,26,0.55)');
    }
  }

  // Deep directional drop shadows beneath all active solid/reflector/crystal walls
  for (const w of level.walls) {
    if (!isWallActive(w as never)) continue;
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.lineWidth = 20;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(w.x1 + 12, w.y1 + 16);
    ctx.lineTo(w.x2 + 12, w.y2 + 16);
    ctx.stroke();
    ctx.restore();
  }

  // Ambient corner darkening inside the deck for dramatic Hades contrast
  const edgeGlow = ctx.createRadialGradient(
    level.width * 0.5,
    level.height * 0.5,
    Math.min(level.width, level.height) * 0.28,
    level.width * 0.5,
    level.height * 0.5,
    Math.max(level.width, level.height) * 0.68,
  );
  edgeGlow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edgeGlow.addColorStop(1, 'rgba(0, 0, 0, 0.36)');
  ctx.fillStyle = edgeGlow;
  ctx.fillRect(24, 24, level.width - 48, level.height - 48);

  ctx.restore(); // end floor clip
  ctx.restore(); // end translate(m, m)

  // 4) AUTO-PLACE HADES BRAZIERS, PROPS & DYNAMIC LIGHTS
  const brazierColor =
    level.biome === 'tundra' || level.biome === 'glacier'
      ? '#38bdf8'
      : level.biome === 'sarkaz'
        ? '#f97316'
        : level.biome === 'citadel'
          ? '#fb7185'
          : '#f59e0b';

  const cornerBraziers: Vec2[] = [
    { x: 52, y: 52 },
    { x: level.width - 52, y: 52 },
    { x: 52, y: level.height - 52 },
    { x: level.width - 52, y: level.height - 52 },
  ];
  for (let i = 0; i < cornerBraziers.length; i++) {
    const bp = cornerBraziers[i];
    props.push({ x: bp.x, y: bp.y, kind: 'brazier', angle: 0, scale: 1 });
    lights.push({ x: bp.x, y: bp.y - 12, radius: 220, color: brazierColor, intensity: 0.48, flicker: 0.14, phase: i * 1.7 });
  }

  // Pair braziers flanking Boss arena or central switches/pylons
  for (let i = 0; i < level.switches.length; i++) {
    const sw = level.switches[i];
    lights.push({ x: sw.pos.x, y: sw.pos.y, radius: 130, color: '#f59e0b', intensity: 0.32, flicker: 0.08, phase: i });
  }
  for (let i = 0; i < (level.pylons?.length ?? 0); i++) {
    const py = level.pylons![i];
    lights.push({ x: py.pos.x, y: py.pos.y, radius: 150, color: '#38bdf8', intensity: 0.34, flicker: 0.1, phase: i + 1 });
  }
  // Spawn & exit lighting beacons
  lights.push({ x: level.spawn.x, y: level.spawn.y, radius: 170, color: '#f59e0b', intensity: 0.32, flicker: 0.06, phase: 0.4 });
  lights.push({ x: level.exit.x, y: level.exit.y, radius: 195, color: '#38bdf8', intensity: 0.42, flicker: 0.08, phase: 2.1 });

  // Tattered crimson Reunion banners mounted symmetrically along north wall
  for (let x = 190; x < level.width - 150; x += 260) {
    props.push({ x, y: 28, kind: 'banner', angle: 0, scale: 1 });
  }

  // Extra atmospheric braziers flanking Boss pillars
  if (level.objectiveType === 'boss') {
    const midY = level.height * 0.5;
    const spots: Vec2[] = [
      { x: 350, y: midY - 210 },
      { x: 350, y: midY + 210 },
      { x: level.width - 350, y: midY - 210 },
      { x: level.width - 350, y: midY + 210 },
    ];
    spots.forEach((p, idx) => {
      props.push({ x: p.x, y: p.y, kind: 'brazier', angle: 0, scale: 1.08 });
      lights.push({ x: p.x, y: p.y - 12, radius: 230, color: brazierColor, intensity: 0.55, flicker: 0.16, phase: idx * 2.2 });
    });
  }

  // Crates & floor vents tucked neatly along side margins
  props.push(
    { x: 86, y: level.height - 62, kind: 'crate', angle: 0.08, scale: 1 },
    { x: level.width - 86, y: 66, kind: 'crate', angle: -0.06, scale: 0.95 },
    { x: level.width * 0.35, y: 64, kind: 'vent', angle: 0, scale: 1 },
    { x: level.width * 0.65, y: level.height - 64, kind: 'vent', angle: 0, scale: 1 },
  );

  return { floorCanvas: c, margin: m, lights, props };
}

export function buildLevelFloorCache(level: LevelDef): HTMLCanvasElement {
  return buildLevelScene(level).floorCanvas;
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

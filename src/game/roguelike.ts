import { dist } from './geometry';
import type {
  BiomeId,
  DampenerZone,
  EnemyKind,
  HarmonicSwitch,
  LevelDef,
  ResonancePylon,
  Vec2,
  WallSegment,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Cell {
  c: number;
  r: number;
}

function key(c: number, r: number): string {
  return `${c},${r}`;
}

const BIOMES: BiomeId[] = ['tundra', 'chernobog', 'sarkaz', 'glacier', 'citadel'];

function generateBossArena(floorNumber: number, seed: number): LevelDef {
  const isSnake = (Math.floor(floorNumber / 5) % 2) === 0;
  const biome: BiomeId = isSnake ? 'citadel' : 'sarkaz';
  const width = 1140;
  const height = 700;
  const pad = 24;
  const baseHp = isSnake ? 155 : 115;
  const scaledHp = Math.round(baseHp + (floorNumber - 5) * 14);

  return {
    id: `endless-boss-${floorNumber}-${seed}`,
    index: floorNumber,
    code: `IS-${floorNumber}`,
    biome,
    objectiveType: 'boss',
    name: isSnake ? `黑蛇幻影 · 第 ${floorNumber} 层` : `温迪戈遗影 · 第 ${floorNumber} 层`,
    subtitle: `BOSS FLOOR ${floorNumber} // ${isSnake ? 'BLACK SNAKE' : 'PATRIOT'}`,
    hint: `【首领层】击败 ${isSnake ? '不死的黑蛇' : '爱国者'} 即可晋升下一层并领取稀有收藏品！`,
    width,
    height,
    spawn: { x: 170, y: height * 0.5 },
    exit: { x: width - 140, y: height * 0.5 },
    exitRadius: 32,
    walls: [
      { id: `eb-${floorNumber}-t`, x1: pad, y1: pad, x2: width - pad, y2: pad, kind: 'solid' },
      { id: `eb-${floorNumber}-r`, x1: width - pad, y1: pad, x2: width - pad, y2: height - pad, kind: 'solid' },
      { id: `eb-${floorNumber}-b`, x1: width - pad, y1: height - pad, x2: pad, y2: height - pad, kind: 'solid' },
      { id: `eb-${floorNumber}-l`, x1: pad, y1: height - pad, x2: pad, y2: pad, kind: 'solid' },
      { id: `eb-${floorNumber}-p1`, x1: 360, y1: 190, x2: 360, y2: 300, kind: 'solid' },
      { id: `eb-${floorNumber}-p2`, x1: 360, y1: 400, x2: 360, y2: 510, kind: 'solid' },
      { id: `eb-${floorNumber}-p3`, x1: 780, y1: 190, x2: 780, y2: 300, kind: 'solid' },
      { id: `eb-${floorNumber}-p4`, x1: 780, y1: 400, x2: 780, y2: 510, kind: 'solid' },
      { id: `eb-${floorNumber}-r1`, x1: 450, y1: 96, x2: 690, y2: 96, kind: 'reflector' },
      { id: `eb-${floorNumber}-r2`, x1: 450, y1: 604, x2: 690, y2: 604, kind: 'reflector' },
    ],
    dampeners: isSnake ? [{ id: `eb-${floorNumber}-d1`, x: 510, y: 295, w: 120, h: 110 }] : [],
    switches: [],
    enemies: [
      {
        id: `eb-boss-${floorNumber}`,
        kind: isSnake ? 'boss_snake' : 'boss_patriot',
        title: isSnake ? `黑蛇幻影 · IS-${floorNumber}` : `爱国者幻影 · IS-${floorNumber}`,
        pos: { x: 860, y: height * 0.5 },
        hp: scaledHp,
      },
    ],
    isEndless: true,
    floorNumber,
  };
}

export function generateEndlessFloor(floorNumber: number, seed?: number): LevelDef {
  const actualSeed = (seed ?? (Date.now() ^ (floorNumber * 2654435761))) >>> 0;
  if (floorNumber > 0 && floorNumber % 5 === 0) {
    return generateBossArena(floorNumber, actualSeed);
  }

  const rng = mulberry32(actualSeed);
  const cols = floorNumber <= 2 ? 3 : floorNumber <= 5 ? 3 : 4;
  const rows = floorNumber <= 2 ? 2 : 3;
  const roomW = 340;
  const roomH = 290;
  const pad = 32;
  const width = cols * roomW + pad * 2;
  const height = rows * roomH + pad * 2;

  const totalCells = cols * rows;
  const cellCenter = (c: number, r: number): Vec2 => ({
    x: pad + c * roomW + roomW * 0.5,
    y: pad + r * roomH + roomH * 0.5,
  });

  const openEdges = new Set<string>();
  const edgeKey = (c1: number, r1: number, c2: number, r2: number) => {
    const a = `${c1},${r1}`;
    const b = `${c2},${r2}`;
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  };

  const visited = new Set<string>();
  const stack: Cell[] = [{ c: 0, r: 0 }];
  visited.add(key(0, 0));

  const dirs = [
    { dc: 1, dr: 0 },
    { dc: -1, dr: 0 },
    { dc: 0, dr: 1 },
    { dc: 0, dr: -1 },
  ];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const neighbors = dirs
      .map((d) => ({ c: cur.c + d.dc, r: cur.r + d.dr }))
      .filter((n) => n.c >= 0 && n.c < cols && n.r >= 0 && n.r < rows && !visited.has(key(n.c, n.r)));

    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }

    const next = neighbors[Math.floor(rng() * neighbors.length)];
    visited.add(key(next.c, next.r));
    openEdges.add(edgeKey(cur.c, cur.r, next.c, next.r));
    stack.push(next);
  }

  const extraEdges = Math.max(1, Math.floor(totalCells * 0.35));
  for (let i = 0; i < extraEdges; i++) {
    const c = Math.floor(rng() * cols);
    const r = Math.floor(rng() * rows);
    const d = dirs[Math.floor(rng() * dirs.length)];
    const nc = c + d.dc;
    const nr = r + d.dr;
    if (nc >= 0 && nc < cols && nr >= 0 && nr < rows) {
      openEdges.add(edgeKey(c, r, nc, nr));
    }
  }

  const distMap = new Map<string, number>();
  const parentMap = new Map<string, Cell>();
  const queue: Cell[] = [{ c: 0, r: 0 }];
  distMap.set(key(0, 0), 0);

  let farthest: Cell = { c: cols - 1, r: rows - 1 };
  let maxDist = 0;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const cd = distMap.get(key(cur.c, cur.r))!;
    if (cd > maxDist) {
      maxDist = cd;
      farthest = cur;
    }
    for (const d of dirs) {
      const nc = cur.c + d.dc;
      const nr = cur.r + d.dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      if (!openEdges.has(edgeKey(cur.c, cur.r, nc, nr))) continue;
      const nk = key(nc, nr);
      if (!distMap.has(nk)) {
        distMap.set(nk, cd + 1);
        parentMap.set(nk, cur);
        queue.push({ c: nc, r: nr });
      }
    }
  }

  const spawn = cellCenter(0, 0);
  const exit = cellCenter(farthest.c, farthest.r);
  const objectiveType = floorNumber >= 2 && floorNumber % 3 === 0 ? 'resonance_nodes' : 'escape';

  const exitParent = parentMap.get(key(farthest.c, farthest.r));
  let gateEdgeKey: string | null = null;
  if (objectiveType === 'escape' && floorNumber >= 2 && exitParent) {
    const exitOpenNeighbors = dirs
      .map((d) => ({ c: farthest.c + d.dc, r: farthest.r + d.dr }))
      .filter((n) => n.c >= 0 && n.c < cols && n.r >= 0 && n.r < rows && openEdges.has(edgeKey(farthest.c, farthest.r, n.c, n.r)));
    if (exitOpenNeighbors.length === 1) {
      gateEdgeKey = edgeKey(farthest.c, farthest.r, exitParent.c, exitParent.r);
    }
  }

  const walls: Omit<WallSegment, 'illumination'>[] = [];
  let wallId = 0;

  walls.push(
    { id: `e${floorNumber}-top`, x1: pad, y1: pad, x2: width - pad, y2: pad, kind: 'solid' },
    { id: `e${floorNumber}-right`, x1: width - pad, y1: pad, x2: width - pad, y2: height - pad, kind: 'solid' },
    { id: `e${floorNumber}-bottom`, x1: width - pad, y1: height - pad, x2: pad, y2: height - pad, kind: 'solid' },
    { id: `e${floorNumber}-left`, x1: pad, y1: height - pad, x2: pad, y2: pad, kind: 'solid' },
  );

  const doorW = 112;
  const doorH = 104;
  const switches: Omit<HarmonicSwitch, 'activated' | 'illumination' | 'pulsePhase'>[] = [];
  const dampeners: Omit<DampenerZone, 'illumination'>[] = [];

  const placeSwitchRoom = (): Cell => {
    const candidates: Cell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((c === 0 && r === 0) || (c === farthest.c && r === farthest.r)) continue;
        candidates.push({ c, r });
      }
    }
    return candidates[Math.floor(rng() * candidates.length)] ?? { c: 0, r: 0 };
  };

  let crystalUsed = false;
  let gateId: string | undefined;

  if (gateEdgeKey) {
    gateId = `eg-${floorNumber}`;
    const swRoom = placeSwitchRoom();
    const swCenter = cellCenter(swRoom.c, swRoom.r);
    switches.push({
      id: `esw-${floorNumber}`,
      pos: { x: swCenter.x + (rng() - 0.5) * 80, y: swCenter.y + (rng() - 0.5) * 60 },
      radius: 22,
      gateId,
    });
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const wx = pad + (c + 1) * roomW;
      const wyTop = pad + r * roomH;
      const wyBot = wyTop + roomH;
      const ek = edgeKey(c, r, c + 1, r);

      if (!openEdges.has(ek)) {
        walls.push({ id: `ev-${wallId++}`, x1: wx, y1: wyTop, x2: wx, y2: wyBot, kind: 'solid' });
      } else {
        const doorTop = wyTop + (roomH - doorH) * 0.5;
        const doorBot = doorTop + doorH;
        walls.push({ id: `ev-${wallId++}`, x1: wx, y1: wyTop, x2: wx, y2: doorTop, kind: 'solid' });
        walls.push({ id: `ev-${wallId++}`, x1: wx, y1: doorBot, x2: wx, y2: wyBot, kind: 'solid' });

        if (ek === gateEdgeKey && gateId) {
          walls.push({ id: `egw-${wallId++}`, x1: wx, y1: doorTop, x2: wx, y2: doorBot, kind: 'gate', gateId });
        } else if (!crystalUsed && rng() < 0.42 && !(c === 0 && r === 0)) {
          walls.push({ id: `ec-${wallId++}`, x1: wx, y1: doorTop, x2: wx, y2: doorBot, kind: 'crystal' });
          crystalUsed = true;
        }
      }
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const wy = pad + (r + 1) * roomH;
      const wxLeft = pad + c * roomW;
      const wxRight = wxLeft + roomW;
      const ek = edgeKey(c, r, c, r + 1);

      if (!openEdges.has(ek)) {
        walls.push({ id: `eh-${wallId++}`, x1: wxLeft, y1: wy, x2: wxRight, y2: wy, kind: 'solid' });
      } else {
        const doorLeft = wxLeft + (roomW - doorW) * 0.5;
        const doorRight = doorLeft + doorW;
        walls.push({ id: `eh-${wallId++}`, x1: wxLeft, y1: wy, x2: doorLeft, y2: wy, kind: 'solid' });
        walls.push({ id: `eh-${wallId++}`, x1: doorRight, y1: wy, x2: wxRight, y2: wy, kind: 'solid' });

        if (ek === gateEdgeKey && gateId) {
          walls.push({ id: `egw-${wallId++}`, x1: doorLeft, y1: wy, x2: doorRight, y2: wy, kind: 'gate', gateId });
        } else if (!crystalUsed && rng() < 0.42 && !(c === 0 && r === 0)) {
          walls.push({ id: `ec-${wallId++}`, x1: doorLeft, y1: wy, x2: doorRight, y2: wy, kind: 'crystal' });
          crystalUsed = true;
        }
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const center = cellCenter(c, r);
      const isSpawn = c === 0 && r === 0;
      const isExit = c === farthest.c && r === farthest.r;

      if (!isSpawn && !isExit && rng() < 0.58) {
        const len = 84 + rng() * 44;
        const horizontal = rng() < 0.5;
        const offsetY = (rng() < 0.5 ? -1 : 1) * 78;
        const offsetX = (rng() < 0.5 ? -1 : 1) * 86;
        if (horizontal) {
          walls.push({
            id: `er-${wallId++}`,
            x1: center.x - len * 0.5,
            y1: center.y + offsetY,
            x2: center.x + len * 0.5,
            y2: center.y + offsetY,
            kind: 'reflector',
          });
        } else {
          walls.push({
            id: `er-${wallId++}`,
            x1: center.x + offsetX,
            y1: center.y - len * 0.5,
            x2: center.x + offsetX,
            y2: center.y + len * 0.5,
            kind: 'reflector',
          });
        }
      }

      if (!isSpawn && rng() < 0.34) {
        dampeners.push({
          id: `ed-${c}-${r}`,
          x: center.x - 52,
          y: center.y - 44,
          w: 104,
          h: 88,
        });
      }
    }
  }

  const pylons: Omit<ResonancePylon, 'activated' | 'charge' | 'illumination' | 'pulsePhase'>[] = [];
  if (objectiveType === 'resonance_nodes') {
    const candidates: Cell[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((c === 0 && r === 0) || (c === farthest.c && r === farthest.r)) continue;
        candidates.push({ c, r });
      }
    }
    const targetPylons = Math.min(3, candidates.length);
    for (let i = 0; i < targetPylons; i++) {
      const idx = Math.floor(rng() * candidates.length);
      const cell = candidates.splice(idx, 1)[0];
      const cc = cellCenter(cell.c, cell.r);
      pylons.push({
        id: `ep-${floorNumber}-${i}`,
        pos: { x: cc.x, y: cc.y },
        radius: 24,
      });
    }
  }

  const enemies: LevelDef['enemies'] = [];
  const targetEnemies = Math.min(2 + floorNumber, Math.max(2, totalCells + 2));
  const candidateCells: Cell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c === 0 && r === 0) continue;
      const cc = cellCenter(c, r);
      if (dist(cc, spawn) >= 220) {
        candidateCells.push({ c, r });
      }
    }
  }

  const enemyPool: EnemyKind[] =
    floorNumber <= 1
      ? ['stalker', 'hound']
      : floorNumber <= 2
        ? ['stalker', 'hound', 'resonator', 'sniper']
        : ['stalker', 'hound', 'resonator', 'sniper', 'drone', 'lurker'];

  for (let i = 0; i < targetEnemies && candidateCells.length > 0; i++) {
    const cell = candidateCells[i % candidateCells.length];
    const center = cellCenter(cell.c, cell.r);
    const jitterX = (rng() - 0.5) * 90;
    const jitterY = (rng() - 0.5) * 70;
    const pos = { x: center.x + jitterX, y: center.y + jitterY };
    if (dist(pos, spawn) < 220) continue;
    if (dist(pos, exit) < 42) pos.x += 58;

    const kind = enemyPool[Math.floor(rng() * enemyPool.length)];
    const patrolPoints =
      kind === 'lurker' || kind === 'sniper'
        ? undefined
        : [
            { x: center.x - 68, y: center.y + (rng() - 0.5) * 60 },
            { x: center.x + 68, y: center.y + (rng() - 0.5) * 60 },
          ];

    enemies.push({
      id: `ee-${floorNumber}-${i}`,
      kind,
      pos,
      patrolPoints,
      pulseInterval: kind === 'resonator' ? Math.max(2.1, 3.1 - floorNumber * 0.08) : undefined,
      pulseOffset: kind === 'resonator' ? rng() * 1.6 : undefined,
    });
  }

  const biome = BIOMES[(floorNumber - 1) % BIOMES.length];

  return {
    id: `endless-${floorNumber}-${actualSeed}`,
    index: floorNumber,
    code: `IS-${floorNumber}`,
    biome,
    objectiveType,
    pylons: pylons.length > 0 ? pylons : undefined,
    name: `黑蛇回廊 · 第 ${floorNumber} 层`,
    subtitle: `FLOOR ${floorNumber} // ${biome.toUpperCase()}`,
    hint: objectiveType === 'resonance_nodes' ? '激活全部共鸣节点以解锁撤离点！' : undefined,
    width,
    height,
    spawn,
    exit,
    exitRadius: 28,
    walls,
    dampeners,
    switches,
    enemies,
    isEndless: true,
    floorNumber,
  };
}

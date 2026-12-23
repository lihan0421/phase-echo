import { dist } from './geometry';
import type { BiomeId, DampenerZone, EnemyKind, HarmonicSwitch, LevelDef, Vec2, WallSegment } from './types';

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

export function generateEndlessFloor(floorNumber: number, seed?: number): LevelDef {
  const actualSeed = (seed ?? (Date.now() ^ (floorNumber * 2654435761))) >>> 0;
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

  // Track open passages between adjacent cells
  const openEdges = new Set<string>();
  const edgeKey = (c1: number, r1: number, c2: number, r2: number) => {
    const a = `${c1},${r1}`;
    const b = `${c2},${r2}`;
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  };

  // Build spanning tree using randomized DFS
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

  // Add extra loop edges so stealth flanking routes exist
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

  // BFS from (0,0) to find farthest room for exit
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

  // Track which edge leads into Exit (optional harmonic gate on floor >= 2)
  const exitParent = parentMap.get(key(farthest.c, farthest.r));
  let gateEdgeKey: string | null = null;
  if (floorNumber >= 2 && exitParent) {
    // Only lock Exit with a harmonic gate if ALL open edges into exit can be sealed by that one edge,
    // OR seal a crystal barrier / gate on the corridor while placing switch in a non-exit room.
    const exitOpenNeighbors = dirs
      .map((d) => ({ c: farthest.c + d.dc, r: farthest.r + d.dr }))
      .filter((n) => n.c >= 0 && n.c < cols && n.r >= 0 && n.r < rows && openEdges.has(edgeKey(farthest.c, farthest.r, n.c, n.r)));
    if (exitOpenNeighbors.length === 1) {
      gateEdgeKey = edgeKey(farthest.c, farthest.r, exitParent.c, exitParent.r);
    }
  }

  const walls: Omit<WallSegment, 'illumination'>[] = [];
  let wallId = 0;

  // Outer perimeter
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

  // Vertical internal walls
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

  // Horizontal internal walls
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

  // Place accent Reflector Walls and Dampener Zones inside non-spawn rooms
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

  // Populate enemies scaled by floor number (never within 220px of spawn)
  const enemies: LevelDef['enemies'] = [];
  const targetEnemies = Math.min(2 + floorNumber, Math.max(2, totalCells + 1));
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

  for (let i = 0; i < targetEnemies && candidateCells.length > 0; i++) {
    const cell = candidateCells[i % candidateCells.length];
    const center = cellCenter(cell.c, cell.r);
    const jitterX = (rng() - 0.5) * 90;
    const jitterY = (rng() - 0.5) * 70;
    const pos = { x: center.x + jitterX, y: center.y + jitterY };
    if (dist(pos, spawn) < 220) continue;
    if (dist(pos, exit) < 42) pos.x += 58;

    let kind: EnemyKind = 'stalker';
    const roll = rng();
    if (floorNumber >= 2 && roll > 0.66) kind = 'resonator';
    else if (floorNumber >= 3 && roll < 0.3) kind = 'lurker';

    const patrolPoints =
      kind === 'lurker'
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

  const biomes: BiomeId[] = ['tundra', 'chernobog', 'citadel'];
  const biome = biomes[Math.floor((floorNumber - 1) / 2) % biomes.length];

  return {
    id: `endless-${floorNumber}-${actualSeed}`,
    index: floorNumber,
    code: `IS-${floorNumber}`,
    biome,
    name: `黑蛇回廊 · 第 ${floorNumber} 层`,
    subtitle: `FLOOR ${floorNumber} // ${biome.toUpperCase()}`,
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

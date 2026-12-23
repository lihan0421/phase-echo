import { dist, isWallActive, lineOfSightClear, segmentDistanceToPoint } from './geometry';
import type { Enemy, Vec2, WallSegment } from './types';

export interface NavGrid {
  cellSize: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
  blocked: Uint8Array;
}

export function buildNavGrid(
  width: number,
  height: number,
  walls: WallSegment[],
  agentRadius = 15,
  cellSize = 28,
): NavGrid {
  const cols = Math.max(1, Math.ceil(width / cellSize));
  const rows = Math.max(1, Math.ceil(height / cellSize));
  const blocked = new Uint8Array(cols * rows);
  const pad = agentRadius + 5;

  for (let r = 0; r < rows; r++) {
    const cy = r * cellSize + cellSize * 0.5;
    for (let c = 0; c < cols; c++) {
      const cx = c * cellSize + cellSize * 0.5;
      if (cx < 20 || cx > width - 20 || cy < 20 || cy > height - 20) {
        blocked[r * cols + c] = 1;
        continue;
      }
      const p = { x: cx, y: cy };
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (!isWallActive(w)) continue;
        if (segmentDistanceToPoint(p, w) <= pad) {
          blocked[r * cols + c] = 1;
          break;
        }
      }
    }
  }

  return { cellSize, cols, rows, width, height, blocked };
}

function cellCenter(grid: NavGrid, c: number, r: number): Vec2 {
  return {
    x: c * grid.cellSize + grid.cellSize * 0.5,
    y: r * grid.cellSize + grid.cellSize * 0.5,
  };
}

function nearestWalkableCell(grid: NavGrid, p: Vec2): { c: number; r: number } | null {
  const sc = Math.max(0, Math.min(grid.cols - 1, Math.floor(p.x / grid.cellSize)));
  const sr = Math.max(0, Math.min(grid.rows - 1, Math.floor(p.y / grid.cellSize)));
  if (!grid.blocked[sr * grid.cols + sc]) return { c: sc, r: sr };

  for (let rad = 1; rad <= 5; rad++) {
    let best: { c: number; r: number; d: number } | null = null;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const c = sc + dc;
        const r = sr + dr;
        if (c < 0 || c >= grid.cols || r < 0 || r >= grid.rows) continue;
        if (grid.blocked[r * grid.cols + c]) continue;
        const ctr = cellCenter(grid, c, r);
        const d = dist(p, ctr);
        if (!best || d < best.d) best = { c, r, d };
      }
    }
    if (best) return { c: best.c, r: best.r };
  }
  return null;
}

function hasWideLineOfSight(a: Vec2, b: Vec2, walls: WallSegment[], clearance = 10): boolean {
  if (!lineOfSightClear(a, b, walls)) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return true;
  const nx = (-dy / len) * clearance;
  const ny = (dx / len) * clearance;
  return (
    lineOfSightClear({ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, walls) &&
    lineOfSightClear({ x: a.x - nx, y: a.y - ny }, { x: b.x - nx, y: b.y - ny }, walls)
  );
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/**
 * Fast 8-directional grid A* with corner-cut prevention and LOS string-pulling.
 * Returns smooth waypoints leading from `start` toward `goal` (excluding `start`).
 */
export function findPath(
  grid: NavGrid,
  start: Vec2,
  goal: Vec2,
  walls: WallSegment[],
  maxIterations = 700,
): Vec2[] {
  if (hasWideLineOfSight(start, goal, walls, 10)) {
    return [{ x: goal.x, y: goal.y }];
  }

  const sCell = nearestWalkableCell(grid, start);
  const gCell = nearestWalkableCell(grid, goal);
  if (!sCell || !gCell) return [{ x: goal.x, y: goal.y }];

  const total = grid.cols * grid.rows;
  const sIdx = sCell.r * grid.cols + sCell.c;
  const gIdx = gCell.r * grid.cols + gCell.c;
  if (sIdx === gIdx) return [{ x: goal.x, y: goal.y }];

  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const open: number[] = [sIdx];
  gScore[sIdx] = 0;
  fScore[sIdx] = Math.hypot(gCell.c - sCell.c, gCell.r - sCell.r);
  inOpen[sIdx] = 1;

  let iter = 0;
  let found = false;

  while (open.length > 0 && iter++ < maxIterations) {
    let bestPos = 0;
    let bestF = fScore[open[0]];
    for (let i = 1; i < open.length; i++) {
      const f = fScore[open[i]];
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }
    const cur = open[bestPos];
    open.splice(bestPos, 1);
    inOpen[cur] = 0;

    if (cur === gIdx) {
      found = true;
      break;
    }

    closed[cur] = 1;
    const cc = cur % grid.cols;
    const cr = Math.floor(cur / grid.cols);

    for (let d = 0; d < DIRS.length; d++) {
      const [dc, dr, stepCost] = DIRS[d];
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx] || grid.blocked[nIdx]) continue;

      // Prevent diagonal corner clipping through solid/crystal/gate walls
      if (dc !== 0 && dr !== 0) {
        if (grid.blocked[cr * grid.cols + nc] || grid.blocked[nr * grid.cols + cc]) {
          continue;
        }
      }

      const tentativeG = gScore[cur] + stepCost;
      if (tentativeG < gScore[nIdx]) {
        parent[nIdx] = cur;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(gCell.c - nc, gCell.r - nr);
        if (!inOpen[nIdx]) {
          open.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!found) {
    return [];
  }

  const raw: Vec2[] = [];
  let cur = gIdx;
  while (cur !== -1 && cur !== sIdx) {
    raw.push(cellCenter(grid, cur % grid.cols, Math.floor(cur / grid.cols)));
    cur = parent[cur];
  }
  raw.reverse();
  if (raw.length === 0) return [{ x: goal.x, y: goal.y }];
  raw[raw.length - 1] = { x: goal.x, y: goal.y };

  // String-pull / smooth redundant waypoints
  const smoothed: Vec2[] = [];
  let anchor: Vec2 = start;
  let idx = 0;
  while (idx < raw.length) {
    let farthest = idx;
    for (let j = raw.length - 1; j > idx; j--) {
      if (hasWideLineOfSight(anchor, raw[j], walls, 9)) {
        farthest = j;
        break;
      }
    }
    smoothed.push(raw[farthest]);
    anchor = raw[farthest];
    idx = farthest + 1;
  }

  return smoothed;
}

export function pathLength(start: Vec2, path: Vec2[]): number {
  let total = 0;
  let prev = start;
  for (let i = 0; i < path.length; i++) {
    total += dist(prev, path[i]);
    prev = path[i];
  }
  return total;
}

export function computeEnemySeparation(enemy: Enemy, enemies: Enemy[]): Vec2 {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < enemies.length; i++) {
    const other = enemies[i];
    if (other.id === enemy.id || other.hp <= 0 || other.kind === 'drone') continue;
    const minDist = enemy.radius + other.radius + 14;
    const dx = enemy.pos.x - other.pos.x;
    const dy = enemy.pos.y - other.pos.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.5 && d < minDist) {
      const push = (minDist - d) / minDist;
      sx += (dx / d) * push;
      sy += (dy / d) * push;
    }
  }
  return { x: sx, y: sy };
}

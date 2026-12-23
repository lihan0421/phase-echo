import type { DampenerZone, Vec2, WallSegment } from './types';

export function distSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function isWallActive(wall: WallSegment): boolean {
  if (wall.broken) return false;
  if (wall.kind === 'gate' && wall.open) return false;
  return true;
}

export function closestPointOnSegment(p: Vec2, x1: number, y1: number, x2: number, y2: number): Vec2 {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return { x: x1, y: y1 };
  const t = clamp(((p.x - x1) * dx + (p.y - y1) * dy) / lenSq, 0, 1);
  return { x: x1 + t * dx, y: y1 + t * dy };
}

export function pointToSegmentDist(p: Vec2, x1: number, y1: number, x2: number, y2: number): number {
  const c = closestPointOnSegment(p, x1, y1, x2, y2);
  return dist(p, c);
}

export function segmentDistanceToPoint(p: Vec2, seg: WallSegment): number {
  return pointToSegmentDist(p, seg.x1, seg.y1, seg.x2, seg.y2);
}

export function reflectPointAcrossSegment(p: Vec2, seg: WallSegment): Vec2 {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return { x: p.x, y: p.y };
  const t = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / lenSq;
  const projX = seg.x1 + t * dx;
  const projY = seg.y1 + t * dy;
  return {
    x: 2 * projX - p.x,
    y: 2 * projY - p.y,
  };
}

export function segmentIntersectsSegment(
  a1: Vec2,
  a2: Vec2,
  b1: Vec2,
  b2: Vec2,
): boolean {
  const ccw = (p1: Vec2, p2: Vec2, p3: Vec2) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return (
    ccw(a1, b1, b2) !== ccw(a2, b1, b2) &&
    ccw(a1, a2, b1) !== ccw(a1, a2, b2)
  );
}

export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function lineOfSightClear(a: Vec2, b: Vec2, walls: WallSegment[]): boolean {
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!isWallActive(w)) continue;
    if (segmentIntersectsSegment(a, b, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 })) {
      return false;
    }
  }
  return true;
}

/**
 * Returns 0, 1, or 2 intersection points where two circular wave fronts overlap.
 * `bandTolerance` adds forgiveness so slightly tangential wave fronts reliably trigger interference.
 */
export function circleCircleIntersections(
  c1: Vec2,
  r1: number,
  c2: Vec2,
  r2: number,
  bandTolerance = 10,
): Vec2[] {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const d = Math.hypot(dx, dy);

  // Concentric or nearly identical centers: avoid false/infinite intersections
  if (d < 6) return [];

  // Too far apart or one completely inside the other
  if (d > r1 + r2 + bandTolerance) return [];
  if (d < Math.abs(r1 - r2) - bandTolerance) return [];

  // Exact tangent / near-tangent outer or inner overlap
  if (d >= r1 + r2 - 2 && d <= r1 + r2 + bandTolerance) {
    const ux = dx / d;
    const uy = dy / d;
    const px = c1.x + ux * ((r1 + (d - r2)) * 0.5);
    const py = c1.y + uy * ((r1 + (d - r2)) * 0.5);
    return [{ x: px, y: py }];
  }

  if (d <= Math.abs(r1 - r2) + 2 && d >= Math.abs(r1 - r2) - bandTolerance) {
    const ux = dx / d;
    const uy = dy / d;
    const sign = r1 >= r2 ? 1 : -1;
    const px = c1.x + sign * ux * r1;
    const py = c1.y + sign * uy * r1;
    return [{ x: px, y: py }];
  }

  // Standard 2-point circle intersection
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSq = r1 * r1 - a * a;
  if (hSq < 0) return [];
  const h = Math.sqrt(hSq);

  const xm = c1.x + (a * dx) / d;
  const ym = c1.y + (a * dy) / d;

  if (h < 1.5) {
    return [{ x: xm, y: ym }];
  }

  const rx = (-dy * h) / d;
  const ry = (dx * h) / d;
  return [
    { x: xm + rx, y: ym + ry },
    { x: xm - rx, y: ym - ry },
  ];
}

export function resolveCircleWallCollision(
  pos: Vec2,
  radius: number,
  walls: WallSegment[],
  width: number,
  height: number,
): Vec2 {
  let x = pos.x;
  let y = pos.y;

  // Run two relaxation passes for smooth corner sliding
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!isWallActive(w)) continue;
      const closest = closestPointOnSegment({ x, y }, w.x1, w.y1, w.x2, w.y2);
      const dx = x - closest.x;
      const dy = y - closest.y;
      const d = Math.hypot(dx, dy);
      if (d < radius) {
        if (d < 1e-5) {
          // Push perpendicular to wall segment
          const wx = w.x2 - w.x1;
          const wy = w.y2 - w.y1;
          const wLen = Math.hypot(wx, wy) || 1;
          x += (-wy / wLen) * radius;
          y += (wx / wLen) * radius;
        } else {
          const push = radius - d;
          x += (dx / d) * push;
          y += (dy / d) * push;
        }
      }
    }
    x = clamp(x, radius + 4, width - radius - 4);
    y = clamp(y, radius + 4, height - radius - 4);
  }

  return { x, y };
}

/**
 * Substepped swept circle vs wall-segment movement:
 * Prevents high-speed dashes from tunneling through thin walls and slides smoothly along walls & doorway corners.
 */
export function moveCircleWithSubsteps(
  prevPos: Vec2,
  nextPos: Vec2,
  radius: number,
  walls: WallSegment[],
  width: number,
  height: number,
): Vec2 {
  const totalDx = nextPos.x - prevPos.x;
  const totalDy = nextPos.y - prevPos.y;
  const totalDist = Math.hypot(totalDx, totalDy);
  if (totalDist < 1e-5) {
    return resolveCircleWallCollision(prevPos, radius, walls, width, height);
  }

  const maxStep = Math.max(4, radius * 0.45);
  const steps = Math.max(1, Math.ceil(totalDist / maxStep));
  const stepDx = totalDx / steps;
  const stepDy = totalDy / steps;

  let cur = { x: prevPos.x, y: prevPos.y };

  for (let s = 0; s < steps; s++) {
    let target = { x: cur.x + stepDx, y: cur.y + stepDy };

    // Prevent crossing any active thin wall segment during a substep; slide tangentially instead
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (!isWallActive(w)) continue;
      if (segmentIntersectsSegment(cur, target, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 })) {
        const wx = w.x2 - w.x1;
        const wy = w.y2 - w.y1;
        const wLen = Math.hypot(wx, wy) || 1;
        const tx = wx / wLen;
        const ty = wy / wLen;
        const proj = stepDx * tx + stepDy * ty;
        target = { x: cur.x + tx * proj, y: cur.y + ty * proj };
      }
    }

    // 3 relaxation passes for crisp corner & doorway sliding
    let x = target.x;
    let y = target.y;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (!isWallActive(w)) continue;
        const closest = closestPointOnSegment({ x, y }, w.x1, w.y1, w.x2, w.y2);
        const dx = x - closest.x;
        const dy = y - closest.y;
        const d = Math.hypot(dx, dy);
        if (d < radius) {
          if (d < 1e-5) {
            const wx = w.x2 - w.x1;
            const wy = w.y2 - w.y1;
            const wLen = Math.hypot(wx, wy) || 1;
            x += (-wy / wLen) * radius;
            y += (wx / wLen) * radius;
          } else {
            const push = radius - d;
            x += (dx / d) * push;
            y += (dy / d) * push;
          }
        }
      }
      x = clamp(x, radius + 4, width - radius - 4);
      y = clamp(y, radius + 4, height - radius - 4);
    }
    cur = { x, y };
  }

  return cur;
}

export function isPointInDampener(p: Vec2, dampeners: DampenerZone[]): boolean {
  for (let i = 0; i < dampeners.length; i++) {
    const z = dampeners[i];
    if (p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h) {
      return true;
    }
  }
  return false;
}

export function pointInRect(p: Vec2, x: number, y: number, w: number, h: number): boolean {
  return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
}

import {
  circleCircleIntersections,
  closestPointOnSegment,
  dist,
  isPointInDampener,
  isWallActive,
  reflectPointAcrossSegment,
  segmentDistanceToPoint,
} from './geometry';
import type {
  DampenerZone,
  Enemy,
  HarmonicSwitch,
  InterferenceEvents,
  NullZone,
  RelicModifiers,
  ResonancePylon,
  ShockBurst,
  Vec2,
  WallSegment,
  Wave,
} from './types';

export interface InterferenceState {
  nextEntityId: number;
  triggeredSpots: Map<string, Vec2[]>;
  nextNullId: number;
  nextShockId: number;
  nextWaveId: number;
}

export function createInterferenceState(): InterferenceState {
  return {
    nextEntityId: 1,
    triggeredSpots: new Map(),
    nextNullId: 1,
    nextShockId: 1,
    nextWaveId: 1000,
  };
}

export function pruneInterferencePairs(state: InterferenceState, waves: Wave[]): void {
  const activeIds = new Set(waves.map((w) => w.id));
  for (const key of state.triggeredSpots.keys()) {
    const [aStr, bStr] = key.split(':');
    const a = Number(aStr);
    const b = Number(bStr);
    if (!activeIds.has(a) || !activeIds.has(b)) {
      state.triggeredSpots.delete(key);
    }
  }
}

function recordSpot(state: InterferenceState, key: string, pt: Vec2, minSpacing: number): boolean {
  const list = state.triggeredSpots.get(key) ?? [];
  for (let i = 0; i < list.length; i++) {
    if (dist(list[i], pt) < minSpacing) return false;
  }
  if (list.length >= 2) return false;
  list.push({ x: pt.x, y: pt.y });
  state.triggeredSpots.set(key, list);
  return true;
}

export function processWaveReflections(
  waves: Wave[],
  walls: WallSegment[],
  modifiers: RelicModifiers,
  state: InterferenceState,
): Wave[] {
  const spawned: Wave[] = [];

  for (let wi = 0; wi < waves.length; wi++) {
    const w = waves[wi];
    if (w.isFootstep || w.energy < 0.25) continue;

    const maxRefl = modifiers.aftershockSolid ? 2 : 1;
    if (w.reflectionDepth >= maxRefl) continue;

    for (let si = 0; si < walls.length; si++) {
      const seg = walls[si];
      if (!isWallActive(seg)) continue;

      const isReflector = seg.kind === 'reflector';
      const isAftershockSolid =
        modifiers.aftershockSolid &&
        seg.kind === 'solid' &&
        w.source === 'player' &&
        w.reflectionDepth === 0 &&
        w.maxRadius >= 200;

      if (!isReflector && !isAftershockSolid) continue;
      if (w.reflectSegmentId === seg.id) continue;
      if (w.reflectedWalls.has(seg.id)) continue;

      const dToSeg = segmentDistanceToPoint(w.origin, seg);
      if (dToSeg < 16) continue;
      if (w.radius < dToSeg || w.radius > dToSeg + 28) continue;

      const contact = closestPointOnSegment(w.origin, seg.x1, seg.y1, seg.x2, seg.y2);
      const segDistFromCenter = dist(w.origin, contact);
      if (segDistFromCenter > w.maxRadius - 20) continue;

      const virtualOrigin = reflectPointAcrossSegment(w.origin, seg);
      const startRadius = Math.max(8, dist(virtualOrigin, contact));
      const newPhase = isReflector && modifiers.phaseMirror ? (w.phase === 1 ? -1 : 1) : w.phase;
      const rangeFactor = isReflector ? 0.88 : 0.55;

      const child: Wave = {
        id: state.nextWaveId++,
        origin: virtualOrigin,
        radius: startRadius,
        maxRadius: Math.max(startRadius + 90, w.maxRadius * rangeFactor),
        speed: w.speed * 0.98,
        phase: newPhase,
        source: 'reflection',
        parentWaveId: w.id,
        reflectSegmentId: seg.id,
        reflectionDepth: w.reflectionDepth + 1,
        energy: w.energy * (isReflector ? 0.86 : 0.58),
        reflectedWalls: new Set([seg.id]),
      };

      w.reflectedWalls.add(seg.id);
      seg.illumination = 1;
      seg.hitFlash = 0.85;
      spawned.push(child);
    }
  }

  return spawned;
}

export function applyShockBurst(
  burst: ShockBurst,
  walls: WallSegment[],
  switches: HarmonicSwitch[],
  enemies: Enemy[],
  modifiers: RelicModifiers,
  events: InterferenceEvents,
  pylons: ResonancePylon[] = [],
  bossDmgMult = 1,
): void {
  // Shatter fragile crystal walls
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!isWallActive(w) || w.kind !== 'crystal') continue;
    const d = segmentDistanceToPoint(burst.pos, w);
    if (d <= burst.radius + 8) {
      w.broken = true;
      w.illumination = 1;
      w.hitFlash = 1;
      events.brokenCrystals.push(w);
    }
  }

  // Trigger harmonic switches and open linked gates
  for (let i = 0; i < switches.length; i++) {
    const sw = switches[i];
    if (sw.activated) continue;
    if (dist(burst.pos, sw.pos) <= burst.radius + sw.radius) {
      sw.activated = true;
      sw.illumination = 1;
      events.activatedSwitches.push(sw);
      for (let j = 0; j < walls.length; j++) {
        const w = walls[j];
        if (w.kind === 'gate' && w.gateId === sw.gateId) {
          w.open = true;
          w.illumination = 1;
          w.hitFlash = 1;
        }
      }
    }
  }

  // Activate Resonance Pylons
  for (let i = 0; i < pylons.length; i++) {
    const p = pylons[i];
    if (p.activated) continue;
    if (dist(burst.pos, p.pos) <= burst.radius + p.radius + 6) {
      p.activated = true;
      p.charge = 1;
      p.illumination = 1;
      events.activatedPylons.push(p);
    }
  }

  // Stun regular enemies or damage Bosses in blast radius
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    const d = dist(burst.pos, e.pos);
    if (d <= burst.radius + e.radius) {
      e.illumination = 1;
      e.hitFlash = 1;
      if (e.isBoss) {
        const dmg = Math.max(1, Math.round(14 * burst.power * bossDmgMult));
        e.hp = Math.max(0, e.hp - dmg);
        e.stunTimer = Math.max(e.stunTimer, 0.55);
        if (e.hp <= e.maxHp * 0.5 && e.phase === 1) {
          e.phase = 2;
        }
      } else {
        e.stunTimer = Math.max(e.stunTimer, 3.5 + modifiers.stunBonus);
        e.state = 'stunned';
        e.targetPos = null;
        if (d > 1) {
          const nx = (e.pos.x - burst.pos.x) / d;
          const ny = (e.pos.y - burst.pos.y) / d;
          e.vel.x = nx * 170;
          e.vel.y = ny * 170;
        }
      }
      events.stunnedEnemies.push(e);
    }
  }
}

export function processWaveInterference(
  waves: Wave[],
  walls: WallSegment[],
  switches: HarmonicSwitch[],
  dampeners: DampenerZone[],
  enemies: Enemy[],
  nullZones: NullZone[],
  shockBursts: ShockBurst[],
  modifiers: RelicModifiers,
  state: InterferenceState,
  pylons: ResonancePylon[] = [],
  talentNullMult = 1,
  talentShockMult = 1,
  bossDmgMult = 1,
): InterferenceEvents {
  const events: InterferenceEvents = {
    newNullZones: [],
    newShockBursts: [],
    reflectedWaves: [],
    brokenCrystals: [],
    activatedSwitches: [],
    activatedPylons: [],
    stunnedEnemies: [],
    deafenedEnemies: [],
  };

  // Step 1: Reflections off Reflector walls (and optional solid aftershocks)
  const reflected = processWaveReflections(waves, walls, modifiers, state);
  if (reflected.length > 0) {
    events.reflectedWaves.push(...reflected);
  }

  // Step 2: Pairwise interference between active non-footstep waves
  for (let i = 0; i < waves.length; i++) {
    const w1 = waves[i];
    if (w1.isFootstep || w1.energy < 0.2) continue;

    for (let j = i + 1; j < waves.length; j++) {
      const w2 = waves[j];
      if (w2.isFootstep || w2.energy < 0.2) continue;

      const isParentChild = w1.parentWaveId === w2.id || w2.parentWaveId === w1.id;
      if (isParentChild) {
        const child = w1.parentWaveId === w2.id ? w1 : w2;
        if (child.radius < 22) continue;
      }

      if (
        w1.parentWaveId !== undefined &&
        w1.parentWaveId === w2.parentWaveId &&
        w1.reflectSegmentId === w2.reflectSegmentId
      ) {
        continue;
      }

      const points = circleCircleIntersections(w1.origin, w1.radius, w2.origin, w2.radius, 11);
      if (points.length === 0) continue;

      const minId = Math.min(w1.id, w2.id);
      const maxId = Math.max(w1.id, w2.id);
      const pairKey = `${minId}:${maxId}`;

      for (let pi = 0; pi < points.length; pi++) {
        const pt = points[pi];

        if (isPointInDampener(pt, dampeners)) continue;
        if (!recordSpot(state, pairKey, pt, 42)) continue;

        if (w1.phase !== w2.phase) {
          // Destructive Interference -> Null Zone (Silence)
          const radius = 78 * (1 + (modifiers.nullDurationMult * talentNullMult - 1) * 0.25);
          const maxTtl = 3.4 * modifiers.nullDurationMult * talentNullMult;

          let merged = false;
          for (let k = 0; k < nullZones.length; k++) {
            const nz = nullZones[k];
            if (dist(nz.pos, pt) < 34) {
              nz.ttl = Math.max(nz.ttl, maxTtl);
              nz.radius = Math.max(nz.radius, radius);
              merged = true;
              break;
            }
          }

          if (!merged) {
            const nz: NullZone = {
              id: state.nextNullId++,
              pos: { x: pt.x, y: pt.y },
              radius,
              ttl: maxTtl,
              maxTtl,
              seed: Math.random() * 100,
            };
            nullZones.push(nz);
            events.newNullZones.push(nz);
          }

          for (let ei = 0; ei < enemies.length; ei++) {
            const e = enemies[ei];
            if (dist(pt, e.pos) <= radius + e.radius) {
              e.deafTimer = Math.max(e.deafTimer, maxTtl * (e.isBoss ? 0.35 : 0.8));
              if (e.state !== 'stunned' && !e.isBoss) {
                e.state = 'deafened';
                e.targetPos = null;
              }
              events.deafenedEnemies.push(e);
            }
          }
        } else {
          // Constructive Interference -> Resonance Shock Burst
          const burstRadius = 86 * modifiers.shockRadiusMult * talentShockMult;
          const burst: ShockBurst = {
            id: state.nextShockId++,
            pos: { x: pt.x, y: pt.y },
            radius: burstRadius,
            ttl: 0.65,
            maxTtl: 0.65,
            power: 1,
          };
          shockBursts.push(burst);
          events.newShockBursts.push(burst);
          applyShockBurst(burst, walls, switches, enemies, modifiers, events, pylons, bossDmgMult);
        }
      }
    }
  }

  return events;
}

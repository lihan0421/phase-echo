import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  angleDiff,
  circleCircleIntersections,
  isWallActive,
  moveCircleWithSubsteps,
  reflectPointAcrossSegment,
  segmentDistanceToPoint,
  segmentIntersectsSegment,
} from '../geometry';
import { createInterferenceState, processWaveInterference } from '../interference';
import { CAMPAIGN_LEVELS } from '../levels';
import { buildNavGrid, findPath } from '../pathfinding';
import { computeRelicModifiers } from '../relics';
import { generateEndlessFloor } from '../roguelike';
import { MODEL_SPECS, type SpineModelKey } from '../SpineManager';
import { CHARACTERS, STORY_SCENES, VOICE_BARKS, getLevelStoryId } from '../story';
import {
  TALENT_TREE,
  canUnlockTalent,
  computeRefundShards,
  computeTalentModifiers,
  xpForNextLevel,
} from '../talents';
import type {
  Enemy,
  HarmonicSwitch,
  LevelDef,
  NullZone,
  ResonancePylon,
  ShockBurst,
  WallSegment,
  Wave,
} from '../types';

function makeWave(overrides: Partial<Wave>): Wave {
  return {
    id: 1,
    origin: { x: 0, y: 0 },
    radius: 50,
    maxRadius: 300,
    speed: 300,
    phase: 1,
    source: 'player',
    reflectionDepth: 0,
    energy: 1,
    reflectedWalls: new Set(),
    ...overrides,
  };
}

function makeEnemy(overrides: Partial<Enemy>): Enemy {
  return {
    id: 'e1',
    kind: 'stalker',
    pos: { x: 100, y: 100 },
    vel: { x: 0, y: 0 },
    facing: 0,
    facingX: 1,
    radius: 13,
    state: 'patrol',
    targetPos: null,
    lastKnownPos: null,
    awareness: 0,
    path: [],
    pathTimer: 0,
    searchTimer: 0,
    attackWindup: 0,
    stuckTimer: 0,
    lastCheckPos: { x: 100, y: 100 },
    visionRange: 225,
    visionHalfAngle: 0.78,
    illumination: 0,
    stunTimer: 0,
    deafTimer: 0,
    alertTimer: 0,
    pulseTimer: 2,
    pulseInterval: 2.5,
    patrolPoints: [],
    patrolIdx: 0,
    awake: true,
    baseSpeed: 140,
    hitFlash: 0,
    hp: 1,
    maxHp: 1,
    phase: 1,
    ...overrides,
  };
}

function isReachableIgnoringBreakables(
  level: LevelDef,
  from: { x: number; y: number },
  to: { x: number; y: number },
  skipGateId?: string,
  blockAllGates = false,
): boolean {
  const step = 28;
  const cols = Math.ceil(level.width / step);
  const rows = Math.ceil(level.height / step);
  const solidWalls = level.walls.filter((w) => {
    if (w.kind === 'solid') return true;
    if (w.kind === 'gate') {
      if (blockAllGates) return true;
      if (skipGateId && w.gateId === skipGateId) return true;
    }
    return false;
  });

  const cellOf = (p: { x: number; y: number }) => ({
    c: Math.max(0, Math.min(cols - 1, Math.floor(p.x / step))),
    r: Math.max(0, Math.min(rows - 1, Math.floor(p.y / step))),
  });
  const centerOf = (c: number, r: number) => ({ x: c * step + step * 0.5, y: r * step + step * 0.5 });

  const start = cellOf(from);
  const goal = cellOf(to);
  const visited = new Set<string>([`${start.c},${start.r}`]);
  const queue = [start];

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.c === goal.c && cur.r === goal.r) return true;
    const cPos = centerOf(cur.c, cur.r);
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const k = `${nc},${nr}`;
      if (visited.has(k)) continue;
      const nPos = centerOf(nc, nr);
      let blocked = false;
      for (const w of solidWalls) {
        if (segmentIntersectsSegment(cPos, nPos, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 })) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        visited.add(k);
        queue.push({ c: nc, r: nr });
      }
    }
  }
  return false;
}

describe('geometry utilities', () => {
  it('computes two circle intersections cleanly', () => {
    const pts = circleCircleIntersections({ x: 0, y: 0 }, 50, { x: 60, y: 0 }, 50, 4);
    expect(pts.length).toBe(2);
    expect(pts[0].x).toBeCloseTo(30, 1);
    expect(Math.abs(pts[0].y)).toBeCloseTo(40, 1);
    expect(pts[1].y).toBeCloseTo(-pts[0].y, 1);
  });

  it('returns empty for non-overlapping and concentric circles', () => {
    expect(circleCircleIntersections({ x: 0, y: 0 }, 20, { x: 100, y: 0 }, 20, 4)).toEqual([]);
    expect(circleCircleIntersections({ x: 10, y: 10 }, 40, { x: 11, y: 10 }, 40, 4)).toEqual([]);
  });

  it('handles near-tangential overlap within band tolerance', () => {
    const pts = circleCircleIntersections({ x: 0, y: 0 }, 50, { x: 106, y: 0 }, 50, 10);
    expect(pts.length).toBe(1);
    expect(pts[0].x).toBeCloseTo(53, 1);
  });

  it('reflects a point across a reflector wall segment', () => {
    const seg: WallSegment = {
      id: 'r1',
      x1: 0,
      y1: 100,
      x2: 200,
      y2: 100,
      kind: 'reflector',
      illumination: 0,
    };
    const refl = reflectPointAcrossSegment({ x: 75, y: 160 }, seg);
    expect(refl.x).toBeCloseTo(75, 4);
    expect(refl.y).toBeCloseTo(40, 4);
  });
});

describe('wave interference engine', () => {
  it('opposite-phase intersection spawns NullZone and deafens enemy', () => {
    const w1 = makeWave({ id: 10, origin: { x: 0, y: 0 }, radius: 50, phase: 1 });
    const w2 = makeWave({ id: 11, origin: { x: 60, y: 0 }, radius: 50, phase: -1 });
    const enemy = makeEnemy({ pos: { x: 30, y: 40 } });
    const nullZones: NullZone[] = [];
    const shockBursts: ShockBurst[] = [];
    const state = createInterferenceState();

    const ev = processWaveInterference(
      [w1, w2],
      [],
      [],
      [],
      [enemy],
      nullZones,
      shockBursts,
      computeRelicModifiers([]),
      state,
    );

    expect(ev.newNullZones.length).toBeGreaterThanOrEqual(1);
    expect(ev.newShockBursts.length).toBe(0);
    expect(enemy.deafTimer).toBeGreaterThan(0);
    expect(enemy.state).toBe('deafened');
  });

  it('same-phase intersection shatters crystal, opens gate, and stuns enemy', () => {
    const w1 = makeWave({ id: 20, origin: { x: 0, y: 0 }, radius: 50, phase: 1 });
    const w2 = makeWave({ id: 21, origin: { x: 60, y: 0 }, radius: 50, phase: 1 });
    const crystal: WallSegment = {
      id: 'c1',
      x1: 30,
      y1: 20,
      x2: 30,
      y2: 60,
      kind: 'crystal',
      illumination: 0,
      broken: false,
    };
    const gate: WallSegment = {
      id: 'g1',
      x1: 300,
      y1: 0,
      x2: 300,
      y2: 100,
      kind: 'gate',
      gateId: 'gate-a',
      open: false,
      illumination: 0,
    };
    const sw: HarmonicSwitch = {
      id: 'sw1',
      pos: { x: 30, y: 45 },
      radius: 20,
      gateId: 'gate-a',
      activated: false,
      illumination: 0,
      pulsePhase: 0,
    };
    const enemy = makeEnemy({ pos: { x: 30, y: 38 } });
    const state = createInterferenceState();

    const ev = processWaveInterference(
      [w1, w2],
      [crystal, gate],
      [sw],
      [],
      [enemy],
      [],
      [],
      computeRelicModifiers([]),
      state,
    );

    expect(ev.newShockBursts.length).toBeGreaterThanOrEqual(1);
    expect(crystal.broken).toBe(true);
    expect(sw.activated).toBe(true);
    expect(gate.open).toBe(true);
    expect(enemy.stunTimer).toBeGreaterThan(2);
    expect(enemy.state).toBe('stunned');
  });

  it('reflector wall spawns reflected child wave and respects phase_mirror relic', () => {
    const seg: WallSegment = {
      id: 'ref1',
      x1: 100,
      y1: 100,
      x2: 300,
      y2: 100,
      kind: 'reflector',
      illumination: 0,
    };
    const parent = makeWave({ id: 30, origin: { x: 200, y: 180 }, radius: 85, maxRadius: 300, phase: 1 });
    const state = createInterferenceState();

    const evNormal = processWaveInterference(
      [parent],
      [seg],
      [],
      [],
      [],
      [],
      [],
      computeRelicModifiers([]),
      state,
    );
    expect(evNormal.reflectedWaves.length).toBe(1);
    expect(evNormal.reflectedWaves[0].phase).toBe(1);
    expect(evNormal.reflectedWaves[0].origin.y).toBeCloseTo(20, 1);

    const parent2 = makeWave({ id: 31, origin: { x: 200, y: 180 }, radius: 85, maxRadius: 300, phase: 1 });
    const evMirror = processWaveInterference(
      [parent2],
      [seg],
      [],
      [],
      [],
      [],
      [],
      computeRelicModifiers(['phase_mirror']),
      createInterferenceState(),
    );
    expect(evMirror.reflectedWaves.length).toBe(1);
    expect(evMirror.reflectedWaves[0].phase).toBe(-1);
  });
});

describe('campaign level integrity', () => {
  it('has 15 valid, solvable handcrafted levels across 5 biomes and 4 objectives', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(15);
    const seenBiomes = new Set<string>();
    const seenObjectives = new Set<string>();
    for (const lvl of CAMPAIGN_LEVELS) {
      expect(lvl.walls.length).toBeGreaterThanOrEqual(4);
      expect(lvl.code).toMatch(/^JT8-\d+$/);
      expect(['tundra', 'chernobog', 'sarkaz', 'glacier', 'citadel']).toContain(lvl.biome);
      expect(['escape', 'resonance_nodes', 'survive', 'boss']).toContain(lvl.objectiveType);
      seenBiomes.add(lvl.biome);
      seenObjectives.add(lvl.objectiveType);

      expect(lvl.exit.x).toBeGreaterThan(24);
      expect(lvl.exit.x).toBeLessThan(lvl.width - 24);
      expect(lvl.exit.y).toBeGreaterThan(24);
      expect(lvl.exit.y).toBeLessThan(lvl.height - 24);

      const activeWalls = lvl.walls.map((w) => ({ ...w, illumination: 0 })) as WallSegment[];
      for (const w of activeWalls) {
        if (!isWallActive(w)) continue;
        expect(segmentDistanceToPoint(lvl.spawn, w)).toBeGreaterThan(10);
      }

      for (const sw of lvl.switches) {
        const linkedGates = lvl.walls.filter((w) => w.kind === 'gate' && w.gateId === sw.gateId);
        expect(linkedGates.length).toBeGreaterThan(0);
        expect(isReachableIgnoringBreakables(lvl, lvl.spawn, sw.pos, sw.gateId, true)).toBe(true);
      }

      expect(isReachableIgnoringBreakables(lvl, lvl.spawn, lvl.exit)).toBe(true);
    }
    expect(seenBiomes.size).toBe(5);
    expect(seenObjectives.size).toBe(4);
    expect(CAMPAIGN_LEVELS[8].enemies.some((e) => e.kind === 'boss_patriot')).toBe(true);
    expect(CAMPAIGN_LEVELS[14].enemies.some((e) => e.kind === 'boss_snake')).toBe(true);
  });

  it('activates ResonancePylon and damages Bosses via constructive shock burst', () => {
    const w1 = makeWave({ id: 50, origin: { x: 0, y: 0 }, radius: 50, phase: 1 });
    const w2 = makeWave({ id: 51, origin: { x: 60, y: 0 }, radius: 50, phase: 1 });
    const pylon: ResonancePylon = {
      id: 'p1',
      pos: { x: 30, y: 40 },
      radius: 22,
      activated: false,
      charge: 0,
      illumination: 0,
      pulsePhase: 0,
    };
    const boss = makeEnemy({
      id: 'boss1',
      kind: 'boss_patriot',
      pos: { x: 30, y: 38 },
      isBoss: true,
      hp: 20,
      maxHp: 30,
      phase: 1,
    });

    const ev = processWaveInterference(
      [w1, w2],
      [],
      [],
      [],
      [boss],
      [],
      [],
      computeRelicModifiers([]),
      createInterferenceState(),
      [pylon],
      1,
      1,
      1,
    );
    expect(ev.activatedPylons.length).toBeGreaterThanOrEqual(1);
    expect(pylon.activated).toBe(true);
    expect(boss.hp).toBeLessThan(20);
    expect(boss.phase).toBe(2);
  });
});

describe('talent tree & RPG progression', () => {
  it('enforces prerequisite chains, costs, modifiers, and full refunds', () => {
    expect(TALENT_TREE.length).toBe(12);
    expect(xpForNextLevel(1)).toBe(100);
    expect(xpForNextLevel(2)).toBeGreaterThan(xpForNextLevel(1));

    expect(canUnlockTalent('pyro_1', [], 25)).toBe(true);
    expect(canUnlockTalent('pyro_2', [], 100)).toBe(false);
    expect(canUnlockTalent('pyro_2', ['pyro_1'], 45)).toBe(true);

    const mods = computeTalentModifiers(4, ['draco_1', 'draco_3', 'shadow_4', 'pyro_4']);
    expect(mods.maxHpBonus).toBe(2);
    expect(mods.dashDropsBeacon).toBe(true);
    expect(mods.coronaRings).toBe(4);
    expect(computeRefundShards(['pyro_1', 'pyro_2'])).toBe(70);
  });
});

describe('endless roguelike generator', () => {
  it('generates 30 solvable seeded floors with Boss arenas every 5 floors', () => {
    for (let floor = 1; floor <= 30; floor++) {
      const lvl = generateEndlessFloor(floor, 1000 + floor * 73);
      expect(lvl.walls.length).toBeGreaterThan(4);
      expect(isReachableIgnoringBreakables(lvl, lvl.spawn, lvl.exit)).toBe(true);

      if (floor % 5 === 0) {
        expect(lvl.objectiveType).toBe('boss');
        expect(lvl.enemies.some((e) => e.kind === 'boss_patriot' || e.kind === 'boss_snake')).toBe(true);
      }

      for (const sw of lvl.switches) {
        expect(lvl.walls.some((w) => w.kind === 'gate' && w.gateId === sw.gateId)).toBe(true);
        expect(isReachableIgnoringBreakables(lvl, lvl.spawn, sw.pos, sw.gateId, true)).toBe(true);
      }

      for (const e of lvl.enemies) {
        const d = Math.hypot(e.pos.x - lvl.spawn.x, e.pos.y - lvl.spawn.y);
        expect(d).toBeGreaterThanOrEqual(180);
      }
    }
  });
});

describe('anime art, BGM OST, story, and voice assets', () => {
  const pubDir = path.resolve(process.cwd(), 'public');

  it('has all Arknights art assets and 3 official skill icons on disk', () => {
    const required = [
      'assets/art/title-kv.webp',
      'assets/art/cg-chernobog.webp',
      'assets/art/cg-finale.webp',
      'assets/art/char-talulah.webp',
      'assets/art/char-frostnova.webp',
      'assets/art/char-snake.webp',
      'assets/art/skill-1.webp',
      'assets/art/skill-2.webp',
      'assets/art/skill-3.webp',
    ];
    for (const rel of required) {
      const full = path.join(pubDir, rel);
      expect(fs.existsSync(full), `Missing art: ${rel}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(3_000);
    }
  });

  it('has all 4 seamless-looped BGM tracks on disk', () => {
    for (const track of ['title', 'story', 'stealth', 'climax']) {
      const full = path.join(pubDir, `assets/audio/bgm-${track}.mp3`);
      expect(fs.existsSync(full), `Missing BGM: ${track}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(100_000);
    }
  });

  it('has complete story scenes for L01-L15, ending, endless, and all voice files', () => {
    for (let i = 1; i <= 15; i++) {
      expect(getLevelStoryId(i)).not.toBeNull();
    }
    expect(STORY_SCENES.story_ending).toBeDefined();
    expect(STORY_SCENES.story_endless).toBeDefined();

    for (const sc of Object.values(STORY_SCENES)) {
      const bgRel = sc.bg.replace(/^\.\//, '');
      expect(fs.existsSync(path.join(pubDir, bgRel)), `Missing bg: ${bgRel}`).toBe(true);
      for (const line of sc.lines) {
        const ch = CHARACTERS[line.speaker];
        if (ch.portrait) {
          const pRel = ch.portrait.replace(/^\.\//, '');
          expect(fs.existsSync(path.join(pubDir, pRel)), `Missing portrait: ${pRel}`).toBe(true);
        }
        const vPath = path.join(pubDir, `assets/audio/voice/${line.id}.mp3`);
        expect(fs.existsSync(vPath), `Missing voice: ${line.id}`).toBe(true);
        expect(fs.statSync(vPath).size).toBeGreaterThan(2_000);
      }
    }

    for (const bark of Object.values(VOICE_BARKS)) {
      const vPath = path.join(pubDir, `assets/audio/voice/${bark.id}.mp3`);
      expect(fs.existsSync(vPath), `Missing bark: ${bark.id}`).toBe(true);
      expect(fs.statSync(vPath).size).toBeGreaterThan(2_000);
    }
  });

  it('has official Spine 3.8 runtime and all 9 Arknights Spine SD models on disk', () => {
    expect(fs.existsSync(path.join(pubDir, 'vendor/spine-canvas.js'))).toBe(true);
    const models = [
      'assets/spine/talulah/enemy_1503_talula',
      'assets/spine/stalker/enemy_10124_uashld',
      'assets/spine/resonator/enemy_1110_uamord',
      'assets/spine/lurker/enemy_1115_embald',
      'assets/spine/hound/enemy_1108_uterer',
      'assets/spine/sniper/enemy_1109_uabone',
      'assets/spine/drone/enemy_1112_emppnt',
      'assets/spine/boss_patriot/enemy_1506_patrt',
      'assets/spine/boss_snake/enemy_1515_bsnake',
    ];
    for (const m of models) {
      for (const ext of ['.skel', '.atlas', '.png']) {
        const p = path.join(pubDir, m + ext);
        expect(fs.existsSync(p), `Missing Spine file: ${m}${ext}`).toBe(true);
        expect(fs.statSync(p).size).toBeGreaterThan(1_000);
      }
    }
  });
});

describe('facing, substepped collision, A* pathfinding, and Spine anim validation', () => {
  it('prevents high-speed dash tunneling through thin walls', () => {
    const wall: WallSegment = {
      id: 'w1',
      x1: 200,
      y1: 20,
      x2: 200,
      y2: 400,
      kind: 'solid',
      illumination: 0,
    };
    const next = moveCircleWithSubsteps({ x: 180, y: 200 }, { x: 310, y: 200 }, 13, [wall], 600, 420);
    expect(next.x).toBeLessThan(200);
  });

  it('routes around a wall via A* and opens path when a crystal breaks', () => {
    const crystal: WallSegment = {
      id: 'c1',
      x1: 200,
      y1: 24,
      x2: 200,
      y2: 240,
      kind: 'crystal',
      illumination: 0,
      broken: false,
    };
    const gridBlocked = buildNavGrid(420, 320, [crystal], 14, 28);
    const pAround = findPath(gridBlocked, { x: 80, y: 120 }, { x: 320, y: 120 }, [crystal]);
    expect(pAround.length).toBeGreaterThan(1);
    expect(pAround.some((pt) => pt.y > 235)).toBe(true);

    crystal.broken = true;
    const gridOpen = buildNavGrid(420, 320, [crystal], 14, 28);
    const pDirect = findPath(gridOpen, { x: 80, y: 120 }, { x: 320, y: 120 }, [crystal]);
    expect(pDirect.length).toBe(1);
  });

  it('computes shortest signed angleDiff cleanly for vision cones', () => {
    expect(Math.abs(angleDiff(0, Math.PI * 1.9))).toBeCloseTo(Math.PI * 0.1, 3);
    expect(Math.abs(angleDiff(Math.PI, 0))).toBeCloseTo(Math.PI, 3);
  });

  it('verifies all 9 MODEL_SPECS defaultFacing=1 and animation names exist in actual .skel binaries', () => {
    const pubDir = path.resolve(process.cwd(), 'public');
    const sandbox: Record<string, unknown> = {
      console,
      Math,
      Float32Array,
      Int32Array,
      Uint8Array,
      Uint16Array,
      Int16Array,
      Int8Array,
      DataView,
      ArrayBuffer,
    };
    sandbox.window = sandbox;
    vm.runInNewContext(fs.readFileSync(path.join(pubDir, 'vendor/spine-canvas.js'), 'utf8'), sandbox);
    const spine = sandbox.spine as {
      TextureAtlas: new (txt: string, fn: () => unknown) => unknown;
      AtlasAttachmentLoader: new (a: unknown) => unknown;
      SkeletonBinary: new (l: unknown) => { readSkeletonData: (b: Uint8Array) => { animations: Array<{ name: string }> } };
    };

    for (const key of Object.keys(MODEL_SPECS) as SpineModelKey[]) {
      const spec = MODEL_SPECS[key];
      expect(spec.defaultFacing, `${key} defaultFacing`).toBe(1);
      const base = path.join(pubDir, spec.dir.replace(/^\.\//, ''), spec.baseName);
      const atlasText = fs.readFileSync(`${base}.atlas`, 'utf8');
      const atlas = new spine.TextureAtlas(atlasText, () => ({
        setFilters() {},
        setWraps() {},
        getImage() {
          return { width: 1024, height: 1024 };
        },
      }));
      const data = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas)).readSkeletonData(
        new Uint8Array(fs.readFileSync(`${base}.skel`)),
      );
      const names = new Set(data.animations.map((a) => a.name));
      expect(spec.idleAnims.some((n) => names.has(n)), `${key} idleAnims missing`).toBe(true);
      expect(spec.moveAnims.some((n) => names.has(n)), `${key} moveAnims missing`).toBe(true);
      expect(spec.attackAnims.some((n) => names.has(n)), `${key} attackAnims missing`).toBe(true);
      expect(spec.skillAnims.some((n) => names.has(n)), `${key} skillAnims missing`).toBe(true);
    }
  });
});

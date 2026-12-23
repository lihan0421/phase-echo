import type { SoundEngine } from '../audio/SoundEngine';
import {
  clamp,
  dist,
  isPointInDampener,
  isWallActive,
  lerp,
  lineOfSightClear,
  normalize,
  resolveCircleWallCollision,
  segmentDistanceToPoint,
} from './geometry';
import {
  applyShockBurst,
  createInterferenceState,
  processWaveInterference,
  pruneInterferencePairs,
  type InterferenceState,
} from './interference';
import { computeRelicModifiers } from './relics';
import type {
  Beacon,
  DampenerZone,
  Enemy,
  FloatingText,
  GameMode,
  HarmonicSwitch,
  LevelDef,
  NullZone,
  Particle,
  Phase,
  RelicId,
  RelicModifiers,
  RunStats,
  ScreenState,
  ShockBurst,
  TrailPoint,
  Vec2,
  WallSegment,
  Wave,
} from './types';

export interface HudSnapshot {
  screen: ScreenState;
  mode: GameMode;
  levelCode: string;
  levelName: string;
  levelSubtitle: string;
  levelIndex: number;
  hint?: string;
  beaconPhase: Phase;
  beaconsReady: number;
  maxBeacons: number;
  beaconCooldownPct: number;
  dashCooldownPct: number;
  shieldReady: boolean;
  inNullZone: boolean;
  inDampener: boolean;
  echoCloakActive: boolean;
  activeRelics: RelicId[];
  stats: RunStats;
  pulseCooldownPct: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLevelComplete: (stats: RunStats, level: LevelDef) => void;
  onEndlessFloorClear: (stats: RunStats, floorNumber: number) => void;
  onGameOver: (stats: RunStats, level: LevelDef) => void;
  onVoiceBark?: (barkId: string) => void;
}

export class GameEngine {
  public screen: ScreenState = 'menu';
  public mode: GameMode = 'campaign';
  public level: LevelDef | null = null;

  public playerPos: Vec2 = { x: 100, y: 100 };
  public playerVel: Vec2 = { x: 0, y: 0 };
  public playerFacing = 0;
  public readonly playerRadius = 13;

  public walls: WallSegment[] = [];
  public dampeners: DampenerZone[] = [];
  public switches: HarmonicSwitch[] = [];
  public enemies: Enemy[] = [];
  public waves: Wave[] = [];
  public beacons: Beacon[] = [];
  public nullZones: NullZone[] = [];
  public shockBursts: ShockBurst[] = [];
  public particles: Particle[] = [];
  public floatingTexts: FloatingText[] = [];
  public playerTrail: TrailPoint[] = [];
  public hitStopTimer = 0;
  public screenFlash = 0;
  public screenFlashColor = '#fde047';
  public dashTimer = 0;
  public dashCooldown = 0;
  public dashDir: Vec2 = { x: 1, y: 0 };
  public castAnimTimer = 0;
  public castAnimPhase: Phase = 1;

  public beaconPhase: Phase = 1;
  public activeRelics: RelicId[] = [];
  public modifiers: RelicModifiers = computeRelicModifiers([]);
  public shieldReady = false;
  public echoCloakTimer = 0;

  public isAimingBeacon = false;
  public aimWorldTarget: Vec2 = { x: 0, y: 0 };
  public moveInput: Vec2 = { x: 0, y: 0 };
  public sneakInput = false;

  public camera: Vec2 = { x: 480, y: 300 };
  public cameraShake = 0;
  public ambientTime = 0;
  public playerInNullZone = false;
  public playerInDampener = false;

  public stats: RunStats = {
    elapsedTime: 0,
    pulsesFired: 0,
    constructiveCount: 0,
    destructiveCount: 0,
    crystalsBroken: 0,
    enemiesStunned: 0,
    floorNumber: 1,
  };

  // Menu demo background simulation state
  private demoTimer = 0;
  private pulseCooldown = 0;
  private beaconCooldown = 0;
  private footstepTimer = 0;
  private trailTimer = 0;
  private nextBeaconId = 1;
  private nextFloatId = 1;
  private interferenceState: InterferenceState = createInterferenceState();
  private hudThrottle = 0;
  private sound: SoundEngine;
  private callbacks: EngineCallbacks;

  constructor(sound: SoundEngine, callbacks: EngineCallbacks) {
    this.sound = sound;
    this.callbacks = callbacks;
    this.initDemoWaves();
  }

  private initDemoWaves(): void {
    this.waves = [];
    this.nullZones = [];
    this.shockBursts = [];
    this.particles = [];
    this.demoTimer = 0.2;
  }

  public getStereoPan(worldX: number): number {
    return clamp((worldX - this.playerPos.x) / 420, -1, 1);
  }

  public loadLevel(level: LevelDef, mode: GameMode, relics: RelicId[] = [], preserveStats = false): void {
    this.level = level;
    this.mode = mode;
    this.activeRelics = [...relics];
    this.modifiers = computeRelicModifiers(this.activeRelics);
    this.shieldReady = this.modifiers.hasHarmonicShield;

    this.playerPos = { x: level.spawn.x, y: level.spawn.y };
    this.playerVel = { x: 0, y: 0 };
    this.playerFacing = Math.atan2(level.exit.y - level.spawn.y, level.exit.x - level.spawn.x);

    this.walls = level.walls.map((w) => ({
      ...w,
      illumination: w.kind === 'reflector' ? 0.34 : w.kind === 'crystal' ? 0.38 : w.kind === 'gate' ? 0.45 : 0.14,
      broken: false,
      open: false,
      hitFlash: 0,
    }));
    this.dampeners = level.dampeners.map((d) => ({ ...d, illumination: 0.4 }));
    this.switches = level.switches.map((s) => ({
      ...s,
      activated: false,
      illumination: 0.55,
      pulsePhase: Math.random() * Math.PI * 2,
    }));

    this.enemies = level.enemies.map((e) => ({
      id: e.id,
      kind: e.kind,
      pos: { x: e.pos.x, y: e.pos.y },
      vel: { x: 0, y: 0 },
      facing: 0,
      radius: e.kind === 'resonator' ? 16 : e.kind === 'lurker' ? 14 : 13,
      state: e.kind === 'lurker' ? 'idle' : e.patrolPoints && e.patrolPoints.length > 0 ? 'patrol' : 'idle',
      targetPos: null,
      illumination: 0.12,
      stunTimer: 0,
      deafTimer: 0,
      alertTimer: 0,
      pulseTimer: (e.pulseInterval ?? 2.8) - (e.pulseOffset ?? 0),
      pulseInterval: e.pulseInterval ?? 2.8,
      patrolPoints: e.patrolPoints ? e.patrolPoints.map((p) => ({ ...p })) : [],
      patrolIdx: 0,
      awake: e.kind !== 'lurker',
      baseSpeed: e.kind === 'stalker' ? 148 : e.kind === 'lurker' ? 182 : 72,
      hitFlash: 0,
    }));

    this.waves = [];
    this.beacons = [];
    this.nullZones = [];
    this.shockBursts = [];
    this.particles = [];
    this.floatingTexts = [];
    this.playerTrail = [];
    this.hitStopTimer = 0;
    this.screenFlash = 0;
    this.interferenceState = createInterferenceState();

    this.pulseCooldown = 0;
    this.beaconCooldown = 0;
    this.dashCooldown = 0;
    this.dashTimer = 0;
    this.castAnimTimer = 0;
    this.footstepTimer = 0;
    this.echoCloakTimer = 0;
    this.isAimingBeacon = false;
    this.playerInNullZone = false;
    this.playerInDampener = false;
    this.camera = { x: this.playerPos.x, y: this.playerPos.y };
    this.cameraShake = 0;

    if (!preserveStats) {
      this.stats = {
        elapsedTime: 0,
        pulsesFired: 0,
        constructiveCount: 0,
        destructiveCount: 0,
        crystalsBroken: 0,
        enemiesStunned: 0,
        floorNumber: level.floorNumber ?? level.index,
      };
    } else {
      this.stats.floorNumber = level.floorNumber ?? level.index;
    }

    // Emit a gentle opening sonar ping so player immediately perceives surrounding geometry
    this.spawnWave(this.playerPos, 1, 'player', 260 * this.modifiers.waveRangeMult, 310);
    this.screen = 'playing';
    this.emitHud();
  }

  public setScreen(screen: ScreenState): void {
    this.screen = screen;
    this.isAimingBeacon = false;
    this.sound.setNullZoneEffect(false);
    if (screen === 'menu' || screen === 'level_select' || screen === 'story_archive' || screen === 'story' || screen === 'guide') {
      this.initDemoWaves();
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (this.screen === 'playing') {
      this.screen = 'paused';
      this.isAimingBeacon = false;
      this.moveInput = { x: 0, y: 0 };
      this.sound.setNullZoneEffect(false);
      this.emitHud();
    } else if (this.screen === 'paused') {
      this.screen = 'playing';
      this.emitHud();
    }
  }

  public toggleBeaconPhase(): void {
    this.beaconPhase = this.beaconPhase === 1 ? -1 : 1;
    this.emitHud();
  }

  public getMaxThrowRange(): number {
    return 255 * this.modifiers.throwRangeMult;
  }

  public getAvailableBeacons(): number {
    const active = this.beacons.filter((b) => !b.detonated).length;
    return Math.max(0, this.modifiers.maxBeacons - active);
  }

  public emitPlayerPulse(phase: Phase): boolean {
    if (this.screen !== 'playing' || this.pulseCooldown > 0) return false;
    const maxRange = 290 * this.modifiers.waveRangeMult;
    this.spawnWave(this.playerPos, phase, 'player', maxRange, 330);
    this.pulseCooldown = 0.28;
    this.castAnimTimer = 0.28;
    this.castAnimPhase = phase;
    this.stats.pulsesFired++;

    if (phase === -1 && this.modifiers.echoCloakDuration > 0) {
      this.echoCloakTimer = this.modifiers.echoCloakDuration;
    }

    this.sound.playPulse(phase, 0, false);
    this.spawnRingParticle(this.playerPos, phase === 1 ? '#f59e0b' : '#e11d48', 28);
    this.spawnParticles(this.playerPos, phase === 1 ? '#fde047' : '#fb7185', 8, 35, 115, 'spark');
    this.emitHud();
    return true;
  }

  public triggerEmberDash(): boolean {
    if (this.screen !== 'playing' || this.dashCooldown > 0 || this.dashTimer > 0) return false;
    const moveLen = Math.hypot(this.moveInput.x, this.moveInput.y);
    if (moveLen > 0.08) {
      this.dashDir = { x: this.moveInput.x / moveLen, y: this.moveInput.y / moveLen };
    } else {
      this.dashDir = { x: Math.cos(this.playerFacing), y: Math.sin(this.playerFacing) };
    }
    this.playerFacing = Math.atan2(this.dashDir.y, this.dashDir.x);
    this.dashTimer = 0.16;
    this.dashCooldown = 1.45;
    this.spawnParticles(this.playerPos, '#f59e0b', 12, 40, 155, 'spark');
    this.spawnFloatingText(this.playerPos, '焰步', '#fde047', 'DASH', 0.82);
    this.sound.playBeaconThrow();
    this.emitHud();
    return true;
  }

  public beginBeaconAim(worldTarget: Vec2): void {
    if (this.screen !== 'playing') return;
    if (this.getAvailableBeacons() <= 0 || this.beaconCooldown > 0) return;
    this.isAimingBeacon = true;
    this.updateBeaconAim(worldTarget);
  }

  public updateBeaconAim(worldTarget: Vec2): void {
    if (!this.isAimingBeacon) return;
    const d = dist(this.playerPos, worldTarget);
    const maxR = this.getMaxThrowRange();
    if (d > maxR && d > 1e-4) {
      const n = normalize({ x: worldTarget.x - this.playerPos.x, y: worldTarget.y - this.playerPos.y });
      this.aimWorldTarget = {
        x: this.playerPos.x + n.x * maxR,
        y: this.playerPos.y + n.y * maxR,
      };
    } else {
      this.aimWorldTarget = { x: worldTarget.x, y: worldTarget.y };
    }
    if (this.level) {
      this.aimWorldTarget.x = clamp(this.aimWorldTarget.x, 36, this.level.width - 36);
      this.aimWorldTarget.y = clamp(this.aimWorldTarget.y, 36, this.level.height - 36);
    }
  }

  public releaseBeacon(worldTarget?: Vec2): boolean {
    if (!this.isAimingBeacon) return false;
    if (worldTarget) this.updateBeaconAim(worldTarget);
    this.isAimingBeacon = false;

    if (this.getAvailableBeacons() <= 0 || this.beaconCooldown > 0) return false;

    const d = dist(this.playerPos, this.aimWorldTarget);
    const flightDuration = clamp(d / 640, 0.08, 0.42);
    const beacon: Beacon = {
      id: this.nextBeaconId++,
      pos: { x: this.playerPos.x, y: this.playerPos.y },
      startPos: { x: this.playerPos.x, y: this.playerPos.y },
      target: { x: this.aimWorldTarget.x, y: this.aimWorldTarget.y },
      flightTime: 0,
      flightDuration,
      phase: this.beaconPhase,
      fuseTimer: this.modifiers.beaconFuse,
      maxFuse: this.modifiers.beaconFuse,
      landed: d < 12,
      detonated: false,
      echoPending: false,
      echoTimer: 0,
      illumination: 1,
    };
    this.beacons.push(beacon);
    this.beaconCooldown = 0.55 * this.modifiers.beaconCooldownMult;
    this.sound.playBeaconThrow();
    this.emitHud();
    return true;
  }

  public dropBeaconAtFeet(): boolean {
    if (this.screen !== 'playing') return false;
    if (this.getAvailableBeacons() <= 0 || this.beaconCooldown > 0) return false;
    this.isAimingBeacon = true;
    this.aimWorldTarget = { x: this.playerPos.x, y: this.playerPos.y };
    return this.releaseBeacon(this.aimWorldTarget);
  }

  public cancelBeaconAim(): void {
    this.isAimingBeacon = false;
  }

  private spawnWave(
    origin: Vec2,
    phase: Phase,
    source: Wave['source'],
    maxRadius: number,
    speed: number,
    isFootstep = false,
  ): Wave {
    const wave: Wave = {
      id: this.interferenceState.nextWaveId++,
      origin: { x: origin.x, y: origin.y },
      radius: isFootstep ? 4 : 8,
      maxRadius,
      speed,
      phase,
      source,
      reflectionDepth: 0,
      energy: isFootstep ? 0.42 : 1,
      isFootstep,
      reflectedWalls: new Set(),
    };
    this.waves.push(wave);
    return wave;
  }

  private spawnRingParticle(pos: Vec2, color: string, size: number): void {
    this.particles.push({
      pos: { x: pos.x, y: pos.y },
      vel: { x: 0, y: 0 },
      life: 0.35,
      maxLife: 0.35,
      size,
      color,
      kind: 'ring',
    });
  }

  private spawnParticles(
    pos: Vec2,
    color: string,
    count: number,
    speedMin: number,
    speedMax: number,
    kind: Particle['kind'],
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      const life = 0.35 + Math.random() * 0.48;
      this.particles.push({
        pos: { x: pos.x, y: pos.y },
        vel: { x: Math.cos(ang) * spd, y: Math.sin(ang) * spd },
        life,
        maxLife: life,
        size: kind === 'shard' ? 4 + Math.random() * 4 : 2 + Math.random() * 3,
        color,
        kind,
      });
    }
  }

  private spawnFloatingText(pos: Vec2, text: string, color: string, subtext?: string, scale = 1): void {
    this.floatingTexts.push({
      id: this.nextFloatId++,
      pos: { x: pos.x, y: pos.y - 14 },
      velY: -38,
      text,
      subtext,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  public update(rawDt: number): void {
    const realDt = Math.min(rawDt, 0.05);
    this.ambientTime += realDt;

    if (
      this.screen === 'menu' ||
      this.screen === 'level_select' ||
      this.screen === 'story_archive' ||
      this.screen === 'story' ||
      this.screen === 'guide'
    ) {
      this.updateDemoBackground(realDt);
      return;
    }

    if (this.screen !== 'playing' || !this.level) {
      return;
    }

    this.screenFlash = Math.max(0, this.screenFlash - realDt * 2.8);
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= realDt;
      this.cameraShake = Math.max(0, this.cameraShake - realDt * 18);
      return;
    }

    const timeScale = this.isAimingBeacon ? this.modifiers.slowMoScale : 1;
    const dt = realDt * timeScale;

    this.stats.elapsedTime += realDt;
    this.pulseCooldown = Math.max(0, this.pulseCooldown - realDt);
    this.beaconCooldown = Math.max(0, this.beaconCooldown - realDt);
    this.dashCooldown = Math.max(0, this.dashCooldown - realDt);
    this.castAnimTimer = Math.max(0, this.castAnimTimer - realDt);
    this.echoCloakTimer = Math.max(0, this.echoCloakTimer - dt);
    this.cameraShake = Math.max(0, this.cameraShake - realDt * 28);

    this.updatePlayer(dt);
    this.updateBeacons(dt);
    this.updateWaves(dt);
    this.updateInterference();
    this.updateZonesAndEffects(dt);
    this.updateEnemies(dt);
    this.updateIlluminationDecay(dt);
    this.updateParticles(dt);
    this.updateFloatingTexts(realDt);
    this.updateTrail(realDt);
    this.updateCamera(realDt);

    // Check Exit Portal
    if (dist(this.playerPos, this.level.exit) <= this.level.exitRadius + this.playerRadius - 4) {
      this.sound.setNullZoneEffect(false);
      this.sound.playVictory();
      this.callbacks.onVoiceBark?.('bark_clear_1');
      if (this.mode === 'endless') {
        this.callbacks.onEndlessFloorClear({ ...this.stats }, this.stats.floorNumber);
      } else {
        this.callbacks.onLevelComplete({ ...this.stats }, this.level);
      }
      return;
    }

    this.hudThrottle -= realDt;
    if (this.hudThrottle <= 0) {
      this.hudThrottle = 0.08;
      this.emitHud();
    }
  }

  private updateDemoBackground(dt: number): void {
    this.demoTimer -= dt;
    if (this.demoTimer <= 0) {
      this.demoTimer = 2.6;
      const offset = 155;
      const cy = 0;
      const opposite = Math.random() < 0.52;
      this.waves.push({
        id: this.interferenceState.nextWaveId++,
        origin: { x: -offset, y: cy + (Math.random() - 0.5) * 60 },
        radius: 10,
        maxRadius: 430,
        speed: 145,
        phase: 1,
        source: 'player',
        reflectionDepth: 0,
        energy: 1,
        reflectedWalls: new Set(),
      });
      this.waves.push({
        id: this.interferenceState.nextWaveId++,
        origin: { x: offset, y: cy + (Math.random() - 0.5) * 60 },
        radius: 10,
        maxRadius: 430,
        speed: 145,
        phase: opposite ? -1 : 1,
        source: 'beacon',
        reflectionDepth: 0,
        energy: 1,
        reflectedWalls: new Set(),
      });
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.radius += w.speed * dt;
      if (w.radius >= w.maxRadius) {
        this.waves.splice(i, 1);
      }
    }

    const events = processWaveInterference(
      this.waves,
      [],
      [],
      [],
      [],
      this.nullZones,
      this.shockBursts,
      this.modifiers,
      this.interferenceState,
    );
    for (const b of events.newShockBursts) {
      this.spawnParticles(b.pos, '#fde047', 16, 40, 140, 'spark');
    }
    for (const nz of events.newNullZones) {
      this.spawnParticles(nz.pos, '#a78bfa', 12, 15, 55, 'null');
    }

    pruneInterferencePairs(this.interferenceState, this.waves);
    this.updateZonesAndEffects(dt);
    this.updateParticles(dt);
  }

  private updatePlayer(dt: number): void {
    if (!this.level) return;
    const baseSpeed = this.sneakInput ? 112 : 196;
    const speed = baseSpeed * this.modifiers.speedMult;

    const len = Math.hypot(this.moveInput.x, this.moveInput.y);
    const mag = Math.min(1, len);
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const dashSpeed = 540 * this.modifiers.speedMult;
      this.playerVel.x = this.dashDir.x * dashSpeed;
      this.playerVel.y = this.dashDir.y * dashSpeed;
      this.spawnParticles(this.playerPos, '#f59e0b', 2, 15, 65, 'spark');
    } else if (len > 0.01) {
      const nx = this.moveInput.x / len;
      const ny = this.moveInput.y / len;
      this.playerVel.x = nx * speed * mag;
      this.playerVel.y = ny * speed * mag;
      this.playerFacing = Math.atan2(ny, nx);
    } else {
      this.playerVel.x *= Math.pow(0.001, dt);
      this.playerVel.y *= Math.pow(0.001, dt);
    }

    const nextPos = {
      x: this.playerPos.x + this.playerVel.x * dt,
      y: this.playerPos.y + this.playerVel.y * dt,
    };
    this.playerPos = resolveCircleWallCollision(
      nextPos,
      this.playerRadius,
      this.walls,
      this.level.width,
      this.level.height,
    );

    // Check zone states
    this.playerInDampener = isPointInDampener(this.playerPos, this.dampeners);
    this.playerInNullZone = this.nullZones.some((z) => dist(this.playerPos, z.pos) <= z.radius);
    this.sound.setNullZoneEffect(this.playerInNullZone);

    // Soft footstep ripples when moving briskly outside silence
    const moveSpeed = Math.hypot(this.playerVel.x, this.playerVel.y);
    const isSneaking = this.sneakInput || moveSpeed < 130 || this.modifiers.silentSteps;
    if (moveSpeed > 28 && !isSneaking && !this.playerInNullZone && !this.playerInDampener) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.44;
        this.spawnWave(this.playerPos, 1, 'footstep', 112, 230, true);
        this.sound.playFootstep(0);
      }
    } else {
      this.footstepTimer = 0.16;
    }
  }

  private updateBeacons(dt: number): void {
    for (let i = this.beacons.length - 1; i >= 0; i--) {
      const b = this.beacons[i];
      if (!b.detonated) {
        if (!b.landed) {
          b.flightTime += dt;
          const t = clamp(b.flightTime / b.flightDuration, 0, 1);
          // Ease out cubic
          const e = 1 - Math.pow(1 - t, 3);
          b.pos.x = lerp(b.startPos.x, b.target.x, e);
          b.pos.y = lerp(b.startPos.y, b.target.y, e);
          if (t >= 1) {
            b.landed = true;
            if (this.level) {
              b.pos = resolveCircleWallCollision(b.pos, 10, this.walls, this.level.width, this.level.height);
            }
            this.sound.playBeaconTick(this.getStereoPan(b.pos.x), 0.1);
          }
        } else {
          const prevBucket = Math.floor(b.fuseTimer * 3);
          b.fuseTimer -= dt;
          const curBucket = Math.floor(b.fuseTimer * 3);
          if (curBucket < prevBucket && b.fuseTimer > 0) {
            const prog = 1 - b.fuseTimer / b.maxFuse;
            this.sound.playBeaconTick(this.getStereoPan(b.pos.x), prog);
          }

          if (b.fuseTimer <= 0) {
            b.detonated = true;
            const maxRange = 295 * this.modifiers.waveRangeMult;
            this.spawnWave(b.pos, b.phase, 'beacon', maxRange, 330);
            this.sound.playPulse(b.phase, this.getStereoPan(b.pos.x), false);
            this.spawnRingParticle(b.pos, b.phase === 1 ? '#38bdf8' : '#f43f5e', 30);
            if (this.modifiers.beaconEcho) {
              b.echoPending = true;
              b.echoTimer = 0.55;
            }
          }
        }
      } else if (b.echoPending) {
        b.echoTimer -= dt;
        if (b.echoTimer <= 0) {
          b.echoPending = false;
          const maxRange = 260 * this.modifiers.waveRangeMult;
          this.spawnWave(b.pos, b.phase, 'beacon', maxRange, 320);
          this.sound.playPulse(b.phase, this.getStereoPan(b.pos.x), false);
          this.spawnRingParticle(b.pos, b.phase === 1 ? '#38bdf8' : '#f43f5e', 24);
        }
      } else {
        this.beacons.splice(i, 1);
      }
    }
  }

  private updateWaves(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.radius += w.speed * dt;
      w.energy = clamp(1 - w.radius / w.maxRadius, 0, 1);

      // Dampen waves passing through acoustic dampener foam
      const inDampener = isPointInDampener(w.origin, this.dampeners);
      if (inDampener) {
        w.maxRadius = Math.min(w.maxRadius, w.radius + 36);
      }

      // Illuminate walls swept by wave front
      for (let wi = 0; wi < this.walls.length; wi++) {
        const seg = this.walls[wi];
        if (!isWallActive(seg)) continue;
        const d = segmentDistanceToPoint(w.origin, seg);
        if (Math.abs(d - w.radius) < 22) {
          const boost = w.isFootstep ? 0.45 : 0.96;
          seg.illumination = Math.max(seg.illumination, boost);
        }
      }

      // Illuminate switches
      for (let si = 0; si < this.switches.length; si++) {
        const sw = this.switches[si];
        const d = dist(w.origin, sw.pos);
        if (Math.abs(d - w.radius) < 26) {
          sw.illumination = 1;
        }
      }

      // Illuminate dampeners
      for (let di = 0; di < this.dampeners.length; di++) {
        const dz = this.dampeners[di];
        const cx = dz.x + dz.w * 0.5;
        const cy = dz.y + dz.h * 0.5;
        if (Math.abs(dist(w.origin, { x: cx, y: cy }) - w.radius) < Math.max(dz.w, dz.h) * 0.65) {
          dz.illumination = Math.max(dz.illumination, 0.85);
        }
      }

      // Enemy perception & illumination
      const originInNull = this.nullZones.some((z) => dist(w.origin, z.pos) <= z.radius);
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        const d = dist(w.origin, e.pos);
        if (Math.abs(d - w.radius) < 24) {
          e.illumination = Math.max(e.illumination, w.isFootstep ? 0.55 : 1);

          // React to audible waves
          if (e.stunTimer > 0 || e.deafTimer > 0) continue;
          if (w.source === 'resonator' || w.source === 'shield') continue;
          if (originInNull || inDampener) continue;
          if (isPointInDampener(e.pos, this.dampeners)) continue;

          // Echo Cloak protects player from Stalker aggro briefly after negative pulse
          if (w.source === 'player' && this.echoCloakTimer > 0 && e.kind === 'stalker') continue;

          const enemyInNull = this.nullZones.some((z) => dist(e.pos, z.pos) <= z.radius);
          if (enemyInNull) continue;

          if (e.kind === 'lurker') {
            if (!e.awake) {
              e.awake = true;
              e.state = 'chase';
              e.targetPos = { x: w.origin.x, y: w.origin.y };
              e.alertTimer = 4.2;
              this.sound.playEnemyAlert(e.kind, this.getStereoPan(e.pos.x));
              this.callbacks.onVoiceBark?.('bark_alert_1');
            } else {
              e.state = 'chase';
              e.targetPos = { x: w.origin.x, y: w.origin.y };
              e.alertTimer = 4.0;
            }
          } else if (e.kind === 'stalker') {
            const wasCalm = e.state === 'patrol' || e.state === 'idle';
            e.state = 'alert';
            e.targetPos = { x: w.origin.x, y: w.origin.y };
            e.alertTimer = 4.5;
            if (wasCalm) {
              this.sound.playEnemyAlert(e.kind, this.getStereoPan(e.pos.x));
              this.callbacks.onVoiceBark?.('bark_alert_1');
            }
          }
        }
      }

      if (w.radius >= w.maxRadius) {
        this.waves.splice(i, 1);
      }
    }
  }

  private updateInterference(): void {
    const events = processWaveInterference(
      this.waves,
      this.walls,
      this.switches,
      this.dampeners,
      this.enemies,
      this.nullZones,
      this.shockBursts,
      this.modifiers,
      this.interferenceState,
    );

    if (events.reflectedWaves.length > 0) {
      this.waves.push(...events.reflectedWaves);
    }

    for (const nz of events.newNullZones) {
      this.stats.destructiveCount++;
      this.sound.playDestructiveNull(this.getStereoPan(nz.pos.x));
      this.spawnParticles(nz.pos, '#e11d48', 14, 18, 65, 'null');
      this.spawnFloatingText(nz.pos, '黑焰寂灭', '#fecdd3', 'SILENCE', 0.96);
      this.screenFlash = Math.max(this.screenFlash, 0.16);
      this.screenFlashColor = '#a78bfa';
      this.callbacks.onVoiceBark?.(Math.random() < 0.5 ? 'bark_null_1' : 'bark_null_2');
    }

    for (const b of events.newShockBursts) {
      this.stats.constructiveCount++;
      this.cameraShake = Math.max(this.cameraShake, 11);
      this.hitStopTimer = 0.032;
      this.screenFlash = Math.max(this.screenFlash, 0.28);
      this.screenFlashColor = '#f59e0b';
      this.sound.playConstructiveShock(this.getStereoPan(b.pos.x));
      this.spawnParticles(b.pos, '#fde047', 26, 75, 245, 'spark');
      this.spawnFloatingText(b.pos, '焚烬爆发', '#fef08a', 'IGNITION', 1.12);
      this.callbacks.onVoiceBark?.(Math.random() < 0.5 ? 'bark_shock_1' : 'bark_shock_2');
    }

    for (const cw of events.brokenCrystals) {
      this.stats.crystalsBroken++;
      const mid = { x: (cw.x1 + cw.x2) * 0.5, y: (cw.y1 + cw.y2) * 0.5 };
      this.sound.playCrystalShatter(this.getStereoPan(mid.x));
      this.spawnParticles(mid, '#fde047', 24, 60, 240, 'shard');
      this.spawnFloatingText(mid, '晶簇粉碎', '#fef08a', 'BREAK', 1.05);
      this.callbacks.onVoiceBark?.('bark_crystal_1');
    }

    for (const sw of events.activatedSwitches) {
      this.sound.playGateOpen(this.getStereoPan(sw.pos.x));
      this.spawnParticles(sw.pos, '#f59e0b', 18, 45, 160, 'spark');
      this.spawnFloatingText(sw.pos, '防爆门开启', '#86efac', 'GATE OPEN', 1.08);
      this.callbacks.onVoiceBark?.('bark_gate_1');
    }

    for (const e of events.stunnedEnemies) {
      this.stats.enemiesStunned++;
      this.sound.playEnemyStun(this.getStereoPan(e.pos.x));
      this.spawnFloatingText(e.pos, '眩晕', '#fde047', 'STUN', 0.92);
    }

    pruneInterferencePairs(this.interferenceState, this.waves);
  }

  private updateZonesAndEffects(dt: number): void {
    for (let i = this.nullZones.length - 1; i >= 0; i--) {
      const nz = this.nullZones[i];
      nz.ttl -= dt;
      if (nz.ttl <= 0) {
        this.nullZones.splice(i, 1);
      }
    }

    for (let i = this.shockBursts.length - 1; i >= 0; i--) {
      const sb = this.shockBursts[i];
      sb.ttl -= dt;
      if (sb.ttl <= 0) {
        this.shockBursts.splice(i, 1);
      }
    }
  }

  private updateEnemies(dt: number): void {
    if (!this.level) return;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt * 3);

      // Slow factor inside Null Zone
      const inNull = this.nullZones.some((z) => dist(e.pos, z.pos) <= z.radius);
      const speedMult = inNull ? this.modifiers.nullEnemySlow : 1;

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.vel.x *= Math.pow(0.02, dt);
        e.vel.y *= Math.pow(0.02, dt);
        e.pos = resolveCircleWallCollision(
          { x: e.pos.x + e.vel.x * dt, y: e.pos.y + e.vel.y * dt },
          e.radius,
          this.walls,
          this.level.width,
          this.level.height,
        );
        if (e.stunTimer <= 0) {
          e.state = e.patrolPoints.length > 0 ? 'patrol' : 'idle';
        }
        continue;
      }

      if (e.deafTimer > 0) {
        e.deafTimer -= dt;
        if (e.deafTimer <= 0) {
          e.state = e.patrolPoints.length > 0 ? 'patrol' : 'idle';
        }
      }

      // Resonator emits rhythmic positive waves
      if (e.kind === 'resonator') {
        e.pulseTimer -= dt;
        if (e.pulseTimer <= 0) {
          e.pulseTimer = e.pulseInterval;
          if (!inNull && !isPointInDampener(e.pos, this.dampeners)) {
            this.spawnWave(e.pos, 1, 'resonator', 260, 225);
            this.sound.playPulse(1, this.getStereoPan(e.pos.x), true);
            e.illumination = 1;
          }
        }
      }

      // Direct close-range proximity detection (unless player in Null Zone or Echo Cloak)
      const dPlayer = dist(e.pos, this.playerPos);
      if (
        e.deafTimer <= 0 &&
        !this.playerInNullZone &&
        this.echoCloakTimer <= 0 &&
        e.kind !== 'resonator' &&
        dPlayer < (e.kind === 'lurker' && !e.awake ? 68 : 110) &&
        lineOfSightClear(e.pos, this.playerPos, this.walls)
      ) {
        if (!e.awake) {
          e.awake = true;
          this.sound.playEnemyAlert(e.kind, this.getStereoPan(e.pos.x));
        }
        e.state = 'chase';
        e.targetPos = { x: this.playerPos.x, y: this.playerPos.y };
        e.alertTimer = 2.6;
      }

      let moveTarget: Vec2 | null = null;
      let moveSpeed = e.baseSpeed * 0.52;

      if ((e.state === 'alert' || e.state === 'chase') && e.targetPos && e.deafTimer <= 0) {
        moveTarget = e.targetPos;
        moveSpeed = e.kind === 'stalker' ? e.baseSpeed : e.baseSpeed * 0.92;
        e.alertTimer -= dt;
        if (dist(e.pos, e.targetPos) < 18 || e.alertTimer <= 0) {
          e.targetPos = null;
          if (e.kind === 'lurker') {
            e.state = 'idle';
            e.awake = false;
          } else {
            e.state = e.patrolPoints.length > 0 ? 'patrol' : 'idle';
          }
        }
      } else if (e.patrolPoints.length > 0 && e.state !== 'deafened') {
        moveTarget = e.patrolPoints[e.patrolIdx];
        moveSpeed = e.baseSpeed * 0.56;
        if (dist(e.pos, moveTarget) < 14) {
          e.patrolIdx = (e.patrolIdx + 1) % e.patrolPoints.length;
          moveTarget = e.patrolPoints[e.patrolIdx];
        }
      }

      if (moveTarget) {
        const dir = normalize({ x: moveTarget.x - e.pos.x, y: moveTarget.y - e.pos.y });
        e.vel.x = dir.x * moveSpeed * speedMult;
        e.vel.y = dir.y * moveSpeed * speedMult;
        if (Math.hypot(e.vel.x, e.vel.y) > 2) {
          e.facing = Math.atan2(dir.y, dir.x);
        }
      } else {
        e.vel.x *= Math.pow(0.01, dt);
        e.vel.y *= Math.pow(0.01, dt);
      }

      e.pos = resolveCircleWallCollision(
        { x: e.pos.x + e.vel.x * dt, y: e.pos.y + e.vel.y * dt },
        e.radius,
        this.walls,
        this.level.width,
        this.level.height,
      );

      // Player collision check (brief invulnerability during peak Ember Dash frames)
      if (this.dashTimer <= 0.02 && dist(e.pos, this.playerPos) < e.radius + this.playerRadius - 3) {
        if (this.shieldReady) {
          this.shieldReady = false;
          this.cameraShake = 16;
          this.hitStopTimer = 0.048;
          this.screenFlash = 0.42;
          this.screenFlashColor = '#fde047';
          const burst: ShockBurst = {
            id: this.interferenceState.nextShockId++,
            pos: { x: this.playerPos.x, y: this.playerPos.y },
            radius: 170,
            ttl: 0.72,
            maxTtl: 0.72,
            power: 1.5,
          };
          this.shockBursts.push(burst);
          this.spawnWave(this.playerPos, 1, 'shield', 220, 360);
          this.sound.playConstructiveShock(0);
          this.spawnParticles(this.playerPos, '#fde047', 30, 80, 270, 'spark');
          this.spawnFloatingText(this.playerPos, '谐振护盾', '#fef08a', 'SHIELD', 1.18);
          this.callbacks.onVoiceBark?.('bark_shield_1');
          const dummyEvents = {
            newNullZones: [],
            newShockBursts: [],
            reflectedWaves: [],
            brokenCrystals: [],
            activatedSwitches: [],
            stunnedEnemies: [],
            deafenedEnemies: [],
          };
          applyShockBurst(burst, this.walls, this.switches, this.enemies, this.modifiers, dummyEvents);
          this.emitHud();
        } else {
          this.sound.setNullZoneEffect(false);
          this.sound.playDefeat();
          this.callbacks.onVoiceBark?.('bark_defeat_1');
          this.callbacks.onGameOver({ ...this.stats }, this.level);
          return;
        }
      }
    }
  }

  private updateIlluminationDecay(dt: number): void {
    const decayRate = 1 / (2.4 + this.modifiers.glowBonus);

    for (let i = 0; i < this.walls.length; i++) {
      const w = this.walls[i];
      const floor = w.kind === 'reflector' ? 0.24 : w.kind === 'crystal' ? 0.3 : w.kind === 'gate' && !w.open ? 0.38 : 0.08;
      w.illumination = Math.max(floor, w.illumination - dt * decayRate * 0.65);
      w.hitFlash = Math.max(0, (w.hitFlash ?? 0) - dt * 3);
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const floor = e.kind === 'resonator' ? 0.25 : 0.04;
      e.illumination = Math.max(floor, e.illumination - dt * decayRate * 0.9);
    }

    for (let i = 0; i < this.switches.length; i++) {
      const sw = this.switches[i];
      sw.pulsePhase += dt * 3;
      sw.illumination = Math.max(sw.activated ? 0.72 : 0.36, sw.illumination - dt * decayRate * 0.5);
    }

    for (let i = 0; i < this.dampeners.length; i++) {
      const d = this.dampeners[i];
      d.illumination = Math.max(0.28, d.illumination - dt * 0.22);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      if (p.kind === 'shard' || p.kind === 'spark') {
        p.vel.x *= Math.pow(0.18, dt);
        p.vel.y *= Math.pow(0.18, dt);
      } else if (p.kind === 'ring') {
        p.size += dt * 95;
      }
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.pos.y += ft.velY * dt;
      ft.velY *= Math.pow(0.28, dt);
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private updateTrail(dt: number): void {
    const spd = Math.hypot(this.playerVel.x, this.playerVel.y);
    if (spd > 35) {
      this.trailTimer -= dt;
      if (this.trailTimer <= 0) {
        this.trailTimer = 0.032;
        this.playerTrail.push({ pos: { x: this.playerPos.x, y: this.playerPos.y }, life: 0.42, maxLife: 0.42 });
      }
    }
    for (let i = this.playerTrail.length - 1; i >= 0; i--) {
      this.playerTrail[i].life -= dt;
      if (this.playerTrail[i].life <= 0) {
        this.playerTrail.splice(i, 1);
      }
    }
  }

  private updateCamera(dt: number): void {
    let targetX = this.playerPos.x;
    let targetY = this.playerPos.y;
    if (this.isAimingBeacon) {
      targetX = lerp(this.playerPos.x, this.aimWorldTarget.x, 0.25);
      targetY = lerp(this.playerPos.y, this.aimWorldTarget.y, 0.25);
    }
    const factor = 1 - Math.exp(-dt * 7);
    this.camera.x = lerp(this.camera.x, targetX, factor);
    this.camera.y = lerp(this.camera.y, targetY, factor);
  }

  public emitHud(): void {
    if (!this.level) {
      this.callbacks.onHudUpdate({
        screen: this.screen,
        mode: this.mode,
        levelCode: 'JT8-1',
        levelName: '',
        levelSubtitle: '',
        levelIndex: 1,
        beaconPhase: this.beaconPhase,
        beaconsReady: this.getAvailableBeacons(),
        maxBeacons: this.modifiers.maxBeacons,
        beaconCooldownPct: 0,
        dashCooldownPct: 0,
        shieldReady: this.shieldReady,
        inNullZone: false,
        inDampener: false,
        echoCloakActive: false,
        activeRelics: this.activeRelics,
        stats: { ...this.stats },
        pulseCooldownPct: 0,
      });
      return;
    }

    const maxCd = 0.55 * this.modifiers.beaconCooldownMult;
    this.callbacks.onHudUpdate({
      screen: this.screen,
      mode: this.mode,
      levelCode: this.level.code,
      levelName: this.level.name,
      levelSubtitle: this.level.subtitle,
      levelIndex: this.level.index,
      hint: this.level.hint,
      beaconPhase: this.beaconPhase,
      beaconsReady: this.getAvailableBeacons(),
      maxBeacons: this.modifiers.maxBeacons,
      beaconCooldownPct: clamp(this.beaconCooldown / maxCd, 0, 1),
      dashCooldownPct: clamp(this.dashCooldown / 1.45, 0, 1),
      shieldReady: this.shieldReady,
      inNullZone: this.playerInNullZone,
      inDampener: this.playerInDampener,
      echoCloakActive: this.echoCloakTimer > 0,
      activeRelics: this.activeRelics,
      stats: { ...this.stats },
      pulseCooldownPct: clamp(this.pulseCooldown / 0.28, 0, 1),
    });
  }
}

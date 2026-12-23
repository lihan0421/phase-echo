import type { SoundEngine } from '../audio/SoundEngine';
import {
  angleDiff,
  clamp,
  dist,
  isPointInDampener,
  isWallActive,
  lerp,
  lineOfSightClear,
  moveCircleWithSubsteps,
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
import {
  buildNavGrid,
  computeEnemySeparation,
  findPath,
  pathLength,
  type NavGrid,
} from './pathfinding';
import { computeRelicModifiers } from './relics';
import { computeTalentModifiers } from './talents';
import type {
  Beacon,
  DampenerZone,
  Enemy,
  EnemyProjectile,
  FloatingText,
  GameMode,
  HarmonicSwitch,
  HazardZone,
  LevelDef,
  NullZone,
  ObjectiveType,
  Particle,
  Phase,
  RelicId,
  RelicModifiers,
  ResonancePylon,
  RunStats,
  ScreenState,
  ShockBurst,
  SwordSlash,
  TalentId,
  TalentModifiers,
  TrailPoint,
  Vec2,
  WallSegment,
  Wave,
} from './types';

export interface BossHudInfo {
  name: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
}

export interface HudSnapshot {
  screen: ScreenState;
  mode: GameMode;
  levelCode: string;
  levelName: string;
  levelSubtitle: string;
  levelIndex: number;
  hint?: string;
  objectiveType: ObjectiveType;
  pylonsDone: number;
  pylonsTotal: number;
  surviveRemaining: number;
  exitUnlocked: boolean;
  hp: number;
  maxHp: number;
  sp: number;
  maxSp: number;
  skill1CdPct: number;
  skill2CdPct: number;
  skill3Ready: boolean;
  boss: BossHudInfo | null;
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
  public playerFacingX: 1 | -1 = 1;
  public actualMoveSpeed = 0;
  public aimCursorWorld: Vec2 | null = null;
  public readonly playerRadius = 13;
  public pendingEnemyAnims: Array<{ id: string; kind: 'attack' | 'skill'; phase: 1 | 2 }> = [];
  private navGrid: NavGrid | null = null;

  public hp = 3;
  public maxHp = 3;
  public invulnTimer = 0;
  public sp = 35;
  public readonly maxSp = 100;
  public reviveAvailable = false;

  public skill1Cd = 0;
  public skill2Cd = 0;
  public readonly skill1BaseCd = 7.5;
  public readonly skill2BaseCd = 5.5;

  public walls: WallSegment[] = [];
  public dampeners: DampenerZone[] = [];
  public switches: HarmonicSwitch[] = [];
  public pylons: ResonancePylon[] = [];
  public enemies: Enemy[] = [];
  public waves: Wave[] = [];
  public beacons: Beacon[] = [];
  public nullZones: NullZone[] = [];
  public shockBursts: ShockBurst[] = [];
  public swordSlashes: SwordSlash[] = [];
  public enemyProjectiles: EnemyProjectile[] = [];
  public hazardZones: HazardZone[] = [];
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
  public talentMods: TalentModifiers = computeTalentModifiers(1, []);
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

  public surviveRemaining = 0;
  public bossDefeatedTimer = -1;

  public stats: RunStats = {
    elapsedTime: 0,
    pulsesFired: 0,
    constructiveCount: 0,
    destructiveCount: 0,
    crystalsBroken: 0,
    enemiesStunned: 0,
    floorNumber: 1,
    xpEarned: 0,
    shardsEarned: 0,
    bossDefeated: false,
  };

  private demoTimer = 0;
  private pulseCooldown = 0;
  private beaconCooldown = 0;
  private footstepTimer = 0;
  private trailTimer = 0;
  private nextBeaconId = 1;
  private nextFloatId = 1;
  private nextSlashId = 1;
  private nextProjId = 1;
  private nextHazardId = 1;
  private delayedWaves: Array<{ timer: number; pos: Vec2; phase: Phase; range: number; speed: number; source: Wave['source'] }> = [];
  private queuedCoronaRings: Array<{ timer: number; radius: number; power: number }> = [];
  private interferenceState: InterferenceState = createInterferenceState();
  private hudThrottle = 0;
  private sound: SoundEngine;
  private callbacks: EngineCallbacks;

  constructor(sound: SoundEngine, callbacks: EngineCallbacks) {
    this.sound = sound;
    this.callbacks = callbacks;
    this.initDemoWaves();
  }

  public setProgression(level: number, unlockedTalents: TalentId[]): void {
    this.talentMods = computeTalentModifiers(level, unlockedTalents);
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

  public getSkill1MaxCd(): number {
    return this.skill1BaseCd * this.talentMods.skillCdMult;
  }

  public getSkill2MaxCd(): number {
    return this.skill2BaseCd * this.talentMods.skillCdMult;
  }

  public getDashMaxCd(): number {
    return 1.45 * this.talentMods.dashCdMult;
  }

  public isExitUnlocked(): boolean {
    if (!this.level) return false;
    if (this.level.objectiveType === 'escape') return true;
    if (this.level.objectiveType === 'resonance_nodes') {
      return this.pylons.every((p) => p.activated);
    }
    if (this.level.objectiveType === 'survive') {
      return this.surviveRemaining <= 0;
    }
    if (this.level.objectiveType === 'boss') {
      const boss = this.enemies.find((e) => e.isBoss);
      return !boss || boss.hp <= 0;
    }
    return true;
  }

  private addSp(amount: number): void {
    this.sp = clamp(this.sp + amount * this.talentMods.spGainMult, 0, this.maxSp);
  }

  public loadLevel(level: LevelDef, mode: GameMode, relics: RelicId[] = [], preserveStats = false): void {
    this.level = level;
    this.mode = mode;
    this.activeRelics = [...relics];
    this.modifiers = computeRelicModifiers(this.activeRelics);
    this.shieldReady = this.modifiers.hasHarmonicShield;

    this.maxHp = 3 + this.talentMods.maxHpBonus;
    this.hp = this.maxHp;
    this.invulnTimer = 0;
    this.sp = level.objectiveType === 'boss' ? 50 : 35;
    this.reviveAvailable = this.talentMods.reviveOnce;
    this.skill1Cd = 0;
    this.skill2Cd = 0;

    this.playerPos = { x: level.spawn.x, y: level.spawn.y };
    this.playerVel = { x: 0, y: 0 };
    this.playerFacing = Math.atan2(level.exit.y - level.spawn.y, level.exit.x - level.spawn.x);
    this.playerFacingX = Math.cos(this.playerFacing) < -0.1 ? -1 : 1;
    this.actualMoveSpeed = 0;
    this.pendingEnemyAnims = [];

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
    this.pylons = (level.pylons ?? []).map((p) => ({
      ...p,
      activated: false,
      charge: 0,
      illumination: 0.6,
      pulsePhase: Math.random() * Math.PI * 2,
    }));

    this.surviveRemaining = level.objectiveType === 'survive' ? (level.surviveDuration ?? 30) : 0;
    this.bossDefeatedTimer = -1;

    this.enemies = level.enemies.map((e) => {
      const isBoss = e.kind === 'boss_patriot' || e.kind === 'boss_snake';
      const defaultHp = e.kind === 'boss_snake' ? 165 : e.kind === 'boss_patriot' ? 120 : 1;
      const hp = e.hp ?? defaultHp;
      const baseSpeed =
        e.kind === 'hound'
          ? 208
          : e.kind === 'stalker'
            ? 148
            : e.kind === 'lurker'
              ? 182
              : e.kind === 'drone'
                ? 112
                : e.kind === 'sniper'
                  ? 64
                  : e.kind === 'boss_patriot'
                    ? 98
                    : e.kind === 'boss_snake'
                      ? 106
                      : 72;

      const initialFacing = e.pos.x > level.spawn.x ? Math.PI : 0;
      const visionRange =
        e.kind === 'sniper'
          ? 460
          : e.kind === 'hound'
            ? 255
            : e.kind === 'lurker'
              ? 230
              : e.kind === 'drone'
                ? (e.searchRange ?? 170)
                : e.kind === 'resonator'
                  ? 140
                  : 225;
      const visionHalfAngle =
        e.kind === 'sniper'
          ? 1.05
          : e.kind === 'hound'
            ? 0.92
            : e.kind === 'lurker'
              ? 1.1
              : e.kind === 'drone'
                ? 0.42
                : 0.78;

      return {
        id: e.id,
        kind: e.kind,
        pos: { x: e.pos.x, y: e.pos.y },
        vel: { x: 0, y: 0 },
        facing: initialFacing,
        facingX: e.pos.x > level.spawn.x ? -1 : 1,
        radius:
          e.kind === 'boss_patriot'
            ? 30
            : e.kind === 'boss_snake'
              ? 28
              : e.kind === 'resonator'
                ? 16
                : e.kind === 'drone'
                  ? 15
                  : e.kind === 'lurker'
                    ? 14
                    : 13,
        state: e.kind === 'lurker' ? 'idle' : e.patrolPoints && e.patrolPoints.length > 0 ? 'patrol' : 'idle',
        targetPos: null,
        lastKnownPos: null,
        awareness: 0,
        path: [],
        pathTimer: 0,
        searchTimer: 0,
        attackWindup: 0,
        stuckTimer: 0,
        lastCheckPos: { x: e.pos.x, y: e.pos.y },
        visionRange,
        visionHalfAngle,
        illumination: isBoss ? 0.9 : 0.14,
        stunTimer: 0,
        deafTimer: 0,
        alertTimer: 0,
        pulseTimer:
          isBoss
            ? 2.4
            : (e.pulseInterval ?? 2.8) - (e.pulseOffset ?? 0),
        pulseInterval:
          e.kind === 'boss_snake' ? 3.2 : e.kind === 'boss_patriot' ? 4.4 : e.pulseInterval ?? 2.8,
        patrolPoints: e.patrolPoints ? e.patrolPoints.map((p) => ({ ...p })) : [],
        patrolIdx: 0,
        awake: e.kind !== 'lurker',
        baseSpeed,
        hitFlash: 0,
        hp,
        maxHp: hp,
        phase: 1,
        isBoss,
        aimTimer: 0,
        aimTarget: null,
        attackCooldown: 1.6,
        searchAngle: e.searchAngle ?? 0,
        searchSweepSpeed: e.searchSweepSpeed ?? 1.25,
        searchRange: e.searchRange ?? 170,
        title: e.title,
      };
    });

    this.rebuildNavGrid();

    this.waves = [];
    this.beacons = [];
    this.nullZones = [];
    this.shockBursts = [];
    this.swordSlashes = [];
    this.enemyProjectiles = [];
    this.hazardZones = [];
    this.delayedWaves = [];
    this.queuedCoronaRings = [];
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
        xpEarned: 0,
        shardsEarned: 0,
        bossDefeated: false,
      };
    } else {
      this.stats.floorNumber = level.floorNumber ?? level.index;
      this.stats.bossDefeated = false;
    }

    this.spawnWave(this.playerPos, 1, 'player', 260 * this.getWaveRangeMult(), 310);
    this.screen = 'playing';
    this.emitHud();
  }

  private getWaveRangeMult(): number {
    return this.modifiers.waveRangeMult * this.talentMods.waveRangeMult;
  }

  public setScreen(screen: ScreenState): void {
    this.screen = screen;
    this.isAimingBeacon = false;
    this.sound.setNullZoneEffect(false);
    if (
      screen === 'menu' ||
      screen === 'level_select' ||
      screen === 'story_archive' ||
      screen === 'story' ||
      screen === 'guide' ||
      screen === 'talents'
    ) {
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
    const maxRange = 290 * this.getWaveRangeMult();
    this.spawnWave(this.playerPos, phase, 'player', maxRange, 330);
    this.pulseCooldown = 0.28;
    this.castAnimTimer = 0.28;
    this.castAnimPhase = phase;
    this.stats.pulsesFired++;
    this.addSp(4);

    if (phase === -1 && this.modifiers.echoCloakDuration > 0) {
      this.echoCloakTimer = this.modifiers.echoCloakDuration;
    }

    this.sound.playPulse(phase, 0, false);
    this.spawnRingParticle(this.playerPos, phase === 1 ? '#f59e0b' : '#e11d48', 28);
    this.spawnParticles(this.playerPos, phase === 1 ? '#fde047' : '#fb7185', 8, 35, 115, 'spark');
    this.emitHud();
    return true;
  }

  /** Skill 1: 照霎白夜 — Dual-phase wave (+ then delayed −) to effortlessly weave Silence zones */
  public useSkill1(): boolean {
    if (this.screen !== 'playing' || this.skill1Cd > 0) return false;
    this.skill1Cd = this.getSkill1MaxCd();
    this.castAnimTimer = 0.34;
    this.castAnimPhase = 1;
    const range = 310 * this.getWaveRangeMult();
    this.spawnWave(this.playerPos, 1, 'player', range, 340);
    this.delayedWaves.push({
      timer: 0.38,
      pos: { x: this.playerPos.x, y: this.playerPos.y },
      phase: -1,
      range: range * 0.96,
      speed: 335,
      source: 'player',
    });
    this.stats.pulsesFired += 2;
    this.addSp(8);
    this.sound.playPulse(1, 0, false);
    this.spawnFloatingText(this.playerPos, '照霎白夜', '#fde047', 'SKILL 1', 1.05);
    this.spawnRingParticle(this.playerPos, '#f59e0b', 42);
    this.emitHud();
    return true;
  }

  /** Skill 2: 阂断骤雪 — Piercing blazing sword wave aimed toward cursor (or soft auto-aim on touch) */
  public useSkill2(): boolean {
    if (this.screen !== 'playing' || this.skill2Cd > 0) return false;
    this.skill2Cd = this.getSkill2MaxCd();
    this.castAnimTimer = 0.3;
    this.castAnimPhase = 1;

    let aimAngle = this.playerFacing;
    if (this.aimCursorWorld && dist(this.playerPos, this.aimCursorWorld) > 12) {
      aimAngle = Math.atan2(
        this.aimCursorWorld.y - this.playerPos.y,
        this.aimCursorWorld.x - this.playerPos.x,
      );
      this.playerFacing = aimAngle;
      if (Math.abs(this.aimCursorWorld.x - this.playerPos.x) > 10) {
        this.playerFacingX = this.aimCursorWorld.x >= this.playerPos.x ? 1 : -1;
      }
    } else {
      // Gentle auto-assist toward nearest enemy within ±35° and 380px
      let bestAngle = aimAngle;
      let bestDist = 380;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = dist(this.playerPos, e.pos);
        if (d > bestDist) continue;
        const ang = Math.atan2(e.pos.y - this.playerPos.y, e.pos.x - this.playerPos.x);
        if (Math.abs(angleDiff(ang, aimAngle)) <= 0.62) {
          bestDist = d;
          bestAngle = ang;
        }
      }
      aimAngle = bestAngle;
      this.playerFacing = aimAngle;
      if (Math.abs(Math.cos(aimAngle)) > 0.25) {
        this.playerFacingX = Math.cos(aimAngle) >= 0 ? 1 : -1;
      }
    }

    const dir = { x: Math.cos(aimAngle), y: Math.sin(aimAngle) };
    const slash: SwordSlash = {
      id: this.nextSlashId++,
      pos: { x: this.playerPos.x + dir.x * 20, y: this.playerPos.y + dir.y * 20 },
      dir,
      speed: 520,
      radius: 26,
      ttl: 0.92,
      maxTtl: 0.92,
      phase: 1,
      damage: Math.round(18 * this.talentMods.bossDmgMult),
      hitEnemies: new Set(),
    };
    this.swordSlashes.push(slash);
    this.addSp(10);
    this.cameraShake = Math.max(this.cameraShake, 6);
    this.sound.playPulse(1, 0, false);
    this.spawnFloatingText(this.playerPos, '阂断骤雪', '#fda4af', 'SKILL 2', 1.05);
    this.emitHud();
    return true;
  }

  /** Skill 3: 日冕重烈 — 100 SP ultimate releasing 3–4 sequential Constructive ShockBurst rings */
  public useSkill3(): boolean {
    if (this.screen !== 'playing' || this.sp < this.maxSp) return false;
    this.sp = 0;
    this.castAnimTimer = 0.55;
    this.castAnimPhase = 1;
    this.cameraShake = Math.max(this.cameraShake, 18);
    this.screenFlash = 0.5;
    this.screenFlashColor = '#fde047';
    this.spawnFloatingText(this.playerPos, '日冕重烈', '#fef08a', 'ULTIMATE', 1.32);
    this.callbacks.onVoiceBark?.('bark_shock_1');

    const rings = this.talentMods.coronaRings;
    for (let i = 0; i < rings; i++) {
      this.queuedCoronaRings.push({
        timer: i * 0.28,
        radius: (130 + i * 38) * this.modifiers.shockRadiusMult * this.talentMods.shockRadiusMult,
        power: i === rings - 1 ? 1.45 : 1.0,
      });
    }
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
    const startPos = { x: this.playerPos.x, y: this.playerPos.y };
    this.playerFacing = Math.atan2(this.dashDir.y, this.dashDir.x);
    if (Math.abs(this.dashDir.x) > 0.15) {
      this.playerFacingX = this.dashDir.x >= 0 ? 1 : -1;
    }
    this.dashTimer = 0.16;
    this.dashCooldown = this.getDashMaxCd();
    this.spawnParticles(this.playerPos, '#f59e0b', 12, 40, 155, 'spark');
    this.spawnFloatingText(this.playerPos, '焰步', '#fde047', 'DASH', 0.82);
    this.sound.playBeaconThrow();

    // Shadow Capstone (shadow_4): leave behind a fast-fuse negative beacon
    if (this.talentMods.dashDropsBeacon) {
      this.beacons.push({
        id: this.nextBeaconId++,
        pos: startPos,
        startPos,
        target: startPos,
        flightTime: 0,
        flightDuration: 0.05,
        phase: -1,
        fuseTimer: 0.42,
        maxFuse: 0.42,
        landed: true,
        detonated: false,
        echoPending: false,
        echoTimer: 0,
        illumination: 1,
      });
    }

    this.emitHud();
    return true;
  }

  public damagePlayer(amount: number, sourcePos?: Vec2): void {
    if (this.screen !== 'playing' || !this.level) return;
    if (this.dashTimer > 0.02 || this.invulnTimer > 0) return;

    if (this.shieldReady) {
      this.shieldReady = false;
      this.invulnTimer = 1.05;
      this.triggerProtectiveBurst('残盾抵挡', 'SHIELD');
      this.callbacks.onVoiceBark?.('bark_shield_1');
      this.emitHud();
      return;
    }

    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 1.15;
    this.cameraShake = Math.max(this.cameraShake, 14);
    this.screenFlash = 0.36;
    this.screenFlashColor = '#e11d48';
    this.spawnFloatingText(this.playerPos, `-${amount} HP`, '#fb7185', 'HIT', 1.08);
    if (sourcePos) {
      const away = normalize({ x: this.playerPos.x - sourcePos.x, y: this.playerPos.y - sourcePos.y });
      this.playerVel.x = away.x * 260;
      this.playerVel.y = away.y * 260;
    }

    if (this.hp <= 0) {
      if (this.reviveAvailable) {
        this.reviveAvailable = false;
        this.hp = 1;
        this.invulnTimer = 1.65;
        this.triggerProtectiveBurst('灰烬涅槃', 'REBIRTH');
        this.callbacks.onVoiceBark?.('bark_shield_1');
        this.emitHud();
        return;
      }

      this.computeRewards(false);
      this.sound.setNullZoneEffect(false);
      this.sound.playDefeat();
      this.callbacks.onVoiceBark?.('bark_defeat_1');
      this.callbacks.onGameOver({ ...this.stats }, this.level);
      return;
    }

    this.sound.playEnemyAlert('stalker', 0);
    this.emitHud();
  }

  private triggerProtectiveBurst(text: string, subtext: string): void {
    this.cameraShake = 16;
    this.hitStopTimer = 0.048;
    this.screenFlash = 0.42;
    this.screenFlashColor = '#fde047';
    const burst: ShockBurst = {
      id: this.interferenceState.nextShockId++,
      pos: { x: this.playerPos.x, y: this.playerPos.y },
      radius: 175,
      ttl: 0.72,
      maxTtl: 0.72,
      power: 1.5,
    };
    this.shockBursts.push(burst);
    this.spawnWave(this.playerPos, 1, 'shield', 220, 360);
    this.sound.playConstructiveShock(0);
    this.spawnParticles(this.playerPos, '#fde047', 30, 80, 270, 'spark');
    this.spawnFloatingText(this.playerPos, text, '#fef08a', subtext, 1.18);
    const dummyEvents = {
      newNullZones: [],
      newShockBursts: [],
      reflectedWaves: [],
      brokenCrystals: [],
      activatedSwitches: [],
      activatedPylons: [],
      stunnedEnemies: [],
      deafenedEnemies: [],
    };
    applyShockBurst(
      burst,
      this.walls,
      this.switches,
      this.enemies,
      this.modifiers,
      dummyEvents,
      this.pylons,
      this.talentMods.bossDmgMult,
    );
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
    const aimDx = this.aimWorldTarget.x - this.playerPos.x;
    if (Math.abs(aimDx) > 10) {
      this.playerFacingX = aimDx >= 0 ? 1 : -1;
      this.playerFacing = Math.atan2(this.aimWorldTarget.y - this.playerPos.y, aimDx);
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

  private spawnFloatingText(pos: Vec2, text: string, color: string, subtext?: string, scale = 1, yOffset = 80): void {
    this.floatingTexts.push({
      id: this.nextFloatId++,
      pos: { x: pos.x, y: pos.y - yOffset },
      velY: -38,
      text,
      subtext,
      color,
      life: 1.05,
      maxLife: 1.05,
      scale,
    });
  }

  private computeRewards(victory: boolean): void {
    const baseXp = victory ? 55 + (this.level?.index ?? 1) * 14 : 18;
    const bonusXp =
      this.stats.constructiveCount * 4 +
      this.stats.destructiveCount * 4 +
      (this.stats.bossDefeated ? 110 : 0);
    const baseShards = victory ? 22 + (this.level?.index ?? 1) * 4 : 8;
    const bonusShards = this.stats.crystalsBroken * 3 + (this.stats.bossDefeated ? 50 : 0);
    this.stats.xpEarned = baseXp + bonusXp;
    this.stats.shardsEarned = baseShards + bonusShards;
  }

  private triggerVictory(): void {
    if (!this.level) return;
    this.computeRewards(true);
    this.sound.setNullZoneEffect(false);
    this.sound.playVictory();
    this.callbacks.onVoiceBark?.('bark_clear_1');
    if (this.mode === 'endless') {
      this.callbacks.onEndlessFloorClear({ ...this.stats }, this.stats.floorNumber);
    } else {
      this.callbacks.onLevelComplete({ ...this.stats }, this.level);
    }
  }

  public update(rawDt: number): void {
    const realDt = Math.min(rawDt, 0.05);
    this.ambientTime += realDt;

    if (
      this.screen === 'menu' ||
      this.screen === 'level_select' ||
      this.screen === 'story_archive' ||
      this.screen === 'story' ||
      this.screen === 'guide' ||
      this.screen === 'talents'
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
    this.skill1Cd = Math.max(0, this.skill1Cd - realDt);
    this.skill2Cd = Math.max(0, this.skill2Cd - realDt);
    this.invulnTimer = Math.max(0, this.invulnTimer - realDt);
    this.castAnimTimer = Math.max(0, this.castAnimTimer - realDt);
    this.echoCloakTimer = Math.max(0, this.echoCloakTimer - dt);
    this.cameraShake = Math.max(0, this.cameraShake - realDt * 28);

    // Passive SP trickle (stronger in Boss battles for snappy skill flow)
    this.addSp((this.level.objectiveType === 'boss' ? 4.8 : 2.6) * dt);

    if (this.level.objectiveType === 'survive' && this.surviveRemaining > 0) {
      const prev = Math.ceil(this.surviveRemaining);
      this.surviveRemaining = Math.max(0, this.surviveRemaining - dt);
      if (this.surviveRemaining <= 0 && prev > 0) {
        this.spawnFloatingText(this.level.exit, '撤离点开启！', '#38bdf8', 'EXIT UNLOCKED', 1.25);
        this.sound.playGateOpen(0);
      }
    }

    this.updateDelayedSkills(dt);
    this.updatePlayer(dt);
    this.updateSwordSlashes(dt);
    this.updateBeacons(dt);
    this.updateWaves(dt);
    this.updateInterference();
    this.updateZonesAndEffects(dt);
    this.updateEnemies(dt);
    this.updateProjectilesAndHazards(dt);
    this.updateIlluminationDecay(dt);
    this.updateParticles(dt);
    this.updateFloatingTexts(realDt);
    this.updateTrail(realDt);
    this.updateCamera(realDt);

    // Check delayed Boss kill victory celebration
    if (this.bossDefeatedTimer > 0) {
      this.bossDefeatedTimer -= realDt;
      if (this.bossDefeatedTimer <= 0) {
        this.triggerVictory();
        return;
      }
    }

    // Check Exit Portal (if unlocked)
    if (
      this.isExitUnlocked() &&
      dist(this.playerPos, this.level.exit) <= this.level.exitRadius + this.playerRadius - 4
    ) {
      this.triggerVictory();
      return;
    }

    this.hudThrottle -= realDt;
    if (this.hudThrottle <= 0) {
      this.hudThrottle = 0.08;
      this.emitHud();
    }
  }

  private updateDelayedSkills(dt: number): void {
    for (let i = this.delayedWaves.length - 1; i >= 0; i--) {
      const dw = this.delayedWaves[i];
      dw.timer -= dt;
      if (dw.timer <= 0) {
        this.spawnWave(dw.pos, dw.phase, dw.source, dw.range, dw.speed);
        this.sound.playPulse(dw.phase, 0, false);
        this.delayedWaves.splice(i, 1);
      }
    }

    for (let i = this.queuedCoronaRings.length - 1; i >= 0; i--) {
      const r = this.queuedCoronaRings[i];
      r.timer -= dt;
      if (r.timer <= 0) {
        const burst: ShockBurst = {
          id: this.interferenceState.nextShockId++,
          pos: { x: this.playerPos.x, y: this.playerPos.y },
          radius: r.radius,
          ttl: 0.72,
          maxTtl: 0.72,
          power: r.power,
        };
        this.shockBursts.push(burst);
        const events = {
          newNullZones: [],
          newShockBursts: [],
          reflectedWaves: [],
          brokenCrystals: [],
          activatedSwitches: [],
          activatedPylons: [],
          stunnedEnemies: [],
          deafenedEnemies: [],
        };
        applyShockBurst(
          burst,
          this.walls,
          this.switches,
          this.enemies,
          this.modifiers,
          events,
          this.pylons,
          this.talentMods.bossDmgMult,
        );
        this.handleInterferenceOutcomes(events);
        this.sound.playConstructiveShock(0);
        this.cameraShake = Math.max(this.cameraShake, 12);
        this.spawnParticles(this.playerPos, '#fde047', 24, 90, 260, 'spark');
        this.queuedCoronaRings.splice(i, 1);
      }
    }
  }

  private updateSwordSlashes(dt: number): void {
    for (let i = this.swordSlashes.length - 1; i >= 0; i--) {
      const s = this.swordSlashes[i];
      s.ttl -= dt;
      s.pos.x += s.dir.x * s.speed * dt;
      s.pos.y += s.dir.y * s.speed * dt;

      // Break crystals along path
      let mapChanged = false;
      for (const w of this.walls) {
        if (!isWallActive(w) || w.kind !== 'crystal') continue;
        if (segmentDistanceToPoint(s.pos, w) <= s.radius + 6) {
          w.broken = true;
          w.hitFlash = 1;
          mapChanged = true;
          this.stats.crystalsBroken++;
          const mid = { x: (w.x1 + w.x2) * 0.5, y: (w.y1 + w.y2) * 0.5 };
          this.sound.playCrystalShatter(this.getStereoPan(mid.x));
          this.spawnParticles(mid, '#fde047', 20, 60, 220, 'shard');
        }
      }

      // Flip switches
      for (const sw of this.switches) {
        if (!sw.activated && dist(s.pos, sw.pos) <= s.radius + sw.radius) {
          sw.activated = true;
          mapChanged = true;
          this.sound.playGateOpen(this.getStereoPan(sw.pos.x));
          this.spawnFloatingText(sw.pos, '防爆门开启', '#86efac', 'GATE OPEN', 1.05);
          for (const w of this.walls) {
            if (w.kind === 'gate' && w.gateId === sw.gateId) {
              w.open = true;
              w.hitFlash = 1;
            }
          }
        }
      }
      if (mapChanged) this.rebuildNavGrid();

      // Activate pylons
      for (const p of this.pylons) {
        if (!p.activated && dist(s.pos, p.pos) <= s.radius + p.radius + 4) {
          p.activated = true;
          p.charge = 1;
          this.spawnFloatingText(p.pos, '节点已激活', '#38bdf8', 'PYLON ONLINE', 1.08);
          this.sound.playGateOpen(this.getStereoPan(p.pos.x));
          if (this.isExitUnlocked() && this.level?.objectiveType === 'resonance_nodes') {
            this.spawnFloatingText(this.level.exit, '撤离点解锁！', '#fde047', 'EXIT READY', 1.25);
          }
        }
      }

      // Hit enemies
      for (const e of this.enemies) {
        if (s.hitEnemies.has(e.id)) continue;
        if (dist(s.pos, e.pos) <= s.radius + e.radius) {
          s.hitEnemies.add(e.id);
          e.hitFlash = 1;
          if (e.isBoss) {
            e.hp = Math.max(0, e.hp - s.damage);
            this.spawnFloatingText(e.pos, `-${s.damage}`, '#fde047', 'SLASH', 1.15);
            this.spawnParticles(e.pos, '#f59e0b', 16, 60, 200, 'spark');
            this.checkBossPhaseOrDeath(e);
          } else {
            e.stunTimer = Math.max(e.stunTimer, 2.8);
            e.state = 'stunned';
            this.stats.enemiesStunned++;
            this.spawnFloatingText(e.pos, '斩晕', '#fde047', 'STUN', 0.9);
          }
          this.addSp(6);
        }
      }

      if (s.ttl <= 0) {
        this.swordSlashes.splice(i, 1);
      }
    }
  }

  private checkBossPhaseOrDeath(e: Enemy): void {
    if (!e.isBoss) return;
    if (e.hp <= e.maxHp * 0.5 && e.phase === 1) {
      e.phase = 2;
      this.cameraShake = 18;
      this.screenFlash = 0.45;
      this.screenFlashColor = '#e11d48';
      this.spawnFloatingText(e.pos, '第二阶段！', '#fb7185', 'PHASE II', 1.35);
      this.sound.playEnemyAlert(e.kind, 0);
      this.spawnWave(e.pos, -1, 'resonator', 340, 260);
    }
    if (e.hp <= 0 && this.bossDefeatedTimer < 0) {
      this.stats.bossDefeated = true;
      this.bossDefeatedTimer = 0.9;
      this.cameraShake = 22;
      this.hitStopTimer = 0.08;
      this.screenFlash = 0.6;
      this.screenFlashColor = '#fde047';
      this.spawnParticles(e.pos, '#fde047', 45, 90, 320, 'spark');
      this.spawnFloatingText(e.pos, '首领击破！', '#fef08a', 'BOSS DEFEATED', 1.45);
      this.sound.playConstructiveShock(0);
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

  public rebuildNavGrid(): void {
    if (!this.level) return;
    this.navGrid = buildNavGrid(this.level.width, this.level.height, this.walls, 15, 28);
  }

  private updatePlayer(dt: number): void {
    if (!this.level) return;
    const baseSpeed = this.sneakInput ? 112 : 196;
    const speed = baseSpeed * this.modifiers.speedMult * this.talentMods.speedMult;

    const len = Math.hypot(this.moveInput.x, this.moveInput.y);
    const mag = Math.min(1, len);
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      const dashSpeed = 540 * this.modifiers.speedMult * this.talentMods.speedMult;
      this.playerVel.x = this.dashDir.x * dashSpeed;
      this.playerVel.y = this.dashDir.y * dashSpeed;
      this.spawnParticles(this.playerPos, '#f59e0b', 2, 15, 65, 'spark');
    } else if (len > 0.01) {
      const nx = this.moveInput.x / len;
      const ny = this.moveInput.y / len;
      this.playerVel.x = nx * speed * mag;
      this.playerVel.y = ny * speed * mag;
      this.playerFacing = Math.atan2(ny, nx);
      // Only update horizontal facing when moving clearly left/right (vertical W/S preserves facing!)
      if (Math.abs(this.moveInput.x) > 0.15) {
        this.playerFacingX = this.moveInput.x >= 0 ? 1 : -1;
      }
    } else {
      this.playerVel.x *= Math.pow(0.001, dt);
      this.playerVel.y *= Math.pow(0.001, dt);
    }

    const oldPos = { x: this.playerPos.x, y: this.playerPos.y };
    const nextPos = {
      x: this.playerPos.x + this.playerVel.x * dt,
      y: this.playerPos.y + this.playerVel.y * dt,
    };
    this.playerPos = moveCircleWithSubsteps(
      oldPos,
      nextPos,
      this.playerRadius,
      this.walls,
      this.level.width,
      this.level.height,
    );
    this.actualMoveSpeed = dt > 1e-4 ? dist(oldPos, this.playerPos) / dt : 0;

    this.playerInDampener = isPointInDampener(this.playerPos, this.dampeners);
    this.playerInNullZone = this.nullZones.some((z) => dist(this.playerPos, z.pos) <= z.radius);
    this.sound.setNullZoneEffect(this.playerInNullZone);

    const isSneaking = this.sneakInput || this.actualMoveSpeed < 130 || this.modifiers.silentSteps;
    if (this.actualMoveSpeed > 28 && !isSneaking && !this.playerInNullZone && !this.playerInDampener) {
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
            const maxRange = 295 * this.getWaveRangeMult();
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
          const maxRange = 260 * this.getWaveRangeMult();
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

      const inDampener = isPointInDampener(w.origin, this.dampeners);
      if (inDampener) {
        w.maxRadius = Math.min(w.maxRadius, w.radius + 36);
      }

      for (let wi = 0; wi < this.walls.length; wi++) {
        const seg = this.walls[wi];
        if (!isWallActive(seg)) continue;
        const d = segmentDistanceToPoint(w.origin, seg);
        if (Math.abs(d - w.radius) < 22) {
          seg.illumination = Math.max(seg.illumination, w.isFootstep ? 0.45 : 0.96);
        }
      }

      for (let si = 0; si < this.switches.length; si++) {
        const sw = this.switches[si];
        if (Math.abs(dist(w.origin, sw.pos) - w.radius) < 26) sw.illumination = 1;
      }

      for (let pi = 0; pi < this.pylons.length; pi++) {
        const p = this.pylons[pi];
        if (Math.abs(dist(w.origin, p.pos) - w.radius) < 26) p.illumination = 1;
      }

      for (let di = 0; di < this.dampeners.length; di++) {
        const dz = this.dampeners[di];
        const cx = dz.x + dz.w * 0.5;
        const cy = dz.y + dz.h * 0.5;
        if (Math.abs(dist(w.origin, { x: cx, y: cy }) - w.radius) < Math.max(dz.w, dz.h) * 0.65) {
          dz.illumination = Math.max(dz.illumination, 0.85);
        }
      }

      const originInNull = this.nullZones.some((z) => dist(w.origin, z.pos) <= z.radius);
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        if (e.hp <= 0) continue;
        const d = dist(w.origin, e.pos);
        if (Math.abs(d - w.radius) < 24) {
          e.illumination = Math.max(e.illumination, w.isFootstep ? 0.55 : 1);

          if (e.stunTimer > 0 || e.deafTimer > 0 || e.isBoss) continue;
          if (w.source === 'resonator' || w.source === 'shield') continue;
          if (originInNull || inDampener) continue;
          if (isPointInDampener(e.pos, this.dampeners)) continue;
          if (w.source === 'player' && this.echoCloakTimer > 0 && (e.kind === 'stalker' || e.kind === 'hound')) continue;
          if (this.nullZones.some((z) => dist(e.pos, z.pos) <= z.radius)) continue;

          // Wall-aware sound hearing: direct LOS OR short A* route around a doorway
          const heardDirect = lineOfSightClear(w.origin, e.pos, this.walls);
          let heardAroundCorner = false;
          if (!heardDirect && d < 175 && this.navGrid) {
            const p = findPath(this.navGrid, e.pos, w.origin, this.walls, 220);
            if (p.length > 0 && pathLength(e.pos, p) < 280) {
              heardAroundCorner = true;
            }
          }
          if (!heardDirect && !heardAroundCorner) continue;

          if (e.kind === 'lurker') {
            if (!e.awake) {
              e.awake = true;
              this.sound.playEnemyAlert(e.kind, this.getStereoPan(e.pos.x));
              this.callbacks.onVoiceBark?.('bark_alert_1');
            }
            e.state = 'investigate';
            e.targetPos = { x: w.origin.x, y: w.origin.y };
            e.lastKnownPos = { x: w.origin.x, y: w.origin.y };
            e.awareness = Math.max(e.awareness, 0.72);
            e.pathTimer = 0;
            e.alertTimer = 4.6;
          } else if (e.kind === 'stalker' || e.kind === 'hound') {
            const wasCalm = e.state === 'patrol' || e.state === 'idle' || e.state === 'search';
            if (e.state !== 'chase' && e.state !== 'windup') {
              e.state = 'investigate';
            }
            e.targetPos = { x: w.origin.x, y: w.origin.y };
            e.lastKnownPos = { x: w.origin.x, y: w.origin.y };
            e.awareness = Math.max(e.awareness, 0.52);
            e.pathTimer = 0;
            e.alertTimer = 4.8;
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
      this.enemies.filter((e) => e.hp > 0),
      this.nullZones,
      this.shockBursts,
      this.modifiers,
      this.interferenceState,
      this.pylons,
      this.talentMods.nullDurationMult,
      this.talentMods.shockRadiusMult,
      this.talentMods.bossDmgMult,
    );

    if (events.reflectedWaves.length > 0) {
      this.waves.push(...events.reflectedWaves);
    }

    this.handleInterferenceOutcomes(events);
    pruneInterferencePairs(this.interferenceState, this.waves);
  }

  private handleInterferenceOutcomes(events: ReturnType<typeof processWaveInterference>): void {
    for (const nz of events.newNullZones) {
      this.stats.destructiveCount++;
      this.addSp(6);
      this.sound.playDestructiveNull(this.getStereoPan(nz.pos.x));
      this.spawnParticles(nz.pos, '#e11d48', 14, 18, 65, 'null');
      this.spawnFloatingText(nz.pos, '黑焰寂灭', '#fecdd3', 'SILENCE', 0.96);
      this.screenFlash = Math.max(this.screenFlash, 0.16);
      this.screenFlashColor = '#a78bfa';
      this.callbacks.onVoiceBark?.(Math.random() < 0.5 ? 'bark_null_1' : 'bark_null_2');
    }

    for (const b of events.newShockBursts) {
      this.stats.constructiveCount++;
      this.addSp(9);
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

    if (events.brokenCrystals.length > 0 || events.activatedSwitches.length > 0) {
      this.rebuildNavGrid();
    }

    for (const p of events.activatedPylons) {
      this.sound.playGateOpen(this.getStereoPan(p.pos.x));
      this.spawnParticles(p.pos, '#38bdf8', 22, 55, 180, 'spark');
      this.spawnFloatingText(p.pos, '节点已激活', '#7dd3fc', 'PYLON ONLINE', 1.1);
      if (this.isExitUnlocked() && this.level?.objectiveType === 'resonance_nodes') {
        this.spawnFloatingText(this.level.exit, '撤离点解锁！', '#fde047', 'EXIT READY', 1.25);
      }
    }

    for (const e of events.stunnedEnemies) {
      this.stats.enemiesStunned++;
      if (e.isBoss) {
        const dmg = Math.max(1, Math.round(14 * this.talentMods.bossDmgMult));
        this.spawnFloatingText(e.pos, `-${dmg}`, '#fef08a', 'RESONANCE', 1.15);
        this.checkBossPhaseOrDeath(e);
      } else {
        this.sound.playEnemyStun(this.getStereoPan(e.pos.x));
        this.spawnFloatingText(e.pos, '眩晕', '#fde047', 'STUN', 0.92);
      }
    }
  }

  private updateZonesAndEffects(dt: number): void {
    for (let i = this.nullZones.length - 1; i >= 0; i--) {
      this.nullZones[i].ttl -= dt;
      if (this.nullZones[i].ttl <= 0) this.nullZones.splice(i, 1);
    }
    for (let i = this.shockBursts.length - 1; i >= 0; i--) {
      this.shockBursts[i].ttl -= dt;
      if (this.shockBursts[i].ttl <= 0) this.shockBursts.splice(i, 1);
    }
  }

  private setEnemyFacing(e: Enemy, angle: number): void {
    e.facing = angle;
    const dx = Math.cos(angle);
    if (Math.abs(dx) > 0.18) {
      e.facingX = dx >= 0 ? 1 : -1;
    }
  }

  private followPathToGoal(
    e: Enemy,
    goal: Vec2,
    moveSpeed: number,
    dt: number,
    speedMult: number,
    repathInterval = 0.34,
  ): void {
    if (!this.level) return;
    e.pathTimer -= dt;
    if (e.pathTimer <= 0 || e.path.length === 0) {
      e.pathTimer = repathInterval;
      if (this.navGrid) {
        const nextPath = findPath(this.navGrid, e.pos, goal, this.walls);
        e.path = nextPath.length > 0 ? nextPath : [goal];
      } else {
        e.path = [goal];
      }
    }

    while (e.path.length > 1 && dist(e.pos, e.path[0]) < Math.max(16, e.radius + 4)) {
      e.path.shift();
    }

    const wp = e.path[0] ?? goal;
    const dir = normalize({ x: wp.x - e.pos.x, y: wp.y - e.pos.y });
    const sep = computeEnemySeparation(e, this.enemies);
    const steer = normalize({ x: dir.x + sep.x * 0.55, y: dir.y + sep.y * 0.55 });
    const vx = steer.x * moveSpeed * speedMult;
    const vy = steer.y * moveSpeed * speedMult;
    e.vel.x = vx;
    e.vel.y = vy;

    if (Math.hypot(vx, vy) > 4) {
      this.setEnemyFacing(e, Math.atan2(dir.y, dir.x));
    }

    e.pos = moveCircleWithSubsteps(
      e.pos,
      { x: e.pos.x + e.vel.x * dt, y: e.pos.y + e.vel.y * dt },
      e.radius,
      this.walls,
      this.level.width,
      this.level.height,
    );

    // Stuck recovery: force repath or skip patrol point if wedged against a corner
    e.stuckTimer += dt;
    if (e.stuckTimer >= 0.45) {
      const moved = dist(e.pos, e.lastCheckPos);
      e.lastCheckPos = { x: e.pos.x, y: e.pos.y };
      e.stuckTimer = 0;
      if (moved < 5 && moveSpeed > 15) {
        e.pathTimer = 0;
        e.path = [];
        if (e.state === 'patrol' && e.patrolPoints.length > 1) {
          e.patrolIdx = (e.patrolIdx + 1) % e.patrolPoints.length;
        }
      }
    }
  }

  private canEnemySeePlayer(e: Enemy, dPlayer: number, hasLos: boolean): boolean {
    if (!hasLos || this.playerInNullZone || this.echoCloakTimer > 0) return false;
    const range = e.visionRange * this.talentMods.detectRangeMult;
    const bodySense = e.kind === 'hound' ? 72 : e.kind === 'lurker' && !e.awake ? 72 : 58;
    if (dPlayer <= bodySense) return true;
    if (dPlayer > range) return false;
    if (e.kind === 'lurker' && !e.awake) return false;
    const angToPlayer = Math.atan2(this.playerPos.y - e.pos.y, this.playerPos.x - e.pos.x);
    return Math.abs(angleDiff(angToPlayer, e.facing)) <= e.visionHalfAngle;
  }

  private updateEnemies(dt: number): void {
    if (!this.level) return;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt * 3);
      e.attackCooldown = Math.max(0, (e.attackCooldown ?? 0) - dt);

      const inNull = this.nullZones.some((z) => dist(e.pos, z.pos) <= z.radius);
      const speedMult = inNull ? this.modifiers.nullEnemySlow : 1;

      if (e.stunTimer > 0) {
        e.stunTimer -= dt;
        e.attackWindup = 0;
        e.vel.x *= Math.pow(0.02, dt);
        e.vel.y *= Math.pow(0.02, dt);
        if (e.kind !== 'drone') {
          e.pos = moveCircleWithSubsteps(
            e.pos,
            { x: e.pos.x + e.vel.x * dt, y: e.pos.y + e.vel.y * dt },
            e.radius,
            this.walls,
            this.level.width,
            this.level.height,
          );
        }
        if (e.stunTimer <= 0) {
          e.state = e.patrolPoints.length > 0 ? 'patrol' : 'idle';
          e.path = [];
        }
        continue;
      }

      if (e.deafTimer > 0) {
        e.deafTimer -= dt;
        e.awareness = Math.max(0, e.awareness - dt * 0.65);
        if (e.deafTimer <= 0) {
          e.state = e.patrolPoints.length > 0 ? 'patrol' : 'idle';
        }
      }

      const dPlayer = dist(e.pos, this.playerPos);
      const hasLos = lineOfSightClear(e.pos, this.playerPos, this.walls);

      // Resonator emits rhythmic positive waves
      if (e.kind === 'resonator') {
        e.pulseTimer -= dt;
        if (e.pulseTimer <= 0) {
          e.pulseTimer = e.pulseInterval;
          if (!inNull && !isPointInDampener(e.pos, this.dampeners)) {
            this.spawnWave(e.pos, 1, 'resonator', 260, 225);
            this.sound.playPulse(1, this.getStereoPan(e.pos.x), true);
            this.pendingEnemyAnims.push({ id: e.id, kind: 'attack', phase: 1 });
            e.illumination = 1;
          }
        }
      }

      // Sniper: directional cone + laser lock + high-velocity bolt
      if (e.kind === 'sniper') {
        const sees = this.canEnemySeePlayer(e, dPlayer, hasLos);
        if (sees && (e.attackCooldown ?? 0) <= 0) {
          e.aimTimer = (e.aimTimer ?? 0) + dt;
          e.aimTarget = { x: this.playerPos.x, y: this.playerPos.y };
          this.setEnemyFacing(e, Math.atan2(this.playerPos.y - e.pos.y, this.playerPos.x - e.pos.x));
          e.awareness = Math.min(1, e.awareness + dt * 1.4);
          e.illumination = 1;
          if (e.aimTimer >= 1.35) {
            const dir = normalize({ x: e.aimTarget.x - e.pos.x, y: e.aimTarget.y - e.pos.y });
            this.enemyProjectiles.push({
              id: this.nextProjId++,
              pos: { x: e.pos.x + dir.x * 18, y: e.pos.y + dir.y * 18 },
              vel: { x: dir.x * 520, y: dir.y * 520 },
              radius: 6,
              ttl: 1.5,
              color: '#ef4444',
              damage: 1,
            });
            this.pendingEnemyAnims.push({ id: e.id, kind: 'attack', phase: 1 });
            e.aimTimer = 0;
            e.aimTarget = null;
            e.attackCooldown = 2.4;
            this.sound.playPulse(-1, this.getStereoPan(e.pos.x), true);
          }
        } else {
          e.aimTimer = Math.max(0, (e.aimTimer ?? 0) - dt * 2.0);
          e.awareness = Math.max(0, e.awareness - dt * 0.55);
          if (e.aimTimer <= 0) {
            e.aimTarget = null;
            // Gentle sentry sweep while idle
            e.facing += Math.sin(this.ambientTime * 0.9 + i) * dt * 0.55;
            if (Math.abs(Math.cos(e.facing)) > 0.25) e.facingX = Math.cos(e.facing) >= 0 ? 1 : -1;
          }
        }
        continue;
      }

      // Drone: wall-ignoring patrol + STRICT searchlight cone check + telegraphed bomb circle
      if (e.kind === 'drone') {
        e.searchAngle = (e.searchAngle ?? 0) + (e.searchSweepSpeed ?? 1.25) * dt;
        const range = (e.searchRange ?? 170) * this.talentMods.detectRangeMult;
        if (e.patrolPoints.length > 0) {
          const target = e.patrolPoints[e.patrolIdx];
          const dir = normalize({ x: target.x - e.pos.x, y: target.y - e.pos.y });
          e.vel.x = dir.x * e.baseSpeed * speedMult;
          e.vel.y = dir.y * e.baseSpeed * speedMult;
          e.pos.x += e.vel.x * dt;
          e.pos.y += e.vel.y * dt;
          this.setEnemyFacing(e, Math.atan2(dir.y, dir.x));
          if (dist(e.pos, target) < 16) {
            e.patrolIdx = (e.patrolIdx + 1) % e.patrolPoints.length;
          }
        }
        const angToP = Math.atan2(this.playerPos.y - e.pos.y, this.playerPos.x - e.pos.x);
        const insideCone =
          dPlayer <= range && Math.abs(angleDiff(angToP, e.searchAngle)) <= 0.42;
        if (insideCone && !this.playerInNullZone && this.echoCloakTimer <= 0 && (e.attackCooldown ?? 0) <= 0) {
          e.awareness = 1;
          this.hazardZones.push({
            id: this.nextHazardId++,
            kind: 'circle',
            pos: { x: this.playerPos.x, y: this.playerPos.y },
            radius: 56,
            timer: 1.05,
            maxTimer: 1.05,
            exploded: false,
            lingerTimer: 0.25,
            color: '#f59e0b',
            damage: 1,
          });
          this.pendingEnemyAnims.push({ id: e.id, kind: 'attack', phase: 1 });
          e.attackCooldown = 3.2;
          this.spawnFloatingText(e.pos, '锁定轰炸！', '#fde047', 'ALERT', 0.85);
          this.sound.playEnemyAlert('stalker', this.getStereoPan(e.pos.x));
        } else {
          e.awareness = Math.max(0, e.awareness - dt * 0.7);
        }
        continue;
      }

      // Boss AI: Patriot (A* around pillars + Spine attack/skill anims + Phase 2 3-spear fan!)
      if (e.kind === 'boss_patriot') {
        e.illumination = 1;
        const dirToP = normalize({ x: this.playerPos.x - e.pos.x, y: this.playerPos.y - e.pos.y });
        const speed = e.baseSpeed * (e.phase === 2 ? 1.32 : 1) * speedMult;
        if (dPlayer > 110) {
          this.followPathToGoal(e, this.playerPos, speed, dt, 1, 0.28);
        } else {
          e.vel.x *= Math.pow(0.05, dt);
          e.vel.y *= Math.pow(0.05, dt);
          this.setEnemyFacing(e, Math.atan2(dirToP.y, dirToP.x));
        }
        e.pulseTimer -= dt;
        if (e.pulseTimer <= 0) {
          e.pulseTimer = e.phase === 2 ? 2.8 : 4.1;
          const spearRoll = Math.random() < 0.58;
          if (spearRoll) {
            const baseAng = Math.atan2(dirToP.y, dirToP.x);
            const angles = e.phase === 2 ? [baseAng - 0.28, baseAng, baseAng + 0.28] : [baseAng];
            for (const ang of angles) {
              this.hazardZones.push({
                id: this.nextHazardId++,
                kind: 'line',
                pos: { x: e.pos.x, y: e.pos.y },
                endPos: { x: e.pos.x + Math.cos(ang) * 520, y: e.pos.y + Math.sin(ang) * 520 },
                radius: 26,
                timer: e.phase === 2 ? 0.96 : 1.25,
                maxTimer: e.phase === 2 ? 0.96 : 1.25,
                exploded: false,
                lingerTimer: 0.3,
                color: e.phase === 2 ? '#ef4444' : '#f59e0b',
                damage: 1,
              });
            }
            this.pendingEnemyAnims.push({ id: e.id, kind: 'attack', phase: e.phase });
            this.spawnFloatingText(e.pos, e.phase === 2 ? '三重掷矛！' : '掷矛警戒！', '#fde047', 'HALBERD', 1.05);
          } else {
            this.spawnWave(e.pos, 1, 'resonator', 340, 250);
            this.hazardZones.push({
              id: this.nextHazardId++,
              kind: 'circle',
              pos: { x: e.pos.x, y: e.pos.y },
              radius: e.phase === 2 ? 132 : 98,
              timer: 1.0,
              maxTimer: 1.0,
              exploded: false,
              lingerTimer: 0.28,
              color: '#f97316',
              damage: 1,
            });
            this.pendingEnemyAnims.push({ id: e.id, kind: 'skill', phase: e.phase });
            this.spawnFloatingText(e.pos, '撼地重击', '#fb923c', 'QUAKE', 1.05);
          }
          this.sound.playPulse(1, this.getStereoPan(e.pos.x), true);
        }
        if (dPlayer < e.radius + this.playerRadius + 2) {
          this.damagePlayer(1, e.pos);
        }
        continue;
      }

      // Boss AI: Deathless Black Snake (A* pillar-smart orbiting + Phase 2 cross-beams + dual-phase waves)
      if (e.kind === 'boss_snake') {
        e.illumination = 1;
        const dirToP = normalize({ x: this.playerPos.x - e.pos.x, y: this.playerPos.y - e.pos.y });
        const targetDist = 230;
        const moveSign = dPlayer > targetDist + 40 ? 1 : dPlayer < targetDist - 40 ? -0.6 : 0;
        const orbitDir = { x: -dirToP.y, y: dirToP.x };
        const spd = e.baseSpeed * (e.phase === 2 ? 1.25 : 1) * speedMult;
        const desiredPos = {
          x: clamp(e.pos.x + (dirToP.x * moveSign + orbitDir.x * 0.72) * 140, 58, this.level.width - 58),
          y: clamp(e.pos.y + (dirToP.y * moveSign + orbitDir.y * 0.72) * 140, 58, this.level.height - 58),
        };
        this.followPathToGoal(e, desiredPos, spd, dt, 1, 0.35);
        this.setEnemyFacing(e, Math.atan2(dirToP.y, dirToP.x));
        e.pulseTimer -= dt;
        if (e.pulseTimer <= 0) {
          e.pulseTimer = e.phase === 2 ? 2.25 : 3.2;
          const phase: Phase = Math.random() < 0.5 ? 1 : -1;
          this.spawnWave(e.pos, phase, 'resonator', 360, 260);
          const pillarCount = e.phase === 2 ? 3 : 2;
          for (let k = 0; k < pillarCount; k++) {
            const jx = (Math.random() - 0.5) * 140;
            const jy = (Math.random() - 0.5) * 140;
            this.hazardZones.push({
              id: this.nextHazardId++,
              kind: 'circle',
              pos: {
                x: clamp(this.playerPos.x + jx, 60, this.level.width - 60),
                y: clamp(this.playerPos.y + jy, 60, this.level.height - 60),
              },
              radius: e.phase === 2 ? 72 : 60,
              timer: 1.15,
              maxTimer: 1.15,
              exploded: false,
              lingerTimer: 0.35,
              color: phase === -1 ? '#e11d48' : '#f59e0b',
              damage: 1,
            });
          }
          if (e.phase === 2) {
            // Blazing cross-line beams centered on player
            for (const ang of [0, Math.PI * 0.5]) {
              this.hazardZones.push({
                id: this.nextHazardId++,
                kind: 'line',
                pos: {
                  x: this.playerPos.x - Math.cos(ang) * 260,
                  y: this.playerPos.y - Math.sin(ang) * 260,
                },
                endPos: {
                  x: this.playerPos.x + Math.cos(ang) * 260,
                  y: this.playerPos.y + Math.sin(ang) * 260,
                },
                radius: 22,
                timer: 1.25,
                maxTimer: 1.25,
                exploded: false,
                lingerTimer: 0.32,
                color: '#e11d48',
                damage: 1,
              });
            }
          }
          this.pendingEnemyAnims.push({ id: e.id, kind: e.phase === 2 ? 'skill' : 'attack', phase: e.phase });
          this.spawnFloatingText(
            e.pos,
            phase === -1 ? '黑蛇炽焰(−)' : '焚世炎波(+)',
            phase === -1 ? '#fda4af' : '#fde047',
            'INTERFERE!',
            1.02,
          );
          this.sound.playPulse(phase, this.getStereoPan(e.pos.x), true);
        }
        if (dPlayer < e.radius + this.playerRadius + 2) {
          this.damagePlayer(1, e.pos);
        }
        continue;
      }

      // ===== Tactical Melee AI (stalker / hound / lurker / resonator) =====
      // 1) Telegraphed attack windup (fair Hades-style dash-dodge window!)
      if (e.state === 'windup') {
        e.vel.x *= Math.pow(0.02, dt);
        e.vel.y *= Math.pow(0.02, dt);
        e.attackWindup -= dt;
        if (e.attackWindup <= 0) {
          const strikeRange = e.radius + this.playerRadius + 22;
          if (dPlayer <= strikeRange && this.dashTimer <= 0.02) {
            this.damagePlayer(1, e.pos);
            if (this.screen !== 'playing') return;
          }
          e.attackCooldown = 0.65;
          e.state = 'chase';
          e.pathTimer = 0;
        }
        continue;
      }

      // 2) Directional Vision Cone + Smooth Awareness Meter (0..1)
      const seesPlayer = e.deafTimer <= 0 && this.canEnemySeePlayer(e, dPlayer, hasLos);
      if (e.kind !== 'resonator') {
        if (seesPlayer) {
          const proximity = clamp(1 - dPlayer / Math.max(80, e.visionRange), 0, 1);
          const fillRate = (1.25 + proximity * 1.65) * (this.sneakInput ? 0.55 : 1);
          e.awareness = Math.min(1, e.awareness + dt * fillRate);
          e.lastKnownPos = { x: this.playerPos.x, y: this.playerPos.y };
          e.targetPos = { x: this.playerPos.x, y: this.playerPos.y };
          e.alertTimer = e.kind === 'hound' ? 3.8 : 3.0;
          if (!e.awake) {
            e.awake = true;
          }
          if (e.awareness >= 1 && e.state !== 'chase') {
            e.state = 'chase';
            e.pathTimer = 0;
            this.sound.playEnemyAlert(e.kind, this.getStereoPan(e.pos.x));
            this.spawnFloatingText(e.pos, '发现!', '#ef4444', 'SPOTTED', 0.85, 76);
          } else if (e.state === 'patrol' || e.state === 'idle' || e.state === 'search') {
            e.state = 'investigate';
            e.pathTimer = 0;
          }
        } else {
          e.awareness = Math.max(0, e.awareness - dt * (e.state === 'chase' ? 0.25 : 0.42));
        }
      }

      // 3) State Machine Movement with A* pathfinding
      if (e.state === 'chase' && e.deafTimer <= 0) {
        const goal = seesPlayer ? this.playerPos : (e.lastKnownPos ?? e.targetPos);
        if (
          seesPlayer &&
          e.kind !== 'resonator' &&
          (e.attackCooldown ?? 0) <= 0 &&
          dPlayer <= e.radius + this.playerRadius + 16
        ) {
          e.state = 'windup';
          e.attackWindup = e.kind === 'hound' ? 0.2 : 0.26;
          this.setEnemyFacing(e, Math.atan2(this.playerPos.y - e.pos.y, this.playerPos.x - e.pos.x));
          this.pendingEnemyAnims.push({ id: e.id, kind: 'attack', phase: 1 });
          continue;
        }
        if (goal) {
          this.followPathToGoal(e, goal, e.baseSpeed, dt, speedMult, 0.3);
          if (!seesPlayer) {
            e.alertTimer -= dt;
            if (dist(e.pos, goal) < 22 || e.alertTimer <= 0) {
              e.state = 'search';
              e.searchTimer = 1.45;
              e.path = [];
            }
          }
        } else {
          e.state = 'search';
          e.searchTimer = 1.2;
        }
      } else if ((e.state === 'investigate' || e.state === 'alert') && e.targetPos && e.deafTimer <= 0) {
        this.followPathToGoal(e, e.targetPos, e.baseSpeed * 0.78, dt, speedMult, 0.38);
        e.alertTimer -= dt;
        if (dist(e.pos, e.targetPos) < 22 || e.alertTimer <= 0) {
          e.targetPos = null;
          e.state = 'search';
          e.searchTimer = 1.45;
          e.path = [];
        }
      } else if (e.state === 'search') {
        e.vel.x *= Math.pow(0.02, dt);
        e.vel.y *= Math.pow(0.02, dt);
        e.searchTimer -= dt;
        // Sweep gaze left and right to look for Talulah
        e.facing += Math.sin(e.searchTimer * 5.2) * dt * 2.4;
        if (Math.abs(Math.cos(e.facing)) > 0.22) e.facingX = Math.cos(e.facing) >= 0 ? 1 : -1;
        if (e.searchTimer <= 0) {
          if (e.kind === 'lurker') {
            e.state = 'idle';
            e.awake = false;
          } else {
            e.state = e.patrolPoints.length > 0 ? 'patrol' : 'idle';
            e.path = [];
            e.pathTimer = 0;
          }
        }
      } else if (e.patrolPoints.length > 0 && e.state !== 'deafened') {
        const pt = e.patrolPoints[e.patrolIdx];
        this.followPathToGoal(e, pt, e.baseSpeed * 0.56, dt, speedMult, 0.5);
        if (dist(e.pos, pt) < 18) {
          e.patrolIdx = (e.patrolIdx + 1) % e.patrolPoints.length;
          e.path = [];
          e.pathTimer = 0;
        }
      } else {
        e.vel.x *= Math.pow(0.01, dt);
        e.vel.y *= Math.pow(0.01, dt);
      }

      if (e.kind !== 'resonator' && dPlayer < e.radius + this.playerRadius - 4 && this.dashTimer <= 0.02) {
        this.damagePlayer(1, e.pos);
        if (this.screen !== 'playing') return;
      }
    }
  }

  private updateProjectilesAndHazards(dt: number): void {
    if (!this.level) return;

    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.ttl -= dt;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;

      let remove = p.ttl <= 0;
      if (!remove) {
        for (const w of this.walls) {
          if (isWallActive(w) && segmentDistanceToPoint(p.pos, w) <= p.radius + 2) {
            remove = true;
            this.spawnParticles(p.pos, p.color, 6, 40, 120, 'spark');
            break;
          }
        }
      }
      if (!remove && dist(p.pos, this.playerPos) <= p.radius + this.playerRadius) {
        this.damagePlayer(p.damage, p.pos);
        remove = true;
      }
      if (remove) this.enemyProjectiles.splice(i, 1);
    }

    for (let i = this.hazardZones.length - 1; i >= 0; i--) {
      const hz = this.hazardZones[i];
      if (!hz.exploded) {
        hz.timer -= dt;
        if (hz.timer <= 0) {
          hz.exploded = true;
          this.cameraShake = Math.max(this.cameraShake, 10);
          this.sound.playConstructiveShock(this.getStereoPan(hz.pos.x));
          if (hz.kind === 'circle') {
            this.spawnParticles(hz.pos, hz.color, 20, 60, 210, 'spark');
            if (dist(this.playerPos, hz.pos) <= hz.radius + this.playerRadius * 0.5) {
              this.damagePlayer(hz.damage, hz.pos);
            }
          } else if (hz.endPos) {
            const d = segmentDistanceToPoint(this.playerPos, {
              id: 'hz',
              kind: 'solid',
              illumination: 0,
              x1: hz.pos.x,
              y1: hz.pos.y,
              x2: hz.endPos.x,
              y2: hz.endPos.y,
            });
            if (d <= hz.radius + this.playerRadius * 0.45) {
              this.damagePlayer(hz.damage, hz.pos);
            }
          }
        }
      } else {
        hz.lingerTimer -= dt;
        if (hz.lingerTimer <= 0) {
          this.hazardZones.splice(i, 1);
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
      const floor = e.isBoss ? 0.9 : e.kind === 'resonator' ? 0.28 : e.kind === 'drone' ? 0.45 : 0.08;
      e.illumination = Math.max(floor, e.illumination - dt * decayRate * 0.9);
    }

    for (let i = 0; i < this.switches.length; i++) {
      const sw = this.switches[i];
      sw.pulsePhase += dt * 3;
      sw.illumination = Math.max(sw.activated ? 0.72 : 0.36, sw.illumination - dt * decayRate * 0.5);
    }

    for (let i = 0; i < this.pylons.length; i++) {
      const p = this.pylons[i];
      p.pulsePhase += dt * 3.4;
      p.illumination = Math.max(p.activated ? 0.9 : 0.48, p.illumination - dt * decayRate * 0.4);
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
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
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
      if (this.playerTrail[i].life <= 0) this.playerTrail.splice(i, 1);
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
    const bossEntity = this.enemies.find((e) => e.isBoss && e.hp > 0);
    const boss: BossHudInfo | null = bossEntity
      ? {
          name: bossEntity.title ?? (bossEntity.kind === 'boss_patriot' ? '爱国者' : '不死的黑蛇'),
          hp: Math.ceil(bossEntity.hp),
          maxHp: bossEntity.maxHp,
          phase: bossEntity.phase,
        }
      : null;

    const maxCd = 0.55 * this.modifiers.beaconCooldownMult;
    const base: HudSnapshot = {
      screen: this.screen,
      mode: this.mode,
      levelCode: this.level?.code ?? 'JT8-1',
      levelName: this.level?.name ?? '',
      levelSubtitle: this.level?.subtitle ?? '',
      levelIndex: this.level?.index ?? 1,
      hint: this.level?.hint,
      objectiveType: this.level?.objectiveType ?? 'escape',
      pylonsDone: this.pylons.filter((p) => p.activated).length,
      pylonsTotal: this.pylons.length,
      surviveRemaining: this.surviveRemaining,
      exitUnlocked: this.isExitUnlocked(),
      hp: this.hp,
      maxHp: this.maxHp,
      sp: Math.floor(this.sp),
      maxSp: this.maxSp,
      skill1CdPct: clamp(this.skill1Cd / this.getSkill1MaxCd(), 0, 1),
      skill2CdPct: clamp(this.skill2Cd / this.getSkill2MaxCd(), 0, 1),
      skill3Ready: this.sp >= this.maxSp,
      boss,
      beaconPhase: this.beaconPhase,
      beaconsReady: this.getAvailableBeacons(),
      maxBeacons: this.modifiers.maxBeacons,
      beaconCooldownPct: clamp(this.beaconCooldown / maxCd, 0, 1),
      dashCooldownPct: clamp(this.dashCooldown / this.getDashMaxCd(), 0, 1),
      shieldReady: this.shieldReady,
      inNullZone: this.playerInNullZone,
      inDampener: this.playerInDampener,
      echoCloakActive: this.echoCloakTimer > 0,
      activeRelics: this.activeRelics,
      stats: { ...this.stats },
      pulseCooldownPct: clamp(this.pulseCooldown / 0.28, 0, 1),
    };
    this.callbacks.onHudUpdate(base);
  }
}

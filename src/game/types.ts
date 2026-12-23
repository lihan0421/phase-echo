export interface Vec2 {
  x: number;
  y: number;
}

export type Phase = 1 | -1;

export type WallKind = 'solid' | 'reflector' | 'crystal' | 'gate';

export interface WallSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: WallKind;
  illumination: number;
  broken?: boolean;
  gateId?: string;
  open?: boolean;
  hitFlash?: number;
}

export interface DampenerZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  illumination: number;
}

export interface HarmonicSwitch {
  id: string;
  pos: Vec2;
  radius: number;
  gateId: string;
  activated: boolean;
  illumination: number;
  pulsePhase: number;
}

export type WaveSource = 'player' | 'beacon' | 'resonator' | 'footstep' | 'shield' | 'reflection';

export interface Wave {
  id: number;
  origin: Vec2;
  radius: number;
  maxRadius: number;
  speed: number;
  phase: Phase;
  source: WaveSource;
  parentWaveId?: number;
  reflectSegmentId?: string;
  reflectionDepth: number;
  energy: number;
  isFootstep?: boolean;
  reflectedWalls: Set<string>;
}

export interface Beacon {
  id: number;
  pos: Vec2;
  startPos: Vec2;
  target: Vec2;
  flightTime: number;
  flightDuration: number;
  phase: Phase;
  fuseTimer: number;
  maxFuse: number;
  landed: boolean;
  detonated: boolean;
  echoPending: boolean;
  echoTimer: number;
  illumination: number;
}

export interface NullZone {
  id: number;
  pos: Vec2;
  radius: number;
  ttl: number;
  maxTtl: number;
  seed: number;
}

export interface ShockBurst {
  id: number;
  pos: Vec2;
  radius: number;
  ttl: number;
  maxTtl: number;
  power: number;
}

export type EnemyKind =
  | 'stalker'
  | 'resonator'
  | 'lurker'
  | 'hound'
  | 'sniper'
  | 'drone'
  | 'boss_patriot'
  | 'boss_snake';

export type EnemyState =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'investigate'
  | 'search'
  | 'chase'
  | 'windup'
  | 'stunned'
  | 'deafened';

export interface Enemy {
  id: string;
  kind: EnemyKind;
  pos: Vec2;
  vel: Vec2;
  facing: number;
  facingX: 1 | -1;
  radius: number;
  state: EnemyState;
  targetPos: Vec2 | null;
  lastKnownPos: Vec2 | null;
  awareness: number;
  path: Vec2[];
  pathTimer: number;
  searchTimer: number;
  attackWindup: number;
  stuckTimer: number;
  lastCheckPos: Vec2;
  visionRange: number;
  visionHalfAngle: number;
  illumination: number;
  stunTimer: number;
  deafTimer: number;
  alertTimer: number;
  pulseTimer: number;
  pulseInterval: number;
  patrolPoints: Vec2[];
  patrolIdx: number;
  awake: boolean;
  baseSpeed: number;
  hitFlash: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  isBoss?: boolean;
  aimTimer?: number;
  aimTarget?: Vec2 | null;
  attackCooldown?: number;
  searchAngle?: number;
  searchSweepSpeed?: number;
  searchRange?: number;
  title?: string;
}

export interface MapLight {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  flicker: number;
  phase: number;
}

export interface MapProp {
  x: number;
  y: number;
  kind: 'brazier' | 'crate' | 'barricade' | 'banner' | 'crystal_outcrop' | 'pillar_cap' | 'vent';
  angle: number;
  scale: number;
}

export type ObjectiveType = 'escape' | 'resonance_nodes' | 'survive' | 'boss';

export interface ResonancePylon {
  id: string;
  pos: Vec2;
  radius: number;
  activated: boolean;
  charge: number;
  illumination: number;
  pulsePhase: number;
}

export interface SwordSlash {
  id: number;
  pos: Vec2;
  dir: Vec2;
  speed: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  phase: Phase;
  damage: number;
  hitEnemies: Set<string>;
}

export interface EnemyProjectile {
  id: number;
  pos: Vec2;
  vel: Vec2;
  radius: number;
  ttl: number;
  color: string;
  damage: number;
}

export interface HazardZone {
  id: number;
  kind: 'circle' | 'line';
  pos: Vec2;
  endPos?: Vec2;
  radius: number;
  timer: number;
  maxTimer: number;
  exploded: boolean;
  lingerTimer: number;
  color: string;
  damage: number;
}

export interface Particle {
  pos: Vec2;
  vel: Vec2;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'shard' | 'spark' | 'null' | 'ring';
}

export interface FloatingText {
  id: number;
  pos: Vec2;
  velY: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface TrailPoint {
  pos: Vec2;
  life: number;
  maxLife: number;
}

export type BgmTrack = 'title' | 'story' | 'stealth' | 'climax';

export type RelicId =
  | 'twin_beacon'
  | 'phase_mirror'
  | 'cryo_null'
  | 'aftershock'
  | 'resonance_amp'
  | 'silent_steps'
  | 'wide_sonar'
  | 'quick_charge'
  | 'echo_cloak'
  | 'harmonic_shield'
  | 'long_throw'
  | 'beacon_echo';

export interface RelicDef {
  id: RelicId;
  name: string;
  subtitle: string;
  icon: string;
  desc: string;
  accent: string;
}

export interface RelicModifiers {
  maxBeacons: number;
  phaseMirror: boolean;
  nullDurationMult: number;
  nullEnemySlow: number;
  aftershockSolid: boolean;
  shockRadiusMult: number;
  stunBonus: number;
  silentSteps: boolean;
  speedMult: number;
  waveRangeMult: number;
  glowBonus: number;
  beaconCooldownMult: number;
  beaconFuse: number;
  echoCloakDuration: number;
  hasHarmonicShield: boolean;
  throwRangeMult: number;
  slowMoScale: number;
  beaconEcho: boolean;
}

export type TalentBranch = 'pyro' | 'shadow' | 'draco';

export type TalentId =
  | 'pyro_1' | 'pyro_2' | 'pyro_3' | 'pyro_4'
  | 'shadow_1' | 'shadow_2' | 'shadow_3' | 'shadow_4'
  | 'draco_1' | 'draco_2' | 'draco_3' | 'draco_4';

export interface TalentDef {
  id: TalentId;
  branch: TalentBranch;
  tier: 1 | 2 | 3 | 4;
  name: string;
  subtitle: string;
  icon: string;
  cost: number;
  desc: string;
  prereq?: TalentId;
}

export interface TalentModifiers {
  maxHpBonus: number;
  speedMult: number;
  dashCdMult: number;
  waveRangeMult: number;
  shockRadiusMult: number;
  bossDmgMult: number;
  spGainMult: number;
  skillCdMult: number;
  nullDurationMult: number;
  detectRangeMult: number;
  dashDropsBeacon: boolean;
  coronaRings: number;
  reviveOnce: boolean;
}

export type BiomeId = 'tundra' | 'chernobog' | 'sarkaz' | 'glacier' | 'citadel';

export interface LevelDef {
  id: string;
  index: number;
  code: string;
  biome: BiomeId;
  name: string;
  subtitle: string;
  hint?: string;
  objectiveType: ObjectiveType;
  surviveDuration?: number;
  pylons?: Omit<ResonancePylon, 'activated' | 'charge' | 'illumination' | 'pulsePhase'>[];
  width: number;
  height: number;
  spawn: Vec2;
  exit: Vec2;
  exitRadius: number;
  walls: Omit<WallSegment, 'illumination'>[];
  dampeners: Omit<DampenerZone, 'illumination'>[];
  switches: Omit<HarmonicSwitch, 'activated' | 'illumination' | 'pulsePhase'>[];
  enemies: Array<{
    id: string;
    kind: EnemyKind;
    pos: Vec2;
    patrolPoints?: Vec2[];
    pulseInterval?: number;
    pulseOffset?: number;
    hp?: number;
    title?: string;
    searchAngle?: number;
    searchSweepSpeed?: number;
    searchRange?: number;
  }>;
  isEndless?: boolean;
  floorNumber?: number;
}

export type GameMode = 'campaign' | 'endless';

export type ScreenState =
  | 'menu'
  | 'level_select'
  | 'story_archive'
  | 'story'
  | 'guide'
  | 'talents'
  | 'playing'
  | 'paused'
  | 'relic_select'
  | 'level_complete'
  | 'campaign_clear'
  | 'game_over';

export interface RunStats {
  elapsedTime: number;
  pulsesFired: number;
  constructiveCount: number;
  destructiveCount: number;
  crystalsBroken: number;
  enemiesStunned: number;
  floorNumber: number;
  xpEarned: number;
  shardsEarned: number;
  bossDefeated?: boolean;
}

export interface LevelProgress {
  completed: boolean;
  bestTime: number | null;
  minPulses: number | null;
}

export interface SaveData {
  unlockedLevel: number; // 1-indexed max unlocked campaign level
  levelProgress: Record<string, LevelProgress>;
  endlessBestFloor: number;
  totalInterferences: number;
  muted: boolean;
  touchMode: 'auto' | 'on' | 'off';
  bgmVolume: number;
  voiceVolume: number;
  sfxVolume: number;
  seenStories: Record<string, boolean>;
  xp: number;
  level: number;
  shards: number;
  unlockedTalents: TalentId[];
}

export interface InterferenceEvents {
  newNullZones: NullZone[];
  newShockBursts: ShockBurst[];
  reflectedWaves: Wave[];
  brokenCrystals: WallSegment[];
  activatedSwitches: HarmonicSwitch[];
  activatedPylons: ResonancePylon[];
  stunnedEnemies: Enemy[];
  deafenedEnemies: Enemy[];
}

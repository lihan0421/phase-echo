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

export type EnemyKind = 'stalker' | 'resonator' | 'lurker';

export type EnemyState = 'idle' | 'patrol' | 'alert' | 'chase' | 'stunned' | 'deafened';

export interface Enemy {
  id: string;
  kind: EnemyKind;
  pos: Vec2;
  vel: Vec2;
  facing: number;
  radius: number;
  state: EnemyState;
  targetPos: Vec2 | null;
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

export type BiomeId = 'tundra' | 'chernobog' | 'citadel';

export interface LevelDef {
  id: string;
  index: number;
  code: string;
  biome: BiomeId;
  name: string;
  subtitle: string;
  hint?: string;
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
}

export interface InterferenceEvents {
  newNullZones: NullZone[];
  newShockBursts: ShockBurst[];
  reflectedWaves: Wave[];
  brokenCrystals: WallSegment[];
  activatedSwitches: HarmonicSwitch[];
  stunnedEnemies: Enemy[];
  deafenedEnemies: Enemy[];
}

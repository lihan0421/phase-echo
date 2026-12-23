import type { RelicDef, RelicId, RelicModifiers } from './types';

export const RELICS: RelicDef[] = [
  {
    id: 'twin_beacon',
    name: '双生信标',
    subtitle: 'TWIN BEACON',
    icon: '◈',
    desc: '可同时在场上布设的延迟信标上限 +1，轻松构筑三波连锁干涉。',
    accent: '#38bdf8',
  },
  {
    id: 'phase_mirror',
    name: '反相反射',
    subtitle: 'PHASE MIRROR',
    icon: '⟐',
    desc: '声波击中反射壁后自动翻转相位（+ ⇄ -），一发声波即可织出静音盲区。',
    accent: '#f43f5e',
  },
  {
    id: 'cryo_null',
    name: '绝对零度',
    subtitle: 'CRYO NULL',
    icon: '∅',
    desc: '相消静音区持续时间 +45%，并使区内的敌方移速降低 70%。',
    accent: '#a78bfa',
  },
  {
    id: 'aftershock',
    name: '回声余震',
    subtitle: 'AFTERSHOCK',
    icon: '◎',
    desc: '普通实心墙面也会微弱反弹玩家主波（55% 射程），随处可借墙共振。',
    accent: '#38bdf8',
  },
  {
    id: 'resonance_amp',
    name: '高频增幅',
    subtitle: 'RESONANCE AMP',
    icon: '⚡',
    desc: '同相共振冲击波半径 +35%，敌人眩晕时间额外 +1.5 秒。',
    accent: '#fde047',
  },
  {
    id: 'silent_steps',
    name: '寂静步履',
    subtitle: 'SILENT STEPS',
    icon: '≈',
    desc: '常规移动完全静音，且移动速度提升 15%。',
    accent: '#2dd4bf',
  },
  {
    id: 'wide_sonar',
    name: '深渊广域',
    subtitle: 'WIDE SONAR',
    icon: '◉',
    desc: '所有主动声波探测半径 +28%，墙体余晖留存时间显著延长。',
    accent: '#38bdf8',
  },
  {
    id: 'quick_charge',
    name: '快速蓄能',
    subtitle: 'QUICK CHARGE',
    icon: '↻',
    desc: '信标冷却时间 -35%，落地引信缩短至 1.0 秒，操作更凌厉。',
    accent: '#fde047',
  },
  {
    id: 'echo_cloak',
    name: '余波隐匿',
    subtitle: 'ECHO CLOAK',
    icon: '◌',
    desc: '每次释放反相波 (-) 时，获得 0.9 秒短时匿声护幕，寻声者无法锁定你。',
    accent: '#f43f5e',
  },
  {
    id: 'harmonic_shield',
    name: '谐振护盾',
    subtitle: 'HARMONIC SHIELD',
    icon: '⬡',
    desc: '每层可抵挡 1 次致命撞击，并自动引爆全向共振冲击波震晕周围敌人。',
    accent: '#fde047',
  },
  {
    id: 'long_throw',
    name: '远距投掷',
    subtitle: 'LONG THROW',
    icon: '↗',
    desc: '信标投掷射程 +45%，瞄准拖曳时慢动作进一步降至 0.2x。',
    accent: '#2dd4bf',
  },
  {
    id: 'beacon_echo',
    name: '连锁信标',
    subtitle: 'BEACON ECHO',
    icon: '⋮',
    desc: '延迟信标引爆后 0.55 秒，在同一位置自动再发出一道同相余波。',
    accent: '#a78bfa',
  },
];

export const RELIC_MAP = new Map<RelicId, RelicDef>(RELICS.map((r) => [r.id, r]));

export function computeRelicModifiers(activeRelics: RelicId[]): RelicModifiers {
  const has = (id: RelicId) => activeRelics.includes(id);
  return {
    maxBeacons: has('twin_beacon') ? 2 : 1,
    phaseMirror: has('phase_mirror'),
    nullDurationMult: has('cryo_null') ? 1.45 : 1,
    nullEnemySlow: has('cryo_null') ? 0.3 : 0.72,
    aftershockSolid: has('aftershock'),
    shockRadiusMult: has('resonance_amp') ? 1.35 : 1,
    stunBonus: has('resonance_amp') ? 1.5 : 0,
    silentSteps: has('silent_steps'),
    speedMult: has('silent_steps') ? 1.15 : 1,
    waveRangeMult: has('wide_sonar') ? 1.28 : 1,
    glowBonus: has('wide_sonar') ? 1.2 : 0,
    beaconCooldownMult: has('quick_charge') ? 0.65 : 1,
    beaconFuse: has('quick_charge') ? 1.0 : 1.45,
    echoCloakDuration: has('echo_cloak') ? 0.9 : 0,
    hasHarmonicShield: has('harmonic_shield'),
    throwRangeMult: has('long_throw') ? 1.45 : 1,
    slowMoScale: has('long_throw') ? 0.2 : 0.3,
    beaconEcho: has('beacon_echo'),
  };
}

export function pickRelicChoices(owned: RelicId[], count = 3): RelicDef[] {
  const ownedSet = new Set(owned);
  const pool = RELICS.filter((r) => !ownedSet.has(r.id));
  const source = pool.length >= count ? [...pool] : [...RELICS];
  const picks: RelicDef[] = [];
  for (let i = 0; i < count && source.length > 0; i++) {
    const idx = Math.floor(Math.random() * source.length);
    picks.push(source.splice(idx, 1)[0]);
  }
  return picks;
}

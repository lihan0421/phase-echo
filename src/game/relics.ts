import type { RelicDef, RelicId, RelicModifiers } from './types';

export const RELICS: RelicDef[] = [
  {
    id: 'twin_beacon',
    name: '双生炎晶信标',
    subtitle: 'TWIN EMBER BEACON',
    icon: '◈',
    desc: '可同时布设的炎晶信标上限 +1，轻松编织三重源石共鸣网。',
    accent: '#f59e0b',
  },
  {
    id: 'phase_mirror',
    name: '黑蛇折光棱镜',
    subtitle: 'SERPENT PRISM',
    icon: '⟐',
    desc: '炎波经法术棱镜反射后自动反转为黑焰相位（+ ⇄ −），一剑即可织出寂灭领域。',
    accent: '#e11d48',
  },
  {
    id: 'cryo_null',
    name: '霜星的冰晶吊坠',
    subtitle: "FROSTNOVA'S PENDANT",
    icon: '❄',
    desc: '寂灭盲区持续时间 +45%，并使区内的乌萨斯守卫冻结减速 70%。',
    accent: '#38bdf8',
  },
  {
    id: 'aftershock',
    name: '切城共鸣音叉',
    subtitle: 'CHERNOBOG FORK',
    icon: '◎',
    desc: '普通废墟墙体也会反弹塔露拉的炽炎主波（55% 射程），随处借墙破晶。',
    accent: '#f59e0b',
  },
  {
    id: 'resonance_amp',
    name: '焚烬炎刃核心',
    subtitle: 'IGNITION CORE',
    icon: '🔥',
    desc: '同相焚烬冲击波半径 +35%，敌方眩晕时间额外 +1.5 秒。',
    accent: '#fde047',
  },
  {
    id: 'silent_steps',
    name: '雪怪潜行披风',
    subtitle: 'YETI CLOAK',
    icon: '≈',
    desc: '常规移动完全静音，且移动速度提升 15%。',
    accent: '#38bdf8',
  },
  {
    id: 'wide_sonar',
    name: '罗德岛广域雷达',
    subtitle: 'RHODES RADAR',
    icon: '◉',
    desc: '所有主动法术波半径 +28%，视野与源石高亮余晖大幅延长。',
    accent: '#eab308',
  },
  {
    id: 'quick_charge',
    name: '源石超频催化器',
    subtitle: 'OVERCLOCK CATALYST',
    icon: '↻',
    desc: '炎晶信标冷却 -35%，落地引信缩短至 1.0 秒，连招节奏更凌厉。',
    accent: '#fde047',
  },
  {
    id: 'echo_cloak',
    name: '阿丽娜的干花书签',
    subtitle: "ALINA'S BOOKMARK",
    icon: '✿',
    desc: '每次挥出反相黑焰波 (−) 时，获得 0.9 秒短时匿息，巡逻兵无法锁定你。',
    accent: '#fb7185',
  },
  {
    id: 'harmonic_shield',
    name: '爱国者的残盾',
    subtitle: "PATRIOT'S AEGIS",
    icon: '⬡',
    desc: '每层可抵挡 1 次致命打击，并自动释放全向焚烬冲击震晕周围敌人。',
    accent: '#f59e0b',
  },
  {
    id: 'long_throw',
    name: '乌萨斯投掷臂铠',
    subtitle: 'URSUS GAUNTLET',
    icon: '↗',
    desc: '炎晶信标投掷射程 +45%，瞄准拖曳时慢动作进一步降至 0.2×。',
    accent: '#2dd4bf',
  },
  {
    id: 'beacon_echo',
    name: '余烬连锁火种',
    subtitle: 'CHAIN EMBER',
    icon: '⋮',
    desc: '炎晶信标引爆后 0.55 秒，在同一位置自动再迸发一道同相余波。',
    accent: '#e11d48',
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

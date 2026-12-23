import type { TalentBranch, TalentDef, TalentId, TalentModifiers } from './types';

export interface TalentBranchMeta {
  id: TalentBranch;
  name: string;
  subtitle: string;
  color: string;
  icon: string;
}

export const TALENT_BRANCHES: TalentBranchMeta[] = [
  {
    id: 'pyro',
    name: '炽焰',
    subtitle: 'BLAZING ARTS',
    color: '#f59e0b',
    icon: '🔥',
  },
  {
    id: 'shadow',
    name: '潜影',
    subtitle: 'SILENT SERPENT',
    color: '#a78bfa',
    icon: '◈',
  },
  {
    id: 'draco',
    name: '德拉克',
    subtitle: 'DRACO SOVEREIGN',
    color: '#fb7185',
    icon: '♛',
  },
];

export const TALENT_TREE: TalentDef[] = [
  // Branch 1: 炽焰 (Pyro / Offense)
  {
    id: 'pyro_1',
    branch: 'pyro',
    tier: 1,
    name: '余烬扩域',
    subtitle: 'EMBER SPAN',
    icon: '◎',
    cost: 25,
    desc: '所有主动法术波半径 +14%。',
  },
  {
    id: 'pyro_2',
    branch: 'pyro',
    tier: 2,
    name: '焚烬强谐',
    subtitle: 'SCORCH RESONANCE',
    icon: '✹',
    cost: 45,
    prereq: 'pyro_1',
    desc: '同相焚烬爆发半径 +20%，对 Boss 伤害 +22%。',
  },
  {
    id: 'pyro_3',
    branch: 'pyro',
    tier: 3,
    name: '沸腾源石',
    subtitle: 'BOILING ORIGINIUM',
    icon: '⚡',
    cost: 70,
    prereq: 'pyro_2',
    desc: '技能 SP 获取速度 +35%，主动技能冷却 -18%。',
  },
  {
    id: 'pyro_4',
    branch: 'pyro',
    tier: 4,
    name: '日冕重烈·极',
    subtitle: 'SOLAR APEX',
    icon: '☀',
    cost: 100,
    prereq: 'pyro_3',
    desc: '奥义「日冕重烈」额外释放 1 环焚烬爆发（共 4 环），对 Boss 伤害再 +25%。',
  },

  // Branch 2: 潜影 (Shadow / Stealth & Mobility)
  {
    id: 'shadow_1',
    branch: 'shadow',
    tier: 1,
    name: '雪原轻步',
    subtitle: 'FROST STRIDE',
    icon: '≈',
    cost: 25,
    desc: '移动速度 +10%，敌人警戒探测距离 -12%。',
  },
  {
    id: 'shadow_2',
    branch: 'shadow',
    tier: 2,
    name: '寂灭延音',
    subtitle: 'PROLONGED NULL',
    icon: '∅',
    cost: 45,
    prereq: 'shadow_1',
    desc: '反相形成的寂灭盲区持续时间 +30%。',
  },
  {
    id: 'shadow_3',
    branch: 'shadow',
    tier: 3,
    name: '焰步疾影',
    subtitle: 'SHADOW STEP',
    icon: '»',
    cost: 70,
    prereq: 'shadow_2',
    desc: '焰步闪避冷却时间 -30%，敌方探测范围再 -12%。',
  },
  {
    id: 'shadow_4',
    branch: 'shadow',
    tier: 4,
    name: '黑蛇留痕',
    subtitle: 'SERPENT DECOY',
    icon: '⟐',
    cost: 100,
    prereq: 'shadow_3',
    desc: '施展焰步时在原地留下一枚短引信反相(−)信标，瞬间织出寂灭盲区。',
  },

  // Branch 3: 德拉克 (Draco / Survival & Command)
  {
    id: 'draco_1',
    branch: 'draco',
    tier: 1,
    name: '龙裔体魄',
    subtitle: 'DRACO VITALITY',
    icon: '♥',
    cost: 25,
    desc: '塔露拉最大生命值 +1（基础 3 点 → 4 点）。',
  },
  {
    id: 'draco_2',
    branch: 'draco',
    tier: 2,
    name: '王冠回响',
    subtitle: 'CROWN HARMONY',
    icon: '◈',
    cost: 45,
    prereq: 'draco_1',
    desc: 'SP 回复 +20%，全主动技能冷却 -15%。',
  },
  {
    id: 'draco_3',
    branch: 'draco',
    tier: 3,
    name: '不屈赤血',
    subtitle: 'CRIMSON BLOODLINE',
    icon: '⬡',
    cost: 70,
    prereq: 'draco_2',
    desc: '最大生命值再 +1（上限 5 点），对 Boss 伤害 +15%。',
  },
  {
    id: 'draco_4',
    branch: 'draco',
    tier: 4,
    name: '灰烬涅槃',
    subtitle: 'ASHEN REBIRTH',
    icon: '♛',
    cost: 100,
    prereq: 'draco_3',
    desc: '每场战斗首次受到致命伤害时涅槃复苏（保留 1 HP 并释放全向焚烬冲击）。',
  },
];

export const TALENT_MAP = new Map<TalentId, TalentDef>(TALENT_TREE.map((t) => [t.id, t]));

export function xpForNextLevel(level: number): number {
  return 100 + Math.max(0, level - 1) * 55;
}

export function getAvailableTalentPoints(level: number, unlockedTalents: TalentId[]): number {
  return Math.max(0, Math.max(0, level - 1) + 1 - unlockedTalents.length);
}

export function computeTalentModifiers(level: number, unlockedTalents: TalentId[]): TalentModifiers {
  const has = (id: TalentId) => unlockedTalents.includes(id);
  const lvlBonus = Math.max(0, level - 1);

  return {
    maxHpBonus: (has('draco_1') ? 1 : 0) + (has('draco_3') ? 1 : 0),
    speedMult: (1 + Math.min(0.12, lvlBonus * 0.015)) * (has('shadow_1') ? 1.1 : 1),
    dashCdMult: has('shadow_3') ? 0.7 : 1,
    waveRangeMult: (1 + Math.min(0.18, lvlBonus * 0.02)) * (has('pyro_1') ? 1.14 : 1),
    shockRadiusMult: has('pyro_2') ? 1.2 : 1,
    bossDmgMult:
      (1 + Math.min(0.3, lvlBonus * 0.03)) *
      (has('pyro_2') ? 1.22 : 1) *
      (has('pyro_4') ? 1.25 : 1) *
      (has('draco_3') ? 1.15 : 1),
    spGainMult: (has('pyro_3') ? 1.35 : 1) * (has('draco_2') ? 1.2 : 1),
    skillCdMult: (has('pyro_3') ? 0.82 : 1) * (has('draco_2') ? 0.85 : 1),
    nullDurationMult: has('shadow_2') ? 1.3 : 1,
    detectRangeMult: (has('shadow_1') ? 0.88 : 1) * (has('shadow_3') ? 0.88 : 1),
    dashDropsBeacon: has('shadow_4'),
    coronaRings: has('pyro_4') ? 4 : 3,
    reviveOnce: has('draco_4'),
  };
}

export function canUnlockTalent(
  id: TalentId,
  unlockedTalents: TalentId[],
  shards: number,
): boolean {
  const def = TALENT_MAP.get(id);
  if (!def) return false;
  if (unlockedTalents.includes(id)) return false;
  if (def.prereq && !unlockedTalents.includes(def.prereq)) return false;
  return shards >= def.cost;
}

export function computeRefundShards(unlockedTalents: TalentId[]): number {
  let total = 0;
  for (const id of unlockedTalents) {
    total += TALENT_MAP.get(id)?.cost ?? 0;
  }
  return total;
}

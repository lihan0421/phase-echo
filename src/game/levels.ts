import type { LevelDef, WallKind, WallSegment } from './types';

function wall(
  id: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  kind: WallKind = 'solid',
  gateId?: string,
): Omit<WallSegment, 'illumination'> {
  return { id, x1, y1, x2, y2, kind, gateId };
}

function borderWalls(w: number, h: number, prefix: string): Omit<WallSegment, 'illumination'>[] {
  return [
    wall(`${prefix}-t`, 24, 24, w - 24, 24, 'solid'),
    wall(`${prefix}-r`, w - 24, 24, w - 24, h - 24, 'solid'),
    wall(`${prefix}-b`, w - 24, h - 24, 24, h - 24, 'solid'),
    wall(`${prefix}-l`, 24, h - 24, 24, 24, 'solid'),
  ];
}

export const CAMPAIGN_LEVELS: LevelDef[] = [
  // L01: First Echo
  {
    id: 'l01',
    index: 1,
    name: '首次回声',
    subtitle: 'FIRST ECHO',
    hint: '按 Space / + 键发出声呐看清暗廊，沿底部绕开寻声者前往光环出口',
    width: 960,
    height: 600,
    spawn: { x: 110, y: 300 },
    exit: { x: 850, y: 300 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l1'),
      wall('l1-w1', 260, 24, 260, 260, 'solid'),
      wall('l1-w2', 260, 390, 260, 576, 'solid'),
      wall('l1-w3', 480, 190, 480, 430, 'solid'),
      wall('l1-w4', 690, 24, 690, 220, 'solid'),
      wall('l1-w5', 690, 350, 690, 576, 'solid'),
    ],
    dampeners: [],
    switches: [],
    enemies: [
      {
        id: 'l1-e1',
        kind: 'stalker',
        pos: { x: 585, y: 150 },
        patrolPoints: [
          { x: 585, y: 120 },
          { x: 585, y: 470 },
        ],
      },
    ],
  },

  // L02: Absolute Silence (Destructive Interference)
  {
    id: 'l02',
    index: 2,
    name: '绝对静音',
    subtitle: 'ABSOLUTE SILENCE',
    hint: '拖曳抛出反相 (-) 信标，再发正相 (+) 波交汇形成紫色静音盲区穿过',
    width: 960,
    height: 600,
    spawn: { x: 110, y: 300 },
    exit: { x: 850, y: 300 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l2'),
      wall('l2-w1', 340, 24, 340, 210, 'solid'),
      wall('l2-w2', 340, 390, 340, 576, 'solid'),
      wall('l2-w3', 620, 24, 620, 210, 'solid'),
      wall('l2-w4', 620, 390, 620, 576, 'solid'),
      wall('l2-w5', 340, 210, 620, 210, 'solid'),
      wall('l2-w6', 340, 390, 620, 390, 'solid'),
    ],
    dampeners: [],
    switches: [],
    enemies: [
      {
        id: 'l2-e1',
        kind: 'stalker',
        pos: { x: 480, y: 300 },
        patrolPoints: [
          { x: 410, y: 300 },
          { x: 550, y: 300 },
        ],
      },
    ],
  },

  // L03: Crystal Resonance (Constructive Interference)
  {
    id: 'l03',
    index: 3,
    name: '晶体共振',
    subtitle: 'CRYSTAL RESONANCE',
    hint: '向晶墙抛掷正相 (+) 信标，再补一道正相 (+) 波触发白金共振震碎晶墙',
    width: 960,
    height: 600,
    spawn: { x: 120, y: 300 },
    exit: { x: 840, y: 300 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l3'),
      wall('l3-w1', 420, 24, 420, 230, 'solid'),
      wall('l3-c1', 420, 230, 420, 370, 'crystal'),
      wall('l3-w2', 420, 370, 420, 576, 'solid'),
      wall('l3-w3', 650, 24, 650, 200, 'solid'),
      wall('l3-w4', 650, 400, 650, 576, 'solid'),
    ],
    dampeners: [],
    switches: [],
    enemies: [
      {
        id: 'l3-e1',
        kind: 'stalker',
        pos: { x: 750, y: 150 },
        patrolPoints: [
          { x: 750, y: 120 },
          { x: 750, y: 480 },
        ],
      },
    ],
  },

  // L04: Mirror Echo (Reflector Wall)
  {
    id: 'l04',
    index: 4,
    name: '镜面回响',
    subtitle: 'MIRROR ECHO',
    hint: '靠近银色反射壁发波，声波会与自身反射波叠加，无需信标即可破晶',
    width: 960,
    height: 600,
    spawn: { x: 120, y: 460 },
    exit: { x: 840, y: 140 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l4'),
      wall('l4-r1', 260, 120, 560, 120, 'reflector'),
      wall('l4-w1', 500, 240, 500, 576, 'solid'),
      wall('l4-c1', 500, 120, 500, 240, 'crystal'),
      wall('l4-w2', 700, 250, 936, 250, 'solid'),
    ],
    dampeners: [],
    switches: [],
    enemies: [
      {
        id: 'l4-e1',
        kind: 'stalker',
        pos: { x: 640, y: 430 },
        patrolPoints: [
          { x: 600, y: 430 },
          { x: 840, y: 430 },
        ],
      },
    ],
  },

  // L05: Borrowed Frequency (Resonator Enemy)
  {
    id: 'l05',
    index: 5,
    name: '借力打力',
    subtitle: 'BORROWED FREQUENCY',
    hint: '共鸣守卫会定时发正相波：用反相 (-) 消音躲避，或同相 (+) 借波碎晶',
    width: 960,
    height: 600,
    spawn: { x: 110, y: 300 },
    exit: { x: 850, y: 300 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l5'),
      wall('l5-w1', 350, 24, 350, 220, 'solid'),
      wall('l5-w2', 350, 380, 350, 576, 'solid'),
      wall('l5-w3', 640, 24, 640, 225, 'solid'),
      wall('l5-c1', 640, 225, 640, 375, 'crystal'),
      wall('l5-w4', 640, 375, 640, 576, 'solid'),
      wall('l5-r1', 420, 120, 580, 120, 'reflector'),
    ],
    dampeners: [],
    switches: [],
    enemies: [
      {
        id: 'l5-e1',
        kind: 'resonator',
        pos: { x: 500, y: 300 },
        pulseInterval: 2.8,
        pulseOffset: 0.4,
        patrolPoints: [
          { x: 500, y: 240 },
          { x: 500, y: 360 },
        ],
      },
    ],
  },

  // L06: Harmonic Gate (Switch + Gate)
  {
    id: 'l06',
    index: 6,
    name: '共振之门',
    subtitle: 'HARMONIC GATE',
    hint: '在菱形共振开关附近触发同相冲击波，即可永久开启能量闸门',
    width: 960,
    height: 600,
    spawn: { x: 120, y: 500 },
    exit: { x: 840, y: 120 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l6'),
      wall('l6-w1', 640, 24, 640, 120, 'solid'),
      wall('l6-g1', 640, 120, 640, 250, 'gate', 'g1'),
      wall('l6-w2', 640, 250, 640, 576, 'solid'),
      wall('l6-w3', 280, 260, 480, 260, 'solid'),
      wall('l6-r1', 120, 120, 300, 120, 'reflector'),
    ],
    dampeners: [],
    switches: [
      {
        id: 'l6-sw1',
        pos: { x: 240, y: 200 },
        radius: 22,
        gateId: 'g1',
      },
    ],
    enemies: [
      {
        id: 'l6-e1',
        kind: 'stalker',
        pos: { x: 460, y: 140 },
        patrolPoints: [
          { x: 350, y: 140 },
          { x: 560, y: 140 },
        ],
      },
      {
        id: 'l6-e2',
        kind: 'stalker',
        pos: { x: 440, y: 420 },
        patrolPoints: [
          { x: 340, y: 460 },
          { x: 560, y: 380 },
        ],
      },
    ],
  },

  // L07: Dampener Corridor (Dampener + Lurker)
  {
    id: 'l07',
    index: 7,
    name: '吸音暗廊',
    subtitle: 'DAMPENER CORRIDOR',
    hint: '深青色吸音区可隔绝声波；潜伏者平时沉睡，被声波扫到就会苏醒',
    width: 960,
    height: 600,
    spawn: { x: 100, y: 300 },
    exit: { x: 860, y: 300 },
    exitRadius: 28,
    walls: [
      ...borderWalls(960, 600, 'l7'),
      wall('l7-w1', 310, 140, 310, 460, 'solid'),
      wall('l7-w2', 610, 24, 610, 230, 'solid'),
      wall('l7-w3', 610, 370, 610, 576, 'solid'),
    ],
    dampeners: [
      { id: 'l7-d1', x: 130, y: 200, w: 150, h: 200 },
      { id: 'l7-d2', x: 380, y: 230, w: 160, h: 140 },
      { id: 'l7-d3', x: 650, y: 220, w: 130, h: 160 },
    ],
    switches: [],
    enemies: [
      { id: 'l7-e1', kind: 'lurker', pos: { x: 460, y: 120 } },
      { id: 'l7-e2', kind: 'lurker', pos: { x: 460, y: 480 } },
      {
        id: 'l7-e3',
        kind: 'stalker',
        pos: { x: 780, y: 140 },
        patrolPoints: [
          { x: 780, y: 100 },
          { x: 780, y: 500 },
        ],
      },
    ],
  },

  // L08: Dual Symphony
  {
    id: 'l08',
    index: 8,
    name: '双波交响',
    subtitle: 'DUAL SYMPHONY',
    width: 1040,
    height: 640,
    spawn: { x: 110, y: 320 },
    exit: { x: 930, y: 320 },
    exitRadius: 28,
    walls: [
      ...borderWalls(1040, 640, 'l8'),
      wall('l8-w1', 340, 24, 340, 240, 'solid'),
      wall('l8-w2', 340, 400, 340, 616, 'solid'),
      wall('l8-w3', 700, 24, 700, 230, 'solid'),
      wall('l8-g1', 700, 230, 700, 410, 'gate', 'g8'),
      wall('l8-w4', 700, 410, 700, 616, 'solid'),
      wall('l8-r1', 420, 520, 620, 520, 'reflector'),
      wall('l8-c1', 520, 120, 520, 260, 'crystal'),
    ],
    dampeners: [{ id: 'l8-d1', x: 75, y: 240, w: 120, h: 160 }],
    switches: [
      { id: 'l8-sw1', pos: { x: 520, y: 320 }, radius: 22, gateId: 'g8' },
    ],
    enemies: [
      {
        id: 'l8-e1',
        kind: 'stalker',
        pos: { x: 520, y: 180 },
        patrolPoints: [
          { x: 400, y: 140 },
          { x: 640, y: 140 },
        ],
      },
      {
        id: 'l8-e2',
        kind: 'resonator',
        pos: { x: 520, y: 440 },
        pulseInterval: 3.1,
        pulseOffset: 0.9,
        patrolPoints: [
          { x: 430, y: 440 },
          { x: 610, y: 440 },
        ],
      },
    ],
  },

  // L09: Refraction Maze
  {
    id: 'l09',
    index: 9,
    name: '折射迷宫',
    subtitle: 'REFRACTION MAZE',
    width: 1080,
    height: 660,
    spawn: { x: 110, y: 550 },
    exit: { x: 960, y: 110 },
    exitRadius: 28,
    walls: [
      ...borderWalls(1080, 660, 'l9'),
      wall('l9-r1', 260, 100, 260, 320, 'reflector'),
      wall('l9-r2', 420, 540, 700, 540, 'reflector'),
      wall('l9-r3', 820, 260, 820, 480, 'reflector'),
      wall('l9-w1', 360, 24, 360, 220, 'solid'),
      wall('l9-c1', 360, 220, 360, 360, 'crystal'),
      wall('l9-w2', 360, 360, 360, 480, 'solid'),
      wall('l9-w3', 680, 24, 680, 180, 'solid'),
      wall('l9-c2', 680, 180, 680, 310, 'crystal'),
      wall('l9-w4', 680, 310, 680, 460, 'solid'),
    ],
    dampeners: [
      { id: 'l9-d1', x: 120, y: 130, w: 110, h: 120 },
    ],
    switches: [],
    enemies: [
      {
        id: 'l9-e1',
        kind: 'resonator',
        pos: { x: 520, y: 310 },
        pulseInterval: 2.6,
        pulseOffset: 0.2,
      },
      {
        id: 'l9-e2',
        kind: 'lurker',
        pos: { x: 520, y: 110 },
      },
      {
        id: 'l9-e3',
        kind: 'stalker',
        pos: { x: 920, y: 400 },
        patrolPoints: [
          { x: 920, y: 240 },
          { x: 920, y: 540 },
        ],
      },
    ],
  },

  // L10: Blindspot Escape
  {
    id: 'l10',
    index: 10,
    name: '盲区突围',
    subtitle: 'BLINDSPOT ESCAPE',
    width: 1120,
    height: 680,
    spawn: { x: 110, y: 340 },
    exit: { x: 1010, y: 340 },
    exitRadius: 28,
    walls: [
      ...borderWalls(1120, 680, 'l10'),
      wall('l10-w1', 280, 140, 280, 290, 'solid'),
      wall('l10-w2', 280, 390, 280, 540, 'solid'),
      wall('l10-w3', 560, 240, 560, 440, 'solid'),
      wall('l10-w4', 840, 140, 840, 290, 'solid'),
      wall('l10-w5', 840, 390, 840, 540, 'solid'),
      wall('l10-r1', 420, 90, 700, 90, 'reflector'),
      wall('l10-r2', 420, 590, 700, 590, 'reflector'),
    ],
    dampeners: [
      { id: 'l10-d1', x: 350, y: 270, w: 120, h: 140 },
      { id: 'l10-d2', x: 650, y: 270, w: 120, h: 140 },
    ],
    switches: [],
    enemies: [
      { id: 'l10-e1', kind: 'lurker', pos: { x: 420, y: 170 } },
      { id: 'l10-e2', kind: 'lurker', pos: { x: 700, y: 510 } },
      {
        id: 'l10-e3',
        kind: 'stalker',
        pos: { x: 560, y: 150 },
        patrolPoints: [
          { x: 340, y: 150 },
          { x: 780, y: 150 },
        ],
      },
      {
        id: 'l10-e4',
        kind: 'stalker',
        pos: { x: 560, y: 530 },
        patrolPoints: [
          { x: 780, y: 530 },
          { x: 340, y: 530 },
        ],
      },
    ],
  },

  // L11: Resonance Sanctum
  {
    id: 'l11',
    index: 11,
    name: '共鸣圣殿',
    subtitle: 'RESONANCE SANCTUM',
    width: 1160,
    height: 700,
    spawn: { x: 110, y: 350 },
    exit: { x: 1050, y: 350 },
    exitRadius: 28,
    walls: [
      ...borderWalls(1160, 700, 'l11'),
      wall('l11-w1', 310, 220, 310, 480, 'solid'),
      wall('l11-w2', 660, 24, 660, 260, 'solid'),
      wall('l11-g1', 660, 260, 660, 440, 'gate', 'g11a'),
      wall('l11-w3', 660, 440, 660, 676, 'solid'),
      wall('l11-w4', 880, 24, 880, 260, 'solid'),
      wall('l11-g2', 880, 260, 880, 440, 'gate', 'g11b'),
      wall('l11-w5', 880, 440, 880, 676, 'solid'),
      wall('l11-c1', 470, 430, 600, 430, 'crystal'),
      wall('l11-r1', 380, 120, 580, 120, 'reflector'),
    ],
    dampeners: [{ id: 'l11-d1', x: 710, y: 270, w: 120, h: 160 }],
    switches: [
      { id: 'l11-sw1', pos: { x: 490, y: 190 }, radius: 22, gateId: 'g11a' },
      { id: 'l11-sw2', pos: { x: 520, y: 560 }, radius: 22, gateId: 'g11b' },
    ],
    enemies: [
      {
        id: 'l11-e1',
        kind: 'resonator',
        pos: { x: 490, y: 290 },
        pulseInterval: 2.7,
        pulseOffset: 0.3,
      },
      {
        id: 'l11-e2',
        kind: 'stalker',
        pos: { x: 410, y: 560 },
        patrolPoints: [
          { x: 240, y: 560 },
          { x: 580, y: 560 },
        ],
      },
      { id: 'l11-e3', kind: 'lurker', pos: { x: 960, y: 170 } },
    ],
  },

  // L12: Abyssal Finale
  {
    id: 'l12',
    index: 12,
    name: '深渊终章',
    subtitle: 'ABYSSAL FINALE',
    width: 1240,
    height: 760,
    spawn: { x: 110, y: 380 },
    exit: { x: 1130, y: 380 },
    exitRadius: 30,
    walls: [
      ...borderWalls(1240, 760, 'l12'),
      // Outer dividing walls
      wall('l12-w1', 320, 24, 320, 240, 'solid'),
      wall('l12-c1', 320, 240, 320, 360, 'crystal'),
      wall('l12-w2', 320, 360, 320, 520, 'solid'),
      wall('l12-w3', 320, 620, 320, 736, 'solid'),
      // Inner sanctuary
      wall('l12-w4', 860, 24, 860, 270, 'solid'),
      wall('l12-g1', 860, 270, 860, 490, 'gate', 'g12'),
      wall('l12-w5', 860, 490, 860, 736, 'solid'),
      // Angled reflectors
      wall('l12-r1', 470, 120, 720, 120, 'reflector'),
      wall('l12-r2', 470, 640, 720, 640, 'reflector'),
      wall('l12-r3', 590, 280, 590, 480, 'reflector'),
    ],
    dampeners: [
      { id: 'l12-d1', x: 110, y: 200, w: 130, h: 110 },
      { id: 'l12-d2', x: 400, y: 320, w: 120, h: 120 },
      { id: 'l12-d3', x: 670, y: 320, w: 120, h: 120 },
    ],
    switches: [
      { id: 'l12-sw1', pos: { x: 730, y: 190 }, radius: 22, gateId: 'g12' },
    ],
    enemies: [
      {
        id: 'l12-e1',
        kind: 'stalker',
        pos: { x: 470, y: 210 },
        patrolPoints: [
          { x: 420, y: 180 },
          { x: 740, y: 180 },
        ],
      },
      {
        id: 'l12-e2',
        kind: 'resonator',
        pos: { x: 660, y: 540 },
        pulseInterval: 2.5,
        pulseOffset: 0.5,
        patrolPoints: [
          { x: 460, y: 540 },
          { x: 750, y: 540 },
        ],
      },
      { id: 'l12-e3', kind: 'lurker', pos: { x: 440, y: 560 } },
      {
        id: 'l12-e4',
        kind: 'stalker',
        pos: { x: 990, y: 180 },
        patrolPoints: [
          { x: 990, y: 120 },
          { x: 990, y: 640 },
        ],
      },
    ],
  },
];

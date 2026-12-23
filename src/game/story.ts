export type CharacterId = 'talulah' | 'frostnova' | 'snake' | 'narrator';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  codename: string;
  accent: string;
  portrait?: string;
  avatar?: string;
}

export interface StoryLine {
  id: string; // matches public/assets/audio/voice/<id>.mp3
  speaker: CharacterId;
  text: string;
  side?: 'left' | 'right' | 'center';
}

export interface StoryScene {
  id: string;
  title: string;
  subtitle: string;
  bg: string;
  bgm: 'story' | 'title' | 'stealth' | 'climax';
  lines: StoryLine[];
}

export interface VoiceBark {
  id: string; // matches public/assets/audio/voice/<id>.mp3
  speaker: Exclude<CharacterId, 'narrator'>;
  text: string;
}

export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  talulah: {
    id: 'talulah',
    name: '塔露拉',
    codename: 'TALULAH',
    accent: '#f59e0b',
    portrait: './assets/art/char-talulah.webp',
    avatar: './assets/art/avatar-talulah.webp',
  },
  frostnova: {
    id: 'frostnova',
    name: '霜星',
    codename: 'FROSTNOVA',
    accent: '#38bdf8',
    portrait: './assets/art/char-frostnova.webp',
    avatar: './assets/art/avatar-frostnova.webp',
  },
  snake: {
    id: 'snake',
    name: '不死的黑蛇',
    codename: 'BLACK SNAKE',
    accent: '#e11d48',
    portrait: './assets/art/char-snake.webp',
  },
  narrator: {
    id: 'narrator',
    name: 'PRTS 档案',
    codename: 'URSUS // LOG',
    accent: '#eab308',
  },
};

export const STORY_SCENES: Record<string, StoryScene> = {
  story_l01: {
    id: 'story_l01',
    title: 'JT8-1 · 雪原余烬',
    subtitle: 'ACT I // URSUS TUNDRA',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's01_1',
        speaker: 'narrator',
        text: '乌萨斯的冻土上，暴风雪掩盖了无数感染者的足迹。只有燃烧的剑与低沉的共鸣，仍在切开永夜。',
        side: 'center',
      },
      {
        id: 's01_2',
        speaker: 'frostnova',
        text: '塔露拉，雪原哨卡已被乌萨斯巡逻兵封锁。你的火焰脉动会惊动他们，利用掩体悄悄穿过吧。',
        side: 'right',
      },
      {
        id: 's01_3',
        speaker: 'talulah',
        text: '我知道，霜星。阿丽娜让我护住大家……哪怕这片雪原再冷，我也会把路烧出来。',
        side: 'left',
      },
    ],
  },
  story_l02: {
    id: 'story_l02',
    title: 'JT8-2 · 寂灭之焰',
    subtitle: 'ACT I // URSUS TUNDRA',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's02_1',
        speaker: 'frostnova',
        text: '前方隘口驻守着高敏重装巡逻兵，强攻只会暴露整合运动的行踪。',
        side: 'right',
      },
      {
        id: 's02_2',
        speaker: 'talulah',
        text: '那就让两道逆相源石技艺对撞。抛掷反相炎晶信标，在「寂灭盲区」里无声踏过去！',
        side: 'left',
      },
    ],
  },
  story_l03: {
    id: 'story_l03',
    title: 'JT8-3 · 源石猎犬',
    subtitle: 'ACT I // URSUS TUNDRA',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's03_1',
        speaker: 'talulah',
        text: '这些高密度源石晶簇封死了雪原通道……冰冷得像乌萨斯的铁律。',
        side: 'left',
      },
      {
        id: 's03_2',
        speaker: 'frostnova',
        text: '在晶簇前释放两道同相炽炎波动。当共鸣峰值重叠时，焚烬冲击会将其彻底震碎。',
        side: 'right',
      },
    ],
  },
  story_l04: {
    id: 'story_l04',
    title: 'JT8-4 · 折光之棱',
    subtitle: 'ACT II // CHERNOBOG RUINS',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's04_1',
        speaker: 'frostnova',
        text: '这面帝国法术棱镜能完整反射你的炎波。靠近棱镜挥剑，即可与自己的倒影完成同相共振。',
        side: 'right',
      },
      {
        id: 's04_2',
        speaker: 'snake',
        text: '多么耀眼的火光啊，塔露拉……越是靠近镜面，你越能看清自己心中那头嗜血的巨兽。',
        side: 'right',
      },
      {
        id: 's04_3',
        speaker: 'talulah',
        text: '闭嘴！科西切……你的声音，休想再污染我的剑！',
        side: 'left',
      },
    ],
  },
  story_l05: {
    id: 'story_l05',
    title: 'JT8-5 · 切城侦影',
    subtitle: 'ACT II // CHERNOBOG RUINS',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's05_1',
        speaker: 'frostnova',
        text: '我们已抵达切尔诺伯格核心废墟。前方帝国炮术师会周期性咏唱法术波——别硬抗，借它的频率！',
        side: 'right',
      },
      {
        id: 's05_2',
        speaker: 'talulah',
        text: '同相借火碎晶，反相压制静音……乌萨斯教会我的伎俩，现在轮到我亲手还给他们了。',
        side: 'left',
      },
    ],
  },
  story_l06: {
    id: 'story_l06',
    title: 'JT8-6 · 狙击封锁',
    subtitle: 'ACT II // CHERNOBOG RUINS',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's06_1',
        speaker: 'frostnova',
        text: '前方的防爆重门与左侧的源石谐振开关相连。引爆同相焚烬冲击即可强行开启。',
        side: 'right',
      },
      {
        id: 's06_2',
        speaker: 'snake',
        text: '打开它吧，孩子。门后沉睡着切尔诺伯格真正的怒火，也沉睡着你的宿命。',
        side: 'right',
      },
    ],
  },
  story_l07: {
    id: 'story_l07',
    title: 'JT8-7 · 赤炉信标',
    subtitle: 'ACT III // SARKAZ KILN',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's07_1',
        speaker: 'talulah',
        text: '这些深青色抑音隔离区……连空气里的灰烬都瞬间静止了。',
        side: 'left',
      },
      {
        id: 's07_2',
        speaker: 'frostnova',
        text: '警告！前方潜伏着乌萨斯「帝国利刃」。别让声波扫过他们，一旦惊醒，立刻用焰步拉开距离！',
        side: 'right',
      },
    ],
  },
  story_l08: {
    id: 'story_l08',
    title: 'JT8-8 · 熔岩突围',
    subtitle: 'ACT III // SARKAZ KILN',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's08_1',
        speaker: 'snake',
        text: '恨意与怜悯本就是同源的火焰。你在废墟中拯救的每个人，最终都会沦为燃料。',
        side: 'right',
      },
      {
        id: 's08_2',
        speaker: 'talulah',
        text: '若真如此，我便先烧尽你编织的谎言！',
        side: 'left',
      },
    ],
  },
  story_l09: {
    id: 'story_l09',
    title: 'JT8-9 · 绝望的盾卫（爱国者）',
    subtitle: 'ACT III // BOSS BRIEFING',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's09_1',
        speaker: 'frostnova',
        text: '已突入赤炉核心。温迪戈遗孤爱国者守在前方——他的长戟与盾击会撕裂整条防线，务必用技能与干涉破防！',
        side: 'right',
      },
      {
        id: 's09_2',
        speaker: 'talulah',
        text: '正好。让整座核心城听见我的誓言吧——这一次，没人能再替我做决定！',
        side: 'left',
      },
    ],
  },
  story_l10: {
    id: 'story_l10',
    title: 'JT8-10 · 极光冰渊',
    subtitle: 'ACT IV // FROZEN GLACIER',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's10_1',
        speaker: 'narrator',
        text: '指挥塔深处弥漫着「国度」的压迫。极光冰渊中潜伏着帝国利刃与远距狙击手。',
        side: 'center',
      },
      {
        id: 's10_2',
        speaker: 'talulah',
        text: '乌萨斯的阴影……只要我的剑还在燃烧，就休想再踏前一步！',
        side: 'left',
      },
    ],
  },
  story_l11: {
    id: 'story_l11',
    title: 'JT8-11 · 凛冬共鸣',
    subtitle: 'ACT IV // FROZEN GLACIER',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's11_1',
        speaker: 'frostnova',
        text: '最后两道谐振防爆锁就在内侧。塔露拉，雪怪小队与你同在……请务必活下去。',
        side: 'right',
      },
      {
        id: 's11_2',
        speaker: 'snake',
        text: '放弃无谓的挣扎吧。只要乌萨斯还在流血，黑蛇就永远不会死去！',
        side: 'right',
      },
    ],
  },
  story_l12: {
    id: 'story_l12',
    title: 'JT8-12 · 双晶裂谷',
    subtitle: 'ACT IV // FROZEN GLACIER',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'story',
    lines: [
      {
        id: 's03_1',
        speaker: 'talulah',
        text: '这些高密度源石晶簇封死了雪原通道……冰冷得像乌萨斯的铁律。',
        side: 'left',
      },
      {
        id: 's11_3',
        speaker: 'talulah',
        text: '那我就亲手把你连同过去一起，烧成明天的灰烬！',
        side: 'left',
      },
    ],
  },
  story_l13: {
    id: 'story_l13',
    title: 'JT8-13 · 塔尖围城',
    subtitle: 'ACT V // CORE CITADEL',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's10_1',
        speaker: 'narrator',
        text: '核心城警报拉响，敌方援军正在逼近。守住阵地直至升降梯解锁！',
        side: 'center',
      },
      {
        id: 's10_2',
        speaker: 'talulah',
        text: '乌萨斯的阴影……只要我的剑还在燃烧，就休想再踏前一步！',
        side: 'left',
      },
    ],
  },
  story_l14: {
    id: 'story_l14',
    title: 'JT8-14 · 灰烬之誓',
    subtitle: 'ACT V // CORE CITADEL',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's11_1',
        speaker: 'frostnova',
        text: '最后两道谐振防爆锁就在内侧。塔露拉，雪怪小队与你同在……请务必活下去。',
        side: 'right',
      },
      {
        id: 's11_3',
        speaker: 'talulah',
        text: '那我就亲手把你连同过去一起，烧成明天的灰烬！',
        side: 'left',
      },
    ],
  },
  story_l15: {
    id: 'story_l15',
    title: 'JT8-15 · 终焉之炎（黑蛇）',
    subtitle: 'ACT V // FINAL BOSS',
    bg: './assets/art/cg-finale.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's12_1',
        speaker: 'snake',
        text: '来吧，我最后的杰作！看看是你的仁慈先熄灭，还是我的黑焰先吞没黎明！',
        side: 'right',
      },
      {
        id: 's12_2',
        speaker: 'frostnova',
        text: '所有源石共鸣达到临界！塔露拉，斩断它的回声——带切尔诺伯格迎来天亮！',
        side: 'right',
      },
      {
        id: 's12_3',
        speaker: 'talulah',
        text: '听好了，不死的黑蛇。我的火焰不再是你的复仇……它是为了守护那些还未倒下的人！',
        side: 'left',
      },
    ],
  },
  story_ending: {
    id: 'story_ending',
    title: '尾声 · 黎明降临切城',
    subtitle: 'EPILOGUE // DAWN OVER CHERNOBOG',
    bg: './assets/art/cg-finale.webp',
    bgm: 'story',
    lines: [
      {
        id: 'end_1',
        speaker: 'narrator',
        text: '炽金的晨光刺破积雪与浓烟，核心城上空的赤色阴霾在最后一记共鸣中缓缓消散。',
        side: 'center',
      },
      {
        id: 'end_2',
        speaker: 'frostnova',
        text: '雪……好像没那么冷了。塔露拉，你做到了。',
        side: 'right',
      },
      {
        id: 'end_3',
        speaker: 'talulah',
        text: '还没结束……只要这片大地上还有人受苦，我的剑，就会继续走向下一场黎明。',
        side: 'left',
      },
    ],
  },
  story_endless: {
    id: 'story_endless',
    title: '集成战略 · 黑蛇回廊',
    subtitle: 'INTEGRATED STRATEGIES // ENDLESS',
    bg: './assets/art/cg-chernobog.webp',
    bgm: 'climax',
    lines: [
      {
        id: 'eld_1',
        speaker: 'frostnova',
        text: '核心城底层发生了源石结构坍缩。每次潜入地形都会重构，每层可带走一件源石收藏品。',
        side: 'right',
      },
      {
        id: 'eld_2',
        speaker: 'talulah',
        text: '正好借黑蛇留下的回廊磨砺剑技。看我能在这片无尽雪夜里走多远吧。',
        side: 'left',
      },
    ],
  },
};

export const VOICE_BARKS: Record<string, VoiceBark> = {
  bark_shock_1: { id: 'bark_shock_1', speaker: 'talulah', text: '焚烬共鸣——给我碎裂吧！' },
  bark_shock_2: { id: 'bark_shock_2', speaker: 'frostnova', text: '源石波峰重合，漂亮的斩击！' },
  bark_null_1: { id: 'bark_null_1', speaker: 'talulah', text: '黑焰反相，掩盖我们的脚步。' },
  bark_null_2: { id: 'bark_null_2', speaker: 'frostnova', text: '寂灭领域展开，敌方听觉已屏蔽。' },
  bark_alert_1: { id: 'bark_alert_1', speaker: 'frostnova', text: '小心！乌萨斯守卫察觉到你的位置了！' },
  bark_gate_1: { id: 'bark_gate_1', speaker: 'frostnova', text: '防爆闸门解锁，迅速通过！' },
  bark_crystal_1: { id: 'bark_crystal_1', speaker: 'talulah', text: '源石晶簇已粉碎，继续前进。' },
  bark_shield_1: { id: 'bark_shield_1', speaker: 'talulah', text: '爱国者的残盾……谢谢你！' },
  bark_clear_1: { id: 'bark_clear_1', speaker: 'talulah', text: '这一区的火焰，暂时平息了。' },
  bark_defeat_1: { id: 'bark_defeat_1', speaker: 'frostnova', text: '塔露拉！快撤离，重整阵型！' },
};

export function getLevelStoryId(levelIndex: number): string | null {
  const id = `story_l${String(levelIndex).padStart(2, '0')}`;
  return STORY_SCENES[id] ? id : null;
}

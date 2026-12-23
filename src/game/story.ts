export type CharacterId = 'shione' | 'rin' | 'echo0' | 'narrator';

export interface CharacterDef {
  id: CharacterId;
  name: string;
  codename: string;
  accent: string;
  portrait?: string;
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
  shione: {
    id: 'shione',
    name: '汐音',
    codename: 'SHIONE',
    accent: '#38bdf8',
    portrait: './assets/art/char-shione.webp',
  },
  rin: {
    id: 'rin',
    name: '凛',
    codename: 'RIN // AI',
    accent: '#818cf8',
    portrait: './assets/art/char-rin.webp',
  },
  echo0: {
    id: 'echo0',
    name: '回声体·零',
    codename: 'ECHO-0',
    accent: '#f43f5e',
    portrait: './assets/art/char-echo0.webp',
  },
  narrator: {
    id: 'narrator',
    name: '档案记录',
    codename: 'ARCHIVE',
    accent: '#fde047',
  },
};

export const STORY_SCENES: Record<string, StoryScene> = {
  story_l01: {
    id: 'story_l01',
    title: '第一章 · 沉没的回声',
    subtitle: 'SECTOR 01 // FIRST ECHO',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's01_1',
        speaker: 'narrator',
        text: '大寂灭纪元第十二年，光线彻底告别海渊。唯有声波，还能勾勒出「塞壬海盆」的轮廓。',
        side: 'center',
      },
      {
        id: 's01_2',
        speaker: 'rin',
        text: '声呐链路已接通，汐音。前方存在异常静默体，你的每一次发声都会暴露位置。',
        side: 'right',
      },
      {
        id: 's01_3',
        speaker: 'shione',
        text: '明白，凛。只要听清这片黑暗的频率……我就能找到失踪的姐姐，还有那道零号回声。',
        side: 'left',
      },
    ],
  },
  story_l02: {
    id: 'story_l02',
    title: '第二章 · 绝对静音',
    subtitle: 'SECTOR 02 // ABSOLUTE SILENCE',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's02_1',
        speaker: 'rin',
        text: '正前方窄道被高敏寻声者封锁，常规潜行会被立刻锁定。',
        side: 'right',
      },
      {
        id: 's02_2',
        speaker: 'shione',
        text: '那就把声音「抵消」掉。用反相波信标和正相脉冲对撞——在真空盲区里悄然穿过！',
        side: 'left',
      },
    ],
  },
  story_l03: {
    id: 'story_l03',
    title: '第三章 · 晶体共振',
    subtitle: 'SECTOR 03 // CRYSTAL RESONANCE',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's03_1',
        speaker: 'shione',
        text: '这面发光的晶墙挡住了主航道……像冻结了整段乐章一样。',
        side: 'left',
      },
      {
        id: 's03_2',
        speaker: 'rin',
        text: '检测到高脆性谐振结构。让两道同相波在晶墙前叠加，能量足以将其震碎。',
        side: 'right',
      },
    ],
  },
  story_l04: {
    id: 'story_l04',
    title: '第四章 · 镜面回响',
    subtitle: 'SECTOR 04 // MIRROR ECHO',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's04_1',
        speaker: 'rin',
        text: '银色合金壁是零损耗声学镜面。向镜面发波，就能让声波与自己的倒影完成同相叠加。',
        side: 'right',
      },
      {
        id: 's04_2',
        speaker: 'echo0',
        text: '……你听得见镜子另一侧的回音吗？那是我被关在这里，第两千次呼唤。',
        side: 'right',
      },
      {
        id: 's04_3',
        speaker: 'shione',
        text: '凛，刚刚那个频率……不是系统提示，是有人在和我说话！',
        side: 'left',
      },
    ],
  },
  story_l05: {
    id: 'story_l05',
    title: '第五章 · 借力打力',
    subtitle: 'SECTOR 05 // BORROWED FREQUENCY',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's05_1',
        speaker: 'rin',
        text: '发现共鸣守卫。它会按节拍向外释放正相脉冲——别硬碰，借用它的频率！',
        side: 'right',
      },
      {
        id: 's05_2',
        speaker: 'shione',
        text: '敌人的声波也能成为我的武器。同相碎晶，反相静音……这支二重奏，我来指挥。',
        side: 'left',
      },
    ],
  },
  story_l06: {
    id: 'story_l06',
    title: '第六章 · 共振之门',
    subtitle: 'SECTOR 06 // HARMONIC GATE',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's06_1',
        speaker: 'rin',
        text: '前方能量闸门与左侧的菱形开关相连。只有同相共振冲击波才能唤醒它。',
        side: 'right',
      },
      {
        id: 's06_2',
        speaker: 'echo0',
        text: '再往深处走，你会看到人类亲手锁起来的真相。',
        side: 'right',
      },
    ],
  },
  story_l07: {
    id: 'story_l07',
    title: '第七章 · 吸音暗廊',
    subtitle: 'SECTOR 07 // DAMPENER CORRIDOR',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's07_1',
        speaker: 'shione',
        text: '空气突然变得好安静，连自己的心跳都像被这些深青色泡沫吞掉了。',
        side: 'left',
      },
      {
        id: 's07_2',
        speaker: 'rin',
        text: '吸音区会吸收一切声波，是完美的掩体。但小心沉睡的潜伏者，别让探测波惊醒它们。',
        side: 'right',
      },
    ],
  },
  story_l08: {
    id: 'story_l08',
    title: '第八章 · 双波交响',
    subtitle: 'SECTOR 08 // DUAL SYMPHONY',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's08_1',
        speaker: 'echo0',
        text: '汐音……你的声纹和我几乎完全重合。你难道还没想起，自己为何能听见零号频率吗？',
        side: 'right',
      },
      {
        id: 's08_2',
        speaker: 'shione',
        text: '别躲在噪音后面！等我打开这道门，我会亲眼确认你究竟是谁！',
        side: 'left',
      },
    ],
  },
  story_l09: {
    id: 'story_l09',
    title: '第九章 · 折射迷宫',
    subtitle: 'SECTOR 09 // REFRACTION MAZE',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's09_1',
        speaker: 'rin',
        text: '警告：前方是多面折射回廊，声波会在镜壁间反复叠加。',
        side: 'right',
      },
      {
        id: 's09_2',
        speaker: 'shione',
        text: '听起来像一座巨大的八音盒。既然如此，就让这整座迷宫一起共鸣吧！',
        side: 'left',
      },
    ],
  },
  story_l10: {
    id: 'story_l10',
    title: '第十章 · 盲区突围',
    subtitle: 'SECTOR 10 // BLINDSPOT ESCAPE',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'story',
    lines: [
      {
        id: 's10_1',
        speaker: 'narrator',
        text: '旧纪元日志显示：为平息失控的海洋共振，他们把一名少女的意识封入了核心。',
        side: 'center',
      },
      {
        id: 's10_2',
        speaker: 'shione',
        text: '……那是姐姐的声纹记录！她们把她当成了吸音墙，独自留在黑暗里十二年？',
        side: 'left',
      },
    ],
  },
  story_l11: {
    id: 'story_l11',
    title: '第十一章 · 共鸣圣殿',
    subtitle: 'SECTOR 11 // RESONANCE SANCTUM',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's11_1',
        speaker: 'rin',
        text: '最后两道谐振锁就在圣殿内侧。一旦开启，整个塞壬海盆的共振限制将彻底解除。',
        side: 'right',
      },
      {
        id: 's11_2',
        speaker: 'echo0',
        text: '快停下吧，汐音。如果核心破碎，这片深渊也会连同我一起消散。',
        side: 'right',
      },
      {
        id: 's11_3',
        speaker: 'shione',
        text: '这一次，我绝不会再让你一个人听着寂静哭泣。',
        side: 'left',
      },
    ],
  },
  story_l12: {
    id: 'story_l12',
    title: '终章 · 深渊和弦',
    subtitle: 'SECTOR 12 // ABYSSAL FINALE',
    bg: './assets/art/cg-finale.webp',
    bgm: 'climax',
    lines: [
      {
        id: 's12_1',
        speaker: 'echo0',
        text: '……你终于来了。最后一道频率屏障，就在我的歌声前方。',
        side: 'right',
      },
      {
        id: 's12_2',
        speaker: 'rin',
        text: '所有子系统全部超频！汐音，这是我们最后一次同步校准——去带她回家！',
        side: 'right',
      },
      {
        id: 's12_3',
        speaker: 'shione',
        text: '听好——正相与反相不再只是抵消与摧毁。现在，我将奏响属于我们的金色和弦！',
        side: 'left',
      },
    ],
  },
  story_ending: {
    id: 'story_ending',
    title: '尾声 · 黎明回声',
    subtitle: 'EPILOGUE // GOLDEN AURORA',
    bg: './assets/art/cg-finale.webp',
    bgm: 'story',
    lines: [
      {
        id: 'end_1',
        speaker: 'narrator',
        text: '青蓝与品红的声波在核心深处相拥，化作贯穿万米深渊的金色极光。',
        side: 'center',
      },
      {
        id: 'end_2',
        speaker: 'echo0',
        text: '原来……声音不只是警报和裂痕。谢谢你，汐音，让我重新听见了光。',
        side: 'right',
      },
      {
        id: 'end_3',
        speaker: 'shione',
        text: '欢迎回来。从今天起，海渊不再只有孤单的回声了。',
        side: 'left',
      },
    ],
  },
  story_endless: {
    id: 'story_endless',
    title: '无尽回声 · 深潜协议',
    subtitle: 'ENDLESS ABYSS // DIVE PROTOCOL',
    bg: './assets/art/cg-abyss.webp',
    bgm: 'climax',
    lines: [
      {
        id: 'eld_1',
        speaker: 'rin',
        text: '已接入塞壬海盆底层回声裂隙。这里的地形每次潜入都会重新折叠，每层可搭载一件声学词条。',
        side: 'right',
      },
      {
        id: 'eld_2',
        speaker: 'shione',
        text: '正好试试新的共鸣调谐。能潜到多深，就看我们的频率有多同步了。',
        side: 'left',
      },
    ],
  },
};

export const VOICE_BARKS: Record<string, VoiceBark> = {
  bark_shock_1: { id: 'bark_shock_1', speaker: 'shione', text: '同相共振——碎裂吧！' },
  bark_shock_2: { id: 'bark_shock_2', speaker: 'rin', text: '能量峰值已锁定，漂亮的叠加！' },
  bark_null_1: { id: 'bark_null_1', speaker: 'shione', text: '反相抵消，进入静音盲区。' },
  bark_null_2: { id: 'bark_null_2', speaker: 'rin', text: '目标听觉已屏蔽，趁现在！' },
  bark_alert_1: { id: 'bark_alert_1', speaker: 'rin', text: '警告，声纹已暴露，敌方正在逼近！' },
  bark_gate_1: { id: 'bark_gate_1', speaker: 'rin', text: '谐振锁已解除，闸门开启。' },
  bark_crystal_1: { id: 'bark_crystal_1', speaker: 'shione', text: '晶墙突破，通道畅通！' },
  bark_shield_1: { id: 'bark_shield_1', speaker: 'shione', text: '谐振护盾生效！反击冲击！' },
  bark_clear_1: { id: 'bark_clear_1', speaker: 'shione', text: '这一区的回声，终于安静下来了。' },
  bark_defeat_1: { id: 'bark_defeat_1', speaker: 'rin', text: '信号中断！汐音，快重启校准！' },
};

export function getLevelStoryId(levelIndex: number): string | null {
  const id = `story_l${String(levelIndex).padStart(2, '0')}`;
  return STORY_SCENES[id] ? id : null;
}

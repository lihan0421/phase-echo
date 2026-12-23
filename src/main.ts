import './styles.css';
import { SoundEngine } from './audio/SoundEngine';
import { GameEngine, type HudSnapshot } from './game/GameEngine';
import { InputController } from './game/InputController';
import { CAMPAIGN_LEVELS } from './game/levels';
import { RELIC_MAP, pickRelicChoices } from './game/relics';
import { Renderer } from './game/Renderer';
import { generateEndlessFloor } from './game/roguelike';
import {
  CHARACTERS,
  STORY_SCENES,
  VOICE_BARKS,
  getLevelStoryId,
  type StoryScene,
} from './game/story';
import {
  TALENT_BRANCHES,
  TALENT_TREE,
  canUnlockTalent,
  computeRefundShards,
  xpForNextLevel,
} from './game/talents';
import type { LevelDef, RelicDef, RelicId, RunStats, SaveData, TalentId, Vec2 } from './game/types';
import {
  formatTime,
  grantRunRewards,
  loadSave,
  persistSave,
  recordCampaignComplete,
  recordEndlessFloor,
} from './ui/storage';
import { StoryPlayer } from './ui/StoryPlayer';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const menuBackdrop = document.createElement('div');
menuBackdrop.className = 'menu-backdrop';
menuBackdrop.id = 'menu-backdrop';
menuBackdrop.style.backgroundImage = "url('./assets/art/title-kv.webp')";
const appEl = document.getElementById('app') as HTMLDivElement;
appEl.insertBefore(menuBackdrop, canvas);

const sound = new SoundEngine();
let save: SaveData = loadSave();
sound.setMuted(save.muted);
sound.setVolumes(save.bgmVolume, save.voiceVolume, save.sfxVolume);

let currentLevelIndex = 0;
let endlessFloor = 1;
let endlessRelics: RelicId[] = [];
let relicChoices: RelicDef[] = [];
let lastStats: RunStats | null = null;
let lastLevel: LevelDef | null = null;
let lastLevelUp = false;
let hudSnapshot: HudSnapshot | null = null;
let storyPlayer: StoryPlayer | null = null;
let pendingAfterStory: (() => void) | null = null;
let commsTimeout: number | null = null;

let joyActive = false;
let joyOrigin: Vec2 = { x: 0, y: 0 };
let joyCurrent: Vec2 = { x: 0, y: 0 };
let joySneak = false;
let joyBaseEl: HTMLDivElement | null = null;
let joyKnobEl: HTMLDivElement | null = null;

function isTouchDevice(): boolean {
  if (save.touchMode === 'on') return true;
  if (save.touchMode === 'off') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

function countUnlockableTalents(): number {
  return TALENT_TREE.filter((t) => canUnlockTalent(t.id, save.unlockedTalents, save.shards)).length;
}

function showCommsBark(barkId: string): void {
  const bark = VOICE_BARKS[barkId];
  if (!bark) return;
  const started = sound.playVoice(bark.id, true);
  if (!started) return;

  const existing = document.getElementById('comms-toast');
  if (existing) existing.remove();
  if (commsTimeout !== null) window.clearTimeout(commsTimeout);

  const ch = CHARACTERS[bark.speaker];
  const el = document.createElement('div');
  el.id = 'comms-toast';
  el.className = 'comms-toast';
  el.style.setProperty('--comms-color', ch.accent);
  const avatarSrc = ch.avatar ?? ch.portrait;
  el.innerHTML = `
    ${avatarSrc ? `<img class="comms-avatar" src="${avatarSrc}" alt="${ch.name}" />` : ''}
    <div class="comms-body">
      <div class="comms-head">
        <span>${ch.name}</span>
        <span class="comms-bars"><span></span><span></span><span></span></span>
      </div>
      <div class="comms-text">${bark.text}</div>
    </div>
  `;
  uiRoot.appendChild(el);
  commsTimeout = window.setTimeout(() => {
    el.remove();
  }, 3000);
}

const engine = new GameEngine(sound, {
  onHudUpdate: (snap) => {
    hudSnapshot = snap;
    if (engine.screen === 'playing') {
      updatePlayingHud(snap);
    }
  },
  onLevelComplete: (stats, level) => {
    lastStats = stats;
    lastLevel = level;
    const reward = grantRunRewards(save, stats.xpEarned, stats.shardsEarned);
    lastLevelUp = reward.leveledUp;
    save = recordCampaignComplete(save, level.id, level.index, stats);
    engine.setProgression(save.level, save.unlockedTalents);
    if (level.index >= CAMPAIGN_LEVELS.length) {
      playStoryScene('story_ending', () => {
        engine.setScreen('campaign_clear');
        sound.playBgm('title');
        renderUI();
      });
    } else {
      engine.setScreen('level_complete');
      renderUI();
    }
  },
  onEndlessFloorClear: (stats, floorNumber) => {
    lastStats = stats;
    const reward = grantRunRewards(save, stats.xpEarned, stats.shardsEarned);
    lastLevelUp = reward.leveledUp;
    save = recordEndlessFloor(save, floorNumber, stats);
    engine.setProgression(save.level, save.unlockedTalents);
    relicChoices = pickRelicChoices(endlessRelics, 3);
    engine.setScreen('relic_select');
    renderUI();
  },
  onGameOver: (stats, level) => {
    lastStats = stats;
    lastLevel = level;
    const reward = grantRunRewards(save, stats.xpEarned, stats.shardsEarned);
    lastLevelUp = reward.leveledUp;
    engine.setProgression(save.level, save.unlockedTalents);
    if (engine.mode === 'endless') {
      save.endlessBestFloor = Math.max(save.endlessBestFloor, Math.max(0, endlessFloor - 1));
      persistSave(save);
    }
    engine.setScreen('game_over');
    renderUI();
  },
  onVoiceBark: (barkId) => {
    if (engine.screen === 'playing') {
      showCommsBark(barkId);
    }
  },
});

engine.setProgression(save.level, save.unlockedTalents);

const renderer = new Renderer(canvas, engine);

const input = new InputController(canvas, engine, renderer, {
  onFirstGesture: () => {
    sound.unlock();
    syncBgmForScreen();
  },
  onQuickRestart: () => {
    retryCurrent();
  },
  onConfirmAction: () => {
    if (engine.screen === 'level_complete') {
      startCampaignLevel(currentLevelIndex + 1);
    } else if (engine.screen === 'game_over') {
      retryCurrent();
    } else if (engine.screen === 'campaign_clear') {
      startEndlessRun();
    } else if (engine.screen === 'story') {
      storyPlayer?.advance();
    }
  },
});

input.setJoystickListener((active, origin, current, sneaking) => {
  joyActive = active;
  joyOrigin = origin;
  joyCurrent = current;
  joySneak = sneaking;
  syncJoystickDom();
});

function syncBgmForScreen(): void {
  const s = engine.screen;
  if (
    s === 'menu' ||
    s === 'level_select' ||
    s === 'guide' ||
    s === 'story_archive' ||
    s === 'talents' ||
    s === 'campaign_clear'
  ) {
    sound.playBgm('title');
  } else if (s === 'playing' || s === 'paused' || s === 'relic_select') {
    const isClimax =
      engine.mode === 'endless' ||
      engine.level?.objectiveType === 'boss' ||
      (engine.level && engine.level.index >= 13);
    sound.playBgm(isClimax ? 'climax' : 'stealth');
  }
}

function syncJoystickDom(): void {
  if (!joyBaseEl || !joyKnobEl) return;
  if (!joyActive) {
    joyBaseEl.style.display = 'none';
    joyKnobEl.style.display = 'none';
    return;
  }
  joyBaseEl.style.display = 'block';
  joyKnobEl.style.display = 'block';
  joyBaseEl.style.left = `${joyOrigin.x}px`;
  joyBaseEl.style.top = `${joyOrigin.y}px`;
  joyBaseEl.classList.toggle('sneak', joySneak);
  joyKnobEl.style.left = `${joyCurrent.x}px`;
  joyKnobEl.style.top = `${joyCurrent.y}px`;
}

function playStoryScene(sceneId: string, onDone: () => void): void {
  const scene = STORY_SCENES[sceneId];
  if (!scene) {
    onDone();
    return;
  }
  sound.unlock();
  save.seenStories[sceneId] = true;
  persistSave(save);
  pendingAfterStory = onDone;
  engine.setScreen('story');
  menuBackdrop.style.display = 'none';
  sound.playBgm(scene.bgm);

  storyPlayer?.destroy();
  storyPlayer = new StoryPlayer(uiRoot, {
    onVoice: (voiceId) => {
      sound.playVoice(voiceId, false);
    },
    onStopVoice: () => {
      sound.stopVoice();
    },
    onComplete: (_s: StoryScene) => {
      const next = pendingAfterStory;
      pendingAfterStory = null;
      storyPlayer = null;
      next?.();
    },
  });
  storyPlayer.start(scene);
}

function enterCampaignLevelImmediate(idx: number): void {
  engine.setProgression(save.level, save.unlockedTalents);
  currentLevelIndex = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, idx));
  const lvl = CAMPAIGN_LEVELS[currentLevelIndex];
  engine.loadLevel(lvl, 'campaign', [], false);
  sound.playBgm(lvl.objectiveType === 'boss' || lvl.index >= 13 ? 'climax' : 'stealth');
  renderUI();
}

function startCampaignLevel(idx: number, forceStory = false): void {
  sound.unlock();
  sound.playUiClick();
  const clamped = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, idx));
  const lvl = CAMPAIGN_LEVELS[clamped];
  const storyId = getLevelStoryId(lvl.index);
  if (storyId && (forceStory || !save.seenStories[storyId])) {
    playStoryScene(storyId, () => enterCampaignLevelImmediate(clamped));
  } else {
    enterCampaignLevelImmediate(clamped);
  }
}

function enterEndlessFloorOne(): void {
  engine.setProgression(save.level, save.unlockedTalents);
  endlessFloor = 1;
  endlessRelics = [];
  const lvl = generateEndlessFloor(endlessFloor);
  engine.loadLevel(lvl, 'endless', endlessRelics, false);
  sound.playBgm('climax');
  renderUI();
}

function startEndlessRun(): void {
  sound.unlock();
  sound.playUiClick();
  if (!save.seenStories['story_endless']) {
    playStoryScene('story_endless', enterEndlessFloorOne);
  } else {
    enterEndlessFloorOne();
  }
}

function continueEndlessNextFloor(chosenRelic: RelicId): void {
  sound.unlock();
  sound.playRelicPick();
  if (!endlessRelics.includes(chosenRelic)) {
    endlessRelics.push(chosenRelic);
  }
  endlessFloor++;
  const lvl = generateEndlessFloor(endlessFloor);
  engine.loadLevel(lvl, 'endless', endlessRelics, true);
  sound.playBgm('climax');
  renderUI();
}

function retryCurrent(): void {
  sound.unlock();
  sound.playUiClick();
  if (engine.mode === 'endless') {
    enterEndlessFloorOne();
  } else {
    enterCampaignLevelImmediate(currentLevelIndex);
  }
}

function toggleMute(): void {
  sound.unlock();
  save.muted = !save.muted;
  sound.setMuted(save.muted);
  persistSave(save);
  if (engine.screen === 'playing' && hudSnapshot) {
    updatePlayingHud(hudSnapshot);
  } else {
    renderUI();
  }
}

function updatePlayingHud(snap: HudSnapshot): void {
  const levelChip = document.getElementById('hud-level-name');
  if (levelChip) {
    levelChip.textContent = `${snap.levelCode} · ${snap.levelName}`;
  }

  const hpWrap = document.getElementById('hud-hp-pips');
  if (hpWrap) {
    hpWrap.innerHTML = Array.from({ length: snap.maxHp })
      .map((_, i) => `<span class="hp-pip ${i < snap.hp ? 'full' : ''}"></span>`)
      .join('');
  }

  const objChip = document.getElementById('hud-obj-chip');
  if (objChip) {
    if (snap.objectiveType === 'resonance_nodes') {
      objChip.style.display = 'inline-flex';
      objChip.className = `hud-chip mono obj-pill ${snap.exitUnlocked ? 'done' : ''}`;
      objChip.textContent = snap.exitUnlocked
        ? '✓ 撤离点已解锁'
        : `◈ 节点 ${snap.pylonsDone}/${snap.pylonsTotal}`;
    } else if (snap.objectiveType === 'survive') {
      objChip.style.display = 'inline-flex';
      objChip.className = `hud-chip mono obj-pill ${snap.exitUnlocked ? 'done' : ''}`;
      objChip.textContent = snap.exitUnlocked
        ? '✓ 撤离点已解锁'
        : `⏱ 坚守 ${Math.ceil(snap.surviveRemaining)}s`;
    } else if (snap.objectiveType === 'boss') {
      objChip.style.display = 'inline-flex';
      objChip.className = `hud-chip mono obj-pill ${snap.exitUnlocked ? 'done' : ''}`;
      objChip.textContent = snap.exitUnlocked ? '✓ 首领已击破' : '♛ 首领讨伐';
    } else {
      objChip.style.display = 'none';
    }
  }

  const bossWrap = document.getElementById('boss-bar-wrap');
  if (bossWrap) {
    if (snap.boss) {
      bossWrap.style.display = 'block';
      const pct = Math.max(0, Math.min(100, (snap.boss.hp / Math.max(1, snap.boss.maxHp)) * 100));
      bossWrap.innerHTML = `
        <div class="boss-bar-head">
          <span>${snap.boss.name}<span class="boss-phase-tag ${snap.boss.phase === 2 ? 'p2' : ''}">${snap.boss.phase === 2 ? 'PHASE II' : 'PHASE I'}</span></span>
          <span class="mono">${snap.boss.hp} / ${snap.boss.maxHp}</span>
        </div>
        <div class="boss-bar-track"><div class="boss-bar-fill" style="width:${pct}%"></div></div>
      `;
    } else {
      bossWrap.style.display = 'none';
    }
  }

  const s1Cd = document.getElementById('skill-1-cd');
  if (s1Cd) {
    s1Cd.style.display = snap.skill1CdPct > 0.01 ? 'flex' : 'none';
    s1Cd.textContent = `${(snap.skill1CdPct * engine.getSkill1MaxCd()).toFixed(1)}s`;
  }
  const s2Cd = document.getElementById('skill-2-cd');
  if (s2Cd) {
    s2Cd.style.display = snap.skill2CdPct > 0.01 ? 'flex' : 'none';
    s2Cd.textContent = `${(snap.skill2CdPct * engine.getSkill2MaxCd()).toFixed(1)}s`;
  }
  const s3Btn = document.getElementById('skill-3-btn');
  if (s3Btn) s3Btn.classList.toggle('ready-ult', snap.skill3Ready);
  const s3Sp = document.getElementById('skill-3-sp');
  if (s3Sp) s3Sp.style.width = `${Math.min(100, (snap.sp / snap.maxSp) * 100)}%`;
  const s3Cd = document.getElementById('skill-3-cd');
  if (s3Cd) {
    s3Cd.style.display = snap.skill3Ready ? 'none' : 'flex';
    s3Cd.textContent = `${snap.sp}`;
  }

  const beaconChip = document.getElementById('hud-beacon-chip');
  if (beaconChip) {
    beaconChip.className = `hud-chip mono ${snap.beaconPhase === 1 ? 'phase-pos' : 'phase-neg'}`;
    beaconChip.innerHTML = `炎晶 ${snap.beaconPhase === 1 ? '+炽炎' : '−黑焰'} · ${snap.beaconsReady}/${snap.maxBeacons}`;
  }

  const dashChip = document.getElementById('hud-dash-chip');
  if (dashChip) {
    const ready = snap.dashCooldownPct <= 0.01;
    dashChip.textContent = ready ? '⚡ 焰步' : `焰步 ${Math.round((1 - snap.dashCooldownPct) * 100)}%`;
    dashChip.style.opacity = ready ? '1' : '0.6';
  }

  const timeChip = document.getElementById('hud-time');
  if (timeChip) {
    timeChip.textContent = formatTime(snap.stats.elapsedTime);
  }

  const muteBtn = document.getElementById('hud-mute');
  if (muteBtn) muteBtn.textContent = save.muted ? '🔇' : '🔊';

  const shieldChip = document.getElementById('hud-shield');
  if (shieldChip) shieldChip.style.display = snap.shieldReady ? 'inline-flex' : 'none';

  const nullChip = document.getElementById('hud-null');
  if (nullChip) {
    nullChip.style.display = snap.inNullZone || snap.inDampener ? 'inline-flex' : 'none';
    nullChip.textContent = snap.inNullZone ? '∅ 绝对静音' : '≈ 吸音区';
  }

  const phaseToggleBtn = document.getElementById('touch-phase-toggle');
  if (phaseToggleBtn) {
    phaseToggleBtn.textContent = snap.beaconPhase === 1 ? '+' : '−';
    phaseToggleBtn.style.borderColor =
      snap.beaconPhase === 1 ? 'rgba(56,189,248,0.8)' : 'rgba(244,63,94,0.8)';
    phaseToggleBtn.style.color = snap.beaconPhase === 1 ? '#7dd3fc' : '#fda4af';
  }
}

function renderUI(): void {
  if (storyPlayer && engine.screen !== 'story') {
    storyPlayer.destroy();
    storyPlayer = null;
  }

  joyBaseEl = null;
  joyKnobEl = null;

  const s = engine.screen;
  const completedCount = Object.values(save.levelProgress).filter((p) => p.completed).length;
  const unlockable = countUnlockableTalents();

  menuBackdrop.style.display =
    s === 'menu' ||
    s === 'level_select' ||
    s === 'guide' ||
    s === 'story_archive' ||
    s === 'talents'
      ? 'block'
      : 'none';

  if (s === 'menu') {
    uiRoot.innerHTML = `
      <div class="overlay">
        <div class="menu-hero-left">
          <div class="brand-eyebrow">PRTS // TERMINAL // LV.${save.level} · ◆ ${save.shards}</div>
          <h1 class="brand-title">明日方舟：灰烬回响</h1>
          <div class="brand-sub">ARKNIGHTS · ASHES OF RESONANCE</div>
          <p class="menu-tagline">以塔露拉为主角的 Hades × 明日方舟 2.5D 声波共振动作潜行 Roguelike。9 个官方 Spine 模型、5 大浮空生态、15 关战役与爱国者 / 黑蛇双阶段决战，燃尽永夜，迎向黎明。</p>
          <div class="hazard-bar" style="max-width:300px"></div>
          <div class="menu-actions-left">
            <button class="btn primary" id="btn-campaign">▶ 作战行动 · 主线 15 关</button>
            <button class="btn endless" id="btn-endless">∞ 集成战略 · 黑蛇回廊</button>
            <button class="btn talent" id="btn-talents">✦ 塔露拉天赋树${unlockable > 0 ? `<span class="talent-badge">可点亮 ${unlockable}</span>` : ''}</button>
            <div class="menu-secondary-row">
              <button class="btn ghost" id="btn-story-archive">📖 剧情档案</button>
              <button class="btn ghost" id="btn-guide">◎ 战术指南</button>
            </div>
          </div>
          <div class="menu-stats" style="justify-content:flex-start;">
            <span>进度 <strong>${completedCount}/${CAMPAIGN_LEVELS.length}</strong></span>
            <span>回廊 <strong>IS-${save.endlessBestFloor}</strong></span>
            <span>等级 <strong>LV.${save.level}</strong></span>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-campaign')?.addEventListener('click', () => {
      sound.unlock();
      sound.playUiClick();
      engine.setScreen('level_select');
      renderUI();
    });
    document.getElementById('btn-endless')?.addEventListener('click', startEndlessRun);
    document.getElementById('btn-talents')?.addEventListener('click', () => {
      sound.unlock();
      sound.playUiClick();
      engine.setScreen('talents');
      renderUI();
    });
    document.getElementById('btn-story-archive')?.addEventListener('click', () => {
      sound.unlock();
      sound.playUiClick();
      engine.setScreen('story_archive');
      renderUI();
    });
    document.getElementById('btn-guide')?.addEventListener('click', () => {
      sound.unlock();
      sound.playUiClick();
      engine.setScreen('guide');
      renderUI();
    });
    return;
  }

  if (s === 'talents') {
    const needXp = xpForNextLevel(save.level);
    const xpPct = Math.min(100, (save.xp / needXp) * 100);

    const cols = TALENT_BRANCHES.map((br) => {
      const nodes = TALENT_TREE.filter((t) => t.branch === br.id)
        .sort((a, b) => a.tier - b.tier)
        .map((t, idx) => {
          const unlocked = save.unlockedTalents.includes(t.id);
          const canBuy = canUnlockTalent(t.id, save.unlockedTalents, save.shards);
          const prereqMet = !t.prereq || save.unlockedTalents.includes(t.prereq);
          const connector =
            idx > 0
              ? `<div class="talent-connector ${prereqMet ? 'lit' : ''}" style="--branch-color:${br.color}"></div>`
              : '';
          return `
            ${connector}
            <button
              class="talent-node ${unlocked ? 'unlocked' : canBuy ? '' : 'locked'}"
              data-talent="${t.id}"
              style="--branch-color:${br.color}"
              ${unlocked || !canBuy ? 'disabled' : ''}
            >
              <div class="talent-node-top">
                <span>${t.icon} ${t.name}</span>
                <span class="talent-cost">${unlocked ? '已激活' : `◆ ${t.cost}`}</span>
              </div>
              <div class="talent-node-desc">${t.desc}</div>
            </button>
          `;
        })
        .join('');

      return `
        <div class="talent-col" style="--branch-color:${br.color}">
          <div class="talent-col-head">
            <span>${br.icon} ${br.name}</span>
            <small>${br.subtitle}</small>
          </div>
          ${nodes}
        </div>
      `;
    }).join('');

    uiRoot.innerHTML = `
      <div class="overlay scroll-top abyss-bg-overlay" style="background-image:linear-gradient(rgba(9,12,18,0.82),rgba(9,12,18,0.92)),url('./assets/art/cg-chernobog.webp')">
        <div class="glass-panel wide" style="width:min(860px,100%);">
          <div class="hazard-bar"></div>
          <div class="panel-header">
            <div>
              <div class="panel-sub">TALULAH // TALENT MATRIX</div>
              <h2 class="panel-title">塔露拉天赋树</h2>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn sm ghost" id="btn-reset-talents">↻ 重置天赋</button>
              <button class="btn sm ghost" id="btn-back">← 返回</button>
            </div>
          </div>
          <div class="talent-header-bar">
            <div class="talent-xp-wrap">
              <div class="talent-xp-meta">
                <span>LV.${save.level} 德拉克领主</span>
                <span>EXP ${save.xp} / ${needXp}</span>
              </div>
              <div class="talent-xp-track"><div class="talent-xp-fill" style="width:${xpPct}%"></div></div>
            </div>
            <div class="talent-shards">◆ ${save.shards} 源石碎片</div>
            <div style="font-size:12px;color:#cbd5e1;">已点亮 <strong>${save.unlockedTalents.length}/12</strong></div>
          </div>
          <div class="talent-branches">${cols}</div>
        </div>
      </div>
    `;

    document.getElementById('btn-back')?.addEventListener('click', () => {
      sound.playUiClick();
      engine.setScreen('menu');
      renderUI();
    });
    document.getElementById('btn-reset-talents')?.addEventListener('click', () => {
      if (save.unlockedTalents.length === 0) return;
      save.shards += computeRefundShards(save.unlockedTalents);
      save.unlockedTalents = [];
      persistSave(save);
      engine.setProgression(save.level, save.unlockedTalents);
      sound.playRelicPick();
      renderUI();
    });
    uiRoot.querySelectorAll<HTMLButtonElement>('.talent-node').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.talent as TalentId;
        const def = TALENT_TREE.find((t) => t.id === id);
        if (!def || !canUnlockTalent(id, save.unlockedTalents, save.shards)) return;
        save.shards -= def.cost;
        save.unlockedTalents.push(id);
        persistSave(save);
        engine.setProgression(save.level, save.unlockedTalents);
        sound.playRelicPick();
        renderUI();
      });
    });
    return;
  }

  if (s === 'level_select') {
    const acts = [
      { title: 'ACT I · 乌萨斯雪原', sub: 'TUNDRA OUTPOST', range: [0, 3] },
      { title: 'ACT II · 切尔诺伯格废墟', sub: 'CHERNOBOG RUINS', range: [3, 6] },
      { title: 'ACT III · 萨卡兹赤炉', sub: 'SARKAZ KILN // BOSS', range: [6, 9] },
      { title: 'ACT IV · 极光冰渊', sub: 'FROZEN GLACIER', range: [9, 12] },
      { title: 'ACT V · 核心城指挥塔', sub: 'CORE CITADEL // FINAL BOSS', range: [12, 15] },
    ];
    const objLabel = (t: LevelDef['objectiveType']) =>
      t === 'boss' ? 'BOSS' : t === 'resonance_nodes' ? 'NODE' : t === 'survive' ? 'SURVIVE' : 'ESCAPE';

    const sections = acts
      .map((act) => {
        const cards = CAMPAIGN_LEVELS.slice(act.range[0], act.range[1])
          .map((lvl, localIdx) => {
            const idx = act.range[0] + localIdx;
            const prog = save.levelProgress[lvl.id];
            const unlocked = lvl.index <= save.unlockedLevel;
            const done = Boolean(prog?.completed);
            return `
              <div class="level-card-wrap">
                <button class="level-card ${done ? 'done' : ''}" data-idx="${idx}" ${unlocked ? '' : 'disabled'}>
                  <div class="level-num">
                    <span>${lvl.code}</span>
                    <span class="obj-badge ${lvl.objectiveType === 'boss' ? 'boss' : ''}">${objLabel(lvl.objectiveType)}</span>
                  </div>
                  <div class="level-name">${lvl.name}</div>
                  <div class="level-meta">${done ? '★★★ ' : ''}${prog?.bestTime != null ? formatTime(prog.bestTime) : unlocked ? lvl.subtitle : '🔒 未解锁'}</div>
                </button>
                ${
                  unlocked
                    ? `<button class="story-mini-btn" data-story-idx="${idx}">📖 剧情回放</button>`
                    : ''
                }
              </div>
            `;
          })
          .join('');
        return `<div class="act-heading"><span>${act.title}</span><span>${act.sub}</span></div><div class="level-grid">${cards}</div>`;
      })
      .join('');

    uiRoot.innerHTML = `
      <div class="overlay scroll-top abyss-bg-overlay" style="background-image:linear-gradient(rgba(9,12,18,0.8),rgba(9,12,18,0.9)),url('./assets/art/cg-chernobog.webp')">
        <div class="glass-panel wide" style="width:min(780px,100%);">
          <div class="hazard-bar"></div>
          <div class="panel-header">
            <div>
              <div class="panel-sub">OPERATION MAP · JT8-1 ~ JT8-15</div>
              <h2 class="panel-title">作战选择 · 怒号光明</h2>
            </div>
            <button class="btn sm ghost" id="btn-back">← 返回</button>
          </div>
          ${sections}
        </div>
      </div>
    `;
    document.getElementById('btn-back')?.addEventListener('click', () => {
      sound.playUiClick();
      engine.setScreen('menu');
      renderUI();
    });
    uiRoot.querySelectorAll<HTMLButtonElement>('.level-card').forEach((el) => {
      el.addEventListener('click', () => {
        startCampaignLevel(Number(el.dataset.idx), false);
      });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>('.story-mini-btn').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(el.dataset.storyIdx);
        const storyId = getLevelStoryId(idx + 1);
        if (storyId) {
          playStoryScene(storyId, () => {
            engine.setScreen('level_select');
            sound.playBgm('title');
            renderUI();
          });
        }
      });
    });
    return;
  }

  if (s === 'story_archive') {
    const entries = Object.values(STORY_SCENES);
    const cards = entries
      .map(
        (sc) => `
        <button class="level-card ${save.seenStories[sc.id] ? 'done' : ''}" data-scene="${sc.id}">
          <div class="level-num">
            <span>${save.seenStories[sc.id] ? 'PLAYED' : 'NEW'}</span>
            <span>▶</span>
          </div>
          <div class="level-name">${sc.title}</div>
          <div class="level-meta">${sc.lines.length} 句配音对白</div>
        </button>
      `,
      )
      .join('');

    uiRoot.innerHTML = `
      <div class="overlay abyss-bg-overlay" style="background-image:linear-gradient(rgba(2,6,23,0.78),rgba(2,6,23,0.88)),url('./assets/art/cg-chernobog.webp')">
        <div class="glass-panel wide">
          <div class="panel-header">
            <div>
              <div class="panel-sub">VOICE &amp; STORY ARCHIVE</div>
              <h2 class="panel-title">剧情回放档案</h2>
            </div>
            <button class="btn sm ghost" id="btn-back">← 返回</button>
          </div>
          <div class="level-grid">${cards}</div>
        </div>
      </div>
    `;
    document.getElementById('btn-back')?.addEventListener('click', () => {
      sound.playUiClick();
      engine.setScreen('menu');
      renderUI();
    });
    uiRoot.querySelectorAll<HTMLButtonElement>('.level-card').forEach((el) => {
      el.addEventListener('click', () => {
        const sid = el.dataset.scene;
        if (sid) {
          playStoryScene(sid, () => {
            engine.setScreen('story_archive');
            sound.playBgm('title');
            renderUI();
          });
        }
      });
    });
    return;
  }

  if (s === 'guide') {
    uiRoot.innerHTML = `
      <div class="overlay abyss-bg-overlay" style="background-image:linear-gradient(rgba(2,6,23,0.78),rgba(2,6,23,0.88)),url('./assets/art/cg-chernobog.webp')">
        <div class="glass-panel wide">
          <div class="panel-header">
            <div>
              <div class="panel-sub">COMBAT &amp; INTERFERENCE GUIDE</div>
              <h2 class="panel-title">战术指南与技能</h2>
            </div>
            <button class="btn sm ghost" id="btn-back">← 返回</button>
          </div>
          <div class="guide-grid">
            <div class="guide-card">
              <div class="guide-visual"><img src="./assets/art/skill-1.webp" width="52" height="52" style="border-radius:10px" /></div>
              <h3>[1] 照霎白夜</h3>
              <p>瞬间放出正相(+)波并延迟触发反相(−)波，一键编织「寂灭盲区」。</p>
            </div>
            <div class="guide-card">
              <div class="guide-visual"><img src="./assets/art/skill-2.webp" width="52" height="52" style="border-radius:10px" /></div>
              <h3>[2] 阂断骤雪</h3>
              <p>挥出穿透剑气，碎晶、开闸、激活节点，并对 Boss 造成高额伤害。</p>
            </div>
            <div class="guide-card">
              <div class="guide-visual"><img src="./assets/art/skill-3.webp" width="52" height="52" style="border-radius:10px" /></div>
              <h3>[3] 日冕重烈</h3>
              <p>满 100 SP 释放 3–4 环连续焚烬爆发，是决战爱国者与黑蛇的终极奥义。</p>
            </div>
          </div>
          <div class="controls-summary">
            <div><strong>Mac / 键鼠：</strong><span class="kbd">WASD</span> 移动 · <span class="kbd">Space</span> +炽炎 · <span class="kbd">F / 右键</span> −黑焰 · <span class="kbd">C</span> 焰步 · <span class="kbd">1/2/3</span> 主动技能 · <strong>左键拖曳</strong> 抛信标 · <span class="kbd">R</span> 切相</div>
            <div><strong>iPhone / 触屏：</strong>左半屏虚拟摇杆 · 右侧技能图标直接施放 · 右下角 <strong>+</strong> / <strong>−</strong> / <strong>焰步</strong> / <strong>炎晶</strong></div>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-back')?.addEventListener('click', () => {
      sound.playUiClick();
      engine.setScreen('menu');
      renderUI();
    });
    return;
  }

  if (s === 'playing') {
    const snap = hudSnapshot;
    const touch = isTouchDevice();
    const relicHtml =
      engine.activeRelics.length > 0
        ? `<div class="relic-bar">${engine.activeRelics
            .map((id) => {
              const r = RELIC_MAP.get(id);
              return r
                ? `<div class="relic-pill" title="${r.name}" style="color:${r.accent};border-color:${r.accent}66">${r.icon}</div>`
                : '';
            })
            .join('')}</div>`
        : '';

    const hintHtml =
      snap?.hint && !engine.level?.isEndless
        ? `<div class="hud-hint ${touch ? 'touch-offset' : ''}">${snap.hint}</div>`
        : '';

    const skillBarHtml = `
      <div class="skill-bar ${touch ? 'touch-mode' : ''}">
        <button class="skill-btn" id="skill-1-btn" title="1 · 照霎白夜">
          <img src="./assets/art/skill-1.webp" alt="照霎白夜" />
          <span class="skill-key">1</span>
          <span class="skill-cd-overlay" id="skill-1-cd" style="display:none"></span>
        </button>
        <button class="skill-btn" id="skill-2-btn" title="2 · 阂断骤雪">
          <img src="./assets/art/skill-2.webp" alt="阂断骤雪" />
          <span class="skill-key">2</span>
          <span class="skill-cd-overlay" id="skill-2-cd" style="display:none"></span>
        </button>
        <button class="skill-btn" id="skill-3-btn" title="3 · 日冕重烈">
          <img src="./assets/art/skill-3.webp" alt="日冕重烈" />
          <span class="skill-key">3</span>
          <span class="skill-cd-overlay" id="skill-3-cd" style="display:none"></span>
          <span class="skill-sp-bar"><span class="skill-sp-fill" id="skill-3-sp" style="width:0%"></span></span>
        </button>
      </div>
    `;

    const touchHtml = touch
      ? `
        <div class="touch-layer">
          <div class="joy-base" id="joy-base" style="display:none"><div class="joy-inner"></div></div>
          <div class="joy-knob" id="joy-knob" style="display:none"></div>
          <div class="touch-cluster">
            <button class="touch-btn dash-btn" id="touch-dash">焰步<small>闪避</small></button>
            <button class="touch-btn phase-toggle" id="touch-phase-toggle">+</button>
            <button class="touch-btn beacon-btn" id="touch-beacon">炎晶<small>拖曳</small></button>
            <button class="touch-btn pulse-neg" id="touch-neg">−<small>黑焰</small></button>
            <button class="touch-btn pulse-pos" id="touch-pos">+<small>炽炎</small></button>
          </div>
        </div>
      `
      : `
        <div class="hud-keystrip">
          <span><span class="kbd">WASD</span> 移动</span>
          <span><span class="kbd">Space</span> +炽炎</span>
          <span><span class="kbd">F</span> −黑焰</span>
          <span><span class="kbd">C</span> 焰步</span>
          <span><span class="kbd">1/2/3</span> 技能</span>
          <span><span class="kbd">左键拖曳</span> 炎晶</span>
        </div>
      `;

    uiRoot.innerHTML = `
      <div class="hud-top-shell">
        <div class="hud-top">
          <div class="hud-group">
            <div class="operator-chip">
              <img class="operator-avatar" src="./assets/art/avatar-talulah.webp" alt="塔露拉" />
              <div class="operator-meta">
                <span class="operator-code">LV.${save.level} · TALULAH <span class="hp-pips" id="hud-hp-pips"></span></span>
                <span class="operator-name" id="hud-level-name">—</span>
              </div>
            </div>
            <div class="hud-chip mono obj-pill" id="hud-obj-chip" style="display:none"></div>
            <div class="hud-chip mono" id="hud-time">0:00.0</div>
            <div class="hud-chip mono phase-pos" id="hud-beacon-chip">炎晶 +炽炎 · 1/1</div>
            <div class="hud-chip mono" id="hud-dash-chip">⚡ 焰步</div>
            <div class="hud-chip status-shield" id="hud-shield" style="display:none">⬡ 残盾</div>
            <div class="hud-chip status-null" id="hud-null" style="display:none">∅ 寂灭领域</div>
          </div>
          <div class="hud-group">
            <button class="hud-btn" id="hud-mute" title="静音切换">${save.muted ? '🔇' : '🔊'}</button>
            <button class="hud-btn" id="hud-pause" title="暂停">⏸</button>
          </div>
        </div>
        <div class="boss-bar-wrap" id="boss-bar-wrap" style="display:none"></div>
      </div>
      ${relicHtml}
      ${hintHtml}
      ${skillBarHtml}
      ${touchHtml}
    `;

    document.getElementById('hud-mute')?.addEventListener('click', toggleMute);
    document.getElementById('hud-pause')?.addEventListener('click', () => {
      engine.togglePause();
      renderUI();
    });

    document.getElementById('skill-1-btn')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sound.unlock();
      engine.useSkill1();
    });
    document.getElementById('skill-2-btn')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sound.unlock();
      engine.useSkill2();
    });
    document.getElementById('skill-3-btn')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sound.unlock();
      engine.useSkill3();
    });

    if (touch) {
      joyBaseEl = document.getElementById('joy-base') as HTMLDivElement | null;
      joyKnobEl = document.getElementById('joy-knob') as HTMLDivElement | null;

      document.getElementById('touch-dash')?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        sound.unlock();
        engine.triggerEmberDash();
      });
      document.getElementById('touch-pos')?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        sound.unlock();
        engine.emitPlayerPulse(1);
      });
      document.getElementById('touch-neg')?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        sound.unlock();
        engine.emitPlayerPulse(-1);
      });
      document.getElementById('touch-phase-toggle')?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        sound.unlock();
        engine.toggleBeaconPhase();
      });

      const beaconBtn = document.getElementById('touch-beacon');
      let bActiveId: number | null = null;
      let bStart: Vec2 = { x: 0, y: 0 };
      let bMoved = 0;

      beaconBtn?.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        sound.unlock();
        bActiveId = e.pointerId;
        bStart = { x: e.clientX, y: e.clientY };
        bMoved = 0;
        beaconBtn.setPointerCapture(e.pointerId);
        input.beginButtonAim(e.clientX, e.clientY);
      });
      beaconBtn?.addEventListener('pointermove', (e) => {
        if (e.pointerId !== bActiveId) return;
        e.preventDefault();
        bMoved = Math.max(bMoved, Math.hypot(e.clientX - bStart.x, e.clientY - bStart.y));
        input.updateButtonAim(e.clientX, e.clientY);
      });
      beaconBtn?.addEventListener('pointerup', (e) => {
        if (e.pointerId !== bActiveId) return;
        bActiveId = null;
        input.releaseButtonAim(e.clientX, e.clientY, bMoved);
      });
      beaconBtn?.addEventListener('pointercancel', (e) => {
        if (e.pointerId !== bActiveId) return;
        bActiveId = null;
        engine.cancelBeaconAim();
      });
    }

    if (snap) updatePlayingHud(snap);
    return;
  }

  if (s === 'paused') {
    const touchLabel = save.touchMode === 'auto' ? '自动' : save.touchMode === 'on' ? '始终开启' : '隐藏';
    uiRoot.innerHTML = `
      <div class="overlay dim">
        <div class="glass-panel" style="max-width:400px;text-align:center;">
          <div class="panel-sub">PAUSED · AUDIO MIXER</div>
          <h2 class="panel-title" style="margin-top:4px;">已暂停</h2>
          <div class="slider-group">
            <label class="slider-row">
              <span>配乐 BGM</span>
              <input type="range" id="vol-bgm" min="0" max="100" value="${Math.round(save.bgmVolume * 100)}" />
              <span class="val" id="val-bgm">${Math.round(save.bgmVolume * 100)}%</span>
            </label>
            <label class="slider-row">
              <span>配音 VOICE</span>
              <input type="range" id="vol-voice" min="0" max="100" value="${Math.round(save.voiceVolume * 100)}" />
              <span class="val" id="val-voice">${Math.round(save.voiceVolume * 100)}%</span>
            </label>
            <label class="slider-row">
              <span>音效 SFX</span>
              <input type="range" id="vol-sfx" min="0" max="100" value="${Math.round(save.sfxVolume * 100)}" />
              <span class="val" id="val-sfx">${Math.round(save.sfxVolume * 100)}%</span>
            </label>
          </div>
          <div class="btn-row" style="flex-direction:column;margin-top:12px;">
            <button class="btn primary" id="btn-resume">继续游戏</button>
            <button class="btn" id="btn-restart">重新开始本关</button>
            <button class="btn ghost" id="btn-touch-mode">触控摇杆：${touchLabel}</button>
            <button class="btn ghost" id="btn-mute">${save.muted ? '🔇 总静音已开' : '🔊 声音正常'}</button>
            <button class="btn ghost" id="btn-menu">返回主菜单</button>
          </div>
        </div>
      </div>
    `;
    const bindVol = (id: string, valId: string, key: 'bgmVolume' | 'voiceVolume' | 'sfxVolume') => {
      document.getElementById(id)?.addEventListener('input', (e) => {
        const v = Number((e.target as HTMLInputElement).value);
        save[key] = v / 100;
        const lbl = document.getElementById(valId);
        if (lbl) lbl.textContent = `${v}%`;
        sound.setVolumes(save.bgmVolume, save.voiceVolume, save.sfxVolume);
        persistSave(save);
      });
    };
    bindVol('vol-bgm', 'val-bgm', 'bgmVolume');
    bindVol('vol-voice', 'val-voice', 'voiceVolume');
    bindVol('vol-sfx', 'val-sfx', 'sfxVolume');

    document.getElementById('btn-resume')?.addEventListener('click', () => {
      sound.playUiClick();
      engine.togglePause();
      renderUI();
    });
    document.getElementById('btn-restart')?.addEventListener('click', retryCurrent);
    document.getElementById('btn-touch-mode')?.addEventListener('click', () => {
      save.touchMode = save.touchMode === 'auto' ? 'on' : save.touchMode === 'on' ? 'off' : 'auto';
      persistSave(save);
      renderUI();
    });
    document.getElementById('btn-mute')?.addEventListener('click', toggleMute);
    document.getElementById('btn-menu')?.addEventListener('click', () => {
      sound.playUiClick();
      sound.playBgm('title');
      engine.setScreen('menu');
      renderUI();
    });
    return;
  }

  if (s === 'relic_select') {
    const cards = relicChoices
      .map(
        (r) => `
        <button class="relic-card" data-relic="${r.id}" style="--accent:${r.accent}">
          <div class="relic-icon">${r.icon}</div>
          <div class="relic-name">${r.name}</div>
          <div class="relic-sub">${r.subtitle}</div>
          <div class="relic-desc">${r.desc}</div>
        </button>
      `,
      )
      .join('');

    uiRoot.innerHTML = `
      <div class="overlay dim">
        <div class="glass-panel wide" style="text-align:center;">
          <div class="panel-sub">FLOOR IS-${endlessFloor} CLEARED</div>
          <h2 class="panel-title" style="margin:4px 0 8px;">选择一枚源石收藏品</h2>
          <div style="font-size:12px;color:#94a3b8;margin-bottom:10px;">已携带 ${endlessRelics.length} 件收藏品 · 即将潜入 IS-${endlessFloor + 1}</div>
          ${lastStats ? `<div class="reward-banner"><span>+${lastStats.xpEarned} EXP</span><span>+◆${lastStats.shardsEarned} 碎片</span>${lastLevelUp ? `<span class="levelup-pill">LEVEL UP → LV.${save.level}</span>` : ''}</div>` : ''}
          <div class="relic-grid">${cards}</div>
        </div>
      </div>
    `;
    uiRoot.querySelectorAll<HTMLButtonElement>('.relic-card').forEach((el) => {
      el.addEventListener('click', () => {
        continueEndlessNextFloor(el.dataset.relic as RelicId);
      });
    });
    return;
  }

  if (s === 'level_complete' || s === 'campaign_clear') {
    const st = lastStats;
    const isClear = s === 'campaign_clear';
    uiRoot.innerHTML = `
      <div class="overlay dim">
        <div class="glass-panel" style="max-width:460px;text-align:center;">
          <div class="panel-sub">${isClear ? 'ALL 15 OPERATIONS CLEARED' : 'OPERATION CLEARED'}</div>
          <h2 class="panel-title" style="margin-top:4px;color:var(--gold);">
            ${isClear ? '黎明降临切城 · 终章通关！' : `${lastLevel?.code ?? ''} ${lastLevel?.name ?? '关卡'} 完成`}
          </h2>
          ${st ? `<div class="reward-banner"><span>+${st.xpEarned} EXP</span><span>+◆${st.shardsEarned} 源石碎片</span>${lastLevelUp ? `<span class="levelup-pill">LEVEL UP → LV.${save.level}</span>` : ''}</div>` : ''}
          <div class="stat-grid">
            <div class="stat-box">
              <div class="stat-val">${st ? formatTime(st.elapsedTime) : '--'}</div>
              <div class="stat-label">用时</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">${st?.pulsesFired ?? 0}</div>
              <div class="stat-label">发波数</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">${(st?.constructiveCount ?? 0) + (st?.destructiveCount ?? 0)}</div>
              <div class="stat-label">干涉次数</div>
            </div>
          </div>
          <div class="btn-row">
            ${
              isClear
                ? '<button class="btn endless" id="btn-endless-now">∞ 挑战黑蛇回廊</button>'
                : '<button class="btn gold" id="btn-next">下一关 →</button>'
            }
            <button class="btn talent" id="btn-go-talents">✦ 天赋树</button>
            <button class="btn ghost" id="btn-retry">重玩本关</button>
            <button class="btn ghost" id="btn-menu">主菜单</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-next')?.addEventListener('click', () => {
      startCampaignLevel(currentLevelIndex + 1, false);
    });
    document.getElementById('btn-endless-now')?.addEventListener('click', startEndlessRun);
    document.getElementById('btn-go-talents')?.addEventListener('click', () => {
      engine.setScreen('talents');
      sound.playBgm('title');
      renderUI();
    });
    document.getElementById('btn-retry')?.addEventListener('click', retryCurrent);
    document.getElementById('btn-menu')?.addEventListener('click', () => {
      sound.playUiClick();
      sound.playBgm('title');
      engine.setScreen('menu');
      renderUI();
    });
    return;
  }

  if (s === 'game_over') {
    const st = lastStats;
    const isEndless = engine.mode === 'endless';
    uiRoot.innerHTML = `
      <div class="overlay dim">
        <div class="glass-panel" style="max-width:460px;text-align:center;">
          <div class="panel-sub" style="color:var(--magenta);">SIGNAL LOST</div>
          <h2 class="panel-title" style="margin-top:4px;">作战中断</h2>
          ${st ? `<div class="reward-banner"><span>+${st.xpEarned} EXP</span><span>+◆${st.shardsEarned} 源石碎片</span>${lastLevelUp ? `<span class="levelup-pill">LEVEL UP → LV.${save.level}</span>` : ''}</div>` : ''}
          <div class="stat-grid">
            <div class="stat-box">
              <div class="stat-val">${isEndless ? `IS-${endlessFloor}` : lastLevel?.code ?? 'JT8'}</div>
              <div class="stat-label">${isEndless ? '抵达层数' : '当前关卡'}</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">${st ? formatTime(st.elapsedTime) : '--'}</div>
              <div class="stat-label">存活时间</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">${(st?.constructiveCount ?? 0) + (st?.destructiveCount ?? 0)}</div>
              <div class="stat-label">触发干涉</div>
            </div>
          </div>
          <div class="btn-row">
            <button class="btn primary" id="btn-retry">${isEndless ? '↻ 再战回廊' : '↻ 快速重试'}</button>
            <button class="btn talent" id="btn-go-talents">✦ 强化天赋</button>
            <button class="btn ghost" id="btn-menu">返回主菜单</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-retry')?.addEventListener('click', retryCurrent);
    document.getElementById('btn-go-talents')?.addEventListener('click', () => {
      engine.setScreen('talents');
      sound.playBgm('title');
      renderUI();
    });
    document.getElementById('btn-menu')?.addEventListener('click', () => {
      sound.playUiClick();
      sound.playBgm('title');
      engine.setScreen('menu');
      renderUI();
    });
  }
}

const origTogglePause = engine.togglePause.bind(engine);
engine.togglePause = () => {
  origTogglePause();
  renderUI();
};

window.addEventListener('resize', () => {
  renderer.resize();
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

let lastFrame = performance.now();
function loop(now: number): void {
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  engine.update(dt);
  renderer.render(dt);
  requestAnimationFrame(loop);
}

renderUI();
requestAnimationFrame(loop);

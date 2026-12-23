import './styles.css';
import { SoundEngine } from './audio/SoundEngine';
import { GameEngine, type HudSnapshot } from './game/GameEngine';
import { InputController } from './game/InputController';
import { CAMPAIGN_LEVELS } from './game/levels';
import { RELIC_MAP, pickRelicChoices } from './game/relics';
import { Renderer } from './game/Renderer';
import { generateEndlessFloor } from './game/roguelike';
import type { LevelDef, RelicDef, RelicId, RunStats, SaveData, Vec2 } from './game/types';
import {
  formatTime,
  loadSave,
  persistSave,
  recordCampaignComplete,
  recordEndlessFloor,
} from './ui/storage';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const sound = new SoundEngine();
let save: SaveData = loadSave();
sound.setMuted(save.muted);

let currentLevelIndex = 0;
let endlessFloor = 1;
let endlessRelics: RelicId[] = [];
let relicChoices: RelicDef[] = [];
let lastStats: RunStats | null = null;
let lastLevel: LevelDef | null = null;
let hudSnapshot: HudSnapshot | null = null;

// Virtual joystick live DOM refs (updated at 60fps without re-rendering UI)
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
    save = recordCampaignComplete(save, level.id, level.index, stats);
    if (level.index >= CAMPAIGN_LEVELS.length) {
      engine.setScreen('campaign_clear');
    } else {
      engine.setScreen('level_complete');
    }
    renderUI();
  },
  onEndlessFloorClear: (stats, floorNumber) => {
    lastStats = stats;
    save = recordEndlessFloor(save, floorNumber, stats);
    relicChoices = pickRelicChoices(endlessRelics, 3);
    engine.setScreen('relic_select');
    renderUI();
  },
  onGameOver: (stats, level) => {
    lastStats = stats;
    lastLevel = level;
    if (engine.mode === 'endless') {
      save.endlessBestFloor = Math.max(save.endlessBestFloor, Math.max(0, endlessFloor - 1));
      persistSave(save);
    }
    engine.setScreen('game_over');
    renderUI();
  },
});

const renderer = new Renderer(canvas, engine);

const input = new InputController(canvas, engine, renderer, {
  onFirstGesture: () => {
    sound.unlock();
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

function startCampaignLevel(idx: number): void {
  sound.unlock();
  currentLevelIndex = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, idx));
  const lvl = CAMPAIGN_LEVELS[currentLevelIndex];
  engine.loadLevel(lvl, 'campaign', [], false);
  renderUI();
}

function startEndlessRun(): void {
  sound.unlock();
  endlessFloor = 1;
  endlessRelics = [];
  const lvl = generateEndlessFloor(endlessFloor);
  engine.loadLevel(lvl, 'endless', endlessRelics, false);
  renderUI();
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
  renderUI();
}

function retryCurrent(): void {
  sound.unlock();
  if (engine.mode === 'endless') {
    startEndlessRun();
  } else {
    startCampaignLevel(currentLevelIndex);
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
    levelChip.textContent =
      snap.mode === 'endless' ? `B${snap.stats.floorNumber} · ${snap.levelName}` : `${snap.levelIndex}/12 · ${snap.levelName}`;
  }

  const beaconChip = document.getElementById('hud-beacon-chip');
  if (beaconChip) {
    beaconChip.className = `hud-chip mono ${snap.beaconPhase === 1 ? 'phase-pos' : 'phase-neg'}`;
    beaconChip.innerHTML = `信标 ${snap.beaconPhase === 1 ? '+' : '−'} · ${snap.beaconsReady}/${snap.maxBeacons}`;
  }

  const timeChip = document.getElementById('hud-time');
  if (timeChip) {
    timeChip.textContent = formatTime(snap.stats.elapsedTime);
  }

  const muteBtn = document.getElementById('hud-mute');
  if (muteBtn) {
    muteBtn.textContent = save.muted ? '🔇' : '🔊';
  }

  const shieldChip = document.getElementById('hud-shield');
  if (shieldChip) {
    shieldChip.style.display = snap.shieldReady ? 'inline-flex' : 'none';
  }

  const nullChip = document.getElementById('hud-null');
  if (nullChip) {
    nullChip.style.display = snap.inNullZone || snap.inDampener ? 'inline-flex' : 'none';
    nullChip.textContent = snap.inNullZone ? '∅ 绝对静音' : '≈ 吸音区';
  }

  const phaseToggleBtn = document.getElementById('touch-phase-toggle');
  if (phaseToggleBtn) {
    phaseToggleBtn.textContent = snap.beaconPhase === 1 ? '+' : '−';
    phaseToggleBtn.style.borderColor = snap.beaconPhase === 1 ? 'rgba(56,189,248,0.8)' : 'rgba(244,63,94,0.8)';
    phaseToggleBtn.style.color = snap.beaconPhase === 1 ? '#7dd3fc' : '#fda4af';
  }
}

function renderUI(): void {
  joyBaseEl = null;
  joyKnobEl = null;

  const s = engine.screen;
  const completedCount = Object.values(save.levelProgress).filter((p) => p.completed).length;

  if (s === 'menu') {
    uiRoot.innerHTML = `
      <div class="overlay">
        <div class="menu-hero">
          <div class="brand-eyebrow">ACOUSTIC STEALTH · ROGUELIKE</div>
          <h1 class="brand-title">PhaseEcho</h1>
          <div class="brand-sub">干 涉 声 呐</div>
          <div class="menu-actions">
            <button class="btn primary" id="btn-campaign">▶ 主线战役 · 12 关</button>
            <button class="btn endless" id="btn-endless">∞ 无尽回声 · Roguelike</button>
            <button class="btn ghost" id="btn-guide">◎ 干涉图鉴与操作</button>
          </div>
          <div class="menu-stats">
            <span>主线 <strong>${completedCount}/12</strong></span>
            <span>深渊纪录 <strong>B${save.endlessBestFloor}</strong></span>
            <span>累计干涉 <strong>${save.totalInterferences}</strong></span>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-campaign')?.addEventListener('click', () => {
      sound.unlock();
      engine.setScreen('level_select');
      renderUI();
    });
    document.getElementById('btn-endless')?.addEventListener('click', startEndlessRun);
    document.getElementById('btn-guide')?.addEventListener('click', () => {
      sound.unlock();
      engine.setScreen('guide');
      renderUI();
    });
    return;
  }

  if (s === 'level_select') {
    const cards = CAMPAIGN_LEVELS.map((lvl, idx) => {
      const prog = save.levelProgress[lvl.id];
      const unlocked = lvl.index <= save.unlockedLevel;
      const done = Boolean(prog?.completed);
      return `
        <button class="level-card ${done ? 'done' : ''}" data-idx="${idx}" ${unlocked ? '' : 'disabled'}>
          <div class="level-num">
            <span>L${String(lvl.index).padStart(2, '0')}</span>
            <span>${done ? '★' : unlocked ? '○' : '🔒'}</span>
          </div>
          <div class="level-name">${lvl.name}</div>
          <div class="level-meta">${prog?.bestTime != null ? formatTime(prog.bestTime) : lvl.subtitle}</div>
        </button>
      `;
    }).join('');

    uiRoot.innerHTML = `
      <div class="overlay dim">
        <div class="glass-panel wide">
          <div class="panel-header">
            <div>
              <div class="panel-sub">CAMPAIGN · 12 SECTORS</div>
              <h2 class="panel-title">主线战役</h2>
            </div>
            <button class="btn sm ghost" id="btn-back">← 返回</button>
          </div>
          <div class="level-grid">${cards}</div>
        </div>
      </div>
    `;
    document.getElementById('btn-back')?.addEventListener('click', () => {
      engine.setScreen('menu');
      renderUI();
    });
    uiRoot.querySelectorAll<HTMLButtonElement>('.level-card').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.idx);
        startCampaignLevel(idx);
      });
    });
    return;
  }

  if (s === 'guide') {
    uiRoot.innerHTML = `
      <div class="overlay dim">
        <div class="glass-panel wide">
          <div class="panel-header">
            <div>
              <div class="panel-sub">WAVE INTERFERENCE PHYSICS</div>
              <h2 class="panel-title">干涉图鉴与操作</h2>
            </div>
            <button class="btn sm ghost" id="btn-back">← 返回</button>
          </div>
          <div class="guide-grid">
            <div class="guide-card">
              <div class="guide-visual">
                <svg width="96" height="64" viewBox="0 0 96 64">
                  <circle cx="48" cy="32" r="24" fill="none" stroke="#38bdf8" stroke-width="2.5" opacity="0.85"/>
                  <circle cx="48" cy="32" r="13" fill="none" stroke="#38bdf8" stroke-width="1.5" opacity="0.45"/>
                  <circle cx="48" cy="32" r="4" fill="#e0f2fe"/>
                </svg>
              </div>
              <h3>声呐显影</h3>
              <p>发出正相 (+) 或反相 (−) 波照亮暗黑地形，但声音也会吸引寻声者与潜伏者。</p>
            </div>
            <div class="guide-card">
              <div class="guide-visual">
                <svg width="96" height="64" viewBox="0 0 96 64">
                  <circle cx="34" cy="32" r="20" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
                  <circle cx="62" cy="32" r="20" fill="none" stroke="#f43f5e" stroke-width="2.2" stroke-dasharray="5 3"/>
                  <circle cx="48" cy="32" r="12" fill="rgba(167,139,250,0.35)" stroke="#a78bfa" stroke-width="1.5" stroke-dasharray="3 3"/>
                  <text x="48" y="36" text-anchor="middle" fill="#ede9fe" font-size="12" font-weight="700">∅</text>
                </svg>
              </div>
              <h3>反相消音 (+ / −)</h3>
              <p>正反两波交汇形成紫色静音盲区，让怪物失聪，你的脚步也会完全无声。</p>
            </div>
            <div class="guide-card">
              <div class="guide-visual">
                <svg width="96" height="64" viewBox="0 0 96 64">
                  <circle cx="34" cy="32" r="20" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
                  <circle cx="62" cy="32" r="20" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
                  <circle cx="48" cy="17" r="7" fill="#fde047" opacity="0.85"/>
                  <circle cx="48" cy="47" r="7" fill="#fde047" opacity="0.85"/>
                  <circle cx="48" cy="17" r="2.5" fill="#fffbeb"/>
                  <circle cx="48" cy="47" r="2.5" fill="#fffbeb"/>
                </svg>
              </div>
              <h3>同相共振 (+ / +)</h3>
              <p>两道同相波（或借反射壁、守卫波）叠加迸发冲击波，震碎晶墙、开闸门、眩晕敌人。</p>
            </div>
          </div>
          <div class="controls-summary">
            <div><strong>Mac / 键鼠：</strong><span class="kbd">WASD</span> 移动 · <span class="kbd">Shift</span> 静步 · <span class="kbd">Space</span> 正相(+) · <span class="kbd">F / 右键</span> 反相(−) · <strong>左键拖曳</strong> 慢动作抛信标 · <span class="kbd">R / Tab</span> 切换信标相位</div>
            <div><strong>iPhone / 触屏：</strong>左半屏拖曳虚拟摇杆（内圈静步）· 右下角点击 <strong>+</strong> / <strong>−</strong> 发波 · 按住拖曳 <strong>信标</strong> 慢动作瞄准抛出（轻点脚下投放）</div>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-back')?.addEventListener('click', () => {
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

    const touchHtml = touch
      ? `
        <div class="touch-layer">
          <div class="joy-base" id="joy-base" style="display:none"><div class="joy-inner"></div></div>
          <div class="joy-knob" id="joy-knob" style="display:none"></div>
          <div class="touch-cluster">
            <button class="touch-btn phase-toggle" id="touch-phase-toggle">+</button>
            <button class="touch-btn beacon-btn" id="touch-beacon">信标<small>拖曳瞄准</small></button>
            <button class="touch-btn pulse-neg" id="touch-neg">−<small>反相</small></button>
            <button class="touch-btn pulse-pos" id="touch-pos">+<small>正相</small></button>
          </div>
        </div>
      `
      : `
        <div class="hud-keystrip">
          <span><span class="kbd">WASD</span> 移动</span>
          <span><span class="kbd">Space</span> +波</span>
          <span><span class="kbd">F</span> −波</span>
          <span><span class="kbd">左键拖曳</span> 信标</span>
          <span><span class="kbd">R</span> 切相</span>
        </div>
      `;

    uiRoot.innerHTML = `
      <div class="hud-top">
        <div class="hud-group">
          <div class="hud-chip" id="hud-level-name">—</div>
          <div class="hud-chip mono" id="hud-time">0:00.0</div>
          <div class="hud-chip mono phase-pos" id="hud-beacon-chip">信标 + · 1/1</div>
          <div class="hud-chip status-shield" id="hud-shield" style="display:none">⬡ 护盾</div>
          <div class="hud-chip status-null" id="hud-null" style="display:none">∅ 绝对静音</div>
        </div>
        <div class="hud-group">
          <button class="hud-btn" id="hud-mute" title="静音切换">${save.muted ? '🔇' : '🔊'}</button>
          <button class="hud-btn" id="hud-pause" title="暂停">⏸</button>
        </div>
      </div>
      ${relicHtml}
      ${hintHtml}
      ${touchHtml}
    `;

    document.getElementById('hud-mute')?.addEventListener('click', toggleMute);
    document.getElementById('hud-pause')?.addEventListener('click', () => {
      engine.togglePause();
      renderUI();
    });

    if (touch) {
      joyBaseEl = document.getElementById('joy-base') as HTMLDivElement | null;
      joyKnobEl = document.getElementById('joy-knob') as HTMLDivElement | null;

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
        <div class="glass-panel" style="max-width:380px;text-align:center;">
          <div class="panel-sub">PAUSED</div>
          <h2 class="panel-title" style="margin-top:4px;">已暂停</h2>
          <div class="btn-row" style="flex-direction:column;">
            <button class="btn primary" id="btn-resume">继续游戏</button>
            <button class="btn" id="btn-restart">重新开始本关</button>
            <button class="btn ghost" id="btn-touch-mode">触控摇杆：${touchLabel}</button>
            <button class="btn ghost" id="btn-mute">${save.muted ? '🔇 音效已关' : '🔊 音效已开'}</button>
            <button class="btn ghost" id="btn-menu">返回主菜单</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-resume')?.addEventListener('click', () => {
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
          <div class="panel-sub">FLOOR ${endlessFloor} CLEARED</div>
          <h2 class="panel-title" style="margin:4px 0 8px;">选择一枚声学词条</h2>
          <div style="font-size:12px;color:#94a3b8;margin-bottom:16px;">已携带 ${endlessRelics.length} 件词条 · 即将潜入 B${endlessFloor + 1}</div>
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
        <div class="glass-panel" style="max-width:440px;text-align:center;">
          <div class="panel-sub">${isClear ? 'ALL 12 SECTORS CLEARED' : 'SECTOR CLEARED'}</div>
          <h2 class="panel-title" style="margin-top:4px;color:var(--gold);">
            ${isClear ? '深渊通关！' : `${lastLevel?.name ?? '关卡'} 完成`}
          </h2>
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
                ? '<button class="btn endless" id="btn-endless-now">∞ 挑战无尽回声</button>'
                : '<button class="btn gold" id="btn-next">下一关 →</button>'
            }
            <button class="btn ghost" id="btn-retry">重玩本关</button>
            <button class="btn ghost" id="btn-menu">主菜单</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-next')?.addEventListener('click', () => {
      startCampaignLevel(currentLevelIndex + 1);
    });
    document.getElementById('btn-endless-now')?.addEventListener('click', startEndlessRun);
    document.getElementById('btn-retry')?.addEventListener('click', retryCurrent);
    document.getElementById('btn-menu')?.addEventListener('click', () => {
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
        <div class="glass-panel" style="max-width:440px;text-align:center;">
          <div class="panel-sub" style="color:var(--magenta);">SIGNAL LOST</div>
          <h2 class="panel-title" style="margin-top:4px;">信号中断</h2>
          <div class="stat-grid">
            <div class="stat-box">
              <div class="stat-val">${isEndless ? `B${endlessFloor}` : `L${lastLevel?.index ?? 1}`}</div>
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
            <button class="btn primary" id="btn-retry">${isEndless ? '↻ 再潜深渊' : '↻ 快速重试'}</button>
            <button class="btn ghost" id="btn-menu">返回主菜单</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btn-retry')?.addEventListener('click', retryCurrent);
    document.getElementById('btn-menu')?.addEventListener('click', () => {
      engine.setScreen('menu');
      renderUI();
    });
  }
}

// Re-render UI when pause toggled via keyboard
const origTogglePause = engine.togglePause.bind(engine);
engine.togglePause = () => {
  origTogglePause();
  renderUI();
};

// Responsive resize
window.addEventListener('resize', () => {
  renderer.resize();
});

// Register Service Worker for offline PWA
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Main RAF loop
let lastFrame = performance.now();
function loop(now: number): void {
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;
  engine.update(dt);
  renderer.render();
  requestAnimationFrame(loop);
}

renderUI();
requestAnimationFrame(loop);

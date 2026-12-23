import type { CharacterId, StoryScene } from '../game/story';
import { CHARACTERS } from '../game/story';

export interface StoryPlayerOptions {
  onVoice: (voiceId: string) => void;
  onStopVoice: () => void;
  onComplete: (scene: StoryScene) => void;
}

export class StoryPlayer {
  private root: HTMLElement;
  private opts: StoryPlayerOptions;
  private scene: StoryScene | null = null;
  private lineIdx = 0;
  private charPos = 0;
  private fullText = '';
  private typeTimer: number | null = null;
  private autoMode = false;
  private autoTimer: number | null = null;
  private isTyping = false;

  constructor(root: HTMLElement, opts: StoryPlayerOptions) {
    this.root = root;
    this.opts = opts;
  }

  public start(scene: StoryScene): void {
    this.cleanupTimers();
    this.scene = scene;
    this.lineIdx = 0;
    this.autoMode = false;
    this.renderFrame();
    this.showLine(0);
  }

  public destroy(): void {
    this.cleanupTimers();
    this.opts.onStopVoice();
    this.scene = null;
  }

  private cleanupTimers(): void {
    if (this.typeTimer !== null) {
      window.clearInterval(this.typeTimer);
      this.typeTimer = null;
    }
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
  }

  private renderFrame(): void {
    if (!this.scene) return;
    this.root.innerHTML = `
      <div class="vn-overlay" id="vn-root">
        <div class="vn-bg" style="background-image:url('${this.scene.bg}')"></div>
        <div class="vn-vignette"></div>
        <div class="vn-topbar">
          <div class="vn-chapter">
            <span class="vn-chapter-sub">${this.scene.subtitle}</span>
            <span class="vn-chapter-title">${this.scene.title}</span>
          </div>
          <div class="vn-top-actions">
            <button class="vn-pill" id="vn-auto">AUTO</button>
            <button class="vn-pill skip" id="vn-skip">SKIP ▸▸</button>
          </div>
        </div>
        <div class="vn-stage" id="vn-stage">
          <div class="vn-portrait left" id="vn-port-left"><img alt="" /></div>
          <div class="vn-portrait right" id="vn-port-right"><img alt="" /></div>
        </div>
        <div class="vn-dialog-wrap" id="vn-advance">
          <div class="vn-speaker-badge" id="vn-badge">
            <span class="vn-speaker-dot" id="vn-dot"></span>
            <span class="vn-speaker-name" id="vn-name"></span>
            <span class="vn-speaker-code" id="vn-code"></span>
          </div>
          <div class="vn-dialog-box" id="vn-box">
            <div class="vn-text" id="vn-text"></div>
            <div class="vn-footer">
              <div class="vn-progress" id="vn-progress"></div>
              <div class="vn-next-arrow" id="vn-next">▼</div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('vn-auto')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.autoMode = !this.autoMode;
      const btn = document.getElementById('vn-auto');
      if (btn) btn.classList.toggle('active', this.autoMode);
      if (this.autoMode && !this.isTyping) {
        this.scheduleAuto();
      } else if (!this.autoMode && this.autoTimer !== null) {
        window.clearTimeout(this.autoTimer);
        this.autoTimer = null;
      }
    });

    document.getElementById('vn-skip')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.finish();
    });

    document.getElementById('vn-root')?.addEventListener('click', () => {
      this.advance();
    });
  }

  private showLine(idx: number): void {
    if (!this.scene) return;
    if (idx >= this.scene.lines.length) {
      this.finish();
      return;
    }
    this.cleanupTimers();
    this.lineIdx = idx;
    const line = this.scene.lines[idx];
    const ch = CHARACTERS[line.speaker];

    // Update speaker badge
    const badge = document.getElementById('vn-badge');
    const dot = document.getElementById('vn-dot');
    const nameEl = document.getElementById('vn-name');
    const codeEl = document.getElementById('vn-code');
    const box = document.getElementById('vn-box');
    const prog = document.getElementById('vn-progress');

    if (badge) badge.style.borderColor = `${ch.accent}99`;
    if (dot) dot.style.background = ch.accent;
    if (nameEl) {
      nameEl.textContent = ch.name;
      nameEl.style.color = ch.accent;
    }
    if (codeEl) codeEl.textContent = ch.codename;
    if (box) box.style.borderColor = `${ch.accent}66`;
    if (prog) prog.textContent = `${idx + 1} / ${this.scene.lines.length}`;

    // Update dual portrait stage
    this.updatePortraits(line.speaker, line.side ?? 'left');

    // Sync voice line
    this.opts.onVoice(line.id);

    // Typewriter animation
    this.fullText = line.text;
    this.charPos = 0;
    this.isTyping = true;
    const textEl = document.getElementById('vn-text');
    const arrow = document.getElementById('vn-next');
    if (textEl) textEl.textContent = '';
    if (arrow) arrow.style.opacity = '0.2';

    this.typeTimer = window.setInterval(() => {
      this.charPos += 1;
      if (textEl) textEl.textContent = this.fullText.slice(0, this.charPos);
      if (this.charPos >= this.fullText.length) {
        this.completeTyping();
      }
    }, 30);
  }

  private updatePortraits(speaker: CharacterId, side: 'left' | 'right' | 'center'): void {
    const leftSlot = document.getElementById('vn-port-left');
    const rightSlot = document.getElementById('vn-port-right');
    if (!leftSlot || !rightSlot) return;

    const leftImg = leftSlot.querySelector('img') as HTMLImageElement;
    const rightImg = rightSlot.querySelector('img') as HTMLImageElement;
    const ch = CHARACTERS[speaker];

    if (speaker === 'narrator') {
      leftSlot.classList.remove('active', 'visible');
      rightSlot.classList.remove('active', 'visible');
      return;
    }

    if (side === 'left') {
      if (ch.portrait) {
        leftImg.src = ch.portrait;
        leftSlot.classList.add('visible', 'active');
        leftSlot.style.setProperty('--rim', ch.accent);
      }
      rightSlot.classList.remove('active');
    } else {
      if (ch.portrait) {
        rightImg.src = ch.portrait;
        rightSlot.classList.add('visible', 'active');
        rightSlot.style.setProperty('--rim', ch.accent);
      }
      leftSlot.classList.remove('active');
    }
  }

  private completeTyping(): void {
    if (this.typeTimer !== null) {
      window.clearInterval(this.typeTimer);
      this.typeTimer = null;
    }
    this.isTyping = false;
    const textEl = document.getElementById('vn-text');
    const arrow = document.getElementById('vn-next');
    if (textEl) textEl.textContent = this.fullText;
    if (arrow) arrow.style.opacity = '1';
    if (this.autoMode) {
      this.scheduleAuto();
    }
  }

  private scheduleAuto(): void {
    if (this.autoTimer !== null) window.clearTimeout(this.autoTimer);
    const delay = Math.max(1900, Math.min(4800, this.fullText.length * 105 + 900));
    this.autoTimer = window.setTimeout(() => {
      if (this.autoMode && this.scene) {
        this.showLine(this.lineIdx + 1);
      }
    }, delay);
  }

  public advance(): void {
    if (!this.scene) return;
    if (this.isTyping) {
      this.completeTyping();
      return;
    }
    this.showLine(this.lineIdx + 1);
  }

  private finish(): void {
    const done = this.scene;
    this.cleanupTimers();
    this.opts.onStopVoice();
    this.scene = null;
    if (done) {
      this.opts.onComplete(done);
    }
  }
}

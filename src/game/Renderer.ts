import type { GameEngine } from './GameEngine';
import { clamp, dist } from './geometry';
import type { Enemy, Vec2, WallSegment } from './types';

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private engine: GameEngine;
  private viewW = 1;
  private viewH = 1;
  private dpr = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private dustMotes: Array<{ x: number; y: number; r: number; spd: number; phase: number; color: string }> = [];

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.engine = engine;
    for (let i = 0; i < 42; i++) {
      this.dustMotes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.2,
        spd: 0.008 + Math.random() * 0.018,
        phase: Math.random() * Math.PI * 2,
        color: i % 5 === 0 ? '#fde047' : i % 3 === 0 ? '#f43f5e' : '#38bdf8',
      });
    }
    this.resize();
  }

  public resize(): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.viewW * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.viewH * this.dpr));
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
  }

  private computeTransform(): void {
    if (
      this.engine.screen === 'menu' ||
      this.engine.screen === 'level_select' ||
      this.engine.screen === 'guide'
    ) {
      this.scale = Math.min(this.viewW, this.viewH) < 600 ? 0.72 : 1;
      this.offsetX = this.viewW * 0.5;
      this.offsetY = this.viewH * 0.5;
      return;
    }

    const level = this.engine.level;
    if (!level) return;

    // Fit compactly on Mac desktop, gentle zoom/follow on narrow iPhone screens
    const fitScale = Math.min((this.viewW - 28) / level.width, (this.viewH - 44) / level.height);
    const minPlayScale = this.viewW < 700 ? 0.72 : 0.78;
    this.scale = clamp(Math.max(fitScale, minPlayScale), 0.55, 1.18);

    const shakeX = this.engine.cameraShake > 0 ? (Math.random() - 0.5) * this.engine.cameraShake : 0;
    const shakeY = this.engine.cameraShake > 0 ? (Math.random() - 0.5) * this.engine.cameraShake : 0;

    if (level.width * this.scale <= this.viewW - 20) {
      this.offsetX = this.viewW * 0.5 - level.width * 0.5 * this.scale + shakeX;
    } else {
      const targetOx = this.viewW * 0.5 - this.engine.camera.x * this.scale;
      const minOx = this.viewW - level.width * this.scale - 20;
      const maxOx = 20;
      this.offsetX = clamp(targetOx, minOx, maxOx) + shakeX;
    }

    if (level.height * this.scale <= this.viewH - 20) {
      this.offsetY = this.viewH * 0.5 - level.height * 0.5 * this.scale + shakeY;
    } else {
      const targetOy = this.viewH * 0.5 - this.engine.camera.y * this.scale;
      const minOy = this.viewH - level.height * this.scale - 20;
      const maxOy = 20;
      this.offsetY = clamp(targetOy, minOy, maxOy) + shakeY;
    }
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    this.computeTransform();
    return {
      x: (clientX - this.offsetX) / this.scale,
      y: (clientY - this.offsetY) / this.scale,
    };
  }

  public render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Abyssal Sonar background
    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    this.computeTransform();

    const isMenu =
      this.engine.screen === 'menu' ||
      this.engine.screen === 'level_select' ||
      this.engine.screen === 'story_archive' ||
      this.engine.screen === 'story' ||
      this.engine.screen === 'guide';

    if (isMenu) {
      // Transparent layer over full-bleed anime key visual backdrop
      ctx.clearRect(0, 0, this.viewW, this.viewH);
      this.drawAbyssMotes(ctx, 0.55);
      ctx.save();
      ctx.translate(this.offsetX, this.offsetY);
      ctx.scale(this.scale, this.scale);
      this.drawDemoScene(ctx);
      ctx.restore();
      return;
    }

    // Subtle deep-sea radial background + caustic light shafts
    const bgGrad = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.25,
      40,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.85,
    );
    bgGrad.addColorStop(0, '#071429');
    bgGrad.addColorStop(0.55, '#040a18');
    bgGrad.addColorStop(1, '#02050d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    this.drawCausticShafts(ctx);
    this.drawAbyssMotes(ctx, 0.72);

    ctx.save();
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    if (this.engine.level) {
      this.drawOscilloscopeGrid(ctx, this.engine.level.width, this.engine.level.height);
      this.drawDampeners(ctx);
      this.drawNullZones(ctx);
      this.drawExitPortal(ctx);
      this.drawSwitchConduits(ctx);
      this.drawWalls(ctx);
      this.drawSwitches(ctx);
      this.drawWaves(ctx);
      this.drawShockBursts(ctx);
      this.drawBeacons(ctx);
      this.drawBeaconAim(ctx);
      this.drawEnemies(ctx);
      this.drawPlayerTrail(ctx);
      this.drawPlayer(ctx);
      this.drawParticles(ctx);
      this.drawFloatingTexts(ctx);
    }

    ctx.restore();

    if (this.engine.level) {
      this.drawOffscreenExitArrow(ctx);
    }

    if (this.engine.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.engine.screenFlash * 0.22;
      ctx.fillStyle = this.engine.screenFlashColor;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    this.drawVignetteAndBrackets(ctx);
  }

  private drawCausticShafts(ctx: CanvasRenderingContext2D): void {
    const t = this.engine.ambientTime;
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const sway = Math.sin(t * 0.22 + i * 1.7) * 60;
      const x = this.viewW * (0.15 + i * 0.24) + sway;
      const grad = ctx.createLinearGradient(x, 0, x + 120, this.viewH * 0.85);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.055)');
      grad.addColorStop(0.6, 'rgba(56, 189, 248, 0.015)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x - 45, 0);
      ctx.lineTo(x + 45, 0);
      ctx.lineTo(x + 190, this.viewH);
      ctx.lineTo(x + 40, this.viewH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawAbyssMotes(ctx: CanvasRenderingContext2D, alphaMult: number): void {
    const t = this.engine.ambientTime;
    ctx.save();
    for (let i = 0; i < this.dustMotes.length; i++) {
      const m = this.dustMotes[i];
      const y = ((m.y - t * m.spd) % 1 + 1) % 1;
      const x = (m.x + Math.sin(t * 0.4 + m.phase) * 0.015 + 1) % 1;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.1 + m.phase));
      ctx.globalAlpha = tw * 0.36 * alphaMult;
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.arc(x * this.viewW, y * this.viewH, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPlayerTrail(ctx: CanvasRenderingContext2D): void {
    const trail = this.engine.playerTrail;
    if (trail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      const alpha = clamp(b.life / b.maxLife, 0, 1);
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.42})`;
      ctx.lineWidth = 2 + alpha * 5;
      ctx.beginPath();
      ctx.moveTo(a.pos.x, a.pos.y);
      ctx.lineTo(b.pos.x, b.pos.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.floatingTexts.length; i++) {
      const ft = this.engine.floatingTexts[i];
      const alpha = clamp(ft.life / (ft.maxLife * 0.55), 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ft.pos.x, ft.pos.y);
      ctx.scale(ft.scale, ft.scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = ft.color;
      ctx.shadowBlur = 12;
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      if (ft.subtext) {
        ctx.shadowBlur = 0;
        ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
        ctx.fillText(ft.subtext, 0, 12);
      }
      ctx.restore();
    }
  }

  private drawDemoScene(ctx: CanvasRenderingContext2D): void {
    // Subtle polar sonar rings
    const t = this.engine.ambientTime;
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    for (let r = 80; r <= 480; r += 80) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-480, 0);
    ctx.lineTo(480, 0);
    ctx.moveTo(0, -480);
    ctx.lineTo(0, 480);
    ctx.stroke();

    // Rotating subtle radar sweep line
    const ang = t * 0.35;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ang) * 460, Math.sin(ang) * 460);
    ctx.stroke();
    ctx.restore();

    this.drawNullZones(ctx);
    this.drawWaves(ctx);
    this.drawShockBursts(ctx);
    this.drawParticles(ctx);
  }

  private drawOscilloscopeGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.035)';
    ctx.lineWidth = 1;
    const step = 48;
    ctx.beginPath();
    for (let x = 24; x <= w - 24; x += step) {
      ctx.moveTo(x, 24);
      ctx.lineTo(x, h - 24);
    }
    for (let y = 24; y <= h - 24; y += step) {
      ctx.moveTo(24, y);
      ctx.lineTo(w - 24, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawDampeners(ctx: CanvasRenderingContext2D): void {
    for (const d of this.engine.dampeners) {
      const alpha = 0.22 + d.illumination * 0.32;
      ctx.save();
      ctx.fillStyle = `rgba(13, 148, 136, ${0.08 + d.illumination * 0.06})`;
      ctx.fillRect(d.x, d.y, d.w, d.h);

      // Cross-hatched acoustic foam texture
      ctx.strokeStyle = `rgba(45, 212, 191, ${alpha * 0.36})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const step = 14;
      for (let i = -d.h; i < d.w + d.h; i += step) {
        const x1 = clamp(d.x + i, d.x, d.x + d.w);
        const y1 = d.y + Math.max(0, -i);
        const x2 = clamp(d.x + i + d.h, d.x, d.x + d.w);
        const y2 = d.y + Math.min(d.h, d.w - i);
        if (x2 > x1 && y2 > y1) {
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
      }
      ctx.stroke();

      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = `rgba(45, 212, 191, ${alpha})`;
      ctx.strokeRect(d.x, d.y, d.w, d.h);
      ctx.restore();
    }
  }

  private drawSwitchConduits(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.engine.switches) {
      const linked = this.engine.walls.filter((w) => w.kind === 'gate' && w.gateId === sw.gateId);
      for (const g of linked) {
        const gx = (g.x1 + g.x2) * 0.5;
        const gy = (g.y1 + g.y2) * 0.5;
        ctx.save();
        ctx.setLineDash([5, 8]);
        ctx.strokeStyle = sw.activated
          ? 'rgba(253, 224, 71, 0.35)'
          : `rgba(251, 191, 36, ${0.14 + sw.illumination * 0.22})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sw.pos.x, sw.pos.y);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawWalls(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.walls.length; i++) {
      const w = this.engine.walls[i];
      if (w.broken) continue;
      if (w.kind === 'gate' && w.open) {
        this.drawOpenGateFrame(ctx, w);
        continue;
      }

      const glow = clamp(w.illumination + (w.hitFlash ?? 0) * 0.5, 0, 1);
      ctx.save();
      ctx.lineCap = 'round';

      if (w.kind === 'solid') {
        // Beveled obsidian wall body with glowing neon cyan trim & endpoint anchors
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();

        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = glow > 0.25 ? glow * 14 : 0;
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.12 + glow * 0.82})`;
        ctx.lineWidth = 2.6 + glow * 1.1;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();

        if (glow > 0.25) {
          ctx.fillStyle = `rgba(224, 242, 254, ${glow * 0.7})`;
          ctx.beginPath();
          ctx.arc(w.x1, w.y1, 2.4, 0, Math.PI * 2);
          ctx.arc(w.x2, w.y2, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (w.kind === 'reflector') {
        // Silvery double mirror wall with ticks
        ctx.shadowColor = '#e0f2fe';
        ctx.shadowBlur = 6 + glow * 12;
        ctx.strokeStyle = `rgba(224, 242, 254, ${0.38 + glow * 0.62})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(56, 189, 248, ${0.4 + glow * 0.55})`;
        ctx.lineWidth = 1.5;
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * 6;
        const ny = (dx / len) * 6;
        const steps = Math.max(2, Math.floor(len / 22));
        ctx.beginPath();
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const px = w.x1 + dx * t;
          const py = w.y1 + dy * t;
          ctx.moveTo(px - nx, py - ny);
          ctx.lineTo(px + nx, py + ny);
        }
        ctx.stroke();
      } else if (w.kind === 'crystal') {
        // Jagged glowing cyan-white crystal barrier
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 8 + glow * 12;
        ctx.strokeStyle = `rgba(254, 249, 195, ${0.45 + glow * 0.55})`;
        ctx.lineWidth = 3.2;
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * 7;
        const ny = (dx / len) * 7;
        const segs = Math.max(4, Math.floor(len / 20));
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        for (let s = 1; s < segs; s++) {
          const t = s / segs;
          const side = s % 2 === 0 ? 1 : -1;
          ctx.lineTo(w.x1 + dx * t + nx * side, w.y1 + dy * t + ny * side);
        }
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();
      } else if (w.kind === 'gate') {
        // Locked amber energy gate
        const pulse = 0.65 + 0.35 * Math.sin(this.engine.ambientTime * 6);
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 10 + pulse * 8;
        ctx.setLineDash([10, 6]);
        ctx.strokeStyle = `rgba(251, 191, 36, ${0.55 + glow * 0.4})`;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawOpenGateFrame(ctx: CanvasRenderingContext2D, w: WallSegment): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.25)';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 12]);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSwitches(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.engine.switches) {
      const pulse = 0.8 + 0.2 * Math.sin(sw.pulsePhase);
      ctx.save();
      ctx.translate(sw.pos.x, sw.pos.y);
      ctx.rotate(Math.PI / 4);
      const sz = sw.radius * 0.72 * (sw.activated ? 1 : pulse);
      ctx.shadowColor = sw.activated ? '#4ade80' : '#fde047';
      ctx.shadowBlur = sw.activated ? 12 : 10 + sw.illumination * 10;
      ctx.strokeStyle = sw.activated ? '#86efac' : '#fde047';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);

      ctx.fillStyle = sw.activated ? 'rgba(74, 222, 128, 0.4)' : 'rgba(253, 224, 71, 0.16)';
      ctx.fillRect(-sz * 0.65, -sz * 0.65, sz * 1.3, sz * 1.3);
      ctx.restore();
    }
  }

  private drawExitPortal(ctx: CanvasRenderingContext2D): void {
    const level = this.engine.level;
    if (!level) return;
    const t = this.engine.ambientTime;
    const { x, y } = level.exit;
    const r = level.exitRadius;

    ctx.save();
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r * 1.8);
    grad.addColorStop(0, 'rgba(254, 249, 195, 0.45)');
    grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.22)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Outer rotating dashed ring
    ctx.translate(x, y);
    ctx.rotate(t * 0.7);
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Inner counter-rotating ring
    ctx.rotate(-t * 1.6);
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawWaves(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.waves.length; i++) {
      const w = this.engine.waves[i];
      const alpha = clamp(Math.pow(1 - w.radius / w.maxRadius, 0.78) * (w.isFootstep ? 0.36 : 0.9), 0, 1);
      if (alpha < 0.02) continue;

      let color = '#38bdf8';
      let lineW = w.isFootstep ? 1.4 : 2.6;
      if (w.source === 'resonator') {
        color = '#f59e0b';
        lineW = 2.4;
      } else if (w.phase === -1) {
        color = '#f43f5e';
      } else if (w.source === 'shield') {
        color = '#fde047';
        lineW = 3.5;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      // Soft trailing volumetric wake band for non-footstep waves
      if (!w.isFootstep && w.radius > 16) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * 0.16;
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(w.origin.x, w.origin.y, Math.max(2, w.radius - 6), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = alpha;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      if (!w.isFootstep) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 14;
      }
      if (w.phase === -1 && !w.isFootstep) {
        ctx.setLineDash([12, 6]);
      } else if (w.source === 'reflection') {
        ctx.setLineDash([6, 4]);
      }
      ctx.beginPath();
      ctx.arc(w.origin.x, w.origin.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawNullZones(ctx: CanvasRenderingContext2D): void {
    const t = this.engine.ambientTime;
    for (let i = 0; i < this.engine.nullZones.length; i++) {
      const nz = this.engine.nullZones[i];
      const fade = clamp(nz.ttl / 0.65, 0, 1);

      ctx.save();
      const grad = ctx.createRadialGradient(nz.pos.x, nz.pos.y, 4, nz.pos.x, nz.pos.y, nz.radius);
      grad.addColorStop(0, `rgba(124, 58, 237, ${0.28 * fade})`);
      grad.addColorStop(0.7, `rgba(76, 29, 149, ${0.14 * fade})`);
      grad.addColorStop(1, 'rgba(76, 29, 149, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(nz.pos.x, nz.pos.y, nz.radius, 0, Math.PI * 2);
      ctx.fill();

      // Rotating dashed cancellation rings
      ctx.translate(nz.pos.x, nz.pos.y);
      ctx.rotate(t * 0.45 + nz.seed);
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = `rgba(196, 181, 253, ${0.65 * fade})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, nz.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(-t * 0.9);
      ctx.strokeStyle = `rgba(167, 139, 250, ${0.35 * fade})`;
      ctx.beginPath();
      ctx.arc(0, 0, nz.radius * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      // Quiet glyph center
      ctx.rotate(t * 0.45 - nz.seed);
      ctx.fillStyle = `rgba(221, 214, 254, ${0.7 * fade})`;
      ctx.font = '600 13px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('∅', 0, 0);
      ctx.restore();
    }
  }

  private drawShockBursts(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.shockBursts.length; i++) {
      const sb = this.engine.shockBursts[i];
      const prog = 1 - sb.ttl / sb.maxTtl;
      const alpha = clamp(1 - prog, 0, 1);
      const r = sb.radius * (0.18 + 0.92 * Math.pow(prog, 0.55));

      ctx.save();
      const grad = ctx.createRadialGradient(sb.pos.x, sb.pos.y, 2, sb.pos.x, sb.pos.y, r);
      grad.addColorStop(0, `rgba(255, 251, 235, ${alpha * 0.8})`);
      grad.addColorStop(0.55, `rgba(253, 224, 71, ${alpha * 0.42})`);
      grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sb.pos.x, sb.pos.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = `rgba(255, 251, 235, ${alpha})`;
      ctx.lineWidth = 3.5 * alpha + 1;
      ctx.beginPath();
      ctx.arc(sb.pos.x, sb.pos.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBeacons(ctx: CanvasRenderingContext2D): void {
    for (const b of this.engine.beacons) {
      if (b.detonated) continue;
      const color = b.phase === 1 ? '#38bdf8' : '#f43f5e';
      const fusePct = clamp(b.fuseTimer / b.maxFuse, 0, 1);

      ctx.save();
      ctx.translate(b.pos.x, b.pos.y);

      // Fuse countdown arc
      if (b.landed) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 16, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * fusePct);
        ctx.stroke();
      }

      // Beacon diamond core
      ctx.rotate(Math.PI / 4 + (b.landed ? 0 : this.engine.ambientTime * 6));
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = color;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
    }
  }

  private drawBeaconAim(ctx: CanvasRenderingContext2D): void {
    if (!this.engine.isAimingBeacon) return;
    const target = this.engine.aimWorldTarget;
    const color = this.engine.beaconPhase === 1 ? '#38bdf8' : '#f43f5e';
    const predictedR = 295 * this.engine.modifiers.waveRangeMult;

    ctx.save();
    // Dashed trajectory line
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(this.engine.playerPos.x, this.engine.playerPos.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();

    // Predicted wave radius preview
    ctx.globalAlpha = 0.2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(target.x, target.y, predictedR, 0, Math.PI * 2);
    ctx.stroke();

    // Landing target reticle
    ctx.globalAlpha = 0.92;
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, 13, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.engine.beaconPhase === 1 ? '+' : '−', target.x, target.y + 0.5);
    ctx.restore();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.enemies.length; i++) {
      const e = this.engine.enemies[i];
      const glow = clamp(e.illumination + e.hitFlash, 0, 1);
      if (glow < 0.05 && e.state !== 'stunned') continue;
      this.drawEnemy(ctx, e, Math.max(glow, e.state === 'stunned' ? 0.8 : 0));
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: Enemy, glow: number): void {
    ctx.save();
    ctx.translate(e.pos.x, e.pos.y);

    const isStunned = e.stunTimer > 0;
    const isDeaf = e.deafTimer > 0;
    let color = '#ef4444';
    if (e.kind === 'resonator') color = '#f59e0b';
    else if (e.kind === 'lurker') color = e.awake ? '#fb7185' : '#94a3b8';
    if (isStunned) color = '#fde047';
    else if (isDeaf) color = '#a78bfa';

    ctx.globalAlpha = clamp(glow, 0.08, 1);
    ctx.shadowColor = color;
    ctx.shadowBlur = 10 + glow * 8;

    ctx.save();
    ctx.rotate(e.facing);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;

    if (e.kind === 'stalker') {
      // Sharp predatory diamond + listening ear arcs
      ctx.beginPath();
      ctx.moveTo(e.radius + 3, 0);
      ctx.lineTo(-e.radius * 0.65, -e.radius * 0.85);
      ctx.lineTo(-e.radius * 0.3, 0);
      ctx.lineTo(-e.radius * 0.65, e.radius * 0.85);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = `${color}33`;
      ctx.fill();

      // Ear arcs
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 6, -0.75, 0.75);
      ctx.stroke();
    } else if (e.kind === 'resonator') {
      // Octagonal pulsing core
      ctx.beginPath();
      for (let s = 0; s < 8; s++) {
        const a = (Math.PI * 2 * s) / 8;
        const px = Math.cos(a) * e.radius;
        const py = Math.sin(a) * e.radius;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = `${color}28`;
      ctx.fill();

      // Charge ring inside
      const pct = clamp(1 - e.pulseTimer / e.pulseInterval, 0, 1);
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.52 * (0.4 + pct * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = glow * (0.25 + pct * 0.65);
      ctx.fill();
    } else {
      // Lurker coiled angular glyph
      ctx.beginPath();
      const spikes = 6;
      for (let s = 0; s < spikes * 2; s++) {
        const a = (Math.PI * s) / spikes;
        const rr = s % 2 === 0 ? e.radius : e.radius * 0.48;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = `${color}25`;
      ctx.fill();
    }
    ctx.restore();

    // State indicator badge above enemy
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    if (isStunned) {
      ctx.fillText('⚡', 0, -e.radius - 10);
    } else if (isDeaf) {
      ctx.fillText('∅', 0, -e.radius - 10);
    } else if (e.state === 'chase') {
      ctx.fillText('!', 0, -e.radius - 10);
    } else if (e.state === 'alert') {
      ctx.fillText('?', 0, -e.radius - 10);
    }

    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.engine.playerPos;
    const r = this.engine.playerRadius;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle Echo Cloak ring
    if (this.engine.echoCloakTimer > 0) {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Harmonic Shield hex aura
    if (this.engine.shieldReady) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 + this.engine.ambientTime * 0.5;
        const px = Math.cos(a) * (r + 11);
        const py = Math.sin(a) * (r + 11);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Soft personal proximity halo
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 68);
    halo.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.fill();

    // Directional submarine/sonar chevron core
    ctx.rotate(this.engine.playerFacing);
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = this.engine.playerInNullZone ? '#c4b5fd' : '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Forward indicator triangle
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(r - 1, 0);
    ctx.lineTo(-3, -5);
    ctx.lineTo(-3, 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.particles.length; i++) {
      const p = this.engine.particles[i];
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2 * alpha;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.translate(p.pos.x, p.pos.y);
        ctx.rotate(p.life * 8);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.25, p.size, p.size * 0.5);
      } else {
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size * alpha + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawOffscreenExitArrow(ctx: CanvasRenderingContext2D): void {
    const level = this.engine.level;
    if (!level) return;

    const ex = this.offsetX + level.exit.x * this.scale;
    const ey = this.offsetY + level.exit.y * this.scale;
    const margin = 40;
    if (ex >= margin && ex <= this.viewW - margin && ey >= margin && ey <= this.viewH - margin) {
      return;
    }

    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.5;
    const ang = Math.atan2(ey - cy, ex - cx);
    const arrowX = clamp(ex, margin, this.viewW - margin);
    const arrowY = clamp(ey, margin + 28, this.viewH - margin - 20);
    const d = Math.round(dist(this.engine.playerPos, level.exit) / 10);

    ctx.save();
    ctx.translate(arrowX, arrowY);
    ctx.rotate(ang);
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${d}m`, arrowX, arrowY + 20);
    ctx.restore();
  }

  private drawVignetteAndBrackets(ctx: CanvasRenderingContext2D): void {
    // Deep edge vignette
    const vg = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.min(this.viewW, this.viewH) * 0.3,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.78,
    );
    vg.addColorStop(0, 'rgba(3, 7, 18, 0)');
    vg.addColorStop(1, 'rgba(1, 4, 10, 0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle slow-motion border tint while aiming beacon
    if (this.engine.isAimingBeacon) {
      ctx.save();
      ctx.strokeStyle =
        this.engine.beaconPhase === 1 ? 'rgba(56, 189, 248, 0.45)' : 'rgba(244, 63, 94, 0.45)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, this.viewW - 4, this.viewH - 4);
      ctx.restore();
    }
  }
}

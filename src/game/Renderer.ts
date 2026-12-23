import type { GameEngine } from './GameEngine';
import { clamp, dist } from './geometry';
import { SpineManager } from './SpineManager';
import {
  BIOME_PALETTES,
  buildLevelScene,
  drawEnemySprite,
  drawTalulahSprite,
  type LevelSceneCache,
} from './Sprites';
import type { BiomeId, Vec2, WallSegment } from './types';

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

  private cachedFloorId: string | null = null;
  private levelScene: LevelSceneCache | null = null;
  private spine = new SpineManager();
  private lastRenderDt = 0;

  private weatherMotes: Array<{
    x: number;
    y: number;
    r: number;
    spdX: number;
    spdY: number;
    phase: number;
    color: string;
  }> = [];

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.engine = engine;
    for (let i = 0; i < 64; i++) {
      this.weatherMotes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.4,
        spdX: -0.025 - Math.random() * 0.035,
        spdY: 0.03 + Math.random() * 0.06,
        phase: Math.random() * Math.PI * 2,
        color: i % 4 === 0 ? '#fde047' : i % 3 === 0 ? '#e11d48' : '#f59e0b',
      });
    }
    this.resize();
    this.spine.startLoading();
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

  private ensureFloorCache(): void {
    const level = this.engine.level;
    if (!level) return;
    if (this.cachedFloorId !== level.id || !this.levelScene) {
      this.cachedFloorId = level.id;
      this.levelScene = buildLevelScene(level);
      this.spine.resetLevelActors();
      this.spine.preloadEnemies(level.enemies.map((e) => e.kind));
    }
  }

  private computeTransform(): void {
    const isMenu =
      this.engine.screen === 'menu' ||
      this.engine.screen === 'level_select' ||
      this.engine.screen === 'story_archive' ||
      this.engine.screen === 'story' ||
      this.engine.screen === 'guide' ||
      this.engine.screen === 'talents';

    if (isMenu) {
      this.scale = Math.min(this.viewW, this.viewH) < 600 ? 0.72 : 1;
      this.offsetX = this.viewW * 0.5;
      this.offsetY = this.viewH * 0.5;
      return;
    }

    const level = this.engine.level;
    if (!level) return;

    const fitScale = Math.min((this.viewW - 24) / level.width, (this.viewH - 40) / level.height);
    const minPlayScale = this.viewW < 700 ? 0.74 : 0.8;
    this.scale = clamp(Math.max(fitScale, minPlayScale), 0.55, 1.18);

    const shakeX = this.engine.cameraShake > 0 ? (Math.random() - 0.5) * this.engine.cameraShake : 0;
    const shakeY = this.engine.cameraShake > 0 ? (Math.random() - 0.5) * this.engine.cameraShake : 0;

    if (level.width * this.scale <= this.viewW - 18) {
      this.offsetX = this.viewW * 0.5 - level.width * 0.5 * this.scale + shakeX;
    } else {
      const targetOx = this.viewW * 0.5 - this.engine.camera.x * this.scale;
      const minOx = this.viewW - level.width * this.scale - 18;
      this.offsetX = clamp(targetOx, minOx, 18) + shakeX;
    }

    if (level.height * this.scale <= this.viewH - 18) {
      this.offsetY = this.viewH * 0.5 - level.height * 0.5 * this.scale + shakeY;
    } else {
      const targetOy = this.viewH * 0.5 - this.engine.camera.y * this.scale;
      const minOy = this.viewH - level.height * this.scale - 18;
      this.offsetY = clamp(targetOy, minOy, 18) + shakeY;
    }
  }

  public screenToWorld(clientX: number, clientY: number): Vec2 {
    this.computeTransform();
    return {
      x: (clientX - this.offsetX) / this.scale,
      y: (clientY - this.offsetY) / this.scale,
    };
  }

  public render(dt = 0): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const timeScale =
      this.engine.screen === 'playing'
        ? this.engine.isAimingBeacon
          ? this.engine.modifiers.slowMoScale
          : 1
        : 0;
    this.lastRenderDt = Math.min(dt, 0.05) * timeScale;

    const isMenu =
      this.engine.screen === 'menu' ||
      this.engine.screen === 'level_select' ||
      this.engine.screen === 'story_archive' ||
      this.engine.screen === 'story' ||
      this.engine.screen === 'guide' ||
      this.engine.screen === 'talents';

    this.computeTransform();

    if (isMenu) {
      ctx.clearRect(0, 0, this.viewW, this.viewH);
      this.drawWeather(ctx, 'chernobog', 0.65);
      ctx.save();
      ctx.translate(this.offsetX, this.offsetY);
      ctx.scale(this.scale, this.scale);
      this.drawDemoScene(ctx);
      ctx.restore();
      return;
    }

    const level = this.engine.level;
    if (!level) return;

    this.ensureFloorCache();

    // Rich biome background surround
    ctx.fillStyle =
      level.biome === 'tundra'
        ? '#0b1220'
        : level.biome === 'chernobog'
          ? '#100c11'
          : level.biome === 'sarkaz'
            ? '#160b0d'
            : level.biome === 'glacier'
              ? '#071824'
              : '#0b0812';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);

    // Drain queued enemy attack/skill animations into SpineManager
    while (this.engine.pendingEnemyAnims.length > 0) {
      const item = this.engine.pendingEnemyAnims.shift()!;
      this.spine.triggerEnemyAnim(item.id, item.kind, item.phase);
    }

    // 1. Pre-rendered Hades × Arknights 2.5D chamber + chasm canvas
    if (this.levelScene) {
      ctx.drawImage(this.levelScene.floorCanvas, -this.levelScene.margin, -this.levelScene.margin);
    }

    // 2. Floor decals: dampeners, null zones, enemy vision cones, hazards, objective portal, conduits
    this.drawDampeners(ctx);
    this.drawEnemyVisionCones(ctx);
    this.drawNullZones(ctx);
    this.drawHazardZones(ctx);
    this.drawExitPortal(ctx);
    this.drawSwitchConduits(ctx);

    // 3. Expanding Arts / Sonar Waves
    this.drawWaves(ctx);
    this.drawShockBursts(ctx);

    // 4. Chunky 2.5D Extruded Walls, Props, Originium Crystal Clusters, Prisms, Pylons & Gates
    this.drawMapProps(ctx);
    this.drawWalls25D(ctx);
    this.drawSwitches(ctx);
    this.drawPylons(ctx);
    this.drawBeacons(ctx);
    this.drawBeaconAim(ctx);

    // 5. Depth-sorted animated SD chibi characters (Talulah + Enemies + Bosses)
    this.drawPlayerTrail(ctx);
    this.drawCharactersDepthSorted(ctx);

    // 6. Sword slashes, Sniper laser, Projectiles, Particles & floating combat callouts
    this.drawSniperLasers(ctx);
    this.drawSwordSlashes(ctx);
    this.drawEnemyProjectiles(ctx);
    this.drawParticles(ctx);
    this.drawDynamicLighting(ctx);
    this.drawFloatingTexts(ctx);

    ctx.restore();

    // 7. Diagonal volumetric god-rays & live biome weather
    this.drawVolumetricShafts(ctx, level.biome);
    this.drawWeather(ctx, level.biome, 0.78);

    // 8. Offscreen Objective arrow
    this.drawOffscreenExitArrow(ctx);

    // 9. Chromatic ignition flash
    if (this.engine.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.engine.screenFlash * 0.24;
      ctx.fillStyle = this.engine.screenFlashColor;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    // 10. Moody twilight atmospheric vignette (terrain stays readable, never flat black!)
    this.drawAtmosphericVignette(ctx);
  }

  private drawDemoScene(ctx: CanvasRenderingContext2D): void {
    this.drawNullZones(ctx);
    this.drawWaves(ctx);
    this.drawShockBursts(ctx);
    this.drawParticles(ctx);
  }

  private drawWeather(ctx: CanvasRenderingContext2D, biome: BiomeId, alphaMult: number): void {
    const t = this.engine.ambientTime;
    ctx.save();
    for (let i = 0; i < this.weatherMotes.length; i++) {
      const m = this.weatherMotes[i];
      if (biome === 'tundra' || biome === 'glacier') {
        const x = ((m.x + t * m.spdX) % 1 + 1) % 1;
        const y = ((m.y + t * m.spdY) % 1 + 1) % 1;
        ctx.globalAlpha = (biome === 'glacier' ? 0.56 : 0.42) * alphaMult;
        ctx.fillStyle = biome === 'glacier' && i % 3 === 0 ? '#67e8f9' : '#e0f2fe';
        ctx.beginPath();
        ctx.arc(x * this.viewW, y * this.viewH, m.r * (biome === 'glacier' ? 1.05 : 0.9), 0, Math.PI * 2);
        ctx.fill();
      } else if (biome === 'sarkaz') {
        const x = ((m.x + Math.sin(t * 0.6 + m.phase) * 0.025 + t * 0.008) % 1 + 1) % 1;
        const y = ((m.y - t * (m.spdY * 0.95)) % 1 + 1) % 1;
        ctx.globalAlpha = 0.55 * alphaMult;
        ctx.fillStyle = i % 3 === 0 ? '#c084fc' : i % 2 === 0 ? '#f97316' : '#fde047';
        ctx.beginPath();
        ctx.arc(x * this.viewW, y * this.viewH, m.r * 1.05, 0, Math.PI * 2);
        ctx.fill();
      } else if (biome === 'chernobog') {
        const x = ((m.x + Math.sin(t * 0.5 + m.phase) * 0.02 + t * 0.012) % 1 + 1) % 1;
        const y = ((m.y - t * (m.spdY * 0.85)) % 1 + 1) % 1;
        const tw = 0.45 + 0.55 * Math.sin(t * 2.5 + m.phase);
        ctx.globalAlpha = tw * 0.55 * alphaMult;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(x * this.viewW, y * this.viewH, m.r * 0.95, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const x = ((m.x + Math.sin(t * 0.35 + m.phase) * 0.015) % 1 + 1) % 1;
        const y = ((m.y - t * (m.spdY * 0.65)) % 1 + 1) % 1;
        ctx.globalAlpha = 0.48 * alphaMult;
        ctx.fillStyle = i % 3 === 0 ? '#e11d48' : '#fde047';
        ctx.fillRect(x * this.viewW, y * this.viewH, m.r * 1.1, m.r * 1.1);
      }
    }
    ctx.restore();
  }

  private drawCharactersDepthSorted(ctx: CanvasRenderingContext2D): void {
    const drawList: Array<{ y: number; draw: () => void }> = [];
    const dt = this.lastRenderDt;
    const t = this.engine.ambientTime;

    for (let i = 0; i < this.engine.enemies.length; i++) {
      const e = this.engine.enemies[i];
      if (e.hp <= 0) continue;
      const dPlayer = dist(e.pos, this.engine.playerPos);
      const nearLight = dPlayer < 195 ? clamp(1 - dPlayer / 195, 0, 0.85) : 0;
      const vis = e.isBoss ? 1 : clamp(Math.max(0.32, e.illumination + e.hitFlash, nearLight), 0.25, 1);
      drawList.push({
        y: e.pos.y,
        draw: () => {
          // Ground shadow + role telegraph rings beneath Spine SD sprite
          ctx.save();
          ctx.translate(e.pos.x, e.pos.y);
          ctx.globalAlpha = vis;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
          ctx.beginPath();
          ctx.ellipse(0, 4, e.radius + (e.isBoss ? 14 : 4), e.isBoss ? 14 : 8, 0, 0, Math.PI * 2);
          ctx.fill();
          if (e.isBoss) {
            const aura = ctx.createRadialGradient(0, -16, 8, 0, -16, e.radius * 2.4);
            aura.addColorStop(
              0,
              e.phase === 2 ? 'rgba(225, 29, 72, 0.34)' : 'rgba(245, 158, 11, 0.26)',
            );
            aura.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = aura;
            ctx.beginPath();
            ctx.arc(0, -16, e.radius * 2.4, 0, Math.PI * 2);
            ctx.fill();
          } else if (e.kind === 'drone') {
            // Sweeping golden radar cone
            const ang = e.searchAngle ?? 0;
            const r = e.searchRange ?? 165;
            ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, r, ang - 0.38, ang + 0.38);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (e.kind === 'resonator') {
            const chargePct = clamp(1 - e.pulseTimer / e.pulseInterval, 0, 1);
            ctx.save();
            ctx.rotate(t * 0.9);
            ctx.strokeStyle = e.stunTimer > 0 ? '#fde047' : `rgba(245, 158, 11, ${0.34 + chargePct * 0.6})`;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.arc(0, 2, 26 + chargePct * 10, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else if (e.kind === 'lurker') {
            const mist = ctx.createRadialGradient(0, 2, 4, 0, 2, e.awake ? 48 : 32);
            mist.addColorStop(0, e.awake ? 'rgba(225, 29, 72, 0.36)' : 'rgba(15, 10, 20, 0.58)');
            mist.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = mist;
            ctx.beginPath();
            ctx.arc(0, 2, e.awake ? 48 : 32, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          const drewSpine = this.spine.updateAndDrawEnemy(ctx, e, dt, vis);
          if (!drewSpine) {
            drawEnemySprite(ctx, e, t, vis);
            return;
          }

          // Tactical status icon + melee windup flash + awareness ring
          if (e.state === 'windup') {
            ctx.save();
            ctx.strokeStyle = '#fb7185';
            ctx.fillStyle = 'rgba(225, 29, 72, 0.25)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(e.pos.x, e.pos.y, e.radius + 18, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }

          if (e.awareness > 0.08 && !e.isBoss && e.stunTimer <= 0 && e.deafTimer <= 0) {
            ctx.save();
            const badgeY = e.pos.y - 82;
            ctx.strokeStyle = e.awareness >= 1 ? '#ef4444' : '#f59e0b';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(e.pos.x, badgeY - 5, 11, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, e.awareness));
            ctx.stroke();
            ctx.restore();
          }

          if (e.stunTimer > 0 || e.deafTimer > 0 || e.state === 'chase' || e.state === 'investigate' || e.state === 'search' || e.state === 'windup' || e.state === 'alert') {
            ctx.save();
            ctx.font = '800 16px ui-monospace, SFMono-Regular, monospace';
            ctx.textAlign = 'center';
            const badgeY = e.isBoss ? e.pos.y - 122 : e.pos.y - 82;
            if (e.stunTimer > 0) {
              ctx.fillStyle = '#fde047';
              ctx.fillText('⚡', e.pos.x, badgeY);
            } else if (e.deafTimer > 0) {
              ctx.fillStyle = '#c4b5fd';
              ctx.fillText('∅', e.pos.x, badgeY);
            } else if (e.state === 'chase' || e.state === 'windup') {
              ctx.fillStyle = '#ef4444';
              ctx.fillText('!', e.pos.x, badgeY);
            } else if (e.state === 'investigate' || e.state === 'search' || e.state === 'alert') {
              ctx.fillStyle = '#f59e0b';
              ctx.fillText('?', e.pos.x, badgeY);
            }
            ctx.restore();
          }
        },
      });
    }

    const isMoving = this.engine.actualMoveSpeed > 14;
    const dirX = this.engine.playerFacingX;
    drawList.push({
      y: this.engine.playerPos.y,
      draw: () => {
        // Warm flickering firelight halo + shield/cloak floor rings
        ctx.save();
        ctx.translate(this.engine.playerPos.x, this.engine.playerPos.y);
        const flicker = 0.88 + 0.12 * Math.sin(t * 17.3);
        const fireColor = this.engine.playerInNullZone
          ? 'rgba(167, 139, 250, 0.28)'
          : this.engine.castAnimPhase === -1 && this.engine.castAnimTimer > 0
            ? 'rgba(225, 29, 72, 0.36)'
            : 'rgba(245, 158, 11, 0.30)';
        const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 148 * flicker);
        halo.addColorStop(0, fireColor);
        halo.addColorStop(0.45, this.engine.playerInNullZone ? 'rgba(109,40,217,0.08)' : 'rgba(245,158,11,0.08)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 148 * flicker, 0, Math.PI * 2);
        ctx.fill();

        // Ground contact shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.50)';
        ctx.beginPath();
        ctx.ellipse(0, 4, 16, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        if (this.engine.echoCloakTimer > 0) {
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.82)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, -14, 28, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (this.engine.shieldReady) {
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI * 2 * i) / 6 + t * 0.9;
            const px = Math.cos(a) * 30;
            const py = Math.sin(a) * 30 - 16;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();

        const drewSpine = this.spine.updateAndDrawTalulah(
          ctx,
          this.engine.playerPos,
          dirX,
          dt,
          isMoving,
          this.engine.dashTimer > 0,
          this.engine.castAnimTimer,
          this.engine.castAnimPhase,
          this.engine.dashTimer > 0 ? 0.88 : 1,
        );
        if (!drewSpine) {
          drawTalulahSprite(
            ctx,
            this.engine.playerPos,
            dirX >= 0 ? 0 : Math.PI,
            t,
            this.engine.actualMoveSpeed,
            this.engine.dashTimer > 0,
            this.engine.castAnimTimer,
            this.engine.castAnimPhase,
            this.engine.playerInNullZone,
            this.engine.shieldReady,
            this.engine.echoCloakTimer > 0,
          );
          return;
        }

        // Fiery sword slash arc VFX overlaid during active cast
        if (this.engine.castAnimTimer > 0) {
          const sa = this.engine.castAnimTimer / 0.28;
          const arcColor = this.engine.castAnimPhase === -1 ? '#f43f5e' : '#fde047';
          ctx.save();
          ctx.translate(this.engine.playerPos.x, this.engine.playerPos.y - 24);
          ctx.scale(dirX, 1);
          ctx.strokeStyle = arcColor;
          ctx.globalAlpha = sa * 0.9;
          ctx.shadowColor = arcColor;
          ctx.shadowBlur = 16;
          ctx.lineWidth = 5 * sa + 1.5;
          ctx.beginPath();
          ctx.arc(4, 0, 32, -1.25, 1.3);
          ctx.stroke();
          ctx.restore();
        }
      },
    });

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();
  }

  private drawDampeners(ctx: CanvasRenderingContext2D): void {
    for (const d of this.engine.dampeners) {
      const alpha = 0.3 + d.illumination * 0.28;
      ctx.save();
      ctx.fillStyle = `rgba(13, 148, 136, ${0.14 + d.illumination * 0.08})`;
      ctx.fillRect(d.x, d.y, d.w, d.h);

      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.42})`;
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

      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha})`;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(d.x, d.y, d.w, d.h);

      ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
      ctx.font = '700 9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SUPPRESSOR', d.x + d.w * 0.5, d.y + 13);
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
        ctx.setLineDash([6, 7]);
        ctx.lineDashOffset = -this.engine.ambientTime * (sw.activated ? 26 : 10);
        ctx.strokeStyle = sw.activated ? 'rgba(74, 222, 128, 0.65)' : 'rgba(245, 158, 11, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sw.pos.x, sw.pos.y);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawEnemyVisionCones(ctx: CanvasRenderingContext2D): void {
    for (const e of this.engine.enemies) {
      if (e.hp <= 0 || e.isBoss || e.kind === 'resonator' || e.kind === 'drone') continue;
      if (e.stunTimer > 0 || e.deafTimer > 0) continue;
      if (e.kind === 'lurker' && !e.awake) continue;

      const range = e.visionRange * this.engine.talentMods.detectRangeMult;
      const half = e.visionHalfAngle;
      const chasing = e.state === 'chase' || e.state === 'windup';
      const alerting = e.state === 'investigate' || e.state === 'search' || e.awareness > 0.1;

      const fill = chasing
        ? 'rgba(239, 68, 68, 0.16)'
        : alerting
          ? `rgba(245, 158, 11, ${0.09 + e.awareness * 0.12})`
          : 'rgba(253, 224, 71, 0.055)';
      const stroke = chasing
        ? 'rgba(248, 113, 113, 0.45)'
        : alerting
          ? 'rgba(251, 191, 36, 0.36)'
          : 'rgba(253, 224, 71, 0.16)';

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(e.pos.x, e.pos.y);
      ctx.arc(e.pos.x, e.pos.y, range, e.facing - half, e.facing + half);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();

      // Subtle tactical last-known-position ping when searching
      if ((e.state === 'search' || e.state === 'investigate') && e.lastKnownPos) {
        ctx.save();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(e.lastKnownPos.x, e.lastKnownPos.y, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawMapProps(ctx: CanvasRenderingContext2D): void {
    const scene = this.levelScene;
    if (!scene) return;
    const t = this.engine.ambientTime;
    const pal = BIOME_PALETTES[this.engine.level!.biome];

    for (let i = 0; i < scene.props.length; i++) {
      const p = scene.props[i];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.scale, p.scale);

      if (p.kind === 'brazier') {
        // Ornate iron fire-bowl pedestal with live animated layered flame tongues
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 6, 15, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f232c';
        ctx.strokeStyle = pal.wallTrim;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const flameCol =
          this.engine.level!.biome === 'tundra' || this.engine.level!.biome === 'glacier'
            ? '#38bdf8'
            : this.engine.level!.biome === 'citadel'
              ? '#fb7185'
              : '#f97316';
        const flick = Math.sin(t * 14 + i * 1.9) * 3;
        ctx.shadowColor = flameCol;
        ctx.shadowBlur = 14;
        ctx.fillStyle = flameCol;
        ctx.beginPath();
        ctx.moveTo(-7, -1);
        ctx.quadraticCurveTo(-2, -18 + flick, 0, -24 + flick * 0.8);
        ctx.quadraticCurveTo(3, -17 - flick * 0.5, 7, -1);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fffbeb';
        ctx.beginPath();
        ctx.moveTo(-3.5, -1);
        ctx.lineTo(0, -13 + flick * 0.5);
        ctx.lineTo(3.5, -1);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'banner') {
        // Swaying crimson Reunion / Imperial banner hung along the north parapet
        const sway = Math.sin(t * 2.4 + i) * 3.5;
        ctx.fillStyle = '#27272a';
        ctx.fillRect(-14, -18, 28, 4);
        ctx.fillStyle = this.engine.level!.biome === 'tundra' || this.engine.level!.biome === 'glacier' ? '#1e3a5f' : '#9f1239';
        ctx.beginPath();
        ctx.moveTo(-10, -14);
        ctx.lineTo(10, -14);
        ctx.lineTo(10 + sway, 14);
        ctx.lineTo(sway * 0.6, 4);
        ctx.lineTo(-10 + sway, 14);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (p.kind === 'crate') {
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.fillRect(-12, -8, 28, 24);
        ctx.fillStyle = pal.wallTop;
        ctx.fillRect(-14, -12, 28, 22);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-14, -12, 28, 22);
        ctx.beginPath();
        ctx.moveTo(-14, -12);
        ctx.lineTo(14, 10);
        ctx.stroke();
      } else if (p.kind === 'vent') {
        ctx.fillStyle = 'rgba(8,10,14,0.72)';
        ctx.fillRect(-20, -10, 40, 20);
        ctx.strokeStyle = pal.bevel;
        ctx.lineWidth = 1.4;
        ctx.strokeRect(-20, -10, 40, 20);
        ctx.fillStyle = pal.accent;
        for (let vx = -14; vx <= 14; vx += 7) {
          ctx.fillRect(vx, -7, 3, 14);
        }
      }
      ctx.restore();
    }
  }

  private drawDynamicLighting(ctx: CanvasRenderingContext2D): void {
    const scene = this.levelScene;
    if (!scene) return;
    const t = this.engine.ambientTime;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < scene.lights.length; i++) {
      const l = scene.lights[i];
      const f = 1 + Math.sin(t * 9.5 + l.phase) * l.flicker;
      const r = l.radius * f;
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, r);
      const a = Math.round(clamp(l.intensity * 255, 0, 255)).toString(16).padStart(2, '0');
      g.addColorStop(0, `${l.color}${a}`);
      g.addColorStop(0.45, `${l.color}1e`);
      g.addColorStop(1, `${l.color}00`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawVolumetricShafts(ctx: CanvasRenderingContext2D, biome: BiomeId): void {
    const col =
      biome === 'tundra' || biome === 'glacier'
        ? 'rgba(186, 230, 253, 0.045)'
        : biome === 'sarkaz'
          ? 'rgba(249, 115, 22, 0.05)'
          : biome === 'citadel'
            ? 'rgba(253, 224, 71, 0.04)'
            : 'rgba(245, 158, 11, 0.04)';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = this.viewW * (0.14 + i * 0.34);
      const drift = Math.sin(this.engine.ambientTime * 0.25 + i * 2) * 28;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x + drift - 90, 0);
      ctx.lineTo(x + drift + 90, 0);
      ctx.lineTo(x + drift + 340, this.viewH);
      ctx.lineTo(x + drift + 120, this.viewH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawWalls25D(ctx: CanvasRenderingContext2D): void {
    const level = this.engine.level!;
    const pal = BIOME_PALETTES[level.biome];
    const H = 26; // Chunky Hades-style 2.5D wall extrusion height

    for (let i = 0; i < this.engine.walls.length; i++) {
      const w = this.engine.walls[i];
      if (w.broken) continue;
      if (w.kind === 'gate' && w.open) {
        this.drawOpenGateFrame(ctx, w);
        continue;
      }

      const glow = clamp(w.illumination + (w.hitFlash ?? 0) * 0.5, 0, 1);
      ctx.save();
      ctx.lineCap = 'square';

      if (w.kind === 'solid') {
        // Chunky dark south-facing architectural wall body
        ctx.fillStyle = pal.wallFront;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.lineTo(w.x2, w.y2 - H);
        ctx.lineTo(w.x1, w.y1 - H);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = pal.wallFront;
        ctx.lineWidth = 17;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - H * 0.42);
        ctx.lineTo(w.x2, w.y2 - H * 0.42);
        ctx.stroke();

        // Vertical recessed ribs on horizontal walls
        const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
        if (Math.abs(w.y2 - w.y1) < 8 && len > 64) {
          ctx.strokeStyle = 'rgba(0,0,0,0.34)';
          ctx.lineWidth = 3;
          const steps = Math.floor(len / 48);
          for (let s = 1; s < steps; s++) {
            const tx = w.x1 + ((w.x2 - w.x1) * s) / steps;
            ctx.beginPath();
            ctx.moveTo(tx, w.y1 + 2);
            ctx.lineTo(tx, w.y1 - H + 4);
            ctx.stroke();
          }
        }

        // Thick beveled top surface
        ctx.strokeStyle = pal.wallTop;
        ctx.lineWidth = 15;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - H);
        ctx.lineTo(w.x2, w.y2 - H);
        ctx.stroke();

        // Crisp highlight ridge along top edge
        ctx.strokeStyle = pal.wallCap;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - H - 5.5);
        ctx.lineTo(w.x2, w.y2 - H - 5.5);
        ctx.stroke();

        // Corner bollards anchoring segment endpoints
        ctx.fillStyle = pal.wallTop;
        ctx.strokeStyle = pal.wallCap;
        ctx.lineWidth = 1.4;
        for (const pt of [
          { x: w.x1, y: w.y1 - H },
          { x: w.x2, y: w.y2 - H },
        ]) {
          ctx.fillRect(pt.x - 8, pt.y - 8, 16, 16);
          ctx.strokeRect(pt.x - 8, pt.y - 8, 16, 16);
        }

        if (glow > 0.3) {
          ctx.shadowColor = pal.wallTrim;
          ctx.shadowBlur = glow * 14;
          ctx.strokeStyle = pal.wallTrim;
          ctx.globalAlpha = glow * 0.72;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(w.x1, w.y1);
          ctx.lineTo(w.x2, w.y2);
          ctx.stroke();
        }
      } else if (w.kind === 'reflector') {
        // Tall gleaming Arts Prism Monolith
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - H * 0.5);
        ctx.lineTo(w.x2, w.y2 - H * 0.5);
        ctx.stroke();

        ctx.shadowColor = '#bae6fd';
        ctx.shadowBlur = 10 + glow * 14;
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - H);
        ctx.lineTo(w.x2, w.y2 - H);
        ctx.stroke();

        // Mirror facets along beam
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const len = Math.hypot(dx, dy) || 1;
        const steps = Math.max(3, Math.floor(len / 28));
        ctx.fillStyle = '#38bdf8';
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const px = w.x1 + dx * t;
          const py = w.y1 + dy * t - H * 0.55;
          ctx.beginPath();
          ctx.arc(px, py, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (w.kind === 'crystal') {
        // 3D faceted jagged Originium Crystal Cluster
        const dx = w.x2 - w.x1;
        const dy = w.y2 - w.y1;
        const len = Math.hypot(dx, dy) || 1;
        const count = Math.max(4, Math.floor(len / 22));
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 12 + glow * 12;
        for (let s = 0; s <= count; s++) {
          const t = s / count;
          const px = w.x1 + dx * t;
          const py = w.y1 + dy * t;
          const spikeH = 20 + ((s * 7) % 12);
          ctx.fillStyle = s % 2 === 0 ? '#1c1917' : '#292524';
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(px - 8, py + 2);
          ctx.lineTo(px + ((s % 2 === 0 ? 1 : -1) * 4), py - spikeH);
          ctx.lineTo(px + 8, py + 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Glowing orange inner core line
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(px, py - 2);
          ctx.lineTo(px + ((s % 2 === 0 ? 1 : -1) * 2), py - spikeH + 5);
          ctx.stroke();
        }
      } else if (w.kind === 'gate') {
        // Heavy Chernobog steel blast door with amber/red lock bars
        const pulse = 0.6 + 0.4 * Math.sin(this.engine.ambientTime * 6);
        ctx.fillStyle = '#1f1b24';
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.lineTo(w.x2, w.y2 - H);
        ctx.lineTo(w.x1, w.y1 - H);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 10 + pulse * 8;
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - H * 0.5);
        ctx.lineTo(w.x2, w.y2 - H * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawOpenGateFrame(ctx: CanvasRenderingContext2D, w: WallSegment): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 10]);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSwitches(ctx: CanvasRenderingContext2D): void {
    for (const sw of this.engine.switches) {
      const pulse = 0.85 + 0.15 * Math.sin(sw.pulsePhase);
      ctx.save();
      ctx.translate(sw.pos.x, sw.pos.y);

      // Pedestal shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 6, sw.radius * 0.9, sw.radius * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(Math.PI / 4);
      const sz = sw.radius * 0.72 * (sw.activated ? 1 : pulse);
      ctx.shadowColor = sw.activated ? '#4ade80' : '#f59e0b';
      ctx.shadowBlur = 12;
      ctx.fillStyle = sw.activated ? 'rgba(74, 222, 128, 0.35)' : 'rgba(245, 158, 11, 0.25)';
      ctx.strokeStyle = sw.activated ? '#86efac' : '#fde047';
      ctx.lineWidth = 2.6;
      ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
      ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
      ctx.restore();
    }
  }

  private drawExitPortal(ctx: CanvasRenderingContext2D): void {
    const level = this.engine.level;
    if (!level) return;
    const t = this.engine.ambientTime;
    const { x, y } = level.exit;
    const r = level.exitRadius;
    const unlocked = this.engine.isExitUnlocked();

    ctx.save();
    const primary = unlocked ? '#38bdf8' : '#64748b';
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r * 1.9);
    grad.addColorStop(0, unlocked ? 'rgba(56, 189, 248, 0.45)' : 'rgba(100, 116, 139, 0.24)');
    grad.addColorStop(0.55, unlocked ? 'rgba(56, 189, 248, 0.16)' : 'rgba(71, 85, 105, 0.1)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = unlocked ? 'rgba(14, 165, 233, 0.18)' : 'rgba(30, 41, 59, 0.35)';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    if (unlocked) {
      const shift = (t * 28) % 16;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const cy = y + 8 - shift + i * 10;
        ctx.beginPath();
        ctx.moveTo(x - 10, cy + 5);
        ctx.lineTo(x, cy - 3);
        ctx.lineTo(x + 10, cy + 5);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '800 14px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('LOCK', x, y);
    }

    ctx.fillStyle = unlocked ? '#bae6fd' : '#94a3b8';
    ctx.font = '800 9px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(unlocked ? 'EXIT' : 'LOCKED', x, y + r + 12);
    ctx.restore();
  }

  private drawPylons(ctx: CanvasRenderingContext2D): void {
    for (const p of this.engine.pylons) {
      const pulse = 0.88 + 0.12 * Math.sin(p.pulsePhase);
      ctx.save();
      ctx.translate(p.pos.x, p.pos.y);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 6, p.radius, p.radius * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      const col = p.activated ? '#38bdf8' : '#f59e0b';
      ctx.shadowColor = col;
      ctx.shadowBlur = p.activated ? 18 : 10;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -4, p.radius * 0.85 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = p.activated ? '#bae6fd' : '#fde047';
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(10, -4);
      ctx.lineTo(0, 6);
      ctx.lineTo(-10, -4);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.font = '700 9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.activated ? '#7dd3fc' : '#fde047';
      ctx.fillText(p.activated ? 'ONLINE' : 'NODE', 0, p.radius + 8);
      ctx.restore();
    }
  }

  private drawHazardZones(ctx: CanvasRenderingContext2D): void {
    for (const hz of this.engine.hazardZones) {
      const prog = hz.exploded ? 1 : clamp(1 - hz.timer / hz.maxTimer, 0, 1);
      ctx.save();
      if (hz.kind === 'circle') {
        ctx.fillStyle = hz.exploded ? `${hz.color}88` : `${hz.color}22`;
        ctx.strokeStyle = hz.color;
        ctx.lineWidth = hz.exploded ? 4 : 2;
        ctx.beginPath();
        ctx.arc(hz.pos.x, hz.pos.y, hz.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (!hz.exploded) {
          ctx.fillStyle = `${hz.color}44`;
          ctx.beginPath();
          ctx.arc(hz.pos.x, hz.pos.y, hz.radius * prog, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (hz.endPos) {
        ctx.strokeStyle = hz.exploded ? '#fffbeb' : hz.color;
        ctx.globalAlpha = hz.exploded ? 0.92 : 0.35 + prog * 0.55;
        ctx.lineWidth = hz.exploded ? hz.radius * 1.4 : hz.radius * 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(hz.pos.x, hz.pos.y);
        ctx.lineTo(hz.endPos.x, hz.endPos.y);
        ctx.stroke();
        if (!hz.exploded) {
          ctx.setLineDash([12, 8]);
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = '#fef08a';
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawSniperLasers(ctx: CanvasRenderingContext2D): void {
    for (const e of this.engine.enemies) {
      if (e.kind !== 'sniper' || !e.aimTarget || (e.aimTimer ?? 0) <= 0.05) continue;
      const pct = clamp((e.aimTimer ?? 0) / 1.35, 0, 1);
      ctx.save();
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.4 + pct * 0.6})`;
      ctx.lineWidth = 1.4 + pct * 2;
      ctx.setLineDash(pct > 0.7 ? [] : [8, 6]);
      ctx.beginPath();
      ctx.moveTo(e.pos.x, e.pos.y - 16);
      ctx.lineTo(e.aimTarget.x, e.aimTarget.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawSwordSlashes(ctx: CanvasRenderingContext2D): void {
    for (const s of this.engine.swordSlashes) {
      const ang = Math.atan2(s.dir.y, s.dir.x);
      const alpha = clamp(s.ttl / s.maxTtl, 0, 1);
      ctx.save();
      ctx.translate(s.pos.x, s.pos.y - 14);
      ctx.rotate(ang);
      ctx.globalAlpha = alpha;
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(-8, 0, s.radius, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-14, 0, s.radius - 4, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawEnemyProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.engine.enemyProjectiles) {
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawWaves(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.engine.waves.length; i++) {
      const w = this.engine.waves[i];
      const alpha = clamp(Math.pow(1 - w.radius / w.maxRadius, 0.78) * (w.isFootstep ? 0.34 : 0.92), 0, 1);
      if (alpha < 0.02) continue;

      let color = '#f59e0b'; // Talulah Blazing Positive Arts (+)
      let lineW = w.isFootstep ? 1.4 : 2.8;
      if (w.source === 'resonator') {
        color = '#fbbf24';
        lineW = 2.6;
      } else if (w.phase === -1) {
        color = '#e11d48'; // Black Snake Negative Arts (-)
      } else if (w.source === 'shield') {
        color = '#fde047';
        lineW = 3.8;
      } else if (w.isFootstep) {
        color = '#bae6fd';
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      if (!w.isFootstep && w.radius > 16) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = alpha * 0.18;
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
      grad.addColorStop(0, `rgba(124, 58, 237, ${0.32 * fade})`);
      grad.addColorStop(0.7, `rgba(76, 29, 149, ${0.16 * fade})`);
      grad.addColorStop(1, 'rgba(76, 29, 149, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(nz.pos.x, nz.pos.y, nz.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(nz.pos.x, nz.pos.y);
      ctx.rotate(t * 0.45 + nz.seed);
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = `rgba(221, 214, 254, ${0.72 * fade})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, nz.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(-t * 0.45 - nz.seed);
      ctx.fillStyle = `rgba(237, 233, 254, ${0.8 * fade})`;
      ctx.font = '700 11px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('∅ SILENCE', 0, 0);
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
      grad.addColorStop(0, `rgba(255, 251, 235, ${alpha * 0.85})`);
      grad.addColorStop(0.55, `rgba(245, 158, 11, ${alpha * 0.52})`);
      grad.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sb.pos.x, sb.pos.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = `rgba(255, 251, 235, ${alpha})`;
      ctx.lineWidth = 3.8 * alpha + 1;
      ctx.beginPath();
      ctx.arc(sb.pos.x, sb.pos.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBeacons(ctx: CanvasRenderingContext2D): void {
    for (const b of this.engine.beacons) {
      if (b.detonated) continue;
      const color = b.phase === 1 ? '#f59e0b' : '#e11d48';
      const fusePct = clamp(b.fuseTimer / b.maxFuse, 0, 1);

      ctx.save();
      ctx.translate(b.pos.x, b.pos.y);

      if (b.landed) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 17, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * fusePct);
        ctx.stroke();
      }

      ctx.rotate(Math.PI / 4 + (b.landed ? 0 : this.engine.ambientTime * 6));
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = color;
      ctx.fillRect(-5.5, -5.5, 11, 11);
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-5.5, -5.5, 11, 11);
      ctx.restore();
    }
  }

  private drawBeaconAim(ctx: CanvasRenderingContext2D): void {
    if (!this.engine.isAimingBeacon) return;
    const target = this.engine.aimWorldTarget;
    const color = this.engine.beaconPhase === 1 ? '#f59e0b' : '#e11d48';
    const predictedR = 295 * this.engine.modifiers.waveRangeMult;

    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(this.engine.playerPos.x, this.engine.playerPos.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();

    ctx.globalAlpha = 0.22;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(target.x, target.y, predictedR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.95;
    ctx.setLineDash([]);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, 13, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '800 13px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.engine.beaconPhase === 1 ? '+' : '−', target.x, target.y + 0.5);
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
      ctx.strokeStyle =
        this.engine.dashTimer > 0
          ? `rgba(253, 224, 71, ${alpha * 0.72})`
          : `rgba(245, 158, 11, ${alpha * 0.36})`;
      ctx.lineWidth = (this.engine.dashTimer > 0 ? 5 : 2) + alpha * 5;
      ctx.beginPath();
      ctx.moveTo(a.pos.x, a.pos.y);
      ctx.lineTo(b.pos.x, b.pos.y);
      ctx.stroke();
    }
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
        ctx.lineWidth = 2.4 * alpha;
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
        ctx.shadowBlur = 7;
        ctx.beginPath();
        ctx.arc(p.pos.x, p.pos.y, p.size * alpha + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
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
        ctx.font = '700 9px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.fillText(ft.subtext, 0, 12);
      }
      ctx.restore();
    }
  }

  private drawOffscreenExitArrow(ctx: CanvasRenderingContext2D): void {
    const level = this.engine.level;
    if (!level) return;

    const ex = this.offsetX + level.exit.x * this.scale;
    const ey = this.offsetY + level.exit.y * this.scale;
    const margin = 42;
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
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(186, 230, 253, 0.9)';
    ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${d}m`, arrowX, arrowY + 20);
    ctx.restore();
  }

  private drawAtmosphericVignette(ctx: CanvasRenderingContext2D): void {
    const vg = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.min(this.viewW, this.viewH) * 0.36,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.85,
    );
    vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vg.addColorStop(1, 'rgba(4, 6, 12, 0.58)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (this.engine.isAimingBeacon) {
      ctx.save();
      ctx.strokeStyle =
        this.engine.beaconPhase === 1 ? 'rgba(245, 158, 11, 0.65)' : 'rgba(225, 29, 72, 0.65)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, this.viewW - 4, this.viewH - 4);
      ctx.restore();
    }
  }
}

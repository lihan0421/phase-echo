import type { Enemy, Phase, Vec2 } from './types';

// Minimal ambient typings for the bundled Esoteric Software Spine 3.8 Canvas runtime
interface SpineAnimation {
  name: string;
  duration: number;
}

interface SpineSkeletonData {
  animations: SpineAnimation[];
  findAnimation(name: string): SpineAnimation | null;
}

interface SpineSkeleton {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  setToSetupPose(): void;
  updateWorldTransform(): void;
}

interface SpineTrackEntry {
  animation: SpineAnimation;
  timeScale: number;
  loop: boolean;
}

interface SpineAnimationState {
  timeScale: number;
  update(dt: number): void;
  apply(skeleton: SpineSkeleton): void;
  setAnimation(trackIndex: number, name: string, loop: boolean): SpineTrackEntry;
  addAnimation(trackIndex: number, name: string, loop: boolean, delay: number): SpineTrackEntry;
  getCurrent(trackIndex: number): SpineTrackEntry | null;
}

interface SpineSkeletonRenderer {
  triangleRendering: boolean;
  debugRendering: boolean;
  ctx: CanvasRenderingContext2D;
  draw(skeleton: SpineSkeleton): void;
}

interface SpineGlobal {
  TextureAtlas: new (atlasText: string, loader: (path: string) => unknown) => unknown;
  AtlasAttachmentLoader: new (atlas: unknown) => unknown;
  SkeletonBinary: new (loader: unknown) => {
    scale: number;
    readSkeletonData(binary: Uint8Array): SpineSkeletonData;
  };
  Skeleton: new (data: SpineSkeletonData) => SpineSkeleton;
  AnimationStateData: new (data: SpineSkeletonData) => { defaultMix: number };
  AnimationState: new (data: { defaultMix: number }) => SpineAnimationState;
  canvas: {
    CanvasTexture: new (image: HTMLImageElement) => unknown;
    SkeletonRenderer: new (ctx: CanvasRenderingContext2D) => SpineSkeletonRenderer;
  };
}

export type SpineModelKey = 'talulah' | 'stalker' | 'resonator' | 'lurker';

interface ModelSpec {
  dir: string;
  baseName: string;
  scale: number;
  idleAnims: string[];
  moveAnims: string[];
  attackAnims: string[];
  skillAnims: string[];
}

const MODEL_SPECS: Record<SpineModelKey, ModelSpec> = {
  talulah: {
    dir: './assets/spine/talulah',
    baseName: 'enemy_1503_talula',
    scale: 0.21,
    idleAnims: ['Idle1', 'Idle', 'Default'],
    moveAnims: ['Move1', 'Move_Loop', 'Move'],
    attackAnims: ['Attack_11', 'Attack_21', 'Attack'],
    skillAnims: ['Skill_11', 'Skill_21', 'Attack_21'],
  },
  stalker: {
    dir: './assets/spine/stalker',
    baseName: 'enemy_10124_uashld',
    scale: 0.22,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move_Loop', 'Move'],
    attackAnims: ['Attack_A', 'Attack_B', 'Attack'],
    skillAnims: ['Attack_B', 'Attack_A', 'Attack'],
  },
  resonator: {
    dir: './assets/spine/resonator',
    baseName: 'enemy_1110_uamord',
    scale: 0.22,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move_Loop', 'Move'],
    attackAnims: ['Attack', 'Skill'],
    skillAnims: ['Attack', 'Skill'],
  },
  lurker: {
    dir: './assets/spine/lurker',
    baseName: 'enemy_1115_embald',
    scale: 0.22,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move', 'Move_Loop'],
    attackAnims: ['Skill', 'Attack'],
    skillAnims: ['Skill', 'Attack'],
  },
};

interface LoadedModel {
  data: SpineSkeletonData;
  spec: ModelSpec;
  idleName: string;
  moveName: string;
  attackName: string;
  skillName: string;
}

export interface SpineActor {
  key: SpineModelKey;
  model: LoadedModel;
  skeleton: SpineSkeleton;
  state: SpineAnimationState;
  currentLoop: string;
  actionLockTimer: number;
}

function getSpine(): SpineGlobal | null {
  if (typeof window === 'undefined') return null;
  const g = (window as unknown as { spine?: SpineGlobal }).spine;
  return g ?? null;
}

function pickAnim(data: SpineSkeletonData, candidates: string[]): string {
  for (const name of candidates) {
    if (data.findAnimation(name)) return name;
  }
  return data.animations[0]?.name ?? 'Idle';
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

export class SpineManager {
  private models = new Map<SpineModelKey, LoadedModel>();
  private loadingStarted = false;
  private renderer: SpineSkeletonRenderer | null = null;
  private talulahActor: SpineActor | null = null;
  private enemyActors = new Map<string, SpineActor>();
  private lastCastTimer = 0;
  private enemyLastPulseTimer = new Map<string, number>();

  public startLoading(): void {
    if (this.loadingStarted) return;
    const spine = getSpine();
    if (!spine) return;
    this.loadingStarted = true;

    (Object.keys(MODEL_SPECS) as SpineModelKey[]).forEach((key) => {
      void this.loadModel(spine, key, MODEL_SPECS[key]);
    });
  }

  private async loadModel(spine: SpineGlobal, key: SpineModelKey, spec: ModelSpec): Promise<void> {
    try {
      const [atlasRes, skelRes] = await Promise.all([
        fetch(`${spec.dir}/${spec.baseName}.atlas`),
        fetch(`${spec.dir}/${spec.baseName}.skel`),
      ]);
      if (!atlasRes.ok || !skelRes.ok) {
        console.warn(`[Spine] Failed fetching ${key}`);
        return;
      }
      const [atlasText, skelBuf] = await Promise.all([
        atlasRes.text(),
        skelRes.arrayBuffer(),
      ]);

      // Parse PNG filename referenced in the .atlas header (first non-empty line)
      const firstLine = atlasText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0);
      const pngName = firstLine && firstLine.endsWith('.png') ? firstLine : `${spec.baseName}.png`;
      const img = await loadImage(`${spec.dir}/${pngName}`);

      const texture = new spine.canvas.CanvasTexture(img);
      const atlas = new spine.TextureAtlas(atlasText, () => texture);
      const loader = new spine.AtlasAttachmentLoader(atlas);
      const binary = new spine.SkeletonBinary(loader);
      binary.scale = 1;
      const data = binary.readSkeletonData(new Uint8Array(skelBuf));

      const model: LoadedModel = {
        data,
        spec,
        idleName: pickAnim(data, spec.idleAnims),
        moveName: pickAnim(data, spec.moveAnims),
        attackName: pickAnim(data, spec.attackAnims),
        skillName: pickAnim(data, spec.skillAnims),
      };
      this.models.set(key, model);
      console.log(
        `[Spine] Loaded ${key} (${spec.baseName}) -> idle=${model.idleName}, move=${model.moveName}, atk=${model.attackName}, skill=${model.skillName}`,
      );
    } catch (err) {
      console.warn(`[Spine] Error loading ${key}:`, err);
    }
  }

  public isReady(key: SpineModelKey): boolean {
    return this.models.has(key);
  }

  public resetLevelActors(): void {
    this.enemyActors.clear();
    this.enemyLastPulseTimer.clear();
    this.lastCastTimer = 0;
  }

  private createActor(key: SpineModelKey): SpineActor | null {
    const spine = getSpine();
    const model = this.models.get(key);
    if (!spine || !model) return null;

    const skeleton = new spine.Skeleton(model.data);
    skeleton.setToSetupPose();
    const stateData = new spine.AnimationStateData(model.data);
    stateData.defaultMix = 0.14;
    const state = new spine.AnimationState(stateData);
    state.setAnimation(0, model.idleName, true);
    state.apply(skeleton);
    skeleton.updateWorldTransform();

    return {
      key,
      model,
      skeleton,
      state,
      currentLoop: model.idleName,
      actionLockTimer: 0,
    };
  }

  private ensureRenderer(ctx: CanvasRenderingContext2D): SpineSkeletonRenderer | null {
    const spine = getSpine();
    if (!spine) return null;
    if (!this.renderer) {
      this.renderer = new spine.canvas.SkeletonRenderer(ctx);
      this.renderer.triangleRendering = true;
      this.renderer.debugRendering = false;
    } else {
      this.renderer.ctx = ctx;
    }
    return this.renderer;
  }

  public updateAndDrawTalulah(
    ctx: CanvasRenderingContext2D,
    pos: Vec2,
    dirX: number,
    dt: number,
    isMoving: boolean,
    isDashing: boolean,
    castTimer: number,
    castPhase: Phase,
    alpha = 1,
  ): boolean {
    if (!this.talulahActor) {
      this.talulahActor = this.createActor('talulah');
    }
    const actor = this.talulahActor;
    const renderer = this.ensureRenderer(ctx);
    if (!actor || !renderer) return false;

    // Trigger one-shot sword slash / skill animation when a cast begins
    if (castTimer > this.lastCastTimer + 0.05) {
      const anim = castPhase === -1 ? actor.model.skillName : actor.model.attackName;
      actor.state.setAnimation(0, anim, false);
      const nextLoop = isMoving ? actor.model.moveName : actor.model.idleName;
      actor.state.addAnimation(0, nextLoop, true, 0);
      actor.currentLoop = nextLoop;
      actor.actionLockTimer = 0.48;
    }
    this.lastCastTimer = castTimer;

    if (actor.actionLockTimer > 0) {
      actor.actionLockTimer = Math.max(0, actor.actionLockTimer - dt);
    } else {
      const desired = isMoving ? actor.model.moveName : actor.model.idleName;
      if (actor.currentLoop !== desired) {
        actor.state.setAnimation(0, desired, true);
        actor.currentLoop = desired;
      }
    }

    actor.state.timeScale = isDashing ? 1.8 : 1.0;
    actor.state.update(dt);
    actor.state.apply(actor.skeleton);

    this.drawActor(ctx, renderer, actor, pos, dirX, alpha);
    return true;
  }

  public updateAndDrawEnemy(
    ctx: CanvasRenderingContext2D,
    enemy: Enemy,
    dt: number,
    visibility: number,
  ): boolean {
    let actor = this.enemyActors.get(enemy.id);
    if (!actor) {
      actor = this.createActor(enemy.kind) ?? undefined;
      if (actor) {
        this.enemyActors.set(enemy.id, actor);
      }
    }
    const renderer = this.ensureRenderer(ctx);
    if (!actor || !renderer) return false;

    const moving = Math.hypot(enemy.vel.x, enemy.vel.y) > 8;
    const dirX = Math.cos(enemy.facing) >= 0 ? 1 : -1;

    // Resonator casting animation trigger when pulseTimer resets
    if (enemy.kind === 'resonator') {
      const prevPt = this.enemyLastPulseTimer.get(enemy.id) ?? 0;
      if (enemy.pulseTimer > prevPt + 0.5) {
        actor.state.setAnimation(0, actor.model.attackName, false);
        actor.state.addAnimation(0, moving ? actor.model.moveName : actor.model.idleName, true, 0);
        actor.actionLockTimer = 0.65;
      }
      this.enemyLastPulseTimer.set(enemy.id, enemy.pulseTimer);
    }

    if (actor.actionLockTimer > 0) {
      actor.actionLockTimer = Math.max(0, actor.actionLockTimer - dt);
    } else if (enemy.stunTimer > 0) {
      if (actor.currentLoop !== actor.model.idleName) {
        actor.state.setAnimation(0, actor.model.idleName, true);
        actor.currentLoop = actor.model.idleName;
      }
    } else {
      const desired = moving ? actor.model.moveName : actor.model.idleName;
      if (actor.currentLoop !== desired) {
        actor.state.setAnimation(0, desired, true);
        actor.currentLoop = desired;
      }
    }

    actor.state.timeScale = enemy.stunTimer > 0 ? 0.12 : enemy.deafTimer > 0 ? 0.55 : 1.0;
    actor.state.update(dt);
    actor.state.apply(actor.skeleton);

    this.drawActor(ctx, renderer, actor, enemy.pos, dirX, visibility);
    return true;
  }

  private drawActor(
    ctx: CanvasRenderingContext2D,
    renderer: SpineSkeletonRenderer,
    actor: SpineActor,
    pos: Vec2,
    dirX: number,
    alpha: number,
  ): void {
    const s = actor.model.spec.scale;
    actor.skeleton.x = 0;
    actor.skeleton.y = 0;
    // Official Arknights Spine combat models face LEFT by default -> negate dirX so dirX=+1 faces RIGHT
    actor.skeleton.scaleX = -dirX;
    actor.skeleton.scaleY = 1;
    actor.skeleton.updateWorldTransform();

    ctx.save();
    ctx.globalAlpha = Math.max(0.18, Math.min(1, alpha));
    // Anchor Spine feet at (pos.x, pos.y + 4) and flip Y-up (Spine) -> Y-down (Canvas 2D)
    ctx.translate(pos.x, pos.y + 4);
    ctx.scale(s, -s);
    renderer.draw(actor.skeleton);
    ctx.restore();
  }
}

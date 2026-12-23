import type { Enemy, EnemyKind, Phase, Vec2 } from './types';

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

export type SpineModelKey = 'talulah' | EnemyKind;

interface ModelSpec {
  dir: string;
  baseName: string;
  scale: number;
  defaultFacing: 1 | -1;
  lazy?: boolean;
  idleAnims: string[];
  moveAnims: string[];
  attackAnims: string[];
  skillAnims: string[];
  idleAnimsP2?: string[];
  moveAnimsP2?: string[];
  attackAnimsP2?: string[];
  skillAnimsP2?: string[];
}

export const MODEL_SPECS: Record<SpineModelKey, ModelSpec> = {
  talulah: {
    dir: './assets/spine/talulah',
    baseName: 'enemy_1503_talula',
    scale: 0.21,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move', 'Idle'],
    attackAnims: ['Attack_1', 'Attack_2'],
    skillAnims: ['Skill_1', 'Skill_2'],
  },
  stalker: {
    dir: './assets/spine/stalker',
    baseName: 'enemy_10124_uashld',
    scale: 0.22,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move_Loop', 'Move_Begin', 'Move'],
    attackAnims: ['Attack_A', 'Attack_B'],
    skillAnims: ['Attack_B', 'Attack_A'],
  },
  resonator: {
    dir: './assets/spine/resonator',
    baseName: 'enemy_1110_uamord',
    scale: 0.22,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move_Loop', 'Move_Begin', 'Move'],
    attackAnims: ['Attack'],
    skillAnims: ['Attack'],
  },
  lurker: {
    dir: './assets/spine/lurker',
    baseName: 'enemy_1115_embald',
    scale: 0.22,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move'],
    attackAnims: ['Skill'],
    skillAnims: ['Skill'],
  },
  hound: {
    dir: './assets/spine/hound',
    baseName: 'enemy_1108_uterer',
    scale: 0.22,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move_Loop', 'Move_Begin', 'Move'],
    attackAnims: ['Attack'],
    skillAnims: ['Attack'],
  },
  sniper: {
    dir: './assets/spine/sniper',
    baseName: 'enemy_1109_uabone',
    scale: 0.22,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move_Loop', 'Move'],
    attackAnims: ['Attack'],
    skillAnims: ['Attack'],
  },
  drone: {
    dir: './assets/spine/drone',
    baseName: 'enemy_1112_emppnt',
    scale: 0.23,
    defaultFacing: 1,
    idleAnims: ['Idle', 'Default'],
    moveAnims: ['Move', 'Move_Start'],
    attackAnims: ['Attack'],
    skillAnims: ['Attack'],
  },
  boss_patriot: {
    dir: './assets/spine/boss_patriot',
    baseName: 'enemy_1506_patrt',
    scale: 0.29,
    defaultFacing: 1,
    lazy: true,
    idleAnims: ['Idle_1', 'Idle_2'],
    moveAnims: ['Move_1', 'Move_2'],
    attackAnims: ['Attack_1', 'Attack_2'],
    skillAnims: ['Skill', 'Attack_1'],
    idleAnimsP2: ['Idle_2', 'Idle_1'],
    moveAnimsP2: ['Move_2', 'Move_1'],
    attackAnimsP2: ['Attack_2', 'Attack_1'],
    skillAnimsP2: ['Skill', 'Attack_2'],
  },
  boss_snake: {
    dir: './assets/spine/boss_snake',
    baseName: 'enemy_1515_bsnake',
    scale: 0.27,
    defaultFacing: 1,
    lazy: true,
    idleAnims: ['Idle_A', 'Idle_B'],
    moveAnims: ['Move_A', 'Move_B'],
    attackAnims: ['Attack_A', 'Attack_B'],
    skillAnims: ['Skill_1_A', 'Skill_2_A', 'Skill_3'],
    idleAnimsP2: ['Idle_B', 'Idle_A'],
    moveAnimsP2: ['Move_B', 'Move_A'],
    attackAnimsP2: ['Attack_B', 'Attack_A'],
    skillAnimsP2: ['Skill_2_B', 'Skill_3', 'Skill_1_B'],
  },
};

interface LoadedModel {
  data: SpineSkeletonData;
  spec: ModelSpec;
  idleName: string;
  moveName: string;
  attackName: string;
  skillName: string;
  idleNameP2: string;
  moveNameP2: string;
  attackNameP2: string;
  skillNameP2: string;
}

export interface SpineActor {
  key: SpineModelKey;
  model: LoadedModel;
  skeleton: SpineSkeleton;
  state: SpineAnimationState;
  currentLoop: string;
  actionLockTimer: number;
  lastPhase: 1 | 2;
}

function getSpine(): SpineGlobal | null {
  if (typeof window === 'undefined') return null;
  const g = (window as unknown as { spine?: SpineGlobal }).spine;
  return g ?? null;
}

function pickAnim(data: SpineSkeletonData, candidates: string[], fallback?: string): string {
  for (const name of candidates) {
    if (data.findAnimation(name)) return name;
  }
  return fallback ?? data.animations[0]?.name ?? 'Idle';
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
  private loadingPromises = new Map<SpineModelKey, Promise<void>>();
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

    const coreKeys = (Object.keys(MODEL_SPECS) as SpineModelKey[]).filter(
      (key) => !MODEL_SPECS[key].lazy,
    );
    const coreTasks = coreKeys.map((key) => this.ensureModelLoaded(key));

    // Gently preload Boss assets in the background after core models finish so Boss floors open instantly
    void Promise.allSettled(coreTasks).then(() => {
      const lazyKeys = (Object.keys(MODEL_SPECS) as SpineModelKey[]).filter(
        (key) => MODEL_SPECS[key].lazy,
      );
      window.setTimeout(() => {
        lazyKeys.forEach((key) => {
          void this.ensureModelLoaded(key);
        });
      }, 900);
    });
  }

  public ensureModelLoaded(key: SpineModelKey): Promise<void> {
    if (this.models.has(key)) return Promise.resolve();
    const existing = this.loadingPromises.get(key);
    if (existing) return existing;

    const spine = getSpine();
    if (!spine) return Promise.resolve();

    const spec = MODEL_SPECS[key];
    const task = this.loadModel(spine, key, spec).finally(() => {
      this.loadingPromises.delete(key);
    });
    this.loadingPromises.set(key, task);
    return task;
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

      const idleName = pickAnim(data, spec.idleAnims);
      const moveName = pickAnim(data, spec.moveAnims, idleName);
      const attackName = pickAnim(data, spec.attackAnims, idleName);
      const skillName = pickAnim(data, spec.skillAnims, attackName);

      const model: LoadedModel = {
        data,
        spec,
        idleName,
        moveName,
        attackName,
        skillName,
        idleNameP2: spec.idleAnimsP2 ? pickAnim(data, spec.idleAnimsP2, idleName) : idleName,
        moveNameP2: spec.moveAnimsP2 ? pickAnim(data, spec.moveAnimsP2, moveName) : moveName,
        attackNameP2: spec.attackAnimsP2 ? pickAnim(data, spec.attackAnimsP2, attackName) : attackName,
        skillNameP2: spec.skillAnimsP2 ? pickAnim(data, spec.skillAnimsP2, skillName) : skillName,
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

  public preloadEnemies(kinds: EnemyKind[]): void {
    for (const k of kinds) {
      void this.ensureModelLoaded(k);
    }
  }

  public triggerEnemyAnim(enemyId: string, kind: 'attack' | 'skill', phase: 1 | 2 = 1): void {
    const actor = this.enemyActors.get(enemyId);
    if (!actor) return;
    const anim =
      kind === 'skill'
        ? phase === 2
          ? actor.model.skillNameP2
          : actor.model.skillName
        : phase === 2
          ? actor.model.attackNameP2
          : actor.model.attackName;
    actor.state.setAnimation(0, anim, false);
    const nextIdle = phase === 2 ? actor.model.idleNameP2 : actor.model.idleName;
    actor.state.addAnimation(0, nextIdle, true, 0);
    actor.currentLoop = nextIdle;
    actor.actionLockTimer = kind === 'skill' ? 0.92 : 0.6;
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
      lastPhase: 1,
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
    if (!this.models.has(enemy.kind)) {
      void this.ensureModelLoaded(enemy.kind);
      return false;
    }

    let actor = this.enemyActors.get(enemy.id);
    if (!actor) {
      actor = this.createActor(enemy.kind) ?? undefined;
      if (actor) {
        this.enemyActors.set(enemy.id, actor);
      }
    }
    const renderer = this.ensureRenderer(ctx);
    if (!actor || !renderer) return false;

    const p2 = enemy.phase === 2;
    const idleName = p2 ? actor.model.idleNameP2 : actor.model.idleName;
    const moveName = p2 ? actor.model.moveNameP2 : actor.model.moveName;
    const atkName = p2 ? actor.model.attackNameP2 : actor.model.attackName;
    const skillName = p2 ? actor.model.skillNameP2 : actor.model.skillName;

    // Trigger dramatic phase transition skill anim when Boss enters Phase 2
    if (enemy.phase !== actor.lastPhase) {
      actor.lastPhase = enemy.phase;
      actor.state.setAnimation(0, skillName, false);
      actor.state.addAnimation(0, idleName, true, 0);
      actor.currentLoop = idleName;
      actor.actionLockTimer = 0.95;
    }

    const moving = Math.hypot(enemy.vel.x, enemy.vel.y) > 8;
    const dirX = enemy.facingX;

    // Resonator / Boss casting animation trigger when pulseTimer resets
    if (enemy.kind === 'resonator' || enemy.kind === 'boss_snake' || enemy.kind === 'boss_patriot') {
      const prevPt = this.enemyLastPulseTimer.get(enemy.id) ?? 0;
      if (enemy.pulseTimer > prevPt + 0.5) {
        const chosen = enemy.isBoss && enemy.phase === 2 ? skillName : atkName;
        actor.state.setAnimation(0, chosen, false);
        actor.state.addAnimation(0, moving ? moveName : idleName, true, 0);
        actor.actionLockTimer = enemy.isBoss ? 0.78 : 0.65;
      }
      this.enemyLastPulseTimer.set(enemy.id, enemy.pulseTimer);
    }

    if (actor.actionLockTimer > 0) {
      actor.actionLockTimer = Math.max(0, actor.actionLockTimer - dt);
    } else if (enemy.stunTimer > 0) {
      if (actor.currentLoop !== idleName) {
        actor.state.setAnimation(0, idleName, true);
        actor.currentLoop = idleName;
      }
    } else {
      const desired = moving ? moveName : idleName;
      if (actor.currentLoop !== desired) {
        actor.state.setAnimation(0, desired, true);
        actor.currentLoop = desired;
      }
    }

    actor.state.timeScale = enemy.stunTimer > 0 ? 0.12 : enemy.deafTimer > 0 ? 0.55 : enemy.isBoss && p2 ? 1.18 : 1.0;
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
    // Verified via bone inspection: all 9 official Arknights Spine models face RIGHT (+X) by default
    actor.skeleton.scaleX = dirX * (actor.model.spec.defaultFacing ?? 1);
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

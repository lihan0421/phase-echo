import type { GameEngine } from './GameEngine';
import type { Renderer } from './Renderer';
import type { Vec2 } from './types';

export interface InputCallbacks {
  onFirstGesture: () => void;
  onQuickRestart: () => void;
  onConfirmAction: () => void;
}

export class InputController {
  private engine: GameEngine;
  private renderer: Renderer;
  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;

  private keys = new Set<string>();
  private mousePosScreen: Vec2 = { x: 0, y: 0 };
  private mouseAiming = false;
  private keyAiming = false;

  // Touch joystick state
  private joyTouchId: number | null = null;
  private joyOrigin: Vec2 = { x: 0, y: 0 };
  private joyVec: Vec2 = { x: 0, y: 0 };
  private joySneaking = false;
  private onJoyUpdate?: (active: boolean, origin: Vec2, current: Vec2, sneaking: boolean) => void;

  // Canvas touch aiming state
  private canvasAimTouchId: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    engine: GameEngine,
    renderer: Renderer,
    callbacks: InputCallbacks,
  ) {
    this.canvas = canvas;
    this.engine = engine;
    this.renderer = renderer;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  public setJoystickListener(
    cb: (active: boolean, origin: Vec2, current: Vec2, sneaking: boolean) => void,
  ): void {
    this.onJoyUpdate = cb;
  }

  public setTouchJoystickVector(vec: Vec2, sneaking: boolean): void {
    this.joyVec = vec;
    this.joySneaking = sneaking;
    this.syncMoveInput();
  }

  public beginButtonAim(clientX: number, clientY: number): void {
    this.callbacks.onFirstGesture();
    const world = this.renderer.screenToWorld(clientX, clientY);
    this.engine.beginBeaconAim(world);
  }

  public updateButtonAim(clientX: number, clientY: number): void {
    if (!this.engine.isAimingBeacon) return;
    const world = this.renderer.screenToWorld(clientX, clientY);
    this.engine.updateBeaconAim(world);
  }

  public releaseButtonAim(clientX: number, clientY: number, movedDist: number): void {
    if (!this.engine.isAimingBeacon) return;
    if (movedDist < 16) {
      this.engine.cancelBeaconAim();
      this.engine.dropBeaconAtFeet();
      return;
    }
    const world = this.renderer.screenToWorld(clientX, clientY);
    this.engine.releaseBeacon(world);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseAiming = false;
    this.keyAiming = false;
    this.engine.cancelBeaconAim();
    this.joyTouchId = null;
    this.joyVec = { x: 0, y: 0 };
    this.onJoyUpdate?.(false, { x: 0, y: 0 }, { x: 0, y: 0 }, false);
    this.syncMoveInput();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstGesture();
    const code = e.code;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Tab'
    ) {
      e.preventDefault();
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.engine.screen === 'playing' || this.engine.screen === 'paused') {
        this.engine.togglePause();
      }
      return;
    }

    if (code === 'Enter') {
      if (
        this.engine.screen === 'level_complete' ||
        this.engine.screen === 'game_over' ||
        this.engine.screen === 'campaign_clear'
      ) {
        this.callbacks.onConfirmAction();
      }
      return;
    }

    if (code === 'KeyR' && !e.repeat) {
      if (this.engine.screen === 'game_over' || this.engine.screen === 'level_complete') {
        this.callbacks.onQuickRestart();
      } else if (this.engine.screen === 'playing') {
        this.engine.toggleBeaconPhase();
      }
      return;
    }

    if (code === 'Tab' && !e.repeat && this.engine.screen === 'playing') {
      this.engine.toggleBeaconPhase();
      return;
    }

    this.keys.add(code);
    this.syncMoveInput();

    if (this.engine.screen !== 'playing' || e.repeat) return;

    if (code === 'Space' || code === 'KeyJ') {
      this.engine.emitPlayerPulse(1);
    } else if (code === 'KeyF' || code === 'KeyK' || code === 'KeyQ') {
      this.engine.emitPlayerPulse(-1);
    } else if (code === 'KeyC' || code === 'KeyV' || code === 'KeyL') {
      this.engine.triggerEmberDash();
    } else if (code === 'Digit1') {
      this.engine.useSkill1();
    } else if (code === 'Digit2') {
      this.engine.useSkill2();
    } else if (code === 'Digit3') {
      this.engine.useSkill3();
    } else if (code === 'KeyE') {
      this.keyAiming = true;
      const world = this.renderer.screenToWorld(this.mousePosScreen.x, this.mousePosScreen.y);
      this.engine.beginBeaconAim(world);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keys.delete(code);
    this.syncMoveInput();

    if (code === 'KeyE' && this.keyAiming) {
      this.keyAiming = false;
      const world = this.renderer.screenToWorld(this.mousePosScreen.x, this.mousePosScreen.y);
      this.engine.releaseBeacon(world);
    }
  };

  private syncMoveInput(): void {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;

    if (Math.hypot(this.joyVec.x, this.joyVec.y) > 0.05) {
      this.engine.moveInput = { x: this.joyVec.x, y: this.joyVec.y };
      this.engine.sneakInput = this.joySneaking;
    } else {
      const len = Math.hypot(x, y);
      this.engine.moveInput = len > 1 ? { x: x / len, y: y / len } : { x, y };
      this.engine.sneakInput = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onFirstGesture();
    if (this.engine.screen !== 'playing') return;

    this.mousePosScreen = { x: e.clientX, y: e.clientY };

    if (e.pointerType === 'touch') {
      this.engine.aimCursorWorld = null;
      const halfW = window.innerWidth * 0.5;
      if (e.clientX < halfW && this.joyTouchId === null) {
        this.joyTouchId = e.pointerId;
        this.joyOrigin = { x: e.clientX, y: e.clientY };
        this.joyVec = { x: 0, y: 0 };
        this.joySneaking = true;
        this.onJoyUpdate?.(true, this.joyOrigin, this.joyOrigin, true);
      } else if (this.canvasAimTouchId === null) {
        this.canvasAimTouchId = e.pointerId;
        const world = this.renderer.screenToWorld(e.clientX, e.clientY);
        this.engine.beginBeaconAim(world);
      }
      return;
    }

    // Mouse input (macOS)
    if (e.button === 2) {
      this.engine.emitPlayerPulse(-1);
    } else if (e.button === 0) {
      this.mouseAiming = true;
      const world = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.engine.beginBeaconAim(world);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.mousePosScreen = { x: e.clientX, y: e.clientY };

    if (e.pointerType !== 'touch') {
      this.engine.aimCursorWorld = this.renderer.screenToWorld(e.clientX, e.clientY);
    }

    if (e.pointerType === 'touch') {
      if (e.pointerId === this.joyTouchId) {
        const dx = e.clientX - this.joyOrigin.x;
        const dy = e.clientY - this.joyOrigin.y;
        const maxR = 54;
        const d = Math.hypot(dx, dy);
        const clampedD = Math.min(d, maxR);
        const nx = d > 1e-4 ? dx / d : 0;
        const ny = d > 1e-4 ? dy / d : 0;
        const cur = {
          x: this.joyOrigin.x + nx * clampedD,
          y: this.joyOrigin.y + ny * clampedD,
        };
        const mag = clampedD / maxR;
        this.joyVec = { x: nx * mag, y: ny * mag };
        this.joySneaking = mag < 0.56;
        this.syncMoveInput();
        this.onJoyUpdate?.(true, this.joyOrigin, cur, this.joySneaking);
        return;
      }
      if (e.pointerId === this.canvasAimTouchId) {
        const world = this.renderer.screenToWorld(e.clientX, e.clientY);
        this.engine.updateBeaconAim(world);
      }
      return;
    }

    if (this.mouseAiming || this.keyAiming) {
      const world = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.engine.updateBeaconAim(world);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      if (e.pointerId === this.joyTouchId) {
        this.joyTouchId = null;
        this.joyVec = { x: 0, y: 0 };
        this.joySneaking = false;
        this.syncMoveInput();
        this.onJoyUpdate?.(false, { x: 0, y: 0 }, { x: 0, y: 0 }, false);
        return;
      }
      if (e.pointerId === this.canvasAimTouchId) {
        this.canvasAimTouchId = null;
        const world = this.renderer.screenToWorld(e.clientX, e.clientY);
        this.engine.releaseBeacon(world);
      }
      return;
    }

    if (this.mouseAiming && e.button === 0) {
      this.mouseAiming = false;
      const world = this.renderer.screenToWorld(e.clientX, e.clientY);
      this.engine.releaseBeacon(world);
    }
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (e.pointerId === this.joyTouchId) {
      this.joyTouchId = null;
      this.joyVec = { x: 0, y: 0 };
      this.syncMoveInput();
      this.onJoyUpdate?.(false, { x: 0, y: 0 }, { x: 0, y: 0 }, false);
    }
    if (e.pointerId === this.canvasAimTouchId) {
      this.canvasAimTouchId = null;
      this.engine.cancelBeaconAim();
    }
  };
}

export const WALK_MIN_SPEED = 0.85;
export const WALK_MAX_SPEED = 3.2;
export const RUN_MIN_SPEED = 4.9;
export const RUN_MAX_SPEED = 5.8;

export const ANALOG_DEADZONE = 0.14;
export const RUN_THRESHOLD_ENTER = 0.74;
export const RUN_THRESHOLD_EXIT = 0.68;

export interface InputState {
  targetSpeed: number;
  moveSign: -1 | 0 | 1;
  isRunning: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
  menuPressed: boolean;
}

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
]);

export class InputController {
  private enabled = false;

  private readonly keys = new Set<string>();
  private keyJumpQueued = false;
  private menuQueued = false;

  private touchAxis = 0;
  private touchJumpHeld = false;
  private touchJumpQueued = false;

  private gamepadJumpPrev = false;
  private analogRunning = false;

  constructor() {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.reset();
    }
  }

  setTouchAxis(axis: number): void {
    this.touchAxis = Math.max(-1, Math.min(1, axis));
  }

  setTouchJump(held: boolean): void {
    if (held && !this.touchJumpHeld) {
      this.touchJumpQueued = true;
    }
    this.touchJumpHeld = held;
  }

  reset(): void {
    this.keys.clear();
    this.keyJumpQueued = false;
    this.menuQueued = false;
    this.touchAxis = 0;
    this.touchJumpHeld = false;
    this.touchJumpQueued = false;
    this.gamepadJumpPrev = false;
    this.analogRunning = false;
  }

  poll(): InputState {
    if (!this.enabled) {
      return {
        targetSpeed: 0,
        moveSign: 0,
        isRunning: false,
        jumpPressed: false,
        jumpHeld: false,
        menuPressed: false,
      };
    }

    const menuPressed = this.menuQueued;
    this.menuQueued = false;

    const gamepad = this.readGamepad();

    let targetSpeed = 0;
    let moveSign: -1 | 0 | 1 = 0;
    let isRunning = false;

    if (Math.abs(this.touchAxis) > ANALOG_DEADZONE) {
      const mapped = this.mapAnalogAxis(this.touchAxis);
      targetSpeed = mapped.targetSpeed;
      moveSign = mapped.moveSign;
      isRunning = mapped.isRunning;
    } else if (Math.abs(gamepad.stickX) > ANALOG_DEADZONE) {
      const mapped = this.mapAnalogAxis(gamepad.stickX);
      targetSpeed = mapped.targetSpeed;
      moveSign = mapped.moveSign;
      isRunning = mapped.isRunning;
    } else {
      this.analogRunning = false;

      const keyLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
      const keyRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');
      const keyRun = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

      const dir =
        (keyRight ? 1 : 0) -
        (keyLeft ? 1 : 0) +
        (gamepad.dpadRight ? 1 : 0) -
        (gamepad.dpadLeft ? 1 : 0);

      if (dir !== 0) {
        moveSign = dir > 0 ? 1 : -1;
        isRunning = keyRun || gamepad.dpadRun;
        targetSpeed = moveSign * (isRunning ? RUN_MAX_SPEED : WALK_MAX_SPEED);
      }
    }

    const keyJumpHeld =
      this.keys.has('Space') || this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const jumpHeld = keyJumpHeld || this.touchJumpHeld || gamepad.jumpHeld;
    const jumpPressed = this.keyJumpQueued || this.touchJumpQueued || gamepad.jumpPressed;

    this.keyJumpQueued = false;
    this.touchJumpQueued = false;

    return {
      targetSpeed,
      moveSign,
      isRunning,
      jumpPressed,
      jumpHeld,
      menuPressed,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  private mapAnalogAxis(rawAxis: number): {
    targetSpeed: number;
    moveSign: -1 | 0 | 1;
    isRunning: boolean;
  } {
    const moveSign: -1 | 0 | 1 = rawAxis > 0 ? 1 : -1;
    const mag = Math.min(1, Math.abs(rawAxis));

    const threshold = this.analogRunning ? RUN_THRESHOLD_EXIT : RUN_THRESHOLD_ENTER;
    this.analogRunning = mag >= threshold;

    if (this.analogRunning) {
      const span = Math.max(1 - RUN_THRESHOLD_EXIT, 0.001);
      const t = Math.max(0, Math.min(1, (mag - RUN_THRESHOLD_EXIT) / span));
      const speed = RUN_MIN_SPEED + (RUN_MAX_SPEED - RUN_MIN_SPEED) * t;
      return {
        targetSpeed: moveSign * speed,
        moveSign,
        isRunning: true,
      };
    }

    const span = Math.max(RUN_THRESHOLD_ENTER - ANALOG_DEADZONE, 0.001);
    const t = Math.max(0, Math.min(1, (mag - ANALOG_DEADZONE) / span));
    const speed = WALK_MIN_SPEED + (WALK_MAX_SPEED - WALK_MIN_SPEED) * t;
    return {
      targetSpeed: moveSign * speed,
      moveSign,
      isRunning: false,
    };
  }

  private readGamepad(): {
    stickX: number;
    dpadLeft: boolean;
    dpadRight: boolean;
    dpadRun: boolean;
    jumpHeld: boolean;
    jumpPressed: boolean;
  } {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const candidate of pads) {
      if (candidate && candidate.connected) {
        pad = candidate;
        break;
      }
    }

    if (!pad) {
      this.gamepadJumpPrev = false;
      return {
        stickX: 0,
        dpadLeft: false,
        dpadRight: false,
        dpadRun: false,
        jumpHeld: false,
        jumpPressed: false,
      };
    }

    const isPressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
    const stickX = pad.axes[0] ?? 0;
    const dpadLeft = isPressed(14);
    const dpadRight = isPressed(15);
    const dpadRun = isPressed(7) || isPressed(6) || isPressed(5) || isPressed(4) || isPressed(2);
    const jumpHeld = isPressed(0);
    const jumpPressed = jumpHeld && !this.gamepadJumpPrev;
    this.gamepadJumpPrev = jumpHeld;

    return {
      stickX,
      dpadLeft,
      dpadRight,
      dpadRun,
      jumpHeld,
      jumpPressed,
    };
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled) {
      return;
    }

    if (PREVENT_DEFAULT_CODES.has(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Escape' && !e.repeat) {
      this.menuQueued = true;
      return;
    }

    if (
      (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') &&
      !e.repeat
    ) {
      this.keyJumpQueued = true;
    }

    this.keys.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.keyJumpQueued = false;
    this.touchAxis = 0;
    this.touchJumpHeld = false;
    this.touchJumpQueued = false;
    this.gamepadJumpPrev = false;
    this.analogRunning = false;
  };
}

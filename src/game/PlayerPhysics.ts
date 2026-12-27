import type { BlockDef } from '../levels/levelTypes';
import type { InputState } from './InputController';

export const PLAYER_WIDTH = 0.65;
export const PLAYER_HEIGHT = 1.8;

const GRAVITY = 26;
const JUMP_VELOCITY = 10.6;
const JUMP_CUT_GRAVITY_MULT = 2.5;
const FALL_GRAVITY_MULT = 1.25;
const MAX_FALL_SPEED = 18;

const GROUND_ACCEL = 28;
const GROUND_DECEL = 32;
const AIR_ACCEL = 18;
const AIR_DECEL = 10;

const COYOTE_TIME = 0.11;
const JUMP_BUFFER_TIME = 0.11;
const RUN_LEAN_RAD = 0.14;
const LEAN_SPEED_THRESHOLD = 2.2;
const LEAN_SMOOTHING = 12;

const MAX_STEP_DT = 1 / 60;
const EPS = 0.001;

export interface PlayerState {
  /** Horizontal center position in world units. */
  x: number;
  /** Bottom (feet) position in world units. */
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  facing: 1 | -1;
  isRunning: boolean;
  /** Visual Z rotation in radians (negative leans right, positive leans left). */
  leanAngle: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
}

export class PlayerPhysics {
  readonly state: PlayerState;

  constructor(spawnX: number, spawnY: number) {
    this.state = {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      grounded: false,
      facing: 1,
      isRunning: false,
      leanAngle: 0,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
    };
  }

  reset(spawnX: number, spawnY: number): void {
    this.state.x = spawnX;
    this.state.y = spawnY;
    this.state.vx = 0;
    this.state.vy = 0;
    this.state.grounded = false;
    this.state.facing = 1;
    this.state.isRunning = false;
    this.state.leanAngle = 0;
    this.state.coyoteTimer = 0;
    this.state.jumpBufferTimer = 0;
  }

  step(dt: number, input: InputState, blocks: readonly BlockDef[]): void {
    if (dt <= 0) {
      return;
    }

    if (input.moveSign !== 0) {
      this.state.facing = input.moveSign;
    }

    if (input.jumpPressed) {
      this.state.jumpBufferTimer = JUMP_BUFFER_TIME;
    }

    let remaining = dt;
    while (remaining > 0) {
      const stepDt = Math.min(remaining, MAX_STEP_DT);
      this.integrateStep(stepDt, input, blocks);
      remaining -= stepDt;
    }
  }

  private integrateStep(dt: number, input: InputState, blocks: readonly BlockDef[]): void {
    const s = this.state;

    // Horizontal acceleration / deceleration
    const accel = s.grounded
      ? input.moveSign !== 0
        ? GROUND_ACCEL
        : GROUND_DECEL
      : input.moveSign !== 0
        ? AIR_ACCEL
        : AIR_DECEL;
    s.vx = moveToward(s.vx, input.targetSpeed, accel * dt);

    // Coyote time and jump buffer timers
    if (s.grounded) {
      s.coyoteTimer = COYOTE_TIME;
    } else {
      s.coyoteTimer = Math.max(0, s.coyoteTimer - dt);
    }

    if (s.jumpBufferTimer > 0 && s.coyoteTimer > 0) {
      s.vy = JUMP_VELOCITY;
      s.grounded = false;
      s.coyoteTimer = 0;
      s.jumpBufferTimer = 0;
    } else {
      s.jumpBufferTimer = Math.max(0, s.jumpBufferTimer - dt);
    }

    // Variable jump height & fall gravity
    let gravity = GRAVITY;
    if (s.vy > 0 && !input.jumpHeld) {
      gravity = GRAVITY * JUMP_CUT_GRAVITY_MULT;
    } else if (s.vy < 0) {
      gravity = GRAVITY * FALL_GRAVITY_MULT;
    }
    s.vy = Math.max(s.vy - gravity * dt, -MAX_FALL_SPEED);

    const halfW = PLAYER_WIDTH * 0.5;

    // Move & resolve X axis
    s.x += s.vx * dt;
    for (const block of blocks) {
      const overlapY =
        s.y + PLAYER_HEIGHT - EPS > block.y && s.y + EPS < block.y + block.height;
      if (!overlapY) {
        continue;
      }

      const left = s.x - halfW;
      const right = s.x + halfW;
      if (right > block.x && left < block.x + block.width) {
        if (s.vx > 0) {
          s.x = block.x - halfW;
          s.vx = 0;
        } else if (s.vx < 0) {
          s.x = block.x + block.width + halfW;
          s.vx = 0;
        }
      }
    }

    // Move & resolve Y axis
    s.y += s.vy * dt;
    s.grounded = false;
    for (const block of blocks) {
      const overlapX =
        s.x + halfW - EPS > block.x && s.x - halfW + EPS < block.x + block.width;
      if (!overlapX) {
        continue;
      }

      if (s.y + PLAYER_HEIGHT > block.y && s.y < block.y + block.height) {
        if (s.vy <= 0) {
          s.y = block.y + block.height;
          s.vy = 0;
          s.grounded = true;
        } else {
          s.y = block.y - PLAYER_HEIGHT;
          s.vy = 0;
        }
      }
    }

    // Running state & smooth forward lean
    s.isRunning = input.isRunning && Math.abs(s.vx) > LEAN_SPEED_THRESHOLD;
    const targetLean = s.isRunning ? -s.facing * RUN_LEAN_RAD : 0;
    const blend = 1 - Math.exp(-LEAN_SMOOTHING * dt);
    s.leanAngle += (targetLean - s.leanAngle) * blend;
  }
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) {
    return target;
  }
  return current + Math.sign(target - current) * maxDelta;
}

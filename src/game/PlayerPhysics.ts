import type { BlockDef } from '../levels/levelTypes';
import type { InputState } from './InputController';
import { getRectWorldAABB } from './rectGeometry';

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

const MAX_WALKABLE_SLOPE_DEG = 50;
const MIN_FLOOR_NORMAL_Y = Math.cos((MAX_WALKABLE_SLOPE_DEG * Math.PI) / 180);
const SOLVE_ITERATIONS = 3;
const SLOPE_STICK_FALL = 0.25;

const MAX_STEP_DT = 1 / 60;

export interface PlayerState {
  /** Horizontal center position in world units. */
  x: number;
  /** Bottom (feet) position in world units. */
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  groundNormalX: number;
  groundNormalY: number;
  facing: 1 | -1;
  isRunning: boolean;
  /** Visual Z rotation in radians (negative leans right, positive leans left). */
  leanAngle: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
}

interface SatContact {
  nx: number;
  ny: number;
  pen: number;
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
      groundNormalX: 0,
      groundNormalY: 1,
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
    this.state.groundNormalX = 0;
    this.state.groundNormalY = 1;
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
    const wasGrounded = s.grounded;
    const prevGroundNX = s.groundNormalX;
    const prevGroundNY = s.groundNormalY;

    // Horizontal acceleration / deceleration
    const accel = wasGrounded
      ? input.moveSign !== 0
        ? GROUND_ACCEL
        : GROUND_DECEL
      : input.moveSign !== 0
        ? AIR_ACCEL
        : AIR_DECEL;
    s.vx = moveToward(s.vx, input.targetSpeed, accel * dt);

    // Coyote time and jump buffer timers
    if (wasGrounded) {
      s.coyoteTimer = COYOTE_TIME;
    } else {
      s.coyoteTimer = Math.max(0, s.coyoteTimer - dt);
    }

    let jumpedThisStep = false;
    if (s.jumpBufferTimer > 0 && s.coyoteTimer > 0) {
      s.vy = JUMP_VELOCITY;
      s.grounded = false;
      s.groundNormalX = 0;
      s.groundNormalY = 1;
      s.coyoteTimer = 0;
      s.jumpBufferTimer = 0;
      jumpedThisStep = true;
    } else {
      s.jumpBufferTimer = Math.max(0, s.jumpBufferTimer - dt);
    }

    const onWalkableSlope =
      wasGrounded &&
      !jumpedThisStep &&
      prevGroundNY >= MIN_FLOOR_NORMAL_Y &&
      prevGroundNY < 0.9999;
    const idleOnSlope = onWalkableSlope && input.moveSign === 0 && Math.abs(s.vx) < 0.05;

    if (idleOnSlope) {
      // Keep hero rock-solid when standing still on a slope without creeping downhill.
      s.vx = 0;
      s.vy = 0;
    } else if (onWalkableSlope) {
      // Move smoothly along the slope tangent, plus tiny downward pull so descents stay glued.
      const tx = prevGroundNY;
      const ty = -prevGroundNX;
      s.x += tx * s.vx * dt;
      s.y += ty * s.vx * dt - SLOPE_STICK_FALL * dt;
      s.vy = Math.max(s.vy - GRAVITY * dt, -MAX_FALL_SPEED);
    } else {
      let gravity = GRAVITY;
      if (s.vy > 0 && !input.jumpHeld) {
        gravity = GRAVITY * JUMP_CUT_GRAVITY_MULT;
      } else if (s.vy < 0) {
        gravity = GRAVITY * FALL_GRAVITY_MULT;
      }
      s.vy = Math.max(s.vy - gravity * dt, -MAX_FALL_SPEED);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }

    // Resolve OBB collisions iteratively (walkable floors before walls/ceilings to prevent seam snags)
    s.grounded = false;
    s.groundNormalX = 0;
    s.groundNormalY = 1;

    const halfW = PLAYER_WIDTH * 0.5;
    const halfH = PLAYER_HEIGHT * 0.5;

    for (let iter = 0; iter < SOLVE_ITERATIONS; iter++) {
      let resolvedAny = false;
      const floorIndices: number[] = [];
      const wallIndices: number[] = [];

      const heroMinX = s.x - halfW;
      const heroMaxX = s.x + halfW;
      const heroMinY = s.y;
      const heroMaxY = s.y + PLAYER_HEIGHT;

      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        const aabb = getRectWorldAABB(block);
        if (
          heroMaxX <= aabb.minX ||
          heroMinX >= aabb.maxX ||
          heroMaxY <= aabb.minY ||
          heroMinY >= aabb.maxY
        ) {
          continue;
        }
        const contact = testHeroVsBlockSAT(s.x, s.y + halfH, halfW, halfH, block);
        if (!contact) {
          continue;
        }
        if (contact.ny >= MIN_FLOOR_NORMAL_Y) {
          floorIndices.push(i);
        } else {
          wallIndices.push(i);
        }
      }

      if (floorIndices.length === 0 && wallIndices.length === 0) {
        break;
      }

      const orderedIndices = floorIndices.concat(wallIndices);
      for (const idx of orderedIndices) {
        const block = blocks[idx];
        const contact = testHeroVsBlockSAT(s.x, s.y + halfH, halfW, halfH, block);
        if (!contact) {
          continue;
        }

        resolvedAny = true;
        s.x += contact.nx * contact.pen;
        s.y += contact.ny * contact.pen;

        if (contact.ny >= MIN_FLOOR_NORMAL_Y) {
          if (s.vy <= 0.1) {
            s.grounded = true;
            s.groundNormalX = contact.nx;
            s.groundNormalY = contact.ny;
            s.vy = 0;
            if (input.moveSign === 0 && Math.abs(s.vx) < 0.05) {
              s.vx = 0;
            }
          }
        } else {
          const vn = s.vx * contact.nx + s.vy * contact.ny;
          if (vn < 0) {
            s.vx -= vn * contact.nx;
            s.vy -= vn * contact.ny;
          }
        }
      }

      if (!resolvedAny) {
        break;
      }
    }

    // Running state & smooth forward lean
    s.isRunning = input.isRunning && Math.abs(s.vx) > LEAN_SPEED_THRESHOLD;
    const targetLean = s.isRunning ? -s.facing * RUN_LEAN_RAD : 0;
    const blend = 1 - Math.exp(-LEAN_SMOOTHING * dt);
    s.leanAngle += (targetLean - s.leanAngle) * blend;
  }
}

function testHeroVsBlockSAT(
  heroCX: number,
  heroCY: number,
  heroHW: number,
  heroHH: number,
  block: BlockDef,
): SatContact | null {
  const blockHW = block.width * 0.5;
  const blockHH = block.height * 0.5;
  const blockCX = block.x + blockHW;
  const blockCY = block.y + blockHH;

  const dx = heroCX - blockCX;
  const dy = heroCY - blockCY;

  const rot = block.rotation ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const hasRotation = Math.abs(sin) > 1e-6;

  let minPen = Infinity;
  let bestNX = 0;
  let bestNY = 0;

  const checkAxis = (ax: number, ay: number): boolean => {
    const dist = dx * ax + dy * ay;
    const rh = Math.abs(ax) * heroHW + Math.abs(ay) * heroHH;
    const rb =
      Math.abs(ax * cos + ay * sin) * blockHW +
      Math.abs(ax * -sin + ay * cos) * blockHH;
    const pen = rh + rb - Math.abs(dist);
    if (pen <= 0) {
      return false;
    }
    if (pen < minPen) {
      minPen = pen;
      if (dist < 0) {
        bestNX = -ax;
        bestNY = -ay;
      } else {
        bestNX = ax;
        bestNY = ay;
      }
    }
    return true;
  };

  if (!checkAxis(1, 0)) return null;
  if (!checkAxis(0, 1)) return null;
  if (hasRotation) {
    if (!checkAxis(cos, sin)) return null;
    if (!checkAxis(-sin, cos)) return null;
  }

  return { nx: bestNX, ny: bestNY, pen: minPen };
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) {
    return target;
  }
  return current + Math.sign(target - current) * maxDelta;
}

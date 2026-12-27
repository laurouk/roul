import * as THREE from 'three';
import type { BoundsDef, CameraConfig } from '../levels/levelTypes';
import { PLAYER_HEIGHT, type PlayerState } from './PlayerPhysics';

const LOOK_AHEAD_FRACTION = 0.16;
const TARGET_Y_OFFSET = PLAYER_HEIGHT * 0.5 + 0.55;

const SPRING_OMEGA_X = 4.6;
const SPRING_ZETA_X = 0.78;
const SPRING_OMEGA_Y = 5.2;
const SPRING_ZETA_Y = 0.88;
const DISTANCE_RETURN_SPEED = 8;
const MAX_STEP_DT = 1 / 60;

const MIN_EDIT_DISTANCE = 3.6;
const MAX_EDIT_DISTANCE = 65;

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private readonly bounds: BoundsDef;
  private fov: number;
  private playDistance: number;
  private distance: number;

  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;

  constructor(config: CameraConfig, bounds: BoundsDef, width: number, height: number) {
    this.fov = config.fov;
    this.playDistance = config.distance;
    this.distance = config.distance;
    this.bounds = bounds;

    const aspect = Math.max(width, 1) / Math.max(height, 1);
    this.camera = new THREE.PerspectiveCamera(this.fov, aspect, 0.1, 120);
  }

  setDistance(distance: number): void {
    this.playDistance = Math.max(1, distance);
    this.distance = this.playDistance;
    this.applyTransform();
  }

  setFov(fov: number): void {
    this.fov = Math.max(10, Math.min(110, fov));
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(width, 1) / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  snapTo(player: PlayerState): void {
    this.distance = this.playDistance;
    const target = this.computeTarget(player);
    this.x = target.x;
    this.y = target.y;
    this.vx = 0;
    this.vy = 0;
    this.applyTransform();
  }

  update(dt: number, player: PlayerState): void {
    if (dt <= 0) {
      return;
    }

    let remaining = dt;
    while (remaining > 0) {
      const stepDt = Math.min(remaining, MAX_STEP_DT);

      if (Math.abs(this.distance - this.playDistance) < 0.001) {
        this.distance = this.playDistance;
      } else {
        const blend = 1 - Math.exp(-DISTANCE_RETURN_SPEED * stepDt);
        this.distance += (this.playDistance - this.distance) * blend;
      }

      const target = this.computeTarget(player);
      const ax =
        SPRING_OMEGA_X * SPRING_OMEGA_X * (target.x - this.x) -
        2 * SPRING_ZETA_X * SPRING_OMEGA_X * this.vx;
      const ay =
        SPRING_OMEGA_Y * SPRING_OMEGA_Y * (target.y - this.y) -
        2 * SPRING_ZETA_Y * SPRING_OMEGA_Y * this.vy;

      this.vx += ax * stepDt;
      this.vy += ay * stepDt;
      this.x += this.vx * stepDt;
      this.y += this.vy * stepDt;
      remaining -= stepDt;
    }

    this.applyTransform();
  }

  panByScreenDelta(dxPx: number, dyPx: number, width: number, height: number): void {
    const safeW = Math.max(width, 1);
    const safeH = Math.max(height, 1);
    const visH = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.fov * 0.5));
    const visW = visH * (safeW / safeH);

    this.x -= dxPx * (visW / safeW);
    this.y += dyPx * (visH / safeH);
    this.vx = 0;
    this.vy = 0;
    this.applyTransform();
  }

  zoomAtScreenPoint(
    zoomFactor: number,
    sx: number,
    sy: number,
    width: number,
    height: number,
  ): void {
    const before = this.screenToWorldOnPlane(sx, sy, 0, width, height);
    const nextDistance = Math.max(
      MIN_EDIT_DISTANCE,
      Math.min(MAX_EDIT_DISTANCE, this.distance * zoomFactor),
    );
    this.distance = nextDistance;
    const after = this.screenToWorldOnPlane(sx, sy, 0, width, height);

    if (before && after) {
      this.x += before.x - after.x;
      this.y += before.y - after.y;
    }
    this.vx = 0;
    this.vy = 0;
    this.applyTransform();
  }

  worldToScreen(
    wx: number,
    wy: number,
    wz: number,
    width: number,
    height: number,
  ): ScreenPoint {
    const depth = this.distance - wz;
    if (depth <= this.camera.near + 0.05) {
      return { x: 0, y: 0, visible: false };
    }

    const safeW = Math.max(width, 1);
    const safeH = Math.max(height, 1);
    const planeVisH = 2 * depth * Math.tan(THREE.MathUtils.degToRad(this.fov * 0.5));
    const planeVisW = planeVisH * (safeW / safeH);

    const sx = safeW * 0.5 + ((wx - this.x) / planeVisW) * safeW;
    const sy = safeH * 0.5 - ((wy - this.y) / planeVisH) * safeH;
    return { x: sx, y: sy, visible: true };
  }

  screenToWorldOnPlane(
    sx: number,
    sy: number,
    planeZ: number,
    width: number,
    height: number,
  ): { x: number; y: number } | null {
    const depth = this.distance - planeZ;
    if (depth <= this.camera.near + 0.05) {
      return null;
    }

    const safeW = Math.max(width, 1);
    const safeH = Math.max(height, 1);
    const planeVisH = 2 * depth * Math.tan(THREE.MathUtils.degToRad(this.fov * 0.5));
    const planeVisW = planeVisH * (safeW / safeH);

    return {
      x: this.x + ((sx - safeW * 0.5) / safeW) * planeVisW,
      y: this.y - ((sy - safeH * 0.5) / safeH) * planeVisH,
    };
  }

  private computeTarget(player: PlayerState): { x: number; y: number } {
    const visibleHeight =
      2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.fov * 0.5));
    const visibleWidth = visibleHeight * this.camera.aspect;

    const rawX = player.x + player.facing * (visibleWidth * LOOK_AHEAD_FRACTION);
    const rawY = player.y + TARGET_Y_OFFSET;

    return {
      x: clampToBounds(rawX, this.bounds.minX, this.bounds.maxX, visibleWidth * 0.5),
      y: clampToBounds(rawY, this.bounds.minY, this.bounds.maxY, visibleHeight * 0.5),
    };
  }

  private applyTransform(): void {
    this.camera.position.set(this.x, this.y, this.distance);
    this.camera.lookAt(this.x, this.y, 0);
  }
}

function clampToBounds(value: number, min: number, max: number, halfSpan: number): number {
  const clampedMin = min + halfSpan;
  const clampedMax = max - halfSpan;
  if (clampedMin > clampedMax) {
    return (min + max) * 0.5;
  }
  return Math.max(clampedMin, Math.min(clampedMax, value));
}

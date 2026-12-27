import * as THREE from 'three';
import type { BoundsDef, CameraConfig } from '../levels/levelTypes';
import { PLAYER_HEIGHT, type PlayerState } from './PlayerPhysics';

const LOOK_AHEAD_FRACTION = 0.16;
const TARGET_Y_OFFSET = PLAYER_HEIGHT * 0.5 + 0.55;

const SPRING_OMEGA_X = 4.6;
const SPRING_ZETA_X = 0.78;
const SPRING_OMEGA_Y = 5.2;
const SPRING_ZETA_Y = 0.88;
const MAX_STEP_DT = 1 / 60;

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;

  private readonly bounds: BoundsDef;
  private fov: number;
  private distance: number;

  private x = 0;
  private y = 0;
  private vx = 0;
  private vy = 0;

  constructor(config: CameraConfig, bounds: BoundsDef, width: number, height: number) {
    this.fov = config.fov;
    this.distance = config.distance;
    this.bounds = bounds;

    const aspect = Math.max(width, 1) / Math.max(height, 1);
    this.camera = new THREE.PerspectiveCamera(this.fov, aspect, 0.1, 100);
  }

  setDistance(distance: number): void {
    this.distance = Math.max(1, distance);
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

    const target = this.computeTarget(player);
    let remaining = dt;
    while (remaining > 0) {
      const stepDt = Math.min(remaining, MAX_STEP_DT);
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

  private computeTarget(player: PlayerState): { x: number; y: number } {
    const visibleHeight = 2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.fov * 0.5));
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

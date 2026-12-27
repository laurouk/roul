export interface Rect2D {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface WorldAABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const DEG_TO_RAD = Math.PI / 180;
const HALF_PI = Math.PI * 0.5;

export function getRectCenter(r: Rect2D): { cx: number; cy: number } {
  return {
    cx: r.x + r.width * 0.5,
    cy: r.y + r.height * 0.5,
  };
}

/** Returns world-space corners in order [BL, BR, TR, TL]. */
export function getRectCorners(r: Rect2D): [Point2D, Point2D, Point2D, Point2D] {
  const { cx, cy } = getRectCenter(r);
  const hw = r.width * 0.5;
  const hh = r.height * 0.5;
  const rot = r.rotation ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);

  const ux = cos * hw;
  const uy = sin * hw;
  const vx = -sin * hh;
  const vy = cos * hh;

  return [
    { x: cx - ux - vx, y: cy - uy - vy },
    { x: cx + ux - vx, y: cy + uy - vy },
    { x: cx + ux + vx, y: cy + uy + vy },
    { x: cx - ux + vx, y: cy - uy + vy },
  ];
}

export function getRectWorldAABB(r: Rect2D): WorldAABB {
  const { cx, cy } = getRectCenter(r);
  const hw = r.width * 0.5;
  const hh = r.height * 0.5;
  const rot = r.rotation ?? 0;
  const absCos = Math.abs(Math.cos(rot));
  const absSin = Math.abs(Math.sin(rot));

  const extX = absCos * hw + absSin * hh;
  const extY = absSin * hw + absCos * hh;

  return {
    minX: cx - extX,
    maxX: cx + extX,
    minY: cy - extY,
    maxY: cy + extY,
  };
}

export function pointInRect(px: number, py: number, r: Rect2D): boolean {
  const { cx, cy } = getRectCenter(r);
  const dx = px - cx;
  const dy = py - cy;
  const rot = r.rotation ?? 0;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);

  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;

  return Math.abs(lx) <= r.width * 0.5 && Math.abs(ly) <= r.height * 0.5;
}

/** Normalizes angle to (-π, π] and snaps to multiples of 90° when within thresholdDeg. */
export function snapAngle(rad: number, thresholdDeg = 3): number {
  let a = rad;
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;

  const nearest = Math.round(a / HALF_PI) * HALF_PI;
  if (Math.abs(a - nearest) <= thresholdDeg * DEG_TO_RAD) {
    if (Math.abs(nearest + Math.PI) < 1e-6) {
      return Math.PI;
    }
    return nearest === 0 ? 0 : nearest;
  }
  return a;
}

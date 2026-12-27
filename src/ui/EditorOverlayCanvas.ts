import type { CameraRig, ScreenPoint } from '../game/CameraRig';
import { PLAYER_HEIGHT, PLAYER_WIDTH, type PlayerState } from '../game/PlayerPhysics';
import { getRectCenter, getRectCorners, type Rect2D } from '../game/rectGeometry';
import { getSolidRect, getVisualRect, isSolidBlock } from '../levels/blockCatalog';
import type { LevelData } from '../levels/levelTypes';

export type ActiveHandleKind = 'move' | 'rotate-scale' | null;

export interface BlockHandlesScreen {
  visible: boolean;
  centerPx: ScreenPoint;
  topMidPx: ScreenPoint;
  stemStartPx: ScreenPoint;
  rotHandlePx: ScreenPoint;
}

export const MOVE_HANDLE_RADIUS = 16;
export const ROTATE_HANDLE_RADIUS = 15;
const STEM_CLEARANCE_PX = 34;
const MIN_STEM_DIST_PX = 56;
const MAX_PIXEL_RATIO = 2;

export function computeBlockHandles(
  rect: Rect2D,
  z: number,
  cameraRig: CameraRig,
  width: number,
  height: number,
): BlockHandlesScreen {
  const { cx, cy } = getRectCenter(rect);
  const rot = rect.rotation ?? 0;
  const hh = rect.height * 0.5;
  const topMidX = cx - Math.sin(rot) * hh;
  const topMidY = cy + Math.cos(rot) * hh;

  const centerPx = cameraRig.worldToScreen(cx, cy, z, width, height);
  const topMidPx = cameraRig.worldToScreen(topMidX, topMidY, z, width, height);

  if (!centerPx.visible || !topMidPx.visible) {
    return {
      visible: false,
      centerPx,
      topMidPx,
      stemStartPx: centerPx,
      rotHandlePx: centerPx,
    };
  }

  // Screen Y points downward, so world local-up (-sin(r), cos(r)) becomes (-sin(r), -cos(r)).
  const upPxX = -Math.sin(rot);
  const upPxY = -Math.cos(rot);
  const rawTopDist = Math.hypot(topMidPx.x - centerPx.x, topMidPx.y - centerPx.y);
  const stemDist = Math.max(rawTopDist + STEM_CLEARANCE_PX, MIN_STEM_DIST_PX);

  return {
    visible: true,
    centerPx,
    topMidPx,
    stemStartPx: rawTopDist < 12 ? centerPx : topMidPx,
    rotHandlePx: {
      x: centerPx.x + upPxX * stemDist,
      y: centerPx.y + upPxY * stemDist,
      visible: true,
    },
  };
}

export interface OverlayRenderOptions {
  showColliders: boolean;
  editMode: boolean;
  selectedIndex: number | null;
  activeHandle: ActiveHandleKind;
  level: LevelData;
  player: Readonly<PlayerState>;
  cameraRig: CameraRig;
}

export class EditorOverlayCanvas {
  private readonly container: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private cssWidth = 1;
  private cssHeight = 1;

  constructor(container: HTMLElement, width: number, height: number) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'editor-overlay-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d');
    container.appendChild(this.canvas);
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    this.cssWidth = Math.max(1, width);
    this.cssHeight = Math.max(1, height);
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

    this.canvas.width = Math.round(this.cssWidth * dpr);
    this.canvas.height = Math.round(this.cssHeight * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear(): void {
    this.ctx?.clearRect(0, 0, this.cssWidth, this.cssHeight);
  }

  render(options: OverlayRenderOptions): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, this.cssWidth, this.cssHeight);

    const { showColliders, editMode, selectedIndex, activeHandle, level, player, cameraRig } =
      options;
    if (!showColliders && !editMode) {
      return;
    }

    const w = this.cssWidth;
    const h = this.cssHeight;

    if (showColliders) {
      // Strictly inner solid contours for midground blocks (excluding visual overhang)
      for (const item of level.items) {
        if (!isSolidBlock(item)) {
          continue;
        }
        drawProjectedRect(
          ctx,
          getSolidRect(item),
          0,
          cameraRig,
          w,
          h,
          'rgba(37, 99, 235, 0.22)',
          '#2563eb',
          2,
        );
      }

      // Hero upright physics hitbox — red semi-transparent fill + fixed 2px outline
      drawProjectedRect(
        ctx,
        {
          x: player.x - PLAYER_WIDTH * 0.5,
          y: player.y,
          width: PLAYER_WIDTH,
          height: PLAYER_HEIGHT,
          rotation: 0,
        },
        0,
        cameraRig,
        w,
        h,
        'rgba(220, 38, 38, 0.26)',
        '#dc2626',
        2,
      );
    }

    if (editMode && selectedIndex !== null) {
      const item = level.items[selectedIndex];
      if (item) {
        const z = isSolidBlock(item) ? 0 : item.z;
        const solidRect = getSolidRect(item);
        const visualRect = getVisualRect(item);

        // Faint dashed outline showing the outer overhang boundary
        ctx.save();
        ctx.setLineDash([4, 4]);
        drawProjectedRect(ctx, visualRect, z, cameraRig, w, h, null, 'rgba(217, 119, 6, 0.65)', 1);
        ctx.restore();

        // Crisp amber selection outline around the solid inner rect (white halo for readability)
        drawProjectedRect(ctx, solidRect, z, cameraRig, w, h, null, 'rgba(255, 255, 255, 0.9)', 4);
        drawProjectedRect(ctx, solidRect, z, cameraRig, w, h, null, '#f59e0b', 2);

        const handles = computeBlockHandles(solidRect, z, cameraRig, w, h);
        if (handles.visible) {
          drawStem(ctx, handles.stemStartPx, handles.rotHandlePx);
          drawMoveHandle(ctx, handles.centerPx, activeHandle === 'move');
          drawRotateScaleHandle(ctx, handles.rotHandlePx, activeHandle === 'rotate-scale');
        }
      }
    }
  }

  dispose(): void {
    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}

function drawProjectedRect(
  ctx: CanvasRenderingContext2D,
  rect: Rect2D,
  z: number,
  cameraRig: CameraRig,
  width: number,
  height: number,
  fillStyle: string | null,
  strokeStyle: string,
  lineWidth: number,
): void {
  const corners = getRectCorners(rect);
  const p0 = cameraRig.worldToScreen(corners[0].x, corners[0].y, z, width, height);
  const p1 = cameraRig.worldToScreen(corners[1].x, corners[1].y, z, width, height);
  const p2 = cameraRig.worldToScreen(corners[2].x, corners[2].y, z, width, height);
  const p3 = cameraRig.worldToScreen(corners[3].x, corners[3].y, z, width, height);
  if (!p0.visible || !p1.visible || !p2.visible || !p3.visible) {
    return;
  }

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.closePath();

  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawStem(ctx: CanvasRenderingContext2D, start: ScreenPoint, end: ScreenPoint): void {
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMoveHandle(ctx: CanvasRenderingContext2D, center: ScreenPoint, active: boolean): void {
  ctx.beginPath();
  ctx.arc(center.x, center.y, MOVE_HANDLE_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = active ? '#fff7ed' : 'rgba(255, 255, 255, 0.95)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = active ? '#d97706' : '#1c2026';
  ctx.stroke();

  // Simple 4-way cross-arrow glyph
  const arm = 7.5;
  const tip = 2.8;
  ctx.strokeStyle = active ? '#d97706' : '#1c2026';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(center.x - arm, center.y);
  ctx.lineTo(center.x + arm, center.y);
  ctx.moveTo(center.x, center.y - arm);
  ctx.lineTo(center.x, center.y + arm);

  ctx.moveTo(center.x - arm + tip, center.y - tip);
  ctx.lineTo(center.x - arm, center.y);
  ctx.lineTo(center.x - arm + tip, center.y + tip);

  ctx.moveTo(center.x + arm - tip, center.y - tip);
  ctx.lineTo(center.x + arm, center.y);
  ctx.lineTo(center.x + arm - tip, center.y + tip);

  ctx.moveTo(center.x - tip, center.y - arm + tip);
  ctx.lineTo(center.x, center.y - arm);
  ctx.lineTo(center.x + tip, center.y - arm + tip);

  ctx.moveTo(center.x - tip, center.y + arm - tip);
  ctx.lineTo(center.x, center.y + arm);
  ctx.lineTo(center.x + tip, center.y + arm - tip);
  ctx.stroke();
}

function drawRotateScaleHandle(
  ctx: CanvasRenderingContext2D,
  center: ScreenPoint,
  active: boolean,
): void {
  ctx.beginPath();
  ctx.arc(center.x, center.y, ROTATE_HANDLE_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = active ? '#fef3c7' : 'rgba(255, 255, 255, 0.95)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = active ? '#b45309' : '#d97706';
  ctx.stroke();

  // Curved rotation arrow glyph
  const r = 6.5;
  ctx.strokeStyle = active ? '#92400e' : '#d97706';
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.arc(center.x, center.y, r, -Math.PI * 0.75, Math.PI * 0.65);
  ctx.stroke();

  const endAngle = Math.PI * 0.65;
  const ax = center.x + Math.cos(endAngle) * r;
  const ay = center.y + Math.sin(endAngle) * r;
  ctx.beginPath();
  ctx.moveTo(ax + 3.4, ay + 0.4);
  ctx.lineTo(ax, ay);
  ctx.lineTo(ax + 0.8, ay - 3.6);
  ctx.stroke();

  // Center dot hints at scale/pivot handle
  ctx.beginPath();
  ctx.arc(center.x, center.y, 1.7, 0, Math.PI * 2);
  ctx.fillStyle = active ? '#92400e' : '#d97706';
  ctx.fill();
}

import { getRectCenter, pointInRect, snapAngle, type Rect2D } from './rectGeometry';
import type { LevelScene } from '../scenes/LevelScene';
import {
  computeBlockHandles,
  type ActiveHandleKind,
  type SelectedBlockRef,
} from '../ui/EditorOverlayCanvas';

const HANDLE_HIT_RADIUS_PX = 26;
const PAN_THRESHOLD_PX = 7;
const CYCLE_TAP_RADIUS_PX = 14;
const MIN_RECT_SIZE = 0.25;
const MAX_RECT_SIZE = 60;
const WHEEL_ZOOM_SENSITIVITY = 0.0014;
const SNAP_THRESHOLD_DEG = 3;

interface PointerPos {
  x: number;
  y: number;
}

interface PinchState {
  midX: number;
  midY: number;
  dist: number;
}

interface MoveDragState {
  mode: 'move';
  pointerId: number;
  ref: SelectedBlockRef;
  z: number;
  offsetX: number;
  offsetY: number;
  changed: boolean;
}

interface RotateScaleDragState {
  mode: 'rotate-scale';
  pointerId: number;
  ref: SelectedBlockRef;
  z: number;
  startCX: number;
  startCY: number;
  startWidth: number;
  startHeight: number;
  startRotation: number;
  startAngle: number;
  startDist: number;
  changed: boolean;
}

interface PendingPanState {
  mode: 'pending-pan';
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
}

interface PanState {
  mode: 'pan';
  pointerId: number;
  lastX: number;
  lastY: number;
}

type DragState =
  | { mode: 'none' }
  | { mode: 'pinch' }
  | MoveDragState
  | RotateScaleDragState
  | PendingPanState
  | PanState;

export class LevelEditor {
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: LevelScene;
  private readonly onDraftChange: () => void;

  private enabled = false;
  private selected: SelectedBlockRef | null = null;
  private drag: DragState = { mode: 'none' };

  private readonly pointers = new Map<number, PointerPos>();
  private prevPinch: PinchState | null = null;
  private lastTap: { x: number; y: number } | null = null;

  constructor(canvas: HTMLCanvasElement, scene: LevelScene, onDraftChange: () => void) {
    this.canvas = canvas;
    this.scene = scene;
    this.onDraftChange = onDraftChange;

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('lostpointercapture', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('blur', this.handleBlur);
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      return;
    }
    this.enabled = enabled;
    if (!enabled) {
      this.finishActiveDragIfChanged();
      this.drag = { mode: 'none' };
      this.pointers.clear();
      this.prevPinch = null;
      this.selected = null;
      this.lastTap = null;
    }
  }

  getSelected(): SelectedBlockRef | null {
    return this.selected;
  }

  getActiveHandle(): ActiveHandleKind {
    if (this.drag.mode === 'move') return 'move';
    if (this.drag.mode === 'rotate-scale') return 'rotate-scale';
    return null;
  }

  clearSelection(): void {
    this.selected = null;
    this.lastTap = null;
    this.finishActiveDragIfChanged();
    this.drag = { mode: 'none' };
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('lostpointercapture', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('blur', this.handleBlur);
  }

  private getCanvasLocal(e: PointerEvent | WheelEvent): { x: number; y: number; w: number; h: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      w: Math.max(1, rect.width),
      h: Math.max(1, rect.height),
    };
  }

  private getTarget(ref: SelectedBlockRef): { rect: Rect2D; z: number } | null {
    const level = this.scene.getLevelData();
    if (ref.kind === 'block') {
      const rect = level.blocks[ref.index];
      return rect ? { rect, z: 0 } : null;
    }
    const rect = level.decor[ref.index];
    return rect ? { rect, z: rect.z } : null;
  }

  private finishActiveDragIfChanged(): void {
    if (
      (this.drag.mode === 'move' || this.drag.mode === 'rotate-scale') &&
      this.drag.changed
    ) {
      this.drag.changed = false;
      this.onDraftChange();
    }
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.enabled) {
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }

    const { x, y, w, h } = this.getCanvasLocal(e);
    this.pointers.set(e.pointerId, { x, y });
    this.canvas.setPointerCapture?.(e.pointerId);

    if (this.pointers.size >= 2) {
      this.finishActiveDragIfChanged();
      this.drag = { mode: 'pinch' };
      this.prevPinch = this.computePinchState();
      return;
    }

    // Check selected block's handles first
    if (this.selected) {
      const target = this.getTarget(this.selected);
      if (target) {
        const cameraRig = this.scene.getCameraRig();
        const handles = computeBlockHandles(target.rect, target.z, cameraRig, w, h);
        if (handles.visible) {
          const distMove = Math.hypot(x - handles.centerPx.x, y - handles.centerPx.y);
          const distRot = Math.hypot(x - handles.rotHandlePx.x, y - handles.rotHandlePx.y);

          if (distRot <= HANDLE_HIT_RADIUS_PX && distRot <= distMove) {
            const worldPt = cameraRig.screenToWorldOnPlane(x, y, target.z, w, h);
            if (worldPt) {
              const { cx, cy } = getRectCenter(target.rect);
              this.drag = {
                mode: 'rotate-scale',
                pointerId: e.pointerId,
                ref: this.selected,
                z: target.z,
                startCX: cx,
                startCY: cy,
                startWidth: target.rect.width,
                startHeight: target.rect.height,
                startRotation: target.rect.rotation ?? 0,
                startAngle: Math.atan2(worldPt.y - cy, worldPt.x - cx),
                startDist: Math.hypot(worldPt.x - cx, worldPt.y - cy),
                changed: false,
              };
              return;
            }
          }

          if (distMove <= HANDLE_HIT_RADIUS_PX) {
            const worldPt = cameraRig.screenToWorldOnPlane(x, y, target.z, w, h);
            if (worldPt) {
              const { cx, cy } = getRectCenter(target.rect);
              this.drag = {
                mode: 'move',
                pointerId: e.pointerId,
                ref: this.selected,
                z: target.z,
                offsetX: cx - worldPt.x,
                offsetY: cy - worldPt.y,
                changed: false,
              };
              return;
            }
          }
        }
      }
    }

    this.drag = {
      mode: 'pending-pan',
      pointerId: e.pointerId,
      startX: x,
      startY: y,
      lastX: x,
      lastY: y,
    };
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.enabled || !this.pointers.has(e.pointerId)) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }

    const { x, y, w, h } = this.getCanvasLocal(e);
    this.pointers.set(e.pointerId, { x, y });

    if (this.pointers.size >= 2) {
      const nextPinch = this.computePinchState();
      if (this.prevPinch && nextPinch) {
        const cameraRig = this.scene.getCameraRig();
        cameraRig.panByScreenDelta(
          nextPinch.midX - this.prevPinch.midX,
          nextPinch.midY - this.prevPinch.midY,
          w,
          h,
        );
        if (this.prevPinch.dist > 10 && nextPinch.dist > 10) {
          cameraRig.zoomAtScreenPoint(
            this.prevPinch.dist / nextPinch.dist,
            nextPinch.midX,
            nextPinch.midY,
            w,
            h,
          );
        }
      }
      this.prevPinch = nextPinch;
      return;
    }

    const cameraRig = this.scene.getCameraRig();

    if (this.drag.mode === 'move' && e.pointerId === this.drag.pointerId) {
      const target = this.getTarget(this.drag.ref);
      const worldPt = cameraRig.screenToWorldOnPlane(x, y, this.drag.z, w, h);
      if (target && worldPt) {
        const nextCX = worldPt.x + this.drag.offsetX;
        const nextCY = worldPt.y + this.drag.offsetY;
        target.rect.x = nextCX - target.rect.width * 0.5;
        target.rect.y = nextCY - target.rect.height * 0.5;
        this.drag.changed = true;
        this.scene.syncRectMesh(this.drag.ref.kind, this.drag.ref.index);
      }
      return;
    }

    if (this.drag.mode === 'rotate-scale' && e.pointerId === this.drag.pointerId) {
      const target = this.getTarget(this.drag.ref);
      const worldPt = cameraRig.screenToWorldOnPlane(x, y, this.drag.z, w, h);
      if (target && worldPt) {
        const dx = worldPt.x - this.drag.startCX;
        const dy = worldPt.y - this.drag.startCY;
        const curAngle = Math.atan2(dy, dx);
        const curDist = Math.hypot(dx, dy);

        const rawScale = curDist / Math.max(this.drag.startDist, 0.15);
        const minScale = MIN_RECT_SIZE / Math.min(this.drag.startWidth, this.drag.startHeight);
        const maxScale = MAX_RECT_SIZE / Math.max(this.drag.startWidth, this.drag.startHeight);
        const scale = Math.max(minScale, Math.min(maxScale, rawScale));

        const nextW = this.drag.startWidth * scale;
        const nextH = this.drag.startHeight * scale;
        target.rect.width = nextW;
        target.rect.height = nextH;
        target.rect.x = this.drag.startCX - nextW * 0.5;
        target.rect.y = this.drag.startCY - nextH * 0.5;
        target.rect.rotation = snapAngle(
          this.drag.startRotation + (curAngle - this.drag.startAngle),
          SNAP_THRESHOLD_DEG,
        );
        this.drag.changed = true;
        this.scene.syncRectMesh(this.drag.ref.kind, this.drag.ref.index);
      }
      return;
    }

    if (this.drag.mode === 'pending-pan' && e.pointerId === this.drag.pointerId) {
      const moved = Math.hypot(x - this.drag.startX, y - this.drag.startY);
      if (moved > PAN_THRESHOLD_PX) {
        cameraRig.panByScreenDelta(x - this.drag.lastX, y - this.drag.lastY, w, h);
        this.drag = {
          mode: 'pan',
          pointerId: e.pointerId,
          lastX: x,
          lastY: y,
        };
      }
      return;
    }

    if (this.drag.mode === 'pan' && e.pointerId === this.drag.pointerId) {
      cameraRig.panByScreenDelta(x - this.drag.lastX, y - this.drag.lastY, w, h);
      this.drag.lastX = x;
      this.drag.lastY = y;
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) {
      return;
    }
    const { x, y, w, h } = this.getCanvasLocal(e);
    this.pointers.delete(e.pointerId);

    if (this.drag.mode === 'pinch') {
      if (this.pointers.size < 2) {
        this.prevPinch = null;
        this.drag = { mode: 'none' };
      } else {
        this.prevPinch = this.computePinchState();
      }
      return;
    }

    if (
      (this.drag.mode === 'move' || this.drag.mode === 'rotate-scale') &&
      e.pointerId === this.drag.pointerId
    ) {
      this.finishActiveDragIfChanged();
      this.drag = { mode: 'none' };
      return;
    }

    if (
      this.drag.mode === 'pending-pan' &&
      e.pointerId === this.drag.pointerId &&
      e.type === 'pointerup'
    ) {
      this.selectAtScreenPoint(x, y, w, h);
      this.drag = { mode: 'none' };
      return;
    }

    if (
      (this.drag.mode === 'pan' || this.drag.mode === 'pending-pan') &&
      e.pointerId === this.drag.pointerId
    ) {
      this.drag = { mode: 'none' };
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    if (!this.enabled) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
    const { x, y, w, h } = this.getCanvasLocal(e);
    const zoomFactor = Math.exp(e.deltaY * WHEEL_ZOOM_SENSITIVITY);
    this.scene.getCameraRig().zoomAtScreenPoint(zoomFactor, x, y, w, h);
  };

  private readonly handleBlur = (): void => {
    this.finishActiveDragIfChanged();
    this.pointers.clear();
    this.prevPinch = null;
    this.drag = { mode: 'none' };
  };

  private computePinchState(): PinchState | null {
    const iter = this.pointers.values();
    const a = iter.next().value;
    const b = iter.next().value;
    if (!a || !b) {
      return null;
    }
    return {
      midX: (a.x + b.x) * 0.5,
      midY: (a.y + b.y) * 0.5,
      dist: Math.hypot(b.x - a.x, b.y - a.y),
    };
  }

  private selectAtScreenPoint(sx: number, sy: number, width: number, height: number): void {
    const level = this.scene.getLevelData();
    const cameraRig = this.scene.getCameraRig();

    const hits: Array<{ ref: SelectedBlockRef; z: number }> = [];

    for (let i = 0; i < level.decor.length; i++) {
      const d = level.decor[i];
      const pt = cameraRig.screenToWorldOnPlane(sx, sy, d.z, width, height);
      if (pt && pointInRect(pt.x, pt.y, d)) {
        hits.push({ ref: { kind: 'decor', index: i }, z: d.z });
      }
    }

    const midPt = cameraRig.screenToWorldOnPlane(sx, sy, 0, width, height);
    if (midPt) {
      for (let i = 0; i < level.blocks.length; i++) {
        if (pointInRect(midPt.x, midPt.y, level.blocks[i])) {
          hits.push({ ref: { kind: 'block', index: i }, z: 0 });
        }
      }
    }

    if (hits.length === 0) {
      this.selected = null;
      this.lastTap = null;
      return;
    }

    // Frontmost first (highest z), tie-break by later draw order (higher index).
    hits.sort((a, b) => {
      if (a.z !== b.z) {
        return b.z - a.z;
      }
      return b.ref.index - a.ref.index;
    });

    const isSameSpot =
      this.lastTap !== null &&
      Math.hypot(sx - this.lastTap.x, sy - this.lastTap.y) <= CYCLE_TAP_RADIUS_PX;

    if (isSameSpot && this.selected) {
      const currentIdx = hits.findIndex(
        (h) => h.ref.kind === this.selected!.kind && h.ref.index === this.selected!.index,
      );
      if (currentIdx !== -1) {
        this.selected = hits[(currentIdx + 1) % hits.length].ref;
        this.lastTap = { x: sx, y: sy };
        return;
      }
    }

    this.selected = hits[0].ref;
    this.lastTap = { x: sx, y: sy };
  }
}

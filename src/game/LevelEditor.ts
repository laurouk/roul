import { getSolidRect, getVisualRect, isSolidBlock } from '../levels/blockCatalog';
import type { LevelScene } from '../scenes/LevelScene';
import { computeBlockHandles, type ActiveHandleKind } from '../ui/EditorOverlayCanvas';
import { pointInRect, snapAngle } from './rectGeometry';

const HANDLE_HIT_RADIUS_PX = 26;
const PAN_THRESHOLD_PX = 7;
const CYCLE_TAP_RADIUS_PX = 14;
const MIN_SCALE = 0.25;
const MAX_SCALE = 8.0;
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
  index: number;
  z: number;
  offsetX: number;
  offsetY: number;
  changed: boolean;
}

interface RotateScaleDragState {
  mode: 'rotate-scale';
  pointerId: number;
  index: number;
  z: number;
  startCX: number;
  startCY: number;
  startScale: number;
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
  private selectedIndex: number | null = null;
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
      this.selectedIndex = null;
      this.lastTap = null;
    }
  }

  getSelectedIndex(): number | null {
    return this.selectedIndex;
  }

  getActiveHandle(): ActiveHandleKind {
    if (this.drag.mode === 'move') return 'move';
    if (this.drag.mode === 'rotate-scale') return 'rotate-scale';
    return null;
  }

  clearSelection(): void {
    this.selectedIndex = null;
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

  private getCanvasLocal(e: PointerEvent | WheelEvent): {
    x: number;
    y: number;
    w: number;
    h: number;
  } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      w: Math.max(1, rect.width),
      h: Math.max(1, rect.height),
    };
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
    if (this.selectedIndex !== null) {
      const item = this.scene.getLevelData().items[this.selectedIndex];
      if (item) {
        const z = isSolidBlock(item) ? 0 : item.z;
        const cameraRig = this.scene.getCameraRig();
        const handles = computeBlockHandles(getSolidRect(item), z, cameraRig, w, h);
        if (handles.visible) {
          const distMove = Math.hypot(x - handles.centerPx.x, y - handles.centerPx.y);
          const distRot = Math.hypot(x - handles.rotHandlePx.x, y - handles.rotHandlePx.y);

          if (distRot <= HANDLE_HIT_RADIUS_PX && distRot <= distMove) {
            const worldPt = cameraRig.screenToWorldOnPlane(x, y, z, w, h);
            if (worldPt) {
              this.drag = {
                mode: 'rotate-scale',
                pointerId: e.pointerId,
                index: this.selectedIndex,
                z,
                startCX: item.x,
                startCY: item.y,
                startScale: item.scale ?? 1,
                startRotation: item.rotation ?? 0,
                startAngle: Math.atan2(worldPt.y - item.y, worldPt.x - item.x),
                startDist: Math.hypot(worldPt.x - item.x, worldPt.y - item.y),
                changed: false,
              };
              return;
            }
          }

          if (distMove <= HANDLE_HIT_RADIUS_PX) {
            const worldPt = cameraRig.screenToWorldOnPlane(x, y, z, w, h);
            if (worldPt) {
              this.drag = {
                mode: 'move',
                pointerId: e.pointerId,
                index: this.selectedIndex,
                z,
                offsetX: item.x - worldPt.x,
                offsetY: item.y - worldPt.y,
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
      const item = this.scene.getLevelData().items[this.drag.index];
      const worldPt = cameraRig.screenToWorldOnPlane(x, y, this.drag.z, w, h);
      if (item && worldPt) {
        item.x = worldPt.x + this.drag.offsetX;
        item.y = worldPt.y + this.drag.offsetY;
        this.drag.changed = true;
        this.scene.syncItemVisual(this.drag.index);
      }
      return;
    }

    if (this.drag.mode === 'rotate-scale' && e.pointerId === this.drag.pointerId) {
      const item = this.scene.getLevelData().items[this.drag.index];
      const worldPt = cameraRig.screenToWorldOnPlane(x, y, this.drag.z, w, h);
      if (item && worldPt) {
        const dx = worldPt.x - this.drag.startCX;
        const dy = worldPt.y - this.drag.startCY;
        const curAngle = Math.atan2(dy, dx);
        const curDist = Math.hypot(dx, dy);

        const nextScale = this.drag.startScale * (curDist / Math.max(this.drag.startDist, 0.15));
        item.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
        item.rotation = snapAngle(
          this.drag.startRotation + (curAngle - this.drag.startAngle),
          SNAP_THRESHOLD_DEG,
        );
        this.drag.changed = true;
        this.scene.syncItemVisual(this.drag.index);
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
    const items = this.scene.getLevelData().items;
    const cameraRig = this.scene.getCameraRig();

    const hits: Array<{ index: number; z: number }> = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const z = isSolidBlock(item) ? 0 : item.z;
      const pt = cameraRig.screenToWorldOnPlane(sx, sy, z, width, height);
      if (pt && pointInRect(pt.x, pt.y, getVisualRect(item))) {
        hits.push({ index: i, z });
      }
    }

    if (hits.length === 0) {
      this.selectedIndex = null;
      this.lastTap = null;
      return;
    }

    // Frontmost first (highest z), tie-break by later draw order (higher index).
    hits.sort((a, b) => {
      if (a.z !== b.z) {
        return b.z - a.z;
      }
      return b.index - a.index;
    });

    const isSameSpot =
      this.lastTap !== null &&
      Math.hypot(sx - this.lastTap.x, sy - this.lastTap.y) <= CYCLE_TAP_RADIUS_PX;

    if (isSameSpot && this.selectedIndex !== null) {
      const currentIdx = hits.findIndex((h) => h.index === this.selectedIndex);
      if (currentIdx !== -1) {
        this.selectedIndex = hits[(currentIdx + 1) % hits.length].index;
        this.lastTap = { x: sx, y: sy };
        return;
      }
    }

    this.selectedIndex = hits[0].index;
    this.lastTap = { x: sx, y: sy };
  }
}

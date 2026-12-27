import { RUN_THRESHOLD_ENTER, RUN_THRESHOLD_EXIT } from '../game/InputController';

export interface TouchControlsHandle {
  setPlaying: (playing: boolean) => void;
  dispose: () => void;
}

export function createTouchControls(
  container: HTMLElement,
  onAxisChange: (axis: number) => void,
  onJumpChange: (held: boolean) => void,
): TouchControlsHandle {
  const root = document.createElement('div');
  root.className = 'touch-controls';
  root.hidden = true;

  const joystickBase = document.createElement('div');
  joystickBase.className = 'touch-joystick';
  joystickBase.setAttribute('aria-label', 'Джойстик движения');

  const joystickKnob = document.createElement('div');
  joystickKnob.className = 'touch-joystick-knob';
  joystickBase.appendChild(joystickKnob);

  const jumpButton = document.createElement('button');
  jumpButton.type = 'button';
  jumpButton.className = 'touch-jump-btn';
  jumpButton.textContent = 'Прыжок';

  root.append(joystickBase, jumpButton);
  container.appendChild(root);

  let isPlaying = false;
  let isTouchDevice = detectTouchDevice();
  let joyPointerId: number | null = null;
  let jumpPointerId: number | null = null;
  let visualRunning = false;

  const updateVisibility = () => {
    const visible = isPlaying && isTouchDevice;
    root.hidden = !visible;
    if (!visible) {
      resetAll();
    }
  };

  const resetJoystick = () => {
    joyPointerId = null;
    visualRunning = false;
    joystickBase.classList.remove('is-active', 'is-running');
    joystickKnob.style.transform = 'translate3d(0, 0, 0)';
    onAxisChange(0);
  };

  const resetJump = () => {
    jumpPointerId = null;
    jumpButton.classList.remove('is-pressed');
    onJumpChange(false);
  };

  const resetAll = () => {
    if (joyPointerId !== null || visualRunning) {
      resetJoystick();
    } else {
      joystickKnob.style.transform = 'translate3d(0, 0, 0)';
      joystickBase.classList.remove('is-active', 'is-running');
      onAxisChange(0);
    }
    if (jumpPointerId !== null) {
      resetJump();
    } else {
      jumpButton.classList.remove('is-pressed');
      onJumpChange(false);
    }
  };

  const updateJoystickFromEvent = (e: PointerEvent) => {
    const rect = joystickBase.getBoundingClientRect();
    const centerX = rect.left + rect.width * 0.5;
    const centerY = rect.top + rect.height * 0.5;
    const maxRadius = Math.max(rect.width * 0.36, 18);

    const rawDx = e.clientX - centerX;
    const rawDy = e.clientY - centerY;
    const dist = Math.hypot(rawDx, rawDy);
    const scale = dist > maxRadius ? maxRadius / dist : 1;
    const knobX = rawDx * scale;
    const knobY = rawDy * scale;

    joystickKnob.style.transform = `translate3d(${knobX}px, ${knobY}px, 0)`;

    const axis = Math.max(-1, Math.min(1, rawDx / maxRadius));
    const mag = Math.abs(axis);
    visualRunning = visualRunning
      ? mag >= RUN_THRESHOLD_EXIT
      : mag >= RUN_THRESHOLD_ENTER;
    joystickBase.classList.toggle('is-running', visualRunning);

    onAxisChange(axis);
  };

  const handleAnyPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && !isTouchDevice) {
      isTouchDevice = true;
      updateVisibility();
    }
  };

  const handleJoyDown = (e: PointerEvent) => {
    if (!isPlaying || joyPointerId !== null) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
    joyPointerId = e.pointerId;
    joystickBase.classList.add('is-active');
    joystickBase.setPointerCapture?.(e.pointerId);
    updateJoystickFromEvent(e);
  };

  const handleJoyMove = (e: PointerEvent) => {
    if (e.pointerId !== joyPointerId) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
    updateJoystickFromEvent(e);
  };

  const handleJoyEnd = (e: PointerEvent) => {
    if (e.pointerId !== joyPointerId) {
      return;
    }
    resetJoystick();
  };

  const handleJumpDown = (e: PointerEvent) => {
    if (!isPlaying || jumpPointerId !== null) {
      return;
    }
    if (e.cancelable) {
      e.preventDefault();
    }
    jumpPointerId = e.pointerId;
    jumpButton.classList.add('is-pressed');
    jumpButton.setPointerCapture?.(e.pointerId);
    onJumpChange(true);
  };

  const handleJumpEnd = (e: PointerEvent) => {
    if (e.pointerId !== jumpPointerId) {
      return;
    }
    resetJump();
  };

  const handleBlur = () => {
    resetAll();
  };

  window.addEventListener('pointerdown', handleAnyPointerDown, { passive: true });
  window.addEventListener('blur', handleBlur);

  joystickBase.addEventListener('pointerdown', handleJoyDown);
  joystickBase.addEventListener('pointermove', handleJoyMove);
  joystickBase.addEventListener('pointerup', handleJoyEnd);
  joystickBase.addEventListener('pointercancel', handleJoyEnd);
  joystickBase.addEventListener('lostpointercapture', handleJoyEnd);

  jumpButton.addEventListener('pointerdown', handleJumpDown);
  jumpButton.addEventListener('pointerup', handleJumpEnd);
  jumpButton.addEventListener('pointercancel', handleJumpEnd);
  jumpButton.addEventListener('lostpointercapture', handleJumpEnd);

  const setPlaying = (playing: boolean) => {
    isPlaying = playing;
    updateVisibility();
  };

  const dispose = () => {
    resetAll();
    window.removeEventListener('pointerdown', handleAnyPointerDown);
    window.removeEventListener('blur', handleBlur);

    joystickBase.removeEventListener('pointerdown', handleJoyDown);
    joystickBase.removeEventListener('pointermove', handleJoyMove);
    joystickBase.removeEventListener('pointerup', handleJoyEnd);
    joystickBase.removeEventListener('pointercancel', handleJoyEnd);
    joystickBase.removeEventListener('lostpointercapture', handleJoyEnd);

    jumpButton.removeEventListener('pointerdown', handleJumpDown);
    jumpButton.removeEventListener('pointerup', handleJumpEnd);
    jumpButton.removeEventListener('pointercancel', handleJumpEnd);
    jumpButton.removeEventListener('lostpointercapture', handleJumpEnd);

    if (root.parentElement === container) {
      container.removeChild(root);
    }
  };

  return { setPlaying, dispose };
}

function detectTouchDevice(): boolean {
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarsePointer || (navigator.maxTouchPoints ?? 0) > 0;
}

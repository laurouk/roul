import * as THREE from 'three';

export interface RendererHandle {
  renderer: THREE.WebGLRenderer;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

const BACKGROUND_COLOR = 0x0b0f19;
const MAX_PIXEL_RATIO = 2;

export function createRenderer(container: HTMLElement): RendererHandle | null {
  try {
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.setClearColor(BACKGROUND_COLOR, 1);

    renderer.domElement.className = 'game-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(renderer.domElement);

    const resize = (width: number, height: number) => {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
      renderer.setSize(width, height);
    };

    const dispose = () => {
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };

    return { renderer, resize, dispose };
  } catch {
    const fallback = document.createElement('div');
    fallback.className = 'webgl-fallback';
    fallback.textContent =
      'Не удалось запустить 3D-графику (WebGL) в этом браузере. Попробуйте обновить браузер или открыть игру в другом.';
    container.appendChild(fallback);
    return null;
  }
}

import './style.css';
import { createRenderer } from './engine/createRenderer';
import { TitleScene } from './scenes/TitleScene';
import { createMenuOverlay } from './ui/MenuOverlay';

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Не найден корневой элемент #app');
  }

  const rendererHandle = createRenderer(app);
  const width = app.clientWidth || window.innerWidth;
  const height = app.clientHeight || window.innerHeight;
  const titleScene = rendererHandle ? new TitleScene(width, height) : null;

  const overlay = createMenuOverlay(
    app,
    () => overlay.setState('playing'),
    () => overlay.setState('menu'),
  );

  const handleResize = () => {
    const nextWidth = app.clientWidth || window.innerWidth;
    const nextHeight = app.clientHeight || window.innerHeight;
    rendererHandle?.resize(nextWidth, nextHeight);
    titleScene?.resize(nextWidth, nextHeight);
  };

  window.addEventListener('resize', handleResize);

  const startTime = performance.now();
  let frameId = 0;

  const tick = (now: number) => {
    frameId = requestAnimationFrame(tick);
    if (rendererHandle && titleScene) {
      const elapsedSec = (now - startTime) * 0.001;
      titleScene.update(elapsedSec);
      rendererHandle.renderer.render(titleScene.scene, titleScene.camera);
    }
  };

  frameId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(frameId);
    window.removeEventListener('resize', handleResize);
    overlay.dispose();
    titleScene?.dispose();
    rendererHandle?.dispose();
  });
}

bootstrap();

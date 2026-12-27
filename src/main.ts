import './style.css';
import { createRenderer } from './engine/createRenderer';
import { InputController } from './game/InputController';
import type { LevelData } from './levels/levelTypes';
import testLevelData from './levels/test-level.json';
import { LevelScene } from './scenes/LevelScene';
import { TitleScene } from './scenes/TitleScene';
import { createMenuOverlay, type ScreenState } from './ui/MenuOverlay';
import { createTouchControls } from './ui/TouchControls';

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Не найден корневой элемент #app');
  }

  const rendererHandle = createRenderer(app);
  const width = app.clientWidth || window.innerWidth;
  const height = app.clientHeight || window.innerHeight;

  const titleScene = rendererHandle ? new TitleScene(width, height) : null;
  const levelScene = rendererHandle
    ? new LevelScene(testLevelData as LevelData, width, height)
    : null;

  const input = new InputController();
  let activeScreen: ScreenState = 'menu';

  const touchControls = createTouchControls(
    app,
    (axis) => input.setTouchAxis(axis),
    (held) => input.setTouchJump(held),
  );

  const startGame = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    activeScreen = 'playing';
    levelScene?.reset();
    input.reset();
    input.setEnabled(true);
    touchControls.setPlaying(true);
    overlay.setState('playing');
  };

  const backToMenu = () => {
    activeScreen = 'menu';
    input.setEnabled(false);
    touchControls.setPlaying(false);
    overlay.setState('menu');
  };

  const overlay = createMenuOverlay(app, startGame, backToMenu);

  const handleResize = () => {
    const nextWidth = app.clientWidth || window.innerWidth;
    const nextHeight = app.clientHeight || window.innerHeight;
    rendererHandle?.resize(nextWidth, nextHeight);
    titleScene?.resize(nextWidth, nextHeight);
    levelScene?.resize(nextWidth, nextHeight);
  };

  window.addEventListener('resize', handleResize);

  const startTime = performance.now();
  let lastTime = startTime;
  let frameId = 0;

  const tick = (now: number) => {
    frameId = requestAnimationFrame(tick);
    const dt = Math.min(Math.max((now - lastTime) * 0.001, 0), 0.05);
    lastTime = now;

    if (!rendererHandle) {
      return;
    }

    if (activeScreen === 'menu') {
      if (titleScene) {
        const elapsedSec = (now - startTime) * 0.001;
        titleScene.update(elapsedSec);
        rendererHandle.renderer.render(titleScene.scene, titleScene.camera);
      }
      return;
    }

    const inputState = input.poll();
    if (inputState.menuPressed) {
      backToMenu();
      return;
    }

    if (levelScene) {
      levelScene.update(dt, inputState);
      rendererHandle.renderer.render(levelScene.scene, levelScene.camera);
    }
  };

  frameId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(frameId);
    window.removeEventListener('resize', handleResize);
    touchControls.dispose();
    input.dispose();
    overlay.dispose();
    levelScene?.dispose();
    titleScene?.dispose();
    rendererHandle?.dispose();
  });
}

bootstrap();

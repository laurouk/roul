import './style.css';
import { createRenderer } from './engine/createRenderer';
import { InputController } from './game/InputController';
import { LevelEditor } from './game/LevelEditor';
import {
  clearLevelDraft,
  cloneLevelData,
  loadLevelWithDraft,
  saveLevelDraft,
} from './levels/levelDraft';
import type { LevelData } from './levels/levelTypes';
import testLevelData from './levels/test-level.json';
import { LevelScene } from './scenes/LevelScene';
import { TitleScene } from './scenes/TitleScene';
import { EditorOverlayCanvas } from './ui/EditorOverlayCanvas';
import { createMenuOverlay, type ScreenState } from './ui/MenuOverlay';
import { createTouchControls } from './ui/TouchControls';

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    throw new Error('Не найден корневой элемент #app');
  }

  const baseLevel = testLevelData as LevelData;
  const rendererHandle = createRenderer(app);
  const width = app.clientWidth || window.innerWidth;
  const height = app.clientHeight || window.innerHeight;

  const titleScene = rendererHandle ? new TitleScene(width, height) : null;
  const initialLevel = loadLevelWithDraft(baseLevel).level;
  const levelScene = rendererHandle ? new LevelScene(initialLevel, width, height) : null;
  const editorOverlay = rendererHandle ? new EditorOverlayCanvas(app, width, height) : null;

  const levelEditor =
    rendererHandle && levelScene
      ? new LevelEditor(rendererHandle.renderer.domElement, levelScene, () => {
          saveLevelDraft(levelScene.getLevelData());
        })
      : null;

  const input = new InputController();
  let activeScreen: ScreenState = 'menu';
  let showColliders = false;
  let editMode = false;

  const touchControls = createTouchControls(
    app,
    (axis) => input.setTouchAxis(axis),
    (held) => input.setTouchJump(held),
  );

  const setEditMode = (next: boolean) => {
    editMode = next;
    if (next) {
      input.setEnabled(false);
      touchControls.setPlaying(false);
      levelEditor?.setEnabled(true);
    } else {
      levelEditor?.setEnabled(false);
      input.reset();
      if (activeScreen === 'playing') {
        input.setEnabled(true);
        touchControls.setPlaying(true);
      }
    }
    overlay.setEditActive(next);
  };

  const startGame = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    activeScreen = 'playing';
    levelScene?.reset();
    setEditMode(false);
    overlay.setState('playing');
  };

  const backToMenu = () => {
    activeScreen = 'menu';
    levelEditor?.setEnabled(false);
    editMode = false;
    overlay.setEditActive(false);
    input.setEnabled(false);
    touchControls.setPlaying(false);
    editorOverlay?.clear();
    overlay.setState('menu');
  };

  const toggleColliders = () => {
    showColliders = !showColliders;
    overlay.setColliderActive(showColliders);
  };

  const toggleEditor = () => {
    if (activeScreen !== 'playing') {
      return;
    }
    setEditMode(!editMode);
  };

  const resetDraft = () => {
    clearLevelDraft(baseLevel.id);
    levelEditor?.clearSelection();
    levelScene?.replaceLevel(cloneLevelData(baseLevel), false);
  };

  const overlay = createMenuOverlay(app, {
    onStart: startGame,
    onBackToMenu: backToMenu,
    onToggleColliders: toggleColliders,
    onToggleEditor: toggleEditor,
    onResetDraft: resetDraft,
  });

  const handleKeyDown = (e: KeyboardEvent) => {
    if (activeScreen === 'playing' && editMode && e.code === 'Escape' && !e.repeat) {
      setEditMode(false);
    }
  };
  window.addEventListener('keydown', handleKeyDown);

  const handleResize = () => {
    const nextWidth = app.clientWidth || window.innerWidth;
    const nextHeight = app.clientHeight || window.innerHeight;
    rendererHandle?.resize(nextWidth, nextHeight);
    titleScene?.resize(nextWidth, nextHeight);
    levelScene?.resize(nextWidth, nextHeight);
    editorOverlay?.resize(nextWidth, nextHeight);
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
      editorOverlay?.clear();
      if (titleScene) {
        const elapsedSec = (now - startTime) * 0.001;
        titleScene.update(elapsedSec);
        rendererHandle.renderer.render(titleScene.scene, titleScene.camera);
      }
      return;
    }

    if (!editMode) {
      const inputState = input.poll();
      if (inputState.menuPressed) {
        backToMenu();
        return;
      }
      levelScene?.update(dt, inputState);
    }

    if (levelScene) {
      rendererHandle.renderer.render(levelScene.scene, levelScene.camera);
      editorOverlay?.render({
        showColliders,
        editMode,
        selectedIndex: levelEditor?.getSelectedIndex() ?? null,
        activeHandle: levelEditor?.getActiveHandle() ?? null,
        level: levelScene.getLevelData(),
        player: levelScene.getPlayerState(),
        cameraRig: levelScene.getCameraRig(),
      });
    }
  };

  frameId = requestAnimationFrame(tick);

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(frameId);
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('keydown', handleKeyDown);
    levelEditor?.dispose();
    editorOverlay?.dispose();
    touchControls.dispose();
    input.dispose();
    overlay.dispose();
    levelScene?.dispose();
    titleScene?.dispose();
    rendererHandle?.dispose();
  });
}

bootstrap();

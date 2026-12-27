export type ScreenState = 'menu' | 'playing';

export interface MenuOverlayCallbacks {
  onStart: () => void;
  onBackToMenu: () => void;
  onToggleColliders: () => void;
  onToggleEditor: () => void;
  onResetDraft: () => void;
}

export interface MenuOverlayHandle {
  setState: (state: ScreenState) => void;
  setColliderActive: (active: boolean) => void;
  setEditActive: (active: boolean) => void;
  dispose: () => void;
}

export function createMenuOverlay(
  container: HTMLElement,
  callbacks: MenuOverlayCallbacks,
): MenuOverlayHandle {
  const root = document.createElement('div');
  root.className = 'ui-overlay';

  const menuView = document.createElement('div');
  menuView.className = 'screen screen-menu';

  const title = document.createElement('h1');
  title.className = 'game-title';
  title.textContent = 'Roul';

  const startButton = document.createElement('button');
  startButton.type = 'button';
  startButton.className = 'btn btn-primary';
  startButton.textContent = 'Начать играть';

  menuView.append(title, startButton);

  const playingView = document.createElement('div');
  playingView.className = 'screen screen-playing';

  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'btn btn-back-menu';
  backButton.textContent = 'В меню';

  const rightControls = document.createElement('div');
  rightControls.className = 'hud-top-right';

  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.className = 'btn btn-hud btn-reset-draft';
  resetButton.textContent = 'Сброс';
  resetButton.hidden = true;

  const colliderButton = document.createElement('button');
  colliderButton.type = 'button';
  colliderButton.className = 'btn btn-hud';
  colliderButton.textContent = 'Границы';

  const editorButton = document.createElement('button');
  editorButton.type = 'button';
  editorButton.className = 'btn btn-hud';
  editorButton.textContent = 'Редактор';

  rightControls.append(resetButton, colliderButton, editorButton);
  playingView.append(backButton, rightControls);

  root.append(menuView, playingView);
  container.appendChild(root);

  const handleStart = () => {
    startButton.blur();
    callbacks.onStart();
  };
  const handleBack = () => {
    backButton.blur();
    callbacks.onBackToMenu();
  };
  const handleColliders = () => {
    colliderButton.blur();
    callbacks.onToggleColliders();
  };
  const handleEditor = () => {
    editorButton.blur();
    callbacks.onToggleEditor();
  };
  const handleReset = () => {
    resetButton.blur();
    callbacks.onResetDraft();
  };

  startButton.addEventListener('click', handleStart);
  backButton.addEventListener('click', handleBack);
  colliderButton.addEventListener('click', handleColliders);
  editorButton.addEventListener('click', handleEditor);
  resetButton.addEventListener('click', handleReset);

  const setState = (state: ScreenState) => {
    const isMenu = state === 'menu';
    menuView.hidden = !isMenu;
    playingView.hidden = isMenu;
  };

  const setColliderActive = (active: boolean) => {
    colliderButton.classList.toggle('is-active-colliders', active);
    colliderButton.setAttribute('aria-pressed', String(active));
  };

  const setEditActive = (active: boolean) => {
    editorButton.classList.toggle('is-active-editor', active);
    editorButton.setAttribute('aria-pressed', String(active));
    resetButton.hidden = !active;
  };

  setState('menu');
  setColliderActive(false);
  setEditActive(false);

  const dispose = () => {
    startButton.removeEventListener('click', handleStart);
    backButton.removeEventListener('click', handleBack);
    colliderButton.removeEventListener('click', handleColliders);
    editorButton.removeEventListener('click', handleEditor);
    resetButton.removeEventListener('click', handleReset);
    if (root.parentElement === container) {
      container.removeChild(root);
    }
  };

  return { setState, setColliderActive, setEditActive, dispose };
}

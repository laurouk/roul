export type ScreenState = 'menu' | 'playing';

export interface MenuOverlayHandle {
  setState: (state: ScreenState) => void;
  dispose: () => void;
}

export function createMenuOverlay(
  container: HTMLElement,
  onStart: () => void,
  onBackToMenu: () => void,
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

  const stubText = document.createElement('p');
  stubText.className = 'stub-message';
  stubText.textContent = 'Здесь скоро появится игра';

  const backButton = document.createElement('button');
  backButton.type = 'button';
  backButton.className = 'btn btn-secondary';
  backButton.textContent = 'В меню';

  playingView.append(stubText, backButton);

  root.append(menuView, playingView);
  container.appendChild(root);

  const handleStart = () => onStart();
  const handleBack = () => onBackToMenu();

  startButton.addEventListener('click', handleStart);
  backButton.addEventListener('click', handleBack);

  const setState = (state: ScreenState) => {
    const isMenu = state === 'menu';
    menuView.hidden = !isMenu;
    playingView.hidden = isMenu;
  };

  setState('menu');

  const dispose = () => {
    startButton.removeEventListener('click', handleStart);
    backButton.removeEventListener('click', handleBack);
    if (root.parentElement === container) {
      container.removeChild(root);
    }
  };

  return { setState, dispose };
}

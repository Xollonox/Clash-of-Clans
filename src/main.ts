import './ui/styles/tokens.css';
import './ui/styles/layout.css';
import './ui/styles/hud.css';
import './ui/styles/panels.css';
import './ui/styles/animations.css';
import './ui/styles/mobile.css';

import { GameApp } from './app/GameApp';

function fail(message: string): void {
  const root = document.getElementById('ui-root') ?? document.body;
  root.innerHTML = `
    <div class="fullscreen-layer" style="pointer-events:auto">
      <div class="game-logo">Clanforge Kingdoms</div>
      <p class="help-text" style="max-width:520px">${message}</p>
    </div>`;
}

function hasWebGL(canvas: HTMLCanvasElement): boolean {
  try {
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    return context !== null;
  } catch {
    return false;
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) {
    fail('The page did not load correctly. Please refresh.');
    return;
  }
  if (!hasWebGL(canvas)) {
    fail(
      'Clanforge Kingdoms needs WebGL, and this browser could not create a WebGL context. Try enabling hardware acceleration or using a recent Chrome, Edge, Firefox or Safari.',
    );
    return;
  }

  try {
    const app = new GameApp(canvas, uiRoot);
    app.installTestHooks();
    void app.boot();
  } catch (error) {
    console.error('[bootstrap] failed', error);
    fail(error instanceof Error ? error.message : 'The game failed to start.');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}

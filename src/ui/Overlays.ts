import { LOADING_TIPS, t } from '../content/localisation';
import { iconSvg } from './Icons';
import { button, clear, el } from './dom';

/** Boot/loading screen with real progress and a rotating tip. */
export class LoadingScreen {
  private readonly root: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly status: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly continueWrap: HTMLElement;

  constructor(parent: HTMLElement) {
    this.bar = el('div');
    this.status = el('div', { className: 'loading-status', text: t('loading.title') });
    this.tip = el('div', {
      className: 'loading-tip',
      text: `${t('loading.tipPrefix')}: ${LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)]}`,
    });
    this.continueWrap = el('div', { className: 'menu-buttons hidden' });

    this.root = el('div', {
      className: 'fullscreen-layer',
      dataset: { testid: 'loading-screen' },
      attrs: { style: `z-index: var(--z-loading)` },
      children: [
        el('div', { className: 'game-logo', text: t('app.title') }),
        el('div', { className: 'game-tagline', text: t('app.tagline') }),
        el('div', { className: 'loading-bar', children: [this.bar] }),
        this.status,
        this.tip,
        this.continueWrap,
      ],
    });
    parent.appendChild(this.root);
  }

  setProgress(fraction: number, label?: string): void {
    this.bar.style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
    if (label) this.status.textContent = label;
  }

  /** Shown only when the browser requires a gesture before audio/WebGL can start. */
  requireContinue(onContinue: () => void): void {
    clear(this.continueWrap);
    this.continueWrap.classList.remove('hidden');
    this.continueWrap.appendChild(
      button({
        label: 'Continue',
        variant: 'primary',
        dataset: { testid: 'loading-continue' },
        onClick: onContinue,
      }),
    );
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  show(): void {
    this.root.classList.remove('hidden');
  }

  dispose(): void {
    this.root.remove();
  }
}

export interface MainMenuCallbacks {
  onContinue: () => void;
  onNew: () => void;
  onSettings: () => void;
}

/** Title screen. Continue is offered only when a save actually exists. */
export class MainMenu {
  private readonly root: HTMLElement;
  private readonly buttons: HTMLElement;
  private readonly credits: HTMLElement;

  constructor(parent: HTMLElement, private readonly callbacks: MainMenuCallbacks) {
    this.buttons = el('div', { className: 'menu-buttons' });
    this.credits = el('div', {
      className: 'lore',
      html:
        'Clanforge Kingdoms - an original fantasy strategy game.<br/>' +
        'All art, models, sounds, text and balancing were created for this project.',
    });
    this.root = el('div', {
      className: 'fullscreen-layer hidden',
      dataset: { testid: 'main-menu' },
      children: [
        el('div', { className: 'game-logo', text: t('app.title') }),
        el('div', { className: 'game-tagline', text: t('app.tagline') }),
        this.buttons,
        this.credits,
      ],
    });
    parent.appendChild(this.root);
  }

  render(hasSave: boolean): void {
    clear(this.buttons);
    if (hasSave) {
      this.buttons.appendChild(
        button({
          label: t('menu.continue'),
          variant: 'primary',
          dataset: { testid: 'menu-continue' },
          onClick: this.callbacks.onContinue,
        }),
      );
    }
    this.buttons.appendChild(
      button({
        label: t('menu.new'),
        variant: hasSave ? 'ghost' : 'primary',
        dataset: { testid: 'menu-new' },
        onClick: this.callbacks.onNew,
      }),
    );
    this.buttons.appendChild(
      button({
        label: t('menu.settings'),
        variant: 'ghost',
        dataset: { testid: 'menu-settings' },
        onClick: this.callbacks.onSettings,
      }),
    );
  }

  show(hasSave: boolean): void {
    this.render(hasSave);
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }
}

/** Fatal-error screen. Always offers a way forward so the player never sees a black screen. */
export class ErrorScreen {
  private readonly root: HTMLElement;
  private readonly message: HTMLElement;
  private readonly actions: HTMLElement;

  constructor(parent: HTMLElement) {
    this.message = el('p', { className: 'help-text' });
    this.actions = el('div', { className: 'menu-buttons' });
    this.root = el('div', {
      className: 'fullscreen-layer hidden',
      dataset: { testid: 'error-screen' },
      attrs: { style: 'z-index: var(--z-error)' },
      children: [
        el('div', { className: 'game-logo', html: `${iconSvg('warning')} Something broke` }),
        this.message,
        this.actions,
      ],
    });
    parent.appendChild(this.root);
  }

  show(message: string, actions: { label: string; onClick: () => void; primary?: boolean }[]): void {
    this.message.textContent = message;
    clear(this.actions);
    for (const action of actions) {
      this.actions.appendChild(
        button({
          label: action.label,
          variant: action.primary ? 'primary' : 'ghost',
          onClick: action.onClick,
        }),
      );
    }
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.root.classList.add('hidden');
  }
}

/** Landscape recommendation for narrow portrait phones. Advisory only - never blocks. */
export class OrientationNotice {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = el('div', {
      className: 'orientation-notice',
      dataset: { testid: 'orientation-notice' },
      children: [
        el('div', { html: iconSvg('rotateDevice') }),
        el('div', {
          style: { flex: '1 1 auto', minWidth: '0' },
          children: [
            el('div', { className: 'panel-title', text: 'Landscape plays better' }),
            el('p', {
              className: 'help-text',
              text: 'Menus work in portrait, but raids want the extra width.',
            }),
          ],
        }),
        button({
          label: 'Got it',
          variant: 'ghost',
          dataset: { testid: 'orientation-dismiss' },
          onClick: () => this.dismiss(),
        }),
      ],
    });
    parent.appendChild(this.root);
  }

  /** Arms the notice for gameplay states; menus leave it disarmed. */
  setArmed(armed: boolean): void {
    this.root.classList.toggle('armed', armed && !this.dismissed);
  }

  private dismissed = false;

  private dismiss(): void {
    this.dismissed = true;
    this.root.classList.remove('armed');
  }
}

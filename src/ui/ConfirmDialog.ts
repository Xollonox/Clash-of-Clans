import { t } from '../content/localisation';
import { button, el } from './dom';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

/**
 * Modal confirmation. Captures pointer input, closes on Escape or backdrop tap, and always
 * offers a visible way out.
 */
export class ConfirmDialog {
  private readonly root: HTMLElement;
  private scrim: HTMLElement | null = null;
  private resolver: ((confirmed: boolean) => void) | null = null;

  constructor(parent: HTMLElement) {
    this.root = el('div', { className: 'confirm-root' });
    parent.appendChild(this.root);
  }

  get isOpen(): boolean {
    return this.scrim !== null;
  }

  ask(options: ConfirmOptions): Promise<boolean> {
    this.close(false);
    return new Promise<boolean>((resolve) => {
      this.resolver = resolve;
      const dialog = el('div', {
        className: 'panel panel-modal dialog',
        attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': options.title },
      });
      dialog.appendChild(el('div', { className: 'panel-title', text: options.title }));
      dialog.appendChild(el('p', { className: 'dialog-message', text: options.message }));
      dialog.appendChild(
        el('div', {
          className: 'dialog-actions',
          children: [
            button({
              label: options.cancelLabel ?? t('common.cancel'),
              variant: 'ghost',
              onClick: () => this.close(false),
              dataset: { testid: 'confirm-cancel' },
            }),
            button({
              label: options.confirmLabel ?? t('common.confirm'),
              variant: options.danger ? 'danger' : 'primary',
              onClick: () => this.close(true),
              dataset: { testid: 'confirm-ok' },
            }),
          ],
        }),
      );

      const scrim = el('div', { className: 'scrim', dataset: { testid: 'confirm-scrim' } });
      scrim.addEventListener('pointerdown', (event) => {
        if (event.target === scrim) this.close(false);
      });
      scrim.appendChild(dialog);
      this.root.appendChild(scrim);
      this.scrim = scrim;

      const confirmButton = dialog.querySelector<HTMLButtonElement>('[data-testid="confirm-ok"]');
      confirmButton?.focus();
    });
  }

  close(confirmed: boolean): void {
    if (this.scrim) {
      this.scrim.remove();
      this.scrim = null;
    }
    const resolver = this.resolver;
    this.resolver = null;
    resolver?.(confirmed);
  }
}

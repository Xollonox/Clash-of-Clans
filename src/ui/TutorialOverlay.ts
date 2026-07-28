import { t } from '../content/localisation';
import { button, el } from './dom';
import type { UIHost } from './UIHost';

/**
 * Tutorial coach-mark.
 *
 * Highlights one target at a time and never disables the rest of the interface. If the target
 * element is missing the card still shows, so a missing selector can never soft-lock the game.
 */
export class TutorialOverlay {
  private readonly card: HTMLElement;
  private readonly stepLabel: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly actions: HTMLElement;
  private highlighted: HTMLElement | null = null;
  private currentStepId = '';

  constructor(
    private readonly parent: HTMLElement,
    private readonly host: UIHost,
  ) {
    this.stepLabel = el('div', { className: 'tutorial-step' });
    this.title = el('div', { className: 'tutorial-title' });
    this.text = el('div', { className: 'tutorial-text' });
    this.actions = el('div', { className: 'tutorial-actions' });
    this.card = el('div', {
      className: 'tutorial-card hidden',
      dataset: { testid: 'tutorial-card' },
      attrs: { role: 'region', 'aria-label': 'Tutorial' },
      children: [this.stepLabel, this.title, this.text, this.actions],
    });
    parent.appendChild(this.card);
  }

  update(): void {
    const tutorial = this.host.tutorial;
    const step = tutorial.currentStep();
    if (!step) {
      this.hide();
      return;
    }
    if (step.id !== this.currentStepId) {
      this.currentStepId = step.id;
      const progress = tutorial.progress();
      this.stepLabel.textContent = `Step ${progress.index} of ${progress.total}`;
      this.title.textContent = step.title;
      this.text.textContent = step.text;
      this.actions.replaceChildren(
        button({
          label: t('tutorial.skip'),
          variant: 'ghost',
          dataset: { testid: 'tutorial-skip' },
          onClick: () => {
            tutorial.skip();
            this.hide();
          },
        }),
        ...(step.manual
          ? [
              button({
                label: t('tutorial.next'),
                variant: 'primary',
                dataset: { testid: 'tutorial-next' },
                onClick: () => {
                  tutorial.acknowledge();
                  this.update();
                },
              }),
            ]
          : []),
      );
      this.applyHighlight(step.highlight);
    }
    this.card.classList.remove('hidden');
  }

  private applyHighlight(key: string | undefined): void {
    if (this.highlighted) {
      this.highlighted.classList.remove('tutorial-highlight');
      this.highlighted = null;
    }
    if (!key) return;
    // Recovery path: a missing target simply means no highlight, never a blocked step.
    const target = this.parent.querySelector<HTMLElement>(`[data-tutorial="${key}"]`);
    if (!target) return;
    target.classList.add('tutorial-highlight');
    this.highlighted = target;
  }

  /** Re-resolves the highlight target after the UI re-renders. */
  refreshHighlight(): void {
    const step = this.host.tutorial.currentStep();
    if (!step) return;
    if (this.highlighted && !this.highlighted.isConnected) this.highlighted = null;
    if (!this.highlighted) this.applyHighlight(step.highlight);
  }

  hide(): void {
    this.card.classList.add('hidden');
    if (this.highlighted) {
      this.highlighted.classList.remove('tutorial-highlight');
      this.highlighted = null;
    }
    this.currentStepId = '';
  }
}

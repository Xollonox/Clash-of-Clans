import { t } from '../content/localisation';
import { iconSvg } from './Icons';
import { clear, el } from './dom';

export type PanelVariant = 'sheet' | 'modal' | 'side';

export interface PanelConfig {
  title: string;
  subtitle?: string;
  variant?: PanelVariant;
  testid: string;
  onClose: () => void;
  /** Modal panels dim and block the world behind them. */
  scrim?: boolean;
}

/**
 * Base panel chrome: header with a title and an always-present close button, an internally
 * scrolling body, and an optional footer. Every panel in the game uses this so there is never a
 * screen without an obvious way out.
 */
export class Panel {
  readonly root: HTMLElement;
  readonly body: HTMLElement;
  readonly footer: HTMLElement;
  private readonly titleNode: HTMLElement;
  private readonly subtitleNode: HTMLElement;
  private readonly scrimNode: HTMLElement | null;
  private readonly container: HTMLElement;
  private visible = false;

  constructor(parent: HTMLElement, private readonly config: PanelConfig) {
    const variant = config.variant ?? 'sheet';
    this.titleNode = el('span', { text: config.title });
    this.subtitleNode = el('span', { className: 'panel-subtitle', text: config.subtitle ?? '' });
    this.body = el('div', { className: 'panel-body' });
    this.footer = el('div', { className: 'panel-footer hidden' });

    const closeButton = el('button', {
      className: 'panel-close',
      attrs: { type: 'button' },
      ariaLabel: t('panel.close'),
      title: t('panel.close'),
      dataset: { testid: `${config.testid}-close` },
      html: iconSvg('close'),
      onClick: () => config.onClose(),
    });

    this.root = el('div', {
      className: `panel panel-${variant}`,
      dataset: { testid: config.testid },
      attrs: { role: 'dialog', 'aria-label': config.title },
      children: [
        el('div', {
          className: 'panel-header',
          children: [
            el('div', {
              className: 'panel-title',
              children: [this.titleNode, this.subtitleNode],
            }),
            closeButton,
          ],
        }),
        this.body,
        this.footer,
      ],
    });

    if (config.scrim) {
      this.scrimNode = el('div', { className: 'scrim', dataset: { testid: `${config.testid}-scrim` } });
      this.scrimNode.addEventListener('pointerdown', (event) => {
        if (event.target === this.scrimNode) config.onClose();
      });
      this.container = this.scrimNode;
      this.scrimNode.appendChild(this.root);
      parent.appendChild(this.scrimNode);
    } else {
      this.scrimNode = null;
      this.container = this.root;
      parent.appendChild(this.root);
    }
    this.hide();
  }

  setTitle(title: string, subtitle?: string): void {
    this.titleNode.textContent = title;
    this.subtitleNode.textContent = subtitle ?? '';
  }

  setFooter(children: (Node | false | null | undefined)[]): void {
    clear(this.footer);
    const kept = children.filter((c): c is Node => Boolean(c));
    this.footer.classList.toggle('hidden', kept.length === 0);
    for (const child of kept) this.footer.appendChild(child);
  }

  /** Tabs strip inserted between header and body. */
  setTabs(
    tabs: { id: string; label: string; icon?: string; badge?: number }[],
    activeId: string,
    onSelect: (id: string) => void,
  ): void {
    let strip = this.root.querySelector<HTMLElement>('.tabs');
    if (!strip) {
      strip = el('div', { className: 'tabs', attrs: { role: 'tablist' } });
      this.root.insertBefore(strip, this.body);
    }
    clear(strip);
    for (const tab of tabs) {
      const node = el('button', {
        className: `tab ${tab.id === activeId ? 'active' : ''}`,
        attrs: { type: 'button', role: 'tab', 'aria-selected': String(tab.id === activeId) },
        dataset: { testid: `${this.config.testid}-tab-${tab.id}` },
        html: `${tab.icon ? iconSvg(tab.icon) : ''}<span>${tab.label}</span>`,
        onClick: () => onSelect(tab.id),
      });
      if (tab.badge && tab.badge > 0) {
        node.appendChild(el('span', { className: 'badge-count good', text: String(tab.badge) }));
      }
      strip.appendChild(node);
    }
  }

  show(): void {
    this.visible = true;
    this.container.classList.remove('hidden');
  }

  hide(): void {
    this.visible = false;
    this.container.classList.add('hidden');
  }

  get isVisible(): boolean {
    return this.visible;
  }

  dispose(): void {
    this.container.remove();
  }
}

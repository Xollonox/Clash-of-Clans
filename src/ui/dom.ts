import { formatDuration, formatNumber } from '../utils/format';
import { iconSvg, type IconName } from './Icons';

/** Small typed helpers for building accessible DOM without a framework. */

export interface ElementOptions {
  className?: string;
  text?: string;
  html?: string;
  attrs?: Record<string, string>;
  dataset?: Record<string, string>;
  style?: Partial<CSSStyleDeclaration>;
  children?: (Node | null | undefined | false)[];
  onClick?: (event: MouseEvent) => void;
  ariaLabel?: string;
  title?: string;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  if (options.html !== undefined) node.innerHTML = options.html;
  if (options.ariaLabel) node.setAttribute('aria-label', options.ariaLabel);
  if (options.title) node.title = options.title;
  if (options.attrs) for (const [k, v] of Object.entries(options.attrs)) node.setAttribute(k, v);
  if (options.dataset) for (const [k, v] of Object.entries(options.dataset)) node.dataset[k] = v;
  if (options.style) Object.assign(node.style, options.style);
  if (options.children) {
    for (const child of options.children) if (child) node.appendChild(child);
  }
  if (options.onClick) node.addEventListener('click', options.onClick as EventListener);
  return node;
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export interface ButtonOptions extends ElementOptions {
  icon?: IconName;
  label?: string;
  variant?: 'primary' | 'good' | 'danger' | 'ghost' | 'plain';
  block?: boolean;
  disabled?: boolean;
  /** Shown under the button when it is disabled, explaining why. */
  reason?: string | null;
  tutorialKey?: string;
}

/**
 * Every button in the game is built here, which is how the project guarantees no fake buttons:
 * a button is either wired to an action or explicitly disabled with a visible reason.
 */
export function button(options: ButtonOptions): HTMLButtonElement {
  const classes = ['btn'];
  if (options.variant && options.variant !== 'plain') classes.push(`btn-${options.variant}`);
  if (options.block) classes.push('btn-block');
  if (options.className) classes.push(options.className);

  const node = document.createElement('button');
  node.type = 'button';
  node.className = classes.join(' ');
  if (options.attrs) for (const [k, v] of Object.entries(options.attrs)) node.setAttribute(k, v);
  if (options.dataset) for (const [k, v] of Object.entries(options.dataset)) node.dataset[k] = v;

  if (options.icon) node.insertAdjacentHTML('beforeend', iconSvg(options.icon));
  if (options.label) node.appendChild(el('span', { className: 'label', text: options.label }));
  if (!options.label && !options.icon && options.text) node.textContent = options.text;
  if (options.ariaLabel) node.setAttribute('aria-label', options.ariaLabel);
  else if (options.label) node.setAttribute('aria-label', options.label);
  if (options.tutorialKey) node.dataset.tutorial = options.tutorialKey;
  if (options.disabled) node.disabled = true;
  if (options.title) node.title = options.title;
  if (options.onClick) node.addEventListener('click', options.onClick as EventListener);
  return node;
}

/** A button plus an inline explanation shown when it is unavailable. */
export function actionButton(options: ButtonOptions): HTMLElement {
  const wrapper = el('div', { className: options.block ? 'btn-wrap block' : 'btn-wrap' });
  if (options.block) wrapper.style.width = '100%';
  const btn = button(options);
  wrapper.appendChild(btn);
  if (options.disabled && options.reason) {
    wrapper.appendChild(el('span', { className: 'btn-reason', text: options.reason }));
  }
  return wrapper;
}

export function icon(name: IconName, className = ''): HTMLElement {
  const wrapper = el('span', { className: 'icon-wrap', html: iconSvg(name, className) });
  return wrapper.firstElementChild as unknown as HTMLElement;
}

export function costChip(kind: 'gold' | 'aether' | 'time' | 'crest', amount: number, affordable = true): HTMLElement {
  const classes = ['cost', kind];
  if (!affordable) classes.push('short');
  const iconName = kind === 'time' ? 'clock' : kind === 'crest' ? 'crest' : kind;
  const text = kind === 'time' ? formatDuration(amount) : formatNumber(amount);
  return el('span', {
    className: classes.join(' '),
    html: `${iconSvg(iconName)}<span>${text}</span>`,
  });
}

export function statRow(label: string, value: string, delta?: string): HTMLElement {
  const valueNode = el('span', { className: 'value', text: value });
  if (delta) valueNode.appendChild(el('span', { className: 'delta', text: delta }));
  return el('div', {
    className: 'stat-row',
    children: [el('span', { className: 'label', text: label }), valueNode],
  });
}

export function sectionTitle(text: string): HTMLElement {
  return el('div', { className: 'section-title', text });
}

export function progressLine(fraction: number): HTMLElement {
  const fill = el('div', { style: { width: `${Math.max(0, Math.min(1, fraction)) * 100}%` } });
  return el('div', { className: 'progress-line', children: [fill] });
}

export function crestRow(earned: number, total = 3, large = false): HTMLElement {
  const row = el('div', { className: 'crest-row' });
  for (let i = 0; i < total; i++) {
    const classes = ['crest'];
    if (i < earned) classes.push('earned');
    if (large) classes.push('large');
    row.insertAdjacentHTML('beforeend', iconSvg('crest', classes.join(' ')));
  }
  return row;
}

/** Accessible toggle switch. */
export function toggle(label: string, checked: boolean, onChange: (value: boolean) => void): HTMLElement {
  const control = el('div', {
    className: 'switch',
    attrs: { role: 'switch', tabindex: '0', 'aria-checked': String(checked), 'aria-label': label },
  });
  const set = (value: boolean): void => {
    control.setAttribute('aria-checked', String(value));
    onChange(value);
  };
  control.addEventListener('click', () => set(control.getAttribute('aria-checked') !== 'true'));
  control.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      set(control.getAttribute('aria-checked') !== 'true');
    }
  });
  return el('div', {
    className: 'setting-row',
    children: [el('label', { text: label }), control],
  });
}

export function slider(
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  onChange: (value: number) => void,
): HTMLElement {
  const input = el('input', {
    attrs: {
      type: 'range',
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(value),
      'aria-label': label,
    },
  }) as HTMLInputElement;
  const readout = el('span', { className: 'value', text: formatSliderValue(value, min, max) });
  input.addEventListener('input', () => {
    const next = Number(input.value);
    readout.textContent = formatSliderValue(next, min, max);
    onChange(next);
  });
  return el('div', {
    className: 'setting-row',
    children: [el('label', { text: label }), input, readout],
  });
}

function formatSliderValue(value: number, min: number, max: number): string {
  if (min === 0 && max === 1) return `${Math.round(value * 100)}%`;
  return String(Math.round(value * 100) / 100);
}

export function select<T extends string>(
  label: string,
  value: T,
  options: readonly { value: T; label: string }[],
  onChange: (value: T) => void,
): HTMLElement {
  const node = el('select', { attrs: { 'aria-label': label } }) as HTMLSelectElement;
  for (const option of options) {
    const optionNode = el('option', { text: option.label, attrs: { value: option.value } });
    if (option.value === value) optionNode.setAttribute('selected', 'selected');
    node.appendChild(optionNode);
  }
  node.addEventListener('change', () => onChange(node.value as T));
  return el('div', { className: 'setting-row', children: [el('label', { text: label }), node] });
}

export function emptyState(message: string): HTMLElement {
  return el('p', { className: 'help-text', text: message });
}

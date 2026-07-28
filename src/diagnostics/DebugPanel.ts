import { SPEED_PRESETS } from '../content/economy';
import { ENEMY_BASES } from '../content/enemyBases';
import { TROOP_LIST } from '../content/troops';
import { button, el } from '../ui/dom';
import type { UIHost } from '../ui/UIHost';

export interface DebugHooks {
  addResources: (gold: number, aether: number) => void;
  completeTimers: () => void;
  jumpCitadel: (level: number) => void;
  unlockAllTroops: () => void;
  spawnTroop: (troopId: string) => void;
  setSpeed: (multiplier: number) => void;
  winBattle: () => void;
  loseBattle: () => void;
  toggleNavDebug: () => void;
  toggleRangeDebug: () => void;
  loadBase: (baseId: string) => void;
  resetTutorial: () => void;
}

/**
 * Development-only tools, hidden behind `?debug=1` or a dev build. Nothing here ships enabled in
 * a production build.
 */
export class DebugPanel {
  private readonly root: HTMLElement;
  private readonly readout: HTMLElement;
  private open = false;

  constructor(parent: HTMLElement, private readonly host: UIHost, private readonly hooks: DebugHooks) {
    this.readout = el('div', { className: 'perf-readout hidden', dataset: { testid: 'perf-readout' } });
    this.root = el('div', { className: 'debug-panel hidden', dataset: { testid: 'debug-panel' } });
    parent.appendChild(this.readout);
    parent.appendChild(this.root);
    this.build();

    window.addEventListener('keydown', (event) => {
      if (event.key === '`' || event.key === '~') this.toggle();
    });
  }

  private build(): void {
    const grid = (children: HTMLElement[]): HTMLElement => el('div', { className: 'debug-grid', children });
    const mini = (label: string, onClick: () => void, testid: string): HTMLElement =>
      button({ label, variant: 'ghost', dataset: { testid }, onClick });

    this.root.replaceChildren(
      el('div', { className: 'section-title', text: 'Debug tools' }),
      grid([
        mini('+10k gold', () => this.hooks.addResources(10_000, 0), 'debug-gold'),
        mini('+10k aether', () => this.hooks.addResources(0, 10_000), 'debug-aether'),
        mini('+1M both', () => this.hooks.addResources(1_000_000, 1_000_000), 'debug-rich'),
        mini('Finish timers', () => this.hooks.completeTimers(), 'debug-timers'),
      ]),
      el('div', { className: 'section-title', text: 'Citadel' }),
      grid(
        [1, 2, 3, 4, 5].map((level) =>
          mini(`C${level}`, () => this.hooks.jumpCitadel(level), `debug-citadel-${level}`),
        ),
      ),
      el('div', { className: 'section-title', text: 'Army' }),
      grid([
        mini('Unlock troops', () => this.hooks.unlockAllTroops(), 'debug-unlock-troops'),
        mini('Reset tutorial', () => this.hooks.resetTutorial(), 'debug-reset-tutorial'),
      ]),
      this.troopSpawner(),
      el('div', { className: 'section-title', text: 'Timer speed' }),
      grid(
        SPEED_PRESETS.map((speed) =>
          mini(`${speed}x`, () => this.hooks.setSpeed(speed), `debug-speed-${speed}`),
        ),
      ),
      el('div', { className: 'section-title', text: 'Battle' }),
      grid([
        mini('Win', () => this.hooks.winBattle(), 'debug-win'),
        mini('Lose', () => this.hooks.loseBattle(), 'debug-lose'),
        mini('Nav debug', () => this.hooks.toggleNavDebug(), 'debug-nav'),
        mini('Ranges', () => this.hooks.toggleRangeDebug(), 'debug-ranges'),
      ]),
      this.baseLoader(),
    );
  }

  private troopSpawner(): HTMLElement {
    const node = el('select', { attrs: { 'aria-label': 'Spawn troop' } }) as HTMLSelectElement;
    for (const troop of TROOP_LIST) {
      node.appendChild(el('option', { text: troop.name, attrs: { value: troop.id } }));
    }
    return el('div', {
      className: 'debug-grid',
      children: [
        node,
        button({
          label: 'Spawn',
          variant: 'ghost',
          dataset: { testid: 'debug-spawn' },
          onClick: () => this.hooks.spawnTroop(node.value),
        }),
      ],
    });
  }

  private baseLoader(): HTMLElement {
    const node = el('select', { attrs: { 'aria-label': 'Load enemy base' } }) as HTMLSelectElement;
    for (const base of ENEMY_BASES) {
      node.appendChild(el('option', { text: base.name, attrs: { value: base.id } }));
    }
    return el('div', {
      className: 'debug-grid',
      children: [
        node,
        button({
          label: 'Raid it',
          variant: 'ghost',
          dataset: { testid: 'debug-load-base' },
          onClick: () => this.hooks.loadBase(node.value),
        }),
      ],
    });
  }

  toggle(): void {
    this.open = !this.open;
    this.root.classList.toggle('hidden', !this.open);
  }

  setMetricsVisible(visible: boolean): void {
    this.readout.classList.toggle('hidden', !visible);
  }

  updateMetrics(lines: string[]): void {
    if (this.readout.classList.contains('hidden')) return;
    this.readout.textContent = lines.join('\n');
    void this.host;
  }
}

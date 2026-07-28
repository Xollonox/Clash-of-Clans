import { ECONOMY } from '../content/economy';
import { t } from '../content/localisation';
import { getSpell } from '../content/spells';
import { getTroop } from '../content/troops';
import { formatClock, formatNumber } from '../utils/format';
import { crestRow, el } from './dom';
import { iconSvg } from './Icons';
import type { UIHost } from './UIHost';

/**
 * Battle heads-up display.
 *
 * Deliberately hugs the top and bottom edges so the playfield stays visible, with large touch
 * targets for the troop bar and Retreat kept well away from the rapid-deploy area.
 */
export class BattleHUD {
  readonly root: HTMLElement;
  private readonly topBar: HTMLElement;
  private readonly troopBar: HTMLElement;
  private readonly actions: HTMLElement;
  private readonly hint: HTMLElement;
  private lastSignature = '';
  private lastActionSignature = '';
  private lastTopSignature = '';

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.topBar = el('div', { className: 'battle-top', dataset: { testid: 'battle-top' } });
    this.troopBar = el('div', {
      className: 'troop-bar',
      dataset: { testid: 'battle-troopbar', tutorial: 'battle-troopbar' },
      attrs: { role: 'toolbar', 'aria-label': 'Troops available to deploy' },
    });
    this.actions = el('div', { className: 'battle-actions' });
    this.hint = el('div', { className: 'deploy-hint', dataset: { testid: 'deploy-hint' } });

    this.root = el('div', {
      className: 'hud hidden',
      dataset: { testid: 'battle-hud' },
      children: [
        this.topBar,
        this.hint,
        el('div', { className: 'battle-bottom', children: [this.troopBar, this.actions] }),
      ],
    });
    parent.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  update(): void {
    const battle = this.host.battle;
    if (!battle) return;
    this.renderTop(
      battle.timeLeft,
      battle.destruction.percent,
      battle.destruction.crests,
      battle.lootGold,
      battle.lootAether,
    );
    this.renderTroopBar();
    this.renderActions();
    this.renderHint();
  }

  private renderTop(
    timeLeft: number,
    destruction: number,
    crests: number,
    lootGold: number,
    lootAether: number,
  ): void {
    const urgent = timeLeft <= 20;
    // Rebuilding identical markup every frame would churn the DOM for no reason.
    const signature = `${Math.ceil(timeLeft)}|${Math.floor(destruction)}|${crests}|${Math.floor(lootGold)}|${Math.floor(lootAether)}`;
    if (signature === this.lastTopSignature) return;
    this.lastTopSignature = signature;
    this.topBar.replaceChildren(
      el('div', {
        className: `battle-stat ${urgent ? 'urgent' : ''}`,
        children: [
          el('span', { className: 'label', text: t('battle.time') }),
          el('span', { className: 'value', text: formatClock(timeLeft * 1000), dataset: { testid: 'battle-timer' } }),
        ],
      }),
      el('div', {
        className: 'battle-stat',
        children: [
          el('span', { className: 'label', text: t('battle.destruction') }),
          el('span', {
            className: 'value',
            text: `${Math.floor(destruction)}%`,
            dataset: { testid: 'battle-destruction' },
          }),
        ],
      }),
      el('div', {
        className: 'destruction-track',
        children: [
          el('div', { className: 'fill', style: { width: `${Math.min(100, destruction)}%` } }),
          el('div', { className: 'marker', style: { left: `${ECONOMY.crestThresholdPercent}%` } }),
        ],
      }),
      el('div', {
        className: 'battle-stat',
        children: [
          el('span', { className: 'label', text: t('battle.crests') }),
          crestRow(crests),
        ],
      }),
      el('div', {
        className: 'battle-stat',
        children: [
          el('span', { className: 'label', text: t('results.loot') }),
          el('span', {
            className: 'value',
            html: `<span class="cost gold">${iconSvg('gold')}${formatNumber(lootGold)}</span> <span class="cost aether">${iconSvg('aether')}${formatNumber(lootAether)}</span>`,
            style: { fontSize: 'var(--fs-sm)' },
          }),
        ],
      }),
    );
  }

  private renderTroopBar(): void {
    const battle = this.host.battle;
    if (!battle) return;

    // Rebuild only when the composition or selection actually changes.
    const signature = `${Object.entries(battle.reserve)
      .map(([id, n]) => `${id}:${n}`)
      .join(',')}|${this.host.selectedDeployTroop ?? ''}|${this.host.selectedSpell ?? ''}|${Object.entries(battle.spellsAvailable)
      .map(([id, n]) => `${id}:${n}`)
      .join(',')}`;
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;

    this.troopBar.replaceChildren();
    const entries = Object.entries(battle.reserve).sort((a, b) => a[0].localeCompare(b[0]));
    for (const [troopId, count] of entries) {
      const troop = getTroop(troopId);
      const selected = this.host.selectedDeployTroop === troopId;
      const node = el('button', {
        className: `troop-button ${selected ? 'selected' : ''}`,
        attrs: { type: 'button', 'aria-pressed': String(selected) },
        ariaLabel: `${troop.name}, ${count} remaining, ${troop.housing} housing each`,
        dataset: { testid: `deploy-troop-${troopId}` },
        html: `${iconSvg(troop.icon)}<span class="count">${count}</span><span class="housing">${troop.housing}h</span>`,
        onClick: () => this.host.selectDeployTroop(troopId),
      });
      if (count <= 0) node.disabled = true;
      this.troopBar.appendChild(node);
    }

    for (const [spellId, count] of Object.entries(battle.spellsAvailable)) {
      if (count <= 0) continue;
      const spell = getSpell(spellId);
      const selected = this.host.selectedSpell === spellId;
      this.troopBar.appendChild(
        el('button', {
          className: `troop-button ${selected ? 'selected' : ''}`,
          attrs: { type: 'button', 'aria-pressed': String(selected) },
          ariaLabel: `${spell.name}, ${count} remaining`,
          dataset: { testid: `cast-spell-${spellId}` },
          html: `${iconSvg(spell.icon)}<span class="count">${count}</span><span class="housing">spell</span>`,
          onClick: () => this.host.selectSpell(spellId),
        }),
      );
    }

    if (entries.length === 0) {
      this.troopBar.appendChild(
        el('div', { className: 'help-text', text: t('battle.outOfTroops'), style: { padding: '10px' } }),
      );
    }
  }

  private renderActions(): void {
    const paused = this.host.state === 'BATTLE_PAUSED';
    const speed = this.host.battleSpeed;
    // These are the buttons the player is actively tapping - only replace them when they change.
    const signature = `${paused}|${speed}`;
    if (signature === this.lastActionSignature) return;
    this.lastActionSignature = signature;
    this.actions.replaceChildren(
      el('button', {
        className: 'btn btn-ghost',
        attrs: { type: 'button' },
        ariaLabel: paused ? t('battle.resume') : t('battle.pause'),
        dataset: { testid: 'battle-pause' },
        html: `${iconSvg(paused ? 'play' : 'pause')}<span class="label">${paused ? t('battle.resume') : t('battle.pause')}</span>`,
        onClick: () => this.host.togglePause(),
      }),
      el('button', {
        className: 'btn btn-ghost',
        attrs: { type: 'button' },
        ariaLabel: `Battle speed ${speed}x`,
        dataset: { testid: 'battle-speed' },
        html: `${iconSvg('speed')}<span class="label">${speed}x</span>`,
        onClick: () => this.host.setBattleSpeed(speed >= 2 ? 1 : 2),
      }),
      el('button', {
        className: 'btn btn-danger',
        attrs: { type: 'button' },
        ariaLabel: t('battle.retreat'),
        dataset: { testid: 'battle-retreat' },
        html: `${iconSvg('flag')}<span class="label">${t('battle.retreat')}</span>`,
        onClick: () => this.host.retreat(),
      }),
    );
  }

  private renderHint(): void {
    const battle = this.host.battle;
    if (!battle) return;
    const selected = this.host.selectedDeployTroop;
    const spell = this.host.selectedSpell;
    if (spell) {
      this.hint.textContent = `Tap anywhere to cast ${getSpell(spell).name}`;
      this.hint.classList.remove('hidden');
      return;
    }
    if (!selected) {
      const any = Object.values(battle.reserve).some((n) => n > 0);
      this.hint.textContent = any ? 'Pick a troop, then tap the green ring' : t('battle.outOfTroops');
      this.hint.classList.remove('hidden');
      return;
    }
    const remaining = battle.remainingOf(selected);
    if (remaining <= 0) {
      this.hint.textContent = `No ${getTroop(selected).name} left`;
      this.hint.classList.remove('hidden');
      return;
    }
    this.hint.textContent = `${t('battle.deploy')} - ${getTroop(selected).name} x${remaining}`;
    this.hint.classList.remove('hidden');
  }

  invalidate(): void {
    this.lastSignature = '';
    this.lastActionSignature = '';
    this.lastTopSignature = '';
  }
}

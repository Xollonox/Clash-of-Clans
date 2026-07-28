import { ECONOMY } from '../../content/economy';
import { t } from '../../content/localisation';
import { TROOP_LIST, getTroop, getTroopLevel, troopDps } from '../../content/troops';
import {
  armyCapacity,
  armyHousingUsed,
  highestTrainingHallLevel,
  isTroopUnlocked,
  queuedHousing,
  researchSanctum,
  troopLevelCap,
} from '../../simulation/WorldState';
import { formatDuration, formatNumber, formatPercent } from '../../utils/format';
import { Panel } from '../Panel';
import { actionButton, button, costChip, el, progressLine, sectionTitle, statRow } from '../dom';
import { iconSvg } from '../Icons';
import type { UIHost } from '../UIHost';

type Tab = 'train' | 'army' | 'research';

/** Training queue, standing army and troop research, in one panel with three tabs. */
export class ArmyPanel {
  private readonly panel: Panel;
  private tab: Tab = 'train';

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: t('hud.army'),
      variant: 'sheet',
      testid: 'army-panel',
      onClose: () => this.host.closePanel(),
    });
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  show(tab: Tab = 'train'): void {
    this.tab = tab;
    this.panel.show();
    this.render();
  }

  hide(): void {
    this.panel.hide();
  }

  render(): void {
    const world = this.host.world;
    const used = armyHousingUsed(world);
    const queued = queuedHousing(world);
    const capacity = armyCapacity(world);

    this.panel.setTitle(t('hud.army'), `${used + queued} / ${capacity} ${t('army.capacity').toLowerCase()}`);
    this.panel.setTabs(
      [
        { id: 'train', label: 'Train', icon: 'barracks' },
        { id: 'army', label: 'Army', icon: 'army' },
        { id: 'research', label: 'Research', icon: 'research' },
      ],
      this.tab,
      (id) => {
        this.tab = id as Tab;
        this.host.sound('uiTap');
        this.render();
      },
    );

    const body = this.panel.body;
    body.replaceChildren(this.housingMeter(used, queued, capacity));

    if (this.tab === 'train') this.renderTrain(body);
    else if (this.tab === 'army') this.renderArmy(body);
    else this.renderResearch(body);
  }

  private housingMeter(used: number, queued: number, capacity: number): HTMLElement {
    const fraction = capacity > 0 ? Math.min(1, (used + queued) / capacity) : 0;
    return el('div', {
      className: 'housing-meter',
      children: [
        el('span', { html: iconSvg('camp') }),
        el('span', { text: `${used + queued}/${capacity}` }),
        el('div', { className: 'track', children: [el('div', { style: { width: `${fraction * 100}%` } })] }),
      ],
    });
  }

  /* ------------------------------------------------------------------- train */

  private renderTrain(body: HTMLElement): void {
    const world = this.host.world;
    const training = this.host.sim.training;
    const slots = training.parallelSlots();

    if (slots <= 0) {
      body.appendChild(el('p', { className: 'help-text', text: 'Build a Training Hall to start training troops.' }));
      return;
    }

    // Active queue.
    body.appendChild(sectionTitle(`${t('army.queue')} (${world.trainingQueue.length})`));
    if (world.trainingQueue.length === 0) {
      body.appendChild(el('p', { className: 'help-text', text: 'Nothing queued. Pick a troop below.' }));
    } else {
      const strip = el('div', { className: 'queue-strip', dataset: { testid: 'training-queue' } });
      world.trainingQueue.slice(0, 24).forEach((item, index) => {
        const troop = getTroop(item.troopId);
        const active = index < slots;
        const remaining = training.remainingMs(item, this.host.now());
        const fraction =
          active && item.startedMs !== null && item.endMs !== null
            ? 1 - remaining / Math.max(1, item.endMs - item.startedMs)
            : 0;
        const node = el('button', {
          className: `queue-item ${active ? 'training' : ''}`,
          attrs: { type: 'button' },
          ariaLabel: `Cancel ${troop.name}`,
          title: `${troop.name} - tap to cancel (${formatPercent(ECONOMY.trainingRefundFraction)} refund)`,
          dataset: { testid: `queue-item-${index}` },
          html: `${el('div', { className: 'fill', style: { height: `${fraction * 100}%` } }).outerHTML}${iconSvg(troop.icon)}`,
          onClick: () => {
            this.host.cancelTroop(item.troopId);
            this.render();
          },
        });
        strip.appendChild(node);
      });
      body.appendChild(strip);
      body.appendChild(
        el('p', {
          className: 'lore',
          text: t('army.cancelRefund', { percent: formatPercent(ECONOMY.trainingRefundFraction) }),
        }),
      );
    }

    // Troop roster.
    body.appendChild(sectionTitle('Troops'));
    for (const troop of TROOP_LIST) {
      const unlocked = isTroopUnlocked(world, troop.id);
      const level = world.troopLevels[troop.id] ?? 1;
      const stats = getTroopLevel(troop.id, level);
      const inQueue = world.trainingQueue.filter((i) => i.troopId === troop.id).length;
      const owned = world.army[troop.id] ?? 0;
      const blockReason = unlocked ? training.queueBlockReason(troop.id, 1) : null;

      const row = el('div', { className: 'troop-row', dataset: { testid: `troop-row-${troop.id}` } });
      row.appendChild(el('div', { className: 'card-icon', html: iconSvg(troop.icon) }));
      const meta = el('div', { className: 'meta' });
      meta.appendChild(
        el('div', { className: 'name', text: `${troop.name}${unlocked ? ` - lv ${level}` : ''}` }),
      );
      if (unlocked) {
        meta.appendChild(
          el('div', {
            className: 'sub',
            text: `${formatNumber(stats.health)} hp - ${troopDps(troop.id, level)} dps - ${troop.housing} housing - ${formatDuration(troop.trainSeconds * 1000)}`,
          }),
        );
        const cost = el('div', { className: 'card-cost' });
        cost.appendChild(costChip('aether', troop.trainCostAether, world.resources.aether >= troop.trainCostAether));
        meta.appendChild(cost);
      } else {
        const requirement =
          world.citadelLevel < troop.unlockCitadel
            ? `Requires Citadel ${troop.unlockCitadel}`
            : `Requires Training Hall ${troop.unlockTrainingHall} (yours: ${highestTrainingHallLevel(world)})`;
        meta.appendChild(el('div', { className: 'sub', text: requirement }));
      }
      row.appendChild(meta);

      const controls = el('div', { className: 'controls' });
      if (unlocked) {
        controls.appendChild(
          button({
            className: 'mini-btn',
            text: '-',
            variant: 'plain',
            disabled: inQueue === 0,
            ariaLabel: `Remove one ${troop.name} from the queue`,
            dataset: { testid: `troop-minus-${troop.id}` },
            onClick: () => {
              this.host.cancelTroop(troop.id);
              this.render();
            },
          }),
        );
        controls.appendChild(el('span', { className: 'count', text: `${owned}+${inQueue}` }));
        controls.appendChild(
          button({
            className: 'mini-btn',
            text: '+',
            variant: 'plain',
            disabled: blockReason !== null,
            title: blockReason ?? `Train a ${troop.name}`,
            ariaLabel: `Train one ${troop.name}`,
            dataset: { testid: `troop-plus-${troop.id}` },
            onClick: () => {
              this.host.queueTroop(troop.id, 1);
              this.render();
            },
          }),
        );
      } else {
        controls.appendChild(el('span', { className: 'card-lock', text: 'Locked' }));
      }
      row.appendChild(controls);
      body.appendChild(row);
    }

    this.panel.setFooter([
      actionButton({
        label: t('army.trainLast'),
        variant: 'ghost',
        dataset: { testid: 'army-train-last' },
        onClick: () => {
          this.host.trainLastArmy();
          this.render();
        },
      }),
      actionButton({
        label: 'Raid',
        icon: 'raid',
        variant: 'primary',
        dataset: { testid: 'army-goto-raid' },
        onClick: () => this.host.openRaidMap(),
      }),
    ]);
  }

  /* -------------------------------------------------------------------- army */

  private renderArmy(body: HTMLElement): void {
    const entries = this.host.army.entries();
    body.appendChild(sectionTitle('Standing army'));
    if (entries.length === 0) {
      body.appendChild(el('p', { className: 'help-text', text: 'No troops trained yet.' }));
    } else {
      for (const entry of entries) {
        const troop = getTroop(entry.troopId);
        const row = el('div', { className: 'troop-row' });
        row.appendChild(el('div', { className: 'card-icon', html: iconSvg(troop.icon) }));
        row.appendChild(
          el('div', {
            className: 'meta',
            children: [
              el('div', { className: 'name', text: `${entry.count}x ${troop.name}` }),
              el('div', {
                className: 'sub',
                text: `Level ${entry.level} - ${entry.housing} housing - ${troop.role}`,
              }),
            ],
          }),
        );
        body.appendChild(row);
      }
    }

    const reinforcements = this.host.army.reinforcements();
    if (reinforcements.length > 0) {
      body.appendChild(sectionTitle('Clan Hall reinforcements'));
      for (const entry of reinforcements) {
        body.appendChild(
          el('p', { className: 'help-text', text: `${entry.count}x ${getTroop(entry.troopId).name}` }),
        );
      }
    }

    body.appendChild(sectionTitle('How troops are spent'));
    body.appendChild(
      el('p', {
        className: 'help-text',
        text: 'Troops you deploy in a raid are spent. Troops you bring home undeployed go straight back into your camps.',
      }),
    );

    this.panel.setFooter([
      actionButton({
        label: t('army.clear'),
        variant: 'ghost',
        disabled: entries.length === 0,
        dataset: { testid: 'army-clear' },
        onClick: () => this.host.clearArmy(),
      }),
      actionButton({
        label: 'Raid',
        icon: 'raid',
        variant: 'primary',
        disabled: entries.length === 0,
        reason: entries.length === 0 ? t('raid.emptyArmy') : null,
        dataset: { testid: 'army-raid' },
        onClick: () => this.host.openRaidMap(),
      }),
    ]);
  }

  /* ---------------------------------------------------------------- research */

  private renderResearch(body: HTMLElement): void {
    const world = this.host.world;
    const sanctum = researchSanctum(world);
    if (!sanctum) {
      body.appendChild(
        el('p', { className: 'help-text', text: 'Build a Research Sanctum (Citadel 2) to upgrade troops.' }),
      );
      this.panel.setFooter([]);
      return;
    }

    const research = this.host.sim.research;
    if (world.research) {
      const project = world.research;
      const troop = getTroop(project.troopId);
      body.appendChild(sectionTitle('In progress'));
      body.appendChild(
        el('p', {
          className: 'help-text',
          text: `${troop.name} to level ${project.toLevel} - ${formatDuration(research.remainingMs(this.host.now()))} remaining`,
        }),
      );
      body.appendChild(progressLine(research.progressFraction(this.host.now())));
      if (this.host.isDev) {
        body.appendChild(
          actionButton({
            label: t('panel.finishNow'),
            variant: 'ghost',
            block: true,
            dataset: { testid: 'research-finish-now' },
            onClick: () => {
              research.finishNow();
              this.render();
            },
          }),
        );
      }
    }

    body.appendChild(sectionTitle('Troop upgrades'));
    for (const troop of TROOP_LIST) {
      if (!isTroopUnlocked(world, troop.id)) continue;
      const current = world.troopLevels[troop.id] ?? 1;
      const cap = troopLevelCap(world, troop.id);
      const preview = research.preview(troop.id);
      const row = el('div', { className: 'troop-row', dataset: { testid: `research-row-${troop.id}` } });
      row.appendChild(el('div', { className: 'card-icon', html: iconSvg(troop.icon) }));

      const meta = el('div', { className: 'meta' });
      meta.appendChild(el('div', { className: 'name', text: `${troop.name} - level ${current}/${cap}` }));
      if (preview) {
        const stats = el('div', { className: 'stat-rows' });
        stats.appendChild(
          statRow('Health', formatNumber(preview.fromHealth), `-> ${formatNumber(preview.toHealth)}`),
        );
        stats.appendChild(statRow('DPS', String(preview.fromDps), `-> ${preview.toDps}`));
        if (preview.toHeal !== undefined) {
          stats.appendChild(statRow('Heal', String(preview.fromHeal), `-> ${preview.toHeal}`));
        }
        meta.appendChild(stats);
        const cost = el('div', { className: 'card-cost' });
        cost.appendChild(
          costChip('aether', preview.costAether, world.resources.aether >= preview.costAether),
        );
        cost.appendChild(costChip('time', preview.seconds * 1000));
        meta.appendChild(cost);
      } else {
        meta.appendChild(el('div', { className: 'sub', text: 'Max level for this Citadel and Sanctum' }));
      }
      row.appendChild(meta);

      const reason = research.blockReason(troop.id);
      row.appendChild(
        actionButton({
          label: t('panel.research'),
          variant: 'primary',
          disabled: reason !== null,
          reason,
          dataset: { testid: `research-start-${troop.id}` },
          onClick: () => {
            this.host.startResearch(troop.id);
            this.render();
          },
        }),
      );
      body.appendChild(row);
    }
    this.panel.setFooter([]);
  }
}

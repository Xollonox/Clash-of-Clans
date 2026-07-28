import { displayNameFor, getBuilding, getBuildingLevel, maxLevelFor } from '../../content/buildings';
import { citadelUnlockPreview } from '../../content/citadelProgression';
import { t } from '../../content/localisation';
import { getTroop } from '../../content/troops';
import { dps } from '../../simulation/CombatSystem';
import { findBuilding } from '../../simulation/WorldState';
import { formatDuration, formatNumber, formatRate } from '../../utils/format';
import { Panel } from '../Panel';
import { actionButton, costChip, el, progressLine, sectionTitle, statRow } from '../dom';
import type { UIHost } from '../UIHost';

/**
 * Details for the selected structure: stats, what it does, an upgrade comparison, and the
 * available actions. Also hosts the Citadel unlock preview.
 */
export class BuildingPanel {
  private readonly panel: Panel;
  private instanceId: string | null = null;

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: 'Building',
      variant: 'side',
      testid: 'building-panel',
      onClose: () => this.host.selectBuilding(null),
    });
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  show(instanceId: string): void {
    this.instanceId = instanceId;
    this.panel.show();
    this.render();
  }

  hide(): void {
    this.instanceId = null;
    this.panel.hide();
  }

  render(): void {
    if (!this.instanceId) return;
    const world = this.host.world;
    const inst = findBuilding(world, this.instanceId);
    if (!inst) {
      this.hide();
      return;
    }
    const def = getBuilding(inst.typeId);
    const level = getBuildingLevel(inst.typeId, inst.level);
    const cap = maxLevelFor(inst.typeId, world.citadelLevel);
    const body = this.panel.body;
    body.replaceChildren();

    this.panel.setTitle(
      displayNameFor(inst.typeId, inst.level),
      `${t('common.level')} ${inst.level}${cap > 0 ? ` / ${cap}` : ''}`,
    );

    // In-progress timer.
    if (inst.state !== 'complete') {
      const remaining = this.host.sim.construction.remainingMs(inst, this.host.now());
      const fraction = this.host.sim.construction.progressFraction(inst, this.host.now());
      body.appendChild(sectionTitle(inst.state === 'upgrading' ? t('panel.upgrading') : t('panel.underConstruction')));
      body.appendChild(progressLine(fraction));
      body.appendChild(
        el('p', { className: 'help-text', text: `${formatDuration(remaining)} remaining` }),
      );
      if (this.host.isDev) {
        body.appendChild(
          actionButton({
            label: t('panel.finishNow'),
            variant: 'ghost',
            block: true,
            dataset: { testid: 'building-finish-now' },
            onClick: () => {
              this.host.sim.construction.finishNow(inst.id);
              this.render();
            },
          }),
        );
      }
    }

    body.appendChild(el('p', { className: 'help-text', text: def.description }));
    body.appendChild(el('p', { className: 'lore', text: def.lore }));

    // Stats.
    body.appendChild(sectionTitle('Stats'));
    const stats = el('div', { className: 'stat-rows' });
    stats.appendChild(statRow('Health', formatNumber(level.health)));
    if (level.production) {
      stats.appendChild(statRow('Produces', formatRate(level.production.perHour)));
      stats.appendChild(
        statRow(
          'Stored',
          `${formatNumber(level.production.resource === 'gold' ? inst.storedGold : inst.storedAether)} / ${formatNumber(level.production.capacity)}`,
        ),
      );
    }
    if (level.storage) {
      if (level.storage.gold > 0) stats.appendChild(statRow('Gold capacity', formatNumber(level.storage.gold)));
      if (level.storage.aether > 0) stats.appendChild(statRow('Aether capacity', formatNumber(level.storage.aether)));
    }
    if (level.housing) stats.appendChild(statRow('Troop housing', formatNumber(level.housing)));
    if (level.queueSlots) stats.appendChild(statRow('Training slots', String(level.queueSlots)));
    if (level.troopLevelCap) stats.appendChild(statRow('Troop level cap', String(level.troopLevelCap)));
    if (level.spellSlots) stats.appendChild(statRow('Spell slots', String(level.spellSlots)));
    if (level.reinforcementHousing) {
      stats.appendChild(statRow('Reinforcement housing', String(level.reinforcementHousing)));
    }
    if (level.attack) {
      stats.appendChild(statRow('Damage per second', String(dps(level.attack.damage, level.attack.attackInterval))));
      stats.appendChild(statRow('Damage per hit', formatNumber(level.attack.damage)));
      stats.appendChild(
        statRow('Range', `${level.attack.minRange ? `${level.attack.minRange} - ` : ''}${level.attack.range} tiles`),
      );
      stats.appendChild(
        statRow(
          'Targets',
          level.attack.targets === 'both' ? 'Ground and air' : level.attack.targets === 'air' ? 'Air only' : 'Ground only',
        ),
      );
      if (level.attack.splashRadius) stats.appendChild(statRow('Splash', `${level.attack.splashRadius} tiles`));
    }
    if (level.trap) {
      stats.appendChild(statRow('Damage', formatNumber(level.trap.damage)));
      stats.appendChild(statRow('Radius', `${level.trap.radius} tiles`));
      stats.appendChild(
        statRow('Triggers on', level.trap.targets === 'air' ? 'Air troops' : 'Ground troops'),
      );
      if (level.trap.maxHousingRemoved) {
        stats.appendChild(statRow('Removes housing up to', String(level.trap.maxHousingRemoved)));
      }
    }
    body.appendChild(stats);

    // Upgrade comparison.
    if (inst.state === 'complete') {
      if (inst.level < cap) {
        const next = getBuildingLevel(inst.typeId, inst.level + 1);
        body.appendChild(sectionTitle(`Upgrade to level ${inst.level + 1}`));
        const compare = el('div', { className: 'stat-rows' });
        compare.appendChild(
          statRow('Health', formatNumber(level.health), `+${formatNumber(next.health - level.health)}`),
        );
        if (level.production && next.production) {
          compare.appendChild(
            statRow(
              'Production',
              formatRate(level.production.perHour),
              `+${formatNumber(next.production.perHour - level.production.perHour)}/hr`,
            ),
          );
        }
        if (level.attack && next.attack) {
          compare.appendChild(
            statRow(
              'DPS',
              String(dps(level.attack.damage, level.attack.attackInterval)),
              `+${Math.round((dps(next.attack.damage, next.attack.attackInterval) - dps(level.attack.damage, level.attack.attackInterval)) * 10) / 10}`,
            ),
          );
        }
        if (level.storage && next.storage) {
          if (next.storage.gold > 0) {
            compare.appendChild(
              statRow('Gold capacity', formatNumber(level.storage.gold), `+${formatNumber(next.storage.gold - level.storage.gold)}`),
            );
          }
          if (next.storage.aether > 0) {
            compare.appendChild(
              statRow('Aether capacity', formatNumber(level.storage.aether), `+${formatNumber(next.storage.aether - level.storage.aether)}`),
            );
          }
        }
        if (level.housing && next.housing) {
          compare.appendChild(statRow('Housing', String(level.housing), `+${next.housing - level.housing}`));
        }
        body.appendChild(compare);

        const costRow = el('div', { className: 'card-cost' });
        if (next.costGold > 0) {
          costRow.appendChild(costChip('gold', next.costGold, world.resources.gold >= next.costGold));
        }
        if (next.costAether > 0) {
          costRow.appendChild(costChip('aether', next.costAether, world.resources.aether >= next.costAether));
        }
        costRow.appendChild(costChip('time', next.buildSeconds * 1000));
        body.appendChild(costRow);
      } else {
        body.appendChild(el('p', { className: 'help-text', text: t('panel.maxLevel') }));
      }
    }

    // Citadel unlock preview.
    if (def.role === 'citadel' && inst.state === 'complete' && inst.level < 5) {
      const preview = citadelUnlockPreview(inst.level);
      body.appendChild(sectionTitle('Unlocks at the next level'));
      const list = el('ul', { className: 'help-text' });
      for (const note of preview.notes) list.appendChild(el('li', { text: note }));
      list.appendChild(el('li', { text: `Buildable area grows to ${preview.buildableTiles} tiles` }));
      list.appendChild(el('li', { text: `Army capacity target ${preview.armyCapacity}` }));
      for (const troopId of preview.troops) {
        list.appendChild(el('li', { text: `New troop: ${getTroop(troopId).name}` }));
      }
      body.appendChild(list);
    }

    this.renderFooter(inst.id);
  }

  private renderFooter(instanceId: string): void {
    const world = this.host.world;
    const inst = findBuilding(world, instanceId);
    if (!inst) return;
    const def = getBuilding(inst.typeId);
    const construction = this.host.sim.construction;
    const buttons: (Node | false)[] = [];

    const collectable = this.host.sim.economy.hasCollectable(inst);
    if (collectable) {
      buttons.push(
        actionButton({
          label: t('panel.collect'),
          icon: 'collect',
          variant: 'good',
          dataset: { testid: 'building-collect' },
          onClick: () => {
            this.host.collectFrom(inst.id);
            this.render();
          },
        }),
      );
    }

    if (inst.state === 'complete') {
      const cap = maxLevelFor(inst.typeId, world.citadelLevel);
      if (inst.level < cap) {
        const reason = construction.upgradeBlockReason(inst.id);
        buttons.push(
          actionButton({
            label: t('panel.upgrade'),
            icon: 'upgrade',
            variant: 'primary',
            disabled: reason !== null,
            reason,
            dataset: { testid: 'building-upgrade' },
            onClick: () => {
              this.host.upgradeBuilding(inst.id);
              this.render();
            },
          }),
        );
      }
      if (def.movable) {
        buttons.push(
          actionButton({
            label: t('panel.move'),
            icon: 'move',
            variant: 'ghost',
            dataset: { testid: 'building-move' },
            onClick: () => this.host.beginMove(inst.id),
          }),
        );
      }
      if (def.role === 'barracks' || def.role === 'camp') {
        buttons.push(
          actionButton({
            label: t('panel.train'),
            icon: 'army',
            variant: 'ghost',
            dataset: { testid: 'building-train' },
            onClick: () => this.host.openPanel('army'),
          }),
        );
      }
      if (def.role === 'research') {
        buttons.push(
          actionButton({
            label: t('panel.research'),
            icon: 'research',
            variant: 'ghost',
            dataset: { testid: 'building-research' },
            onClick: () => this.host.openPanel('army'),
          }),
        );
      }
      if (construction.canRemove(inst.id)) {
        buttons.push(
          actionButton({
            label: t('panel.sell'),
            icon: 'trash',
            variant: 'ghost',
            dataset: { testid: 'building-remove' },
            onClick: () => this.host.removeBuilding(inst.id),
          }),
        );
      }
    }

    this.panel.setFooter(buttons);
  }
}

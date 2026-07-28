import { getEnemyBase } from '../content/enemyBases';
import { t } from '../content/localisation';
import type { BattleResultSummary } from '../simulation/entities/BattleEntities';
import { formatDuration, formatNumber } from '../utils/format';
import { Panel } from './Panel';
import { actionButton, crestRow, el, sectionTitle, statRow } from './dom';
import type { UIHost } from './UIHost';

const END_REASON_TEXT: Readonly<Record<string, string>> = {
  totalDestruction: 'The hold was levelled completely.',
  timeExpired: 'The raid timer ran out.',
  armyEliminated: 'Your army was wiped out.',
  retreat: 'You called the retreat.',
  none: '',
};

/** Post-raid summary: crests, loot, destruction and troop accounting. */
export class ResultsPanel {
  private readonly panel: Panel;

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: 'Raid Report',
      variant: 'modal',
      testid: 'results-panel',
      scrim: true,
      onClose: () => this.host.finishBattleAndReturn(),
    });
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  show(result: BattleResultSummary): void {
    this.panel.show();
    this.render(result);
  }

  hide(): void {
    this.panel.hide();
  }

  private render(result: BattleResultSummary): void {
    const base = getEnemyBase(result.baseId);
    const won = result.crests > 0;
    this.panel.setTitle(base.name, base.difficulty);

    const body = this.panel.body;
    body.replaceChildren(
      el('div', {
        className: `results-headline ${won ? 'win' : 'lose'}`,
        text: won ? t('results.victory') : t('results.defeat'),
        dataset: { testid: 'results-headline' },
      }),
      el('div', {
        className: 'results-crests',
        children: [crestRow(result.crests, 3, true)],
        dataset: { testid: 'results-crests' },
      }),
      el('p', { className: 'help-text', text: END_REASON_TEXT[result.endReason] ?? '' }),
    );

    body.appendChild(sectionTitle(t('results.loot')));
    const loot = el('div', { className: 'stat-rows' });
    loot.appendChild(statRow('Gold', formatNumber(result.lootGold)));
    loot.appendChild(statRow('Aether', formatNumber(result.lootAether)));
    if (result.firstWin && result.crestTokens > 0) {
      loot.appendChild(statRow(t('results.firstWin'), `${result.crestTokens} crest tokens`));
    }
    loot.appendChild(statRow('Experience', `${formatNumber(result.xp)} xp`));
    body.appendChild(loot);

    body.appendChild(sectionTitle('Battle'));
    const stats = el('div', { className: 'stat-rows' });
    stats.appendChild(statRow(t('battle.destruction'), `${result.destructionPercent}%`));
    stats.appendChild(statRow('Citadel Core', result.citadelDestroyed ? 'Destroyed' : 'Standing'));
    stats.appendChild(statRow('Duration', formatDuration(result.durationSeconds * 1000)));
    stats.appendChild(statRow(t('results.deployed'), String(result.troopsDeployed)));
    stats.appendChild(statRow(t('results.unused'), String(result.troopsUnused)));
    const defences = result.destroyedByRole.defence ?? 0;
    if (defences > 0) stats.appendChild(statRow('Defences destroyed', String(defences)));
    body.appendChild(stats);

    body.appendChild(
      el('p', {
        className: 'lore',
        text: 'Deployed troops are spent. Undeployed troops have returned to your camps.',
      }),
    );

    this.panel.setFooter([
      actionButton({
        label: t('results.return'),
        variant: 'primary',
        block: true,
        dataset: { testid: 'results-return', tutorial: 'results-return' },
        onClick: () => this.host.finishBattleAndReturn(),
      }),
    ]);
  }
}

/** "While you were away" summary shown after offline progress is applied. */
export class OfflinePanel {
  private readonly panel: Panel;

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: t('offline.title'),
      variant: 'modal',
      testid: 'offline-panel',
      scrim: true,
      onClose: () => this.host.closePanel(),
    });
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  show(): void {
    const summary = this.host.offlineSummary;
    this.panel.show();
    const body = this.panel.body;
    body.replaceChildren();

    if (!summary || !summary.anything) {
      body.appendChild(el('p', { className: 'help-text', text: t('offline.none') }));
    } else {
      this.panel.setTitle(t('offline.title'), `Away for ${formatDuration(summary.elapsedMs)}`);
      const stats = el('div', { className: 'stat-rows' });
      if (summary.goldProduced > 0) stats.appendChild(statRow('Gold produced', formatNumber(summary.goldProduced)));
      if (summary.aetherProduced > 0) {
        stats.appendChild(statRow('Aether produced', formatNumber(summary.aetherProduced)));
      }
      if (summary.troopsTrained > 0) stats.appendChild(statRow('Troops trained', String(summary.troopsTrained)));
      if (summary.researchCompleted) stats.appendChild(statRow('Research finished', summary.researchCompleted));
      for (const name of summary.buildingsCompleted) stats.appendChild(statRow('Completed', name));
      body.appendChild(stats);
      if (summary.elapsedMs > summary.cappedMs) {
        body.appendChild(
          el('p', {
            className: 'lore',
            text: 'Offline production is capped at 8 hours, so some time was not counted.',
          }),
        );
      }
    }

    this.panel.setFooter([
      actionButton({
        label: t('common.ok'),
        variant: 'primary',
        block: true,
        dataset: { testid: 'offline-ok' },
        onClick: () => this.host.closePanel(),
      }),
    ]);
  }

  hide(): void {
    this.panel.hide();
  }
}

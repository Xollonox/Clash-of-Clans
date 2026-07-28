import { ENEMY_BASES } from '../../content/enemyBases';
import { t } from '../../content/localisation';
import { formatNumber } from '../../utils/format';
import { Panel } from '../Panel';
import { button, crestRow, el, sectionTitle } from '../dom';
import { iconSvg } from '../Icons';
import type { UIHost } from '../UIHost';

/** Raid map: every enemy hold, its difficulty, loot, lock state and your best result. */
export class RaidPanel {
  private readonly panel: Panel;
  private readonly previewBar: HTMLElement;

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: t('raid.title'),
      variant: 'sheet',
      testid: 'raid-panel',
      onClose: () => this.host.goHome(),
    });

    // Scouting bar shown over the previewed base.
    this.previewBar = el('div', {
      className: 'mode-banner hidden',
      dataset: { testid: 'raid-preview-bar' },
    });
    parent.appendChild(this.previewBar);
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  show(): void {
    this.panel.show();
    this.render();
  }

  hide(): void {
    this.panel.hide();
  }

  render(): void {
    const world = this.host.world;
    const body = this.panel.body;
    body.replaceChildren();

    const armyCount = this.host.army.totalTroops();
    const housing = this.host.army.housingUsed();
    this.panel.setTitle(t('raid.title'), `${armyCount} troops - ${housing} housing ready`);

    if (armyCount === 0) {
      body.appendChild(
        el('p', { className: 'help-text', text: t('raid.emptyArmy'), dataset: { testid: 'raid-empty-army' } }),
      );
    }

    let tier = 0;
    for (const base of ENEMY_BASES) {
      if (base.tier !== tier) {
        tier = base.tier;
        body.appendChild(sectionTitle(`Tier ${tier} - Citadel ${base.citadelLevel} holds`));
      }
      body.appendChild(this.baseCard(base.id, armyCount > 0));
      void world;
    }
  }

  private baseCard(baseId: string, hasArmy: boolean): HTMLElement {
    const base = ENEMY_BASES.find((b) => b.id === baseId)!;
    const world = this.host.world;
    const locked = base.requiredCitadel > world.citadelLevel;
    const record = this.host.rewards.bestResultFor(base.id);

    const card = el('div', {
      className: `raid-card ${locked ? 'locked' : ''}`,
      dataset: { testid: `raid-card-${base.id}` },
    });

    card.appendChild(
      el('div', {
        className: 'raid-card-head',
        children: [
          el('span', { className: 'name', text: base.name }),
          el('span', { className: `difficulty ${base.difficulty.toLowerCase()}`, text: base.difficulty }),
          crestRow(record?.crests ?? 0),
        ],
      }),
    );
    card.appendChild(el('p', { className: 'lore', text: base.flavour }));
    card.appendChild(
      el('div', {
        className: 'raid-card-meta',
        children: [
          el('span', { html: `${iconSvg('citadel')} Citadel ${base.citadelLevel}` }),
          el('span', { html: `${iconSvg('gold')} ${formatNumber(base.loot.gold)}` }),
          el('span', { html: `${iconSvg('aether')} ${formatNumber(base.loot.aether)}` }),
          el('span', { html: `${iconSvg('army')} ${t('raid.suggested')} ${base.suggestedArmy}` }),
          record
            ? el('span', { text: `${t('raid.best')} ${Math.round(record.destruction)}%` })
            : el('span', { className: 'lore', text: 'Never attacked' }),
        ],
      }),
    );

    if (locked) {
      card.appendChild(
        el('p', { className: 'card-lock', text: t('raid.locked', { level: base.requiredCitadel }) }),
      );
      return card;
    }

    card.appendChild(
      el('div', {
        className: 'raid-card-actions',
        children: [
          button({
            label: t('raid.preview'),
            icon: 'scout',
            variant: 'ghost',
            dataset: { testid: `raid-scout-${base.id}`, tutorial: 'raid-scout' },
            onClick: () => this.host.previewBase(base.id),
          }),
          button({
            label: t('raid.attack'),
            icon: 'raid',
            variant: 'primary',
            disabled: !hasArmy,
            title: hasArmy ? `Attack ${base.name}` : t('raid.emptyArmy'),
            dataset: { testid: `raid-attack-${base.id}` },
            onClick: () => this.host.startRaid(base.id),
          }),
        ],
      }),
    );
    return card;
  }

  /* ------------------------------------------------------------- preview bar */

  showPreview(baseId: string): void {
    const base = ENEMY_BASES.find((b) => b.id === baseId);
    if (!base) return;
    const hasArmy = this.host.army.totalTroops() > 0;
    this.previewBar.replaceChildren(
      el('span', { text: `Scouting ${base.name}` }),
      el('span', {
        className: 'status ok',
        text: `${formatNumber(base.loot.gold)} gold - ${formatNumber(base.loot.aether)} aether`,
      }),
      el('div', {
        className: 'mode-actions',
        children: [
          button({
            label: t('common.back'),
            variant: 'ghost',
            dataset: { testid: 'preview-back' },
            onClick: () => this.host.leavePreview(),
          }),
          button({
            label: t('raid.attack'),
            variant: 'primary',
            disabled: !hasArmy,
            dataset: { testid: 'preview-attack' },
            onClick: () => this.host.startRaid(base.id),
          }),
        ],
      }),
    );
    this.previewBar.classList.remove('hidden');
  }

  hidePreview(): void {
    this.previewBar.classList.add('hidden');
  }
}

import type { BuildingCategory, BuildingDef } from '../../content/balanceTypes';
import { BUILDING_LIST, buildLimitFor, getBuildingLevel, maxLevelFor } from '../../content/buildings';
import { t } from '../../content/localisation';
import { countOfType, freeBuilders } from '../../simulation/WorldState';
import { formatDuration } from '../../utils/format';
import { Panel } from '../Panel';
import { costChip, el } from '../dom';
import { iconSvg } from '../Icons';
import type { UIHost } from '../UIHost';

const CATEGORY_ORDER: readonly BuildingCategory[] = [
  'resources',
  'defences',
  'army',
  'walls',
  'traps',
  'decorations',
  'core',
];

const CATEGORY_LABELS: Readonly<Record<BuildingCategory, string>> = {
  resources: t('build.cat.resources'),
  defences: t('build.cat.defences'),
  army: t('build.cat.army'),
  walls: t('build.cat.walls'),
  traps: t('build.cat.traps'),
  decorations: t('build.cat.decorations'),
  core: t('build.cat.core'),
};

/** Build menu: category tabs and a card per structure with cost, limit and lock reasons. */
export class BuildMenu {
  private readonly panel: Panel;
  private category: BuildingCategory = 'resources';

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: t('build.title'),
      variant: 'sheet',
      testid: 'build-menu',
      onClose: () => this.host.closePanel(),
    });
  }

  show(): void {
    this.panel.show();
    this.render();
  }

  hide(): void {
    this.panel.hide();
  }

  get isVisible(): boolean {
    return this.panel.isVisible;
  }

  render(): void {
    const world = this.host.world;
    const available = BUILDING_LIST.filter(
      (def) => def.requiredCitadel <= world.citadelLevel && buildLimitFor(def.id, world.citadelLevel) > 0,
    );
    const categories = CATEGORY_ORDER.filter((category) => available.some((def) => def.category === category));
    if (!categories.includes(this.category)) this.category = categories[0] ?? 'resources';

    this.panel.setTabs(
      categories.map((category) => ({ id: category, label: CATEGORY_LABELS[category] })),
      this.category,
      (id) => {
        this.category = id as BuildingCategory;
        this.host.sound('uiTap');
        this.render();
      },
    );

    const grid = el('div', { className: 'card-grid' });
    const inCategory = BUILDING_LIST.filter((def) => def.category === this.category);
    for (const def of inCategory) {
      grid.appendChild(this.buildCard(def));
    }

    this.panel.body.replaceChildren(
      el('p', {
        className: 'help-text',
        text:
          this.category === 'walls'
            ? 'Ramparts are placed by dragging a line. They finish instantly and do not need a builder.'
            : this.category === 'decorations'
              ? 'Decorations are cosmetic, place instantly, and never block a build.'
              : 'Pick a structure, then tap the island to position it.',
      }),
      grid,
    );
    this.panel.setTitle(t('build.title'), `Citadel ${world.citadelLevel} - ${freeBuilders(world)} builder(s) free`);
  }

  private buildCard(def: BuildingDef): HTMLElement {
    const world = this.host.world;
    const limit = buildLimitFor(def.id, world.citadelLevel);
    const owned = countOfType(world, def.id);
    const unlocked = def.requiredCitadel <= world.citadelLevel && limit > 0;
    const level = getBuildingLevel(def.id, 1);
    const affordableGold = world.resources.gold >= level.costGold;
    const affordableAether = world.resources.aether >= level.costAether;
    const atLimit = owned >= limit;
    const needsBuilder = def.category !== 'walls' && def.category !== 'decorations';
    const noBuilder = needsBuilder && freeBuilders(world) <= 0;

    let lockReason: string | null = null;
    if (!unlocked) lockReason = t('build.needCitadel', { level: def.requiredCitadel });
    else if (atLimit) lockReason = `Limit ${limit} reached`;
    else if (!affordableGold) lockReason = t('build.notEnough', { resource: 'gold' });
    else if (!affordableAether) lockReason = t('build.notEnough', { resource: 'aether' });
    else if (noBuilder) lockReason = t('build.noBuilder');

    const disabled = !unlocked || atLimit;
    const card = el('button', {
      className: `card ${disabled ? 'locked' : ''}`,
      attrs: { type: 'button' },
      dataset: { testid: `build-card-${def.id}` },
      ariaLabel: `${def.name}. ${lockReason ?? 'Available'}`,
      onClick: () => {
        if (disabled) {
          this.host.sound('uiError');
          this.host.bus.emit('toast', { message: lockReason ?? 'Unavailable', tone: 'bad' });
          return;
        }
        this.host.sound('uiConfirm');
        if (def.category === 'walls') this.host.beginWallPlacement();
        else this.host.beginPlacement(def.id);
      },
    });

    card.appendChild(el('div', { className: 'card-icon', html: iconSvg(def.icon) }));
    card.appendChild(el('div', { className: 'card-name', text: def.name }));
    card.appendChild(
      el('div', {
        className: 'card-note',
        text: unlocked ? `${owned}/${limit} built - max level ${maxLevelFor(def.id, world.citadelLevel)}` : def.description,
      }),
    );

    const cost = el('div', { className: 'card-cost' });
    if (level.costGold > 0) cost.appendChild(costChip('gold', level.costGold, affordableGold));
    if (level.costAether > 0) cost.appendChild(costChip('aether', level.costAether, affordableAether));
    if (needsBuilder && level.buildSeconds > 0) {
      cost.appendChild(
        el('span', {
          className: 'cost time',
          html: `${iconSvg('clock')}<span>${formatDuration(level.buildSeconds * 1000)}</span>`,
        }),
      );
    }
    card.appendChild(cost);

    if (lockReason && disabled) card.appendChild(el('span', { className: 'card-lock', text: lockReason }));
    return card;
  }
}

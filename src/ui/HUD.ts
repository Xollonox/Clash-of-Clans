import { t } from '../content/localisation';
import { formatNumber } from '../utils/format';
import {
  armyCapacity,
  armyHousingUsed,
  freeBuilders,
  storageCapacity,
  totalBuilders,
  xpProgress,
} from '../simulation/WorldState';
import { iconSvg } from './Icons';
import { button, clear, el } from './dom';
import type { UIHost } from './UIHost';

/**
 * The persistent heads-up display: kingdom badge, resource chips, quest chip, action bar and the
 * on-screen camera cluster (which is the dependable alternative to touch gestures).
 */
export class HUD {
  readonly root: HTMLElement;
  private readonly goldChip: HTMLElement;
  private readonly aetherChip: HTMLElement;
  private readonly builderChip: HTMLElement;
  private readonly crestChip: HTMLElement;
  private readonly kingdomBadge: HTMLElement;
  private readonly questChip: HTMLElement;
  private readonly actionBar: HTMLElement;
  private readonly modeBanner: HTMLElement;
  private readonly cameraCluster: HTMLElement;

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.kingdomBadge = this.buildKingdomBadge();
    this.goldChip = this.buildResourceChip('gold', 'chip-gold');
    this.aetherChip = this.buildResourceChip('aether', 'chip-aether');
    this.builderChip = this.buildSimpleChip('builder', 'chip-builders');
    this.crestChip = this.buildSimpleChip('crest', 'chip-crest');
    this.questChip = this.buildQuestChip();
    this.actionBar = el('div', { className: 'action-bar' });
    this.cameraCluster = this.buildCameraCluster();
    this.modeBanner = el('div', { className: 'mode-banner hidden', dataset: { testid: 'mode-banner' } });

    this.root = el('div', {
      className: 'hud hidden',
      dataset: { testid: 'hud' },
      children: [
        el('div', {
          className: 'hud-top',
          children: [
            this.kingdomBadge,
            el('div', {
              className: 'resource-bar',
              children: [this.crestChip, this.builderChip, this.goldChip, this.aetherChip],
            }),
          ],
        }),
        this.questChip,
        this.modeBanner,
        el('div', {
          className: 'hud-bottom',
          children: [this.actionBar, this.cameraCluster],
        }),
      ],
    });
    parent.appendChild(this.root);
    this.buildActionBar();
  }

  /* ------------------------------------------------------------------ pieces */

  private buildKingdomBadge(): HTMLElement {
    return el('button', {
      className: 'kingdom-badge',
      attrs: { type: 'button' },
      dataset: { testid: 'kingdom-badge', tutorial: 'kingdom-badge' },
      ariaLabel: 'Kingdom and Citadel level',
      onClick: () => this.host.openPanel('quests'),
    });
  }

  private buildResourceChip(kind: 'gold' | 'aether', className: string): HTMLElement {
    return el('div', {
      className: `resource-chip ${className}`,
      dataset: { testid: `chip-${kind}` },
      attrs: { role: 'status' },
    });
  }

  private buildSimpleChip(kind: string, className: string): HTMLElement {
    return el('div', {
      className: `resource-chip ${className}`,
      dataset: { testid: `chip-${kind}` },
      attrs: { role: 'status' },
    });
  }

  private buildQuestChip(): HTMLElement {
    return el('button', {
      className: 'quest-chip hidden',
      attrs: { type: 'button' },
      dataset: { testid: 'quest-chip', tutorial: 'quest-chip' },
      onClick: () => this.host.openPanel('quests'),
    });
  }

  private buildCameraCluster(): HTMLElement {
    const make = (iconName: string, label: string, testid: string, onClick: () => void): HTMLElement =>
      el('button', {
        className: 'camera-button',
        attrs: { type: 'button' },
        ariaLabel: label,
        title: label,
        dataset: { testid },
        html: iconSvg(iconName),
        onClick,
      });

    return el('div', {
      className: 'camera-controls',
      dataset: { testid: 'camera-controls' },
      children: [
        make('rotateLeft', 'Rotate camera left', 'camera-rotate-left', () =>
          this.host.camera.rotateQuarter(-1),
        ),
        make('rotateRight', 'Rotate camera right', 'camera-rotate-right', () =>
          this.host.camera.rotateQuarter(1),
        ),
        make('zoomIn', 'Zoom in', 'camera-zoom-in', () => this.host.camera.zoomBy(0.8)),
        make('zoomOut', 'Zoom out', 'camera-zoom-out', () => this.host.camera.zoomBy(1.25)),
        make('recenter', 'Reset camera', 'camera-reset', () => this.host.camera.reset()),
      ],
    });
  }

  private buildActionBar(): void {
    clear(this.actionBar);
    const entries: { icon: string; label: string; panel: 'build' | 'army' | 'raid' | 'quests' | 'settings'; testid: string }[] = [
      { icon: 'build', label: t('hud.build'), panel: 'build', testid: 'hud-build' },
      { icon: 'army', label: t('hud.army'), panel: 'army', testid: 'hud-army' },
      { icon: 'raid', label: t('hud.raid'), panel: 'raid', testid: 'hud-raid' },
      { icon: 'quest', label: t('hud.quests'), panel: 'quests', testid: 'hud-quests' },
      { icon: 'settings', label: t('hud.menu'), panel: 'settings', testid: 'hud-settings' },
    ];
    for (const entry of entries) {
      const node = el('button', {
        className: 'action-button',
        attrs: { type: 'button' },
        dataset: { testid: entry.testid, tutorial: entry.testid, panel: entry.panel },
        ariaLabel: entry.label,
        html: `${iconSvg(entry.icon)}<span class="label">${entry.label}</span>`,
        onClick: () => {
          if (entry.panel === 'raid') this.host.openRaidMap();
          else this.host.openPanel(entry.panel);
        },
      });
      this.actionBar.appendChild(node);
    }
  }

  /* -------------------------------------------------------------- rendering */

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  setCameraControlsVisible(visible: boolean): void {
    this.cameraCluster.classList.toggle('hidden', !visible);
  }

  setActionBarVisible(visible: boolean): void {
    this.actionBar.classList.toggle('hidden', !visible);
  }

  /** Updates every readout. Cheap enough to call a few times a second. */
  update(): void {
    const world = this.host.world;
    const caps = storageCapacity(world);
    const xp = xpProgress(world.profile.xp);

    this.kingdomBadge.innerHTML = `
      <span class="kingdom-crest">${world.profile.kingdomLevel}</span>
      <span class="kingdom-meta">
        <strong>${t('hud.citadel')} ${world.citadelLevel}</strong>
        <span>${t('hud.kingdom')} ${world.profile.kingdomLevel}</span>
        <span class="xp-track"><span class="xp-fill" style="width:${Math.round((xp.into / xp.needed) * 100)}%"></span></span>
      </span>`;

    this.renderResourceChip(this.goldChip, 'gold', world.resources.gold, caps.gold);
    this.renderResourceChip(this.aetherChip, 'aether', world.resources.aether, caps.aether);

    const free = freeBuilders(world);
    const total = totalBuilders(world);
    this.builderChip.innerHTML = `${iconSvg('builder')}<span class="amounts"><span class="value">${free}/${total}</span><span class="cap">${t('hud.builders')}</span></span>`;
    this.builderChip.classList.toggle('full', free === 0);

    this.crestChip.innerHTML = `${iconSvg('crest')}<span class="amounts"><span class="value">${formatNumber(world.resources.crests)}</span><span class="cap">Crest tokens</span></span>`;

    this.renderQuestChip();
    this.renderBadges();
  }

  private renderResourceChip(node: HTMLElement, kind: 'gold' | 'aether', amount: number, cap: number): void {
    const fraction = cap > 0 ? Math.min(1, amount / cap) : 0;
    node.classList.toggle('full', fraction >= 0.999);
    node.innerHTML = `${iconSvg(kind)}<span class="amounts">
        <span class="value">${formatNumber(amount)}</span>
        <span class="cap">/ ${formatNumber(cap)}</span>
        <span class="track"><span style="width:${Math.round(fraction * 100)}%"></span></span>
      </span>`;
  }

  private renderQuestChip(): void {
    const quests = this.host.sim.quests.activeQuests();
    const next = quests.find((q) => q.complete && !q.claimed) ?? quests[0];
    if (!next) {
      this.questChip.classList.add('hidden');
      return;
    }
    this.questChip.classList.remove('hidden');
    this.questChip.classList.toggle('claimable', next.complete);
    const fraction = next.target > 0 ? next.progress / next.target : 0;
    this.questChip.innerHTML = `
      ${iconSvg('quest')}
      <span style="flex:1 1 auto;min-width:0">
        <span class="quest-name">${next.def.name}</span>
        <span class="quest-progress">${next.complete ? 'Ready to claim' : `${formatNumber(next.progress)} / ${formatNumber(next.target)}`}</span>
        <span class="track"><span style="width:${Math.round(fraction * 100)}%"></span></span>
      </span>`;
  }

  private renderBadges(): void {
    const claimable = this.host.sim.quests.claimableCount();
    const questButton = this.actionBar.querySelector<HTMLElement>('[data-testid="hud-quests"]');
    if (questButton) {
      questButton.querySelector('.badge-count')?.remove();
      if (claimable > 0) {
        questButton.appendChild(el('span', { className: 'badge-count good', text: String(claimable) }));
      }
    }
    const armyButton = this.actionBar.querySelector<HTMLElement>('[data-testid="hud-army"]');
    if (armyButton) {
      armyButton.querySelector('.badge-count')?.remove();
      const used = armyHousingUsed(this.host.world);
      const cap = armyCapacity(this.host.world);
      if (cap > 0 && used >= cap) {
        armyButton.appendChild(el('span', { className: 'badge-count good', text: 'Full' }));
      }
    }
  }

  setActivePanel(panel: string): void {
    for (const node of Array.from(this.actionBar.querySelectorAll<HTMLElement>('.action-button'))) {
      node.classList.toggle('active', node.dataset.panel === panel);
    }
  }

  /* ------------------------------------------------------ build mode banner */

  showModeBanner(options: {
    title: string;
    status: string;
    ok: boolean;
    onConfirm?: () => void;
    onRotate?: () => void;
    onCancel: () => void;
    confirmLabel?: string;
  }): void {
    clear(this.modeBanner);
    this.modeBanner.classList.remove('hidden');
    this.modeBanner.appendChild(el('span', { text: options.title }));
    this.modeBanner.appendChild(
      el('span', { className: `status ${options.ok ? 'ok' : 'bad'}`, text: options.status }),
    );
    const actions = el('div', { className: 'mode-actions' });
    if (options.onRotate) {
      actions.appendChild(
        button({
          icon: 'rotateRight',
          ariaLabel: 'Rotate building',
          variant: 'ghost',
          dataset: { testid: 'placement-rotate' },
          onClick: options.onRotate,
        }),
      );
    }
    actions.appendChild(
      button({
        label: t('build.cancel'),
        variant: 'ghost',
        dataset: { testid: 'placement-cancel' },
        onClick: options.onCancel,
      }),
    );
    if (options.onConfirm) {
      actions.appendChild(
        button({
          label: options.confirmLabel ?? t('build.confirm'),
          variant: 'primary',
          disabled: !options.ok,
          dataset: { testid: 'placement-confirm' },
          onClick: options.onConfirm,
        }),
      );
    }
    this.modeBanner.appendChild(actions);
  }

  hideModeBanner(): void {
    this.modeBanner.classList.add('hidden');
    clear(this.modeBanner);
  }
}

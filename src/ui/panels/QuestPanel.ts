import { CHAPTER_COUNT, chapterTitle } from '../../content/quests';
import { formatNumber } from '../../utils/format';
import { Panel } from '../Panel';
import { actionButton, costChip, el, progressLine, sectionTitle } from '../dom';
import { iconSvg } from '../Icons';
import type { UIHost } from '../UIHost';

/** Quest log grouped by chapter, with progress bars and claim buttons. */
export class QuestPanel {
  private readonly panel: Panel;
  private showClaimed = false;

  constructor(parent: HTMLElement, private readonly host: UIHost) {
    this.panel = new Panel(parent, {
      title: 'Quests',
      variant: 'sheet',
      testid: 'quest-panel',
      onClose: () => this.host.closePanel(),
    });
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
    const quests = this.host.sim.quests.allQuests();
    const claimable = this.host.sim.quests.claimableCount();
    const chapter = Math.min(CHAPTER_COUNT, this.host.world.citadelLevel);
    this.panel.setTitle('Quests', `Chapter ${chapter} - ${chapterTitle(chapter)}`);

    const body = this.panel.body;
    body.replaceChildren();

    for (let c = 1; c <= CHAPTER_COUNT; c++) {
      const inChapter = quests.filter((q) => q.def.chapter === c);
      const visible = inChapter.filter((q) => this.showClaimed || !q.claimed);
      if (visible.length === 0) continue;
      const done = inChapter.filter((q) => q.claimed).length;
      body.appendChild(sectionTitle(`Chapter ${c} - ${chapterTitle(c)} (${done}/${inChapter.length})`));

      for (const view of visible) {
        const locked = view.def.requiredCitadel > this.host.world.citadelLevel;
        const card = el('div', {
          className: `raid-card ${locked ? 'locked' : ''}`,
          dataset: { testid: `quest-${view.def.id}` },
        });
        card.appendChild(
          el('div', {
            className: 'raid-card-head',
            children: [
              el('span', { className: 'name', html: `${iconSvg('quest')} ${view.def.name}` }),
              view.claimed ? el('span', { className: 'difficulty easy', text: 'Claimed' }) : el('span'),
            ],
          }),
        );
        card.appendChild(el('p', { className: 'help-text', text: view.def.description }));

        if (locked) {
          card.appendChild(el('p', { className: 'card-lock', text: `Citadel ${view.def.requiredCitadel}` }));
        } else {
          card.appendChild(progressLine(view.target > 0 ? view.progress / view.target : 0));
          card.appendChild(
            el('p', {
              className: 'lore',
              text: `${formatNumber(view.progress)} / ${formatNumber(view.target)}`,
            }),
          );
        }

        const rewards = el('div', { className: 'card-cost' });
        if (view.def.rewards.gold) rewards.appendChild(costChip('gold', view.def.rewards.gold));
        if (view.def.rewards.aether) rewards.appendChild(costChip('aether', view.def.rewards.aether));
        if (view.def.rewards.crests) rewards.appendChild(costChip('crest', view.def.rewards.crests));
        if (view.def.rewards.xp) {
          rewards.appendChild(
            el('span', { className: 'cost', html: `${iconSvg('xp')}<span>${view.def.rewards.xp} xp</span>` }),
          );
        }
        card.appendChild(rewards);

        if (!view.claimed && !locked) {
          card.appendChild(
            actionButton({
              label: view.complete ? 'Claim reward' : 'In progress',
              variant: view.complete ? 'good' : 'ghost',
              disabled: !view.complete,
              block: true,
              dataset: { testid: `quest-claim-${view.def.id}` },
              onClick: () => {
                this.host.claimQuest(view.def.id);
                this.render();
              },
            }),
          );
        }
        body.appendChild(card);
      }
    }

    this.panel.setFooter([
      actionButton({
        label: this.showClaimed ? 'Hide claimed' : 'Show claimed',
        variant: 'ghost',
        dataset: { testid: 'quest-toggle-claimed' },
        onClick: () => {
          this.showClaimed = !this.showClaimed;
          this.render();
        },
      }),
      actionButton({
        label: `Claim all${claimable > 0 ? ` (${claimable})` : ''}`,
        variant: 'primary',
        disabled: claimable === 0,
        dataset: { testid: 'quest-claim-all' },
        onClick: () => {
          this.host.claimAllQuests();
          this.render();
        },
      }),
    ]);
  }
}

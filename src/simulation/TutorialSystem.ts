import type { SimContext } from './SimContext';
import { countOfType, type WorldState } from './WorldState';

export interface TutorialStep {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  /** `data-tutorial` value of the UI element to highlight, if any. */
  readonly highlight?: string;
  /** True when the step is finished. */
  readonly isComplete: (world: WorldState, markers: ReadonlySet<string>) => boolean;
  /** Steps that are pure explanation are dismissed with the "Got it" button. */
  readonly manual?: boolean;
}

const STEPS: readonly TutorialStep[] = [
  {
    id: 'welcome',
    title: 'Welcome to Clanforge',
    text: 'This floating island was a kingdom once. Rebuild it, train an army, and take back the sky.',
    manual: true,
    isComplete: (_w, markers) => markers.has('ack:welcome'),
  },
  {
    id: 'collect',
    title: 'Collect your gold',
    text: 'Tap the glowing coin above the Gold Mine to bank what it has dug up.',
    highlight: 'collect-hint',
    isComplete: (world) => world.totals.goldCollected > 0,
  },
  {
    id: 'buildMine',
    title: 'Dig a second mine',
    text: 'Open Build, choose Resources, then place another Gold Mine on clear ground.',
    highlight: 'hud-build',
    isComplete: (world) => countOfType(world, 'goldMine') >= 2,
  },
  {
    id: 'buildCannon',
    title: 'Guard the approach',
    text: 'Place a Cannon Turret from the Defences tab. It only fires at ground troops.',
    highlight: 'hud-build',
    isComplete: (world) => countOfType(world, 'cannonTurret') >= 2,
  },
  {
    id: 'train',
    title: 'Train some Militia',
    text: 'Open Army and queue three Militia Swordsmen. Training costs aether.',
    highlight: 'hud-army',
    isComplete: (world) => world.totals.troopsTrained >= 3,
  },
  {
    id: 'raidMap',
    title: 'Find a target',
    text: 'Open the Raid map to see the rival holds you can attack.',
    highlight: 'hud-raid',
    isComplete: (_w, markers) => markers.has('raidMapOpened'),
  },
  {
    id: 'scout',
    title: 'Scout first',
    text: 'Tap Scout on Mossgate Camp to look around before committing your army.',
    highlight: 'raid-scout',
    isComplete: (_w, markers) => markers.has('raidPreviewed'),
  },
  {
    id: 'deploy',
    title: 'Deploy your troops',
    text: 'Pick a troop from the bar, then tap the highlighted ground ring to drop them in.',
    highlight: 'battle-troopbar',
    isComplete: (_w, markers) => markers.has('troopDeployed'),
  },
  {
    id: 'crest',
    title: 'Earn a crest',
    text: 'Destroy the Citadel Core or half the village to earn your first victory crest.',
    isComplete: (world) => world.totals.crestsEarned >= 1,
  },
  {
    id: 'returnHome',
    title: 'Bring the loot home',
    text: 'Close the results panel to return to your island with everything you looted.',
    highlight: 'results-return',
    isComplete: (_w, markers) => markers.has('returnedHome'),
  },
  {
    id: 'upgrade',
    title: 'Start an upgrade',
    text: 'Select any building and press Upgrade. A builder will be busy until it finishes.',
    isComplete: (world) => Object.values(world.totals.buildingUpgradesByRole).some((n) => n > 0) ||
      world.buildings.some((b) => b.state === 'upgrading'),
  },
  {
    id: 'citadel',
    title: 'The Citadel decides everything',
    text: 'Every Citadel level unlocks new buildings, troops and enemy holds. Reach Citadel 5 to finish the campaign.',
    manual: true,
    isComplete: (_w, markers) => markers.has('ack:citadel'),
  },
];

/**
 * A guided first-run flow that teaches the loop without locking the interface. Only the current
 * step is highlighted; nothing else is disabled, and the whole thing can be skipped at any time.
 */
export class TutorialSystem {
  private readonly markers = new Set<string>();

  constructor(private readonly ctx: SimContext) {
    const { bus } = ctx;
    bus.on('battle:troopDeployed', () => this.mark('troopDeployed'));
    bus.on('state:changed', ({ to }) => {
      if (to === 'RAID_MAP') this.mark('raidMapOpened');
      if (to === 'RAID_PREVIEW') this.mark('raidPreviewed');
      if (to === 'HOME_VILLAGE' && this.markers.has('troopDeployed')) this.mark('returnedHome');
    });
  }

  get steps(): readonly TutorialStep[] {
    return STEPS;
  }

  mark(marker: string): void {
    this.markers.add(marker);
  }

  acknowledge(): void {
    const step = this.currentStep();
    if (step) this.mark(`ack:${step.id}`);
    this.tick();
  }

  currentStep(): TutorialStep | null {
    const { tutorial } = this.ctx.world;
    if (tutorial.completed || tutorial.skipped) return null;
    return STEPS[tutorial.step] ?? null;
  }

  progress(): { index: number; total: number } {
    return { index: Math.min(this.ctx.world.tutorial.step + 1, STEPS.length), total: STEPS.length };
  }

  isActive(): boolean {
    const { tutorial } = this.ctx.world;
    return !tutorial.completed && !tutorial.skipped;
  }

  skip(): void {
    this.ctx.world.tutorial.skipped = true;
  }

  reset(): void {
    this.markers.clear();
    this.ctx.world.tutorial = { step: 0, completed: false, skipped: false };
  }

  /** Advances past every step whose condition is already satisfied. */
  tick(): void {
    const { tutorial } = this.ctx.world;
    if (tutorial.completed || tutorial.skipped) return;
    let guard = 0;
    while (guard++ < STEPS.length + 1) {
      const step = STEPS[tutorial.step];
      if (!step) {
        tutorial.completed = true;
        return;
      }
      if (!step.isComplete(this.ctx.world, this.markers)) return;
      tutorial.step += 1;
      if (tutorial.step >= STEPS.length) {
        tutorial.completed = true;
        return;
      }
    }
  }
}

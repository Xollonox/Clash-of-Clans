import type { GameEventBus } from '../simulation/events/GameEventBus';

export type GameState =
  | 'BOOT'
  | 'LOADING'
  | 'MAIN_MENU'
  | 'HOME_VILLAGE'
  | 'BUILD_MODE'
  | 'MOVE_BUILDING_MODE'
  | 'RAID_MAP'
  | 'RAID_PREVIEW'
  | 'BATTLE_PREP'
  | 'BATTLE_ACTIVE'
  | 'BATTLE_PAUSED'
  | 'BATTLE_RESULTS'
  | 'SETTINGS'
  | 'ERROR_RECOVERY';

/** Legal transitions. Anything not listed here is refused and logged. */
const TRANSITIONS: Readonly<Record<GameState, readonly GameState[]>> = {
  BOOT: ['LOADING', 'ERROR_RECOVERY'],
  LOADING: ['MAIN_MENU', 'HOME_VILLAGE', 'ERROR_RECOVERY'],
  MAIN_MENU: ['HOME_VILLAGE', 'SETTINGS', 'LOADING', 'ERROR_RECOVERY'],
  HOME_VILLAGE: [
    'BUILD_MODE',
    'MOVE_BUILDING_MODE',
    'RAID_MAP',
    'BATTLE_PREP',
    'SETTINGS',
    'MAIN_MENU',
    'LOADING',
    'ERROR_RECOVERY',
  ],
  BUILD_MODE: ['HOME_VILLAGE', 'ERROR_RECOVERY'],
  MOVE_BUILDING_MODE: ['HOME_VILLAGE', 'ERROR_RECOVERY'],
  RAID_MAP: ['HOME_VILLAGE', 'RAID_PREVIEW', 'BATTLE_PREP', 'SETTINGS', 'ERROR_RECOVERY'],
  RAID_PREVIEW: ['RAID_MAP', 'BATTLE_PREP', 'HOME_VILLAGE', 'ERROR_RECOVERY'],
  BATTLE_PREP: ['BATTLE_ACTIVE', 'RAID_MAP', 'HOME_VILLAGE', 'ERROR_RECOVERY'],
  BATTLE_ACTIVE: ['BATTLE_PAUSED', 'BATTLE_RESULTS', 'ERROR_RECOVERY'],
  BATTLE_PAUSED: ['BATTLE_ACTIVE', 'BATTLE_RESULTS', 'ERROR_RECOVERY'],
  BATTLE_RESULTS: ['HOME_VILLAGE', 'RAID_MAP', 'ERROR_RECOVERY'],
  SETTINGS: ['HOME_VILLAGE', 'MAIN_MENU', 'RAID_MAP', 'ERROR_RECOVERY'],
  ERROR_RECOVERY: ['LOADING', 'MAIN_MENU', 'HOME_VILLAGE'],
};

export interface StateHooks {
  onEnter?: (state: GameState, from: GameState) => void;
  onExit?: (state: GameState, to: GameState) => void;
}

/**
 * Explicit game state machine.
 *
 * Transitions are validated, and enter/exit hooks are where input contexts are swapped, stale
 * overlays closed, audio loops changed and temporary raid scenes disposed.
 */
export class GameStateMachine {
  private current: GameState = 'BOOT';
  private readonly hooks = new Map<GameState, StateHooks>();
  private history: GameState[] = [];

  constructor(private readonly bus: GameEventBus) {}

  get state(): GameState {
    return this.current;
  }

  get previous(): GameState | null {
    return this.history[this.history.length - 1] ?? null;
  }

  register(state: GameState, hooks: StateHooks): void {
    this.hooks.set(state, hooks);
  }

  can(to: GameState): boolean {
    if (to === this.current) return false;
    return (TRANSITIONS[this.current] ?? []).includes(to);
  }

  /** Attempts a transition. Returns false (and logs) when the transition is not allowed. */
  go(to: GameState): boolean {
    if (to === this.current) return false;
    if (!this.can(to)) {
      console.warn(`[state] refused transition ${this.current} -> ${to}`);
      return false;
    }
    const from = this.current;
    this.hooks.get(from)?.onExit?.(from, to);
    this.current = to;
    this.history.push(from);
    if (this.history.length > 24) this.history.shift();
    this.hooks.get(to)?.onEnter?.(to, from);
    this.bus.emit('state:changed', { from, to });
    return true;
  }

  /** Escape hatch used by error recovery; skips transition validation deliberately. */
  forceGo(to: GameState): void {
    const from = this.current;
    this.hooks.get(from)?.onExit?.(from, to);
    this.current = to;
    this.hooks.get(to)?.onEnter?.(to, from);
    this.bus.emit('state:changed', { from, to });
  }

  isBattle(): boolean {
    return (
      this.current === 'BATTLE_ACTIVE' ||
      this.current === 'BATTLE_PAUSED' ||
      this.current === 'BATTLE_PREP' ||
      this.current === 'BATTLE_RESULTS'
    );
  }

  isVillage(): boolean {
    return (
      this.current === 'HOME_VILLAGE' ||
      this.current === 'BUILD_MODE' ||
      this.current === 'MOVE_BUILDING_MODE'
    );
  }

  isRaidScene(): boolean {
    return this.current === 'RAID_PREVIEW' || this.isBattle();
  }
}

import type { EconomyConfig } from './balanceTypes';

/**
 * Global economy tuning. Original balancing - deliberately faster than commercial
 * free-to-play pacing so the whole Citadel 1-5 loop is reachable in a browser session.
 */
export const ECONOMY: EconomyConfig = {
  startingGold: 1500,
  startingAether: 1000,
  startingBuilders: 1,
  /** The Citadel itself always holds this much, independent of vaults. */
  baseStorageGold: 2000,
  baseStorageAether: 1500,
  trainingRefundFraction: 0.8,
  offlineCapHours: 8,
  battleDurationSeconds: 180,
  /** Extra loot multiplier applied when a building is fully destroyed rather than damaged. */
  lootDestroyedBonus: 1,
  crestThresholdPercent: 50,
  builderUnlockCitadel: 2,
  /** Tiles of clear ground kept around the enemy base for troop deployment. */
  deployMarginTiles: 4,
  xpPerCrest: 25,
  /** Cumulative XP required to reach kingdom level index+2. */
  xpCurve: [
    150, 400, 800, 1400, 2200, 3200, 4500, 6100, 8000, 10_300, 13_000, 16_200, 20_000, 24_500,
    29_800, 36_000, 43_200, 51_600, 61_300, 72_500,
  ],
};

/** Real-money purchases are intentionally absent. Crest Tokens come from play only. */
export const NO_MICROTRANSACTIONS = true;

/**
 * Development timer multiplier. `1` is production pacing. The debug panel and Playwright
 * tests raise this so hour-long upgrades resolve quickly. It scales *durations only* -
 * saved timestamps stay absolute so a save made at 20x remains valid at 1x.
 */
export const DEFAULT_GAME_SPEED_MULTIPLIER = 1;

export const SPEED_PRESETS: readonly number[] = [1, 2, 5, 20, 100];

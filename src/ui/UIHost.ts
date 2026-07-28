import type { GameSettings } from '../app/Settings';
import type { GameState } from '../app/GameStateMachine';
import type { AudioManager, SoundName } from '../audio/AudioManager';
import type { CameraController } from '../render/CameraController';
import type { ArmySystem } from '../simulation/ArmySystem';
import type { BattleSimulation } from '../simulation/BattleSimulation';
import type { GameEventBus } from '../simulation/events/GameEventBus';
import type { RewardSystem } from '../simulation/RewardSystem';
import type { TutorialSystem } from '../simulation/TutorialSystem';
import type { VillageSimulation } from '../simulation/VillageSimulation';
import type { WorldState } from '../simulation/WorldState';
import type { BattleResultSummary } from '../simulation/entities/BattleEntities';
import type { OfflineSummary } from '../simulation/VillageSimulation';

export type PanelName =
  | 'none'
  | 'build'
  | 'building'
  | 'army'
  | 'raid'
  | 'quests'
  | 'settings'
  | 'results'
  | 'offline';

/**
 * The contract the UI relies on.
 *
 * Declaring it separately keeps the UI free of a runtime dependency on `GameApp`, and documents
 * exactly which commands the interface is allowed to issue. The UI never touches world state
 * directly for mutations - it calls these methods.
 */
export interface UIHost {
  readonly bus: GameEventBus;
  readonly world: WorldState;
  readonly sim: VillageSimulation;
  readonly army: ArmySystem;
  readonly rewards: RewardSystem;
  readonly tutorial: TutorialSystem;
  readonly settings: GameSettings;
  readonly camera: CameraController;
  readonly audio: AudioManager;
  readonly state: GameState;
  readonly battle: BattleSimulation | null;
  readonly lastResult: BattleResultSummary | null;
  readonly offlineSummary: OfflineSummary | null;
  readonly isDev: boolean;

  now(): number;
  sound(name: SoundName): void;

  /* Navigation */
  startNewGame(): void;
  continueGame(): void;
  goHome(): void;
  openMainMenu(): void;

  /* Village commands */
  selectBuilding(id: string | null): void;
  beginPlacement(typeId: string): void;
  beginWallPlacement(): void;
  beginMove(instanceId: string): void;
  confirmPlacement(): boolean;
  cancelPlacement(): void;
  rotatePlacement(): void;
  readonly placementTypeId: string | null;
  readonly placementValid: boolean;
  readonly placementReason: string | null;
  readonly placementCostText: string;

  collectFrom(instanceId: string): void;
  collectAll(): void;
  upgradeBuilding(instanceId: string): void;
  removeBuilding(instanceId: string): void;
  upgradeCitadel(): void;

  /* Army commands */
  queueTroop(troopId: string, count?: number): void;
  cancelTroop(troopId: string): void;
  trainLastArmy(): void;
  clearArmy(): void;
  startResearch(troopId: string): void;

  /* Raid commands */
  openRaidMap(): void;
  previewBase(baseId: string): void;
  startRaid(baseId: string): void;
  leavePreview(): void;

  /* Battle commands */
  selectDeployTroop(troopId: string | null): void;
  readonly selectedDeployTroop: string | null;
  selectSpell(spellId: string | null): void;
  readonly selectedSpell: string | null;
  togglePause(): void;
  setBattleSpeed(speed: number): void;
  readonly battleSpeed: number;
  retreat(): void;
  finishBattleAndReturn(): void;

  /* Quests */
  claimQuest(questId: string): void;
  claimAllQuests(): void;

  /* Settings and data */
  updateSettings(patch: Partial<GameSettings>): void;
  resetKingdom(): void;
  exportSave(): string;
  importSave(text: string): boolean;
  saveNow(): void;

  /* Panels */
  openPanel(panel: PanelName): void;
  closePanel(): void;
  readonly openPanelName: PanelName;
}

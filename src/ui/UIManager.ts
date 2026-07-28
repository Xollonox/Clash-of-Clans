import type { GameState } from '../app/GameStateMachine';
import { prefersReducedMotion } from '../app/Settings';
import { BattleHUD } from './BattleHUD';
import { ConfirmDialog, type ConfirmOptions } from './ConfirmDialog';
import { HUD } from './HUD';
import { ErrorScreen, LoadingScreen, MainMenu, OrientationNotice } from './Overlays';
import { OfflinePanel, ResultsPanel } from './ResultsPanel';
import { ToastManager } from './ToastManager';
import { TutorialOverlay } from './TutorialOverlay';
import type { PanelName, UIHost } from './UIHost';
import { ArmyPanel } from './panels/ArmyPanel';
import { BuildMenu } from './panels/BuildMenu';
import { BuildingPanel } from './panels/BuildingPanel';
import { QuestPanel } from './panels/QuestPanel';
import { RaidPanel } from './panels/RaidPanel';
import { SettingsPanel } from './panels/SettingsPanel';

/**
 * Owns every DOM overlay and decides what is visible for the current game state and open panel.
 *
 * All panels live in the same root and are shown or hidden explicitly - hidden panels are
 * `display: none`, so a stale overlay can never intercept a tap meant for the canvas.
 */
export class UIManager {
  readonly root: HTMLElement;
  readonly hud: HUD;
  readonly battleHud: BattleHUD;
  readonly toasts: ToastManager;
  readonly confirm: ConfirmDialog;
  readonly loading: LoadingScreen;
  readonly mainMenu: MainMenu;
  readonly errorScreen: ErrorScreen;
  readonly orientation: OrientationNotice;
  readonly tutorial: TutorialOverlay;

  private readonly buildMenu: BuildMenu;
  private readonly buildingPanel: BuildingPanel;
  private readonly armyPanel: ArmyPanel;
  private readonly raidPanel: RaidPanel;
  private readonly questPanel: QuestPanel;
  private readonly settingsPanel: SettingsPanel;
  private readonly resultsPanel: ResultsPanel;
  private readonly offlinePanel: OfflinePanel;

  private uiTick = 0;
  private battleHudTimer = 0;

  constructor(root: HTMLElement, private readonly host: UIHost) {
    this.root = root;
    this.toasts = new ToastManager(root);
    this.confirm = new ConfirmDialog(root);
    this.hud = new HUD(root, host);
    this.battleHud = new BattleHUD(root, host);
    this.buildMenu = new BuildMenu(root, host);
    this.buildingPanel = new BuildingPanel(root, host);
    this.armyPanel = new ArmyPanel(root, host);
    this.raidPanel = new RaidPanel(root, host);
    this.questPanel = new QuestPanel(root, host);
    this.settingsPanel = new SettingsPanel(root, host);
    this.resultsPanel = new ResultsPanel(root, host);
    this.offlinePanel = new OfflinePanel(root, host);
    this.tutorial = new TutorialOverlay(root, host);
    this.orientation = new OrientationNotice(root);
    this.mainMenu = new MainMenu(root, {
      onContinue: () => host.continueGame(),
      onNew: () => host.startNewGame(),
      onSettings: () => host.openPanel('settings'),
    });
    this.errorScreen = new ErrorScreen(root);
    this.loading = new LoadingScreen(root);
  }

  /* ------------------------------------------------------------------ layout */

  applySettings(): void {
    const settings = this.host.settings;
    this.root.style.setProperty('--font-scale', String(settings.fontScale));
    document.body.classList.toggle('reduced-motion', prefersReducedMotion(settings));
    document.body.classList.toggle('cb-assist', settings.colourBlindAssist);
  }

  /** Shows or hides everything according to the current state and panel. */
  syncVisibility(state: GameState, panel: PanelName, selectedBuilding: string | null): void {
    const inVillage = state === 'HOME_VILLAGE' || state === 'BUILD_MODE' || state === 'MOVE_BUILDING_MODE';
    const inBattle = state === 'BATTLE_ACTIVE' || state === 'BATTLE_PAUSED' || state === 'BATTLE_PREP';
    const showMenus = state === 'MAIN_MENU';

    if (showMenus) this.mainMenu.show(true);
    else this.mainMenu.hide();

    this.hud.setVisible(inVillage || state === 'RAID_MAP' || state === 'RAID_PREVIEW');
    this.hud.setActionBarVisible(inVillage);
    this.hud.setCameraControlsVisible(inVillage || state === 'RAID_MAP' || state === 'RAID_PREVIEW' || inBattle);
    this.hud.setActivePanel(panel);

    this.battleHud.setVisible(inBattle);
    this.orientation.setArmed(inVillage || inBattle);

    // Panels.
    this.setPanelVisible(this.buildMenu, panel === 'build' && state !== 'BUILD_MODE');
    this.setPanelVisible(this.armyPanel, panel === 'army');
    this.setPanelVisible(this.questPanel, panel === 'quests');
    this.setPanelVisible(this.settingsPanel, panel === 'settings');
    this.setPanelVisible(this.offlinePanel, panel === 'offline');
    this.setPanelVisible(this.raidPanel, state === 'RAID_MAP');
    if (state === 'BATTLE_RESULTS' && this.host.lastResult) {
      if (!this.resultsPanel.isVisible) this.resultsPanel.show(this.host.lastResult);
    } else if (this.resultsPanel.isVisible) {
      this.resultsPanel.hide();
    }

    if (state === 'RAID_PREVIEW') {
      const baseId = this.previewBaseId;
      if (baseId) this.raidPanel.showPreview(baseId);
    } else {
      this.raidPanel.hidePreview();
    }

    const showBuilding =
      selectedBuilding !== null && inVillage && state === 'HOME_VILLAGE' && panel === 'none';
    if (showBuilding) this.buildingPanel.show(selectedBuilding);
    else this.buildingPanel.hide();

    if (panel === 'offline') this.offlinePanel.show();
  }

  previewBaseId: string | null = null;

  private setPanelVisible(
    panel: { show: () => void; hide: () => void; isVisible: boolean },
    visible: boolean,
  ): void {
    if (visible && !panel.isVisible) panel.show();
    else if (!visible && panel.isVisible) panel.hide();
  }

  /* ------------------------------------------------------------------- ticks */

  /** Cheap per-frame work: toasts and the tutorial card. */
  update(dt: number): void {
    this.toasts.update(dt);
    this.tutorial.update();
    this.tutorial.refreshHighlight();
    if (this.host.battle) {
      this.battleHudTimer += dt;
      if (this.battleHudTimer >= 0.1) {
        this.battleHudTimer = 0;
        this.battleHud.update();
      }
    }
  }

  /** Throttled heavier refresh for readouts and open panels. */
  updateSlow(): void {
    this.uiTick += 1;
    this.hud.update();
    if (this.buildingPanel.isVisible) this.buildingPanel.render();
    if (this.armyPanel.isVisible) this.armyPanel.render();
    if (this.buildMenu.isVisible && this.uiTick % 2 === 0) this.buildMenu.render();
    if (this.questPanel.isVisible && this.uiTick % 3 === 0) this.questPanel.render();
    if (this.raidPanel.isVisible && this.uiTick % 3 === 0) this.raidPanel.render();
  }

  refreshOpenPanels(): void {
    if (this.buildMenu.isVisible) this.buildMenu.render();
    if (this.armyPanel.isVisible) this.armyPanel.render();
    if (this.buildingPanel.isVisible) this.buildingPanel.render();
    if (this.questPanel.isVisible) this.questPanel.render();
    if (this.raidPanel.isVisible) this.raidPanel.render();
    this.hud.update();
    this.battleHud.invalidate();
  }

  askConfirm(options: ConfirmOptions): Promise<boolean> {
    return this.confirm.ask(options);
  }

  toast(message: string, tone: 'info' | 'good' | 'bad' = 'info'): void {
    this.toasts.show(message, tone);
  }

  /** True when a modal-style overlay is capturing input. */
  get isModalOpen(): boolean {
    return (
      this.confirm.isOpen ||
      this.settingsPanel.isVisible ||
      this.resultsPanel.isVisible ||
      this.offlinePanel.isVisible
    );
  }

  get isAnyPanelOpen(): boolean {
    return (
      this.isModalOpen ||
      this.buildMenu.isVisible ||
      this.armyPanel.isVisible ||
      this.questPanel.isVisible ||
      this.raidPanel.isVisible
    );
  }
}

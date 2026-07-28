import { Group } from 'three';
import { AudioManager, type SoundName } from '../audio/AudioManager';
import { getBuilding, getBuildingLevel } from '../content/buildings';
import { getCitadelLevel } from '../content/citadelProgression';
import { DEFAULT_GAME_SPEED_MULTIPLIER } from '../content/economy';
import { getEnemyBase } from '../content/enemyBases';
import { t } from '../content/localisation';
import { getTroop } from '../content/troops';
import { validateContent } from '../content/validateContent';
import { DebugPanel } from '../diagnostics/DebugPanel';
import { InputManager } from '../input/InputManager';
import { BattleRenderer } from '../render/BattleRenderer';
import { BuildingModelFactory } from '../render/BuildingModelFactory';
import { CameraController } from '../render/CameraController';
import { EnvironmentRenderer } from '../render/EnvironmentRenderer';
import { FloatingTextManager } from '../render/FloatingTextManager';
import { MaterialFactory } from '../render/MaterialFactory';
import { ParticleManager } from '../render/ParticleManager';
import { RendererApp } from '../render/RendererApp';
import { SceneManager } from '../render/SceneManager';
import { TroopModelFactory } from '../render/TroopModelFactory';
import { VillageRenderer } from '../render/VillageRenderer';
import { SaveManager } from '../save/SaveManager';
import { ArmySystem } from '../simulation/ArmySystem';
import { BattleSimulation } from '../simulation/BattleSimulation';
import { RewardSystem } from '../simulation/RewardSystem';
import { SimContext } from '../simulation/SimContext';
import { TutorialSystem } from '../simulation/TutorialSystem';
import { VillageSimulation, type OfflineSummary } from '../simulation/VillageSimulation';
import {
  canPlace,
  citadel,
  createWorldState,
  findBuilding,
  footprintFor,
  type WorldState,
} from '../simulation/WorldState';
import { GameEventBus } from '../simulation/events/GameEventBus';
import type { BattleResultSummary } from '../simulation/entities/BattleEntities';
import { UIManager } from '../ui/UIManager';
import type { PanelName, UIHost } from '../ui/UIHost';
import { MAP_TILES, tileSpaceToWorld } from '../utils/grid';
import { clamp } from '../utils/math';
import { GameClock, type FrameInfo } from './GameClock';
import { GameStateMachine, type GameState } from './GameStateMachine';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  prefersReducedMotion,
  resolveQuality,
  saveSettings,
  type GameSettings,
} from './Settings';

interface PlacementState {
  typeId: string;
  tileX: number;
  tileZ: number;
  rotation: number;
  valid: boolean;
  reason: string | null;
  /** Set when relocating an existing building rather than placing a new one. */
  movingId: string | null;
  original: { tileX: number; tileZ: number; rotation: number } | null;
}

/**
 * The application root.
 *
 * Wires simulation, rendering, input, UI, audio and persistence together, owns the state machine,
 * and is the single implementation of the `UIHost` contract the interface talks to.
 */
export class GameApp implements UIHost {
  readonly bus = new GameEventBus();
  readonly states: GameStateMachine;
  readonly camera = new CameraController();
  readonly audio: AudioManager;

  private readonly renderer: RendererApp;
  private readonly scenes = new SceneManager();
  private readonly materials = new MaterialFactory();
  private readonly buildingModels = new BuildingModelFactory();
  private readonly troopModels = new TroopModelFactory();
  private readonly particles: ParticleManager;
  private readonly floatingText: FloatingTextManager;
  private readonly villageRenderer: VillageRenderer;
  private readonly battleRenderer: BattleRenderer;
  private readonly input: InputManager;
  private readonly clock: GameClock;
  private readonly saves: SaveManager;
  private readonly ui: UIManager;
  private readonly debug: DebugPanel;

  private readonly context: SimContext;
  readonly sim: VillageSimulation;
  readonly army: ArmySystem;
  readonly rewards: RewardSystem;
  readonly tutorial: TutorialSystem;

  private villageEnvironment: EnvironmentRenderer | null = null;
  private battleEnvironment: EnvironmentRenderer | null = null;
  private readonly villageRoot = new Group();
  private readonly battleRoot = new Group();

  settings: GameSettings = { ...DEFAULT_SETTINGS };
  battle: BattleSimulation | null = null;
  lastResult: BattleResultSummary | null = null;
  offlineSummary: OfflineSummary | null = null;
  selectedDeployTroop: string | null = null;
  selectedSpell: string | null = null;
  battleSpeed = 1;
  openPanelName: PanelName = 'none';
  readonly isDev: boolean;

  private selectedBuilding: string | null = null;
  private placement: PlacementState | null = null;
  private wallDragTiles: { valid: { x: number; z: number }[]; invalid: { x: number; z: number }[] } = {
    valid: [],
    invalid: [],
  };
  private slowTimer = 0;
  private saveTimer = 0;
  private booted = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.isDev =
      import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug');

    this.settings = loadSettings();
    this.audio = new AudioManager(this.settings);
    this.renderer = new RendererApp(canvas);
    this.states = new GameStateMachine(this.bus);
    this.saves = new SaveManager(this.bus);

    this.context = new SimContext(createWorldState(Date.now()), this.bus);
    this.context.speedMultiplier = this.readSpeedOverride();
    this.sim = new VillageSimulation(this.context);
    this.army = new ArmySystem(this.context);
    this.rewards = new RewardSystem(this.context, this.sim.economy);
    this.tutorial = new TutorialSystem(this.context);

    this.particles = new ParticleManager(this.materials);
    this.floatingText = new FloatingTextManager(uiRoot);
    this.villageRenderer = new VillageRenderer(this.materials, this.buildingModels, this.sim.economy);
    this.battleRenderer = new BattleRenderer(
      this.materials,
      this.buildingModels,
      this.troopModels,
      this.particles,
    );

    this.villageRoot.add(this.villageRenderer.group);
    this.battleRoot.add(this.battleRenderer.group);
    this.battleRoot.visible = false;
    this.scenes.scene.add(this.villageRoot, this.battleRoot, this.particles.group);

    this.input = new InputManager(canvas, this.camera);
    this.ui = new UIManager(uiRoot, this);
    this.debug = new DebugPanel(uiRoot, this, this.buildDebugHooks());
    this.clock = new GameClock((frame) => this.onFrame(frame));

    this.registerStateHooks();
    this.wireInput();
    this.wireEvents();
    this.wireWindow();
    this.applySettings();
  }

  /* ------------------------------------------------------------------- boot */

  async boot(): Promise<void> {
    try {
      this.ui.loading.setProgress(0.05, 'Validating content');
      validateContent();
      this.ui.loading.setProgress(0.25, 'Building the island');
      this.states.go('LOADING');

      this.rebuildVillageEnvironment();
      this.ui.loading.setProgress(0.55, 'Carving models');
      // Warm the most common models so the first frame does not stutter.
      for (const id of ['citadelCore', 'goldMine', 'aetherWell', 'cannonTurret', 'wall', 'trainingHall']) {
        this.buildingModels.get(id, 1);
      }
      this.ui.loading.setProgress(0.75, 'Reading your kingdom');

      const outcome = await this.saves.load(Date.now());
      const hasSave = outcome.status === 'loaded' || outcome.status === 'recovered';
      if (outcome.status === 'recovered') {
        this.ui.toast(outcome.message ?? 'Recovered your kingdom from a backup.', 'info');
      }
      if (outcome.status === 'corrupt') {
        this.ui.toast(`Save could not be read: ${outcome.message ?? 'unknown error'}`, 'bad');
      }
      if (hasSave && outcome.save) {
        this.pendingSave = outcome.save.world;
        this.settings = { ...this.settings, ...outcome.save.settings };
        this.applySettings();
      }

      this.ui.loading.setProgress(1, 'Ready');
      this.booted = true;
      this.clock.start();
      this.ui.loading.hide();
      this.states.go('MAIN_MENU');
      this.ui.mainMenu.show(hasSave);
      this.ui.syncVisibility(this.states.state, this.openPanelName, null);
    } catch (error) {
      console.error('[boot] failed', error);
      this.handleFatal(error instanceof Error ? error.message : String(error));
    }
  }

  private pendingSave: WorldState | null = null;

  private readSpeedOverride(): number {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('speed');
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) return clamp(parsed, 1, 500);
    return DEFAULT_GAME_SPEED_MULTIPLIER;
  }

  /* ---------------------------------------------------------- state plumbing */

  private registerStateHooks(): void {
    this.states.register('HOME_VILLAGE', {
      onEnter: () => {
        this.showVillage();
        this.input.context = 'world';
        this.audio.playMusic('village');
        this.sim.syncNow();
        this.ui.refreshOpenPanels();
      },
    });
    this.states.register('BUILD_MODE', {
      onEnter: () => {
        this.input.context = this.placement?.typeId === 'wall' ? 'wallDrag' : 'placement';
      },
      onExit: () => {
        this.input.context = 'world';
        this.villageRenderer.setGridVisible(false);
        this.villageRenderer.setPlacementPreview(null);
        this.villageRenderer.setWallRunPreview([], []);
        this.ui.hud.hideModeBanner();
      },
    });
    this.states.register('MOVE_BUILDING_MODE', {
      onEnter: () => {
        this.input.context = 'placement';
      },
      onExit: () => {
        this.input.context = 'world';
        this.villageRenderer.setGridVisible(false);
        this.villageRenderer.setPlacementPreview(null);
        this.ui.hud.hideModeBanner();
      },
    });
    this.states.register('RAID_MAP', {
      onEnter: () => {
        this.showVillage();
        this.input.context = 'world';
        this.selectBuilding(null);
      },
    });
    this.states.register('RAID_PREVIEW', {
      onEnter: () => {
        this.input.context = 'world';
      },
      onExit: () => {
        this.ui.previewBaseId = null;
      },
    });
    this.states.register('BATTLE_ACTIVE', {
      onEnter: () => {
        this.input.context = 'battle';
        this.audio.playMusic('battle');
      },
    });
    this.states.register('BATTLE_PAUSED', {
      onEnter: () => {
        this.input.context = 'battle';
      },
    });
    this.states.register('BATTLE_RESULTS', {
      onEnter: () => {
        this.input.context = 'ui';
      },
    });
  }

  private wireInput(): void {
    this.input.handlers = {
      onAnyInteraction: () => this.audio.unlock(),
      onTap: (x, y) => this.handleTap(x, y),
      onHover: (x, y) => this.handleHover(x, y),
      onLongPress: (x, y) => this.handleTap(x, y),
      onDrag: (phase, from, to) => this.handleWallDrag(phase, from, to),
      onEscape: () => this.handleEscape(),
      onConfirmKey: () => {
        if (this.placement) this.confirmPlacement();
      },
    };
  }

  private wireEvents(): void {
    const bus = this.bus;
    bus.on('toast', ({ message, tone }) => this.ui.toast(message, tone));
    bus.on('resources:changed', () => this.ui.hud.update());
    bus.on('resources:collected', ({ buildingId, resource, amount }) => {
      this.sound('collect');
      const inst = findBuilding(this.world, buildingId);
      if (!inst) return;
      const rect = footprintFor(inst.typeId, inst.tileX, inst.tileZ, inst.rotation);
      const pos = tileSpaceToWorld(rect.x + rect.w / 2, rect.z + rect.h / 2, MAP_TILES);
      this.floatingText.spawn(`+${amount}`, pos.x, 1.6, pos.z, resource === 'gold' ? 'gold' : 'aether');
      this.particles.burst('mote', pos.x, 1.4, pos.z, 0.8);
    });
    bus.on('building:constructionStarted', () => this.sound('buildStart'));
    bus.on('building:constructionFinished', ({ instanceId, typeId, level }) => {
      this.sound(level > 1 ? 'upgradeComplete' : 'buildComplete');
      const inst = findBuilding(this.world, instanceId);
      if (inst) {
        const rect = footprintFor(typeId, inst.tileX, inst.tileZ, inst.rotation);
        const pos = tileSpaceToWorld(rect.x + rect.w / 2, rect.z + rect.h / 2, MAP_TILES);
        this.particles.burst('dust', pos.x, 0.4, pos.z, 1.3);
        this.floatingText.spawn(`Level ${level}`, pos.x, 1.8, pos.z, 'info', 1.4);
      }
      this.requestSave();
    });
    bus.on('citadel:upgraded', ({ level }) => {
      this.ui.toast(`Citadel Core is now level ${level}: ${getCitadelLevel(level).title}`, 'good');
      this.sound('levelUp');
      const core = citadel(this.world);
      if (core) {
        const rect = footprintFor(core.typeId, core.tileX, core.tileZ, core.rotation);
        const pos = tileSpaceToWorld(rect.x + rect.w / 2, rect.z + rect.h / 2, MAP_TILES);
        this.camera.focusOn(pos.x, pos.z);
        this.particles.burst('arcane', pos.x, 2.4, pos.z, 2);
      }
      this.updateCameraLimits();
    });
    bus.on('kingdom:levelUp', ({ level }) => {
      this.ui.toast(`Kingdom level ${level}`, 'good');
      this.sound('levelUp');
    });
    bus.on('training:completed', () => this.sound('trainingComplete'));
    bus.on('research:completed', ({ troopId, level }) => {
      this.ui.toast(`${getTroop(troopId).name} research complete - level ${level}`, 'good');
      this.sound('researchComplete');
      this.requestSave();
    });
    bus.on('quest:claimed', () => {
      this.sound('crestEarned');
      this.requestSave();
    });
    bus.on('quest:completed', ({ questId }) => {
      const view = this.sim.quests.allQuests().find((q) => q.def.id === questId);
      if (view) this.ui.toast(`Quest ready: ${view.def.name}`, 'good');
    });
    bus.on('training:paused', ({ reason }) => this.ui.toast(reason, 'bad'));
    bus.on('resources:blocked', ({ reason }) => this.ui.toast(reason, 'bad'));

    // Battle feedback.
    bus.on('battle:troopDeployed', () => this.sound('troopDeploy'));
    bus.on('battle:troopDied', ({ troopId, x, z }) => {
      const world = tileSpaceToWorld(x, z, MAP_TILES);
      this.sound(getTroop(troopId).audio.death as SoundName);
      this.particles.burst('dust', world.x, 0.3, world.z, 0.8);
    });
    bus.on('battle:projectileFired', ({ projectileId }) => {
      const map: Record<string, SoundName> = {
        cannonball: 'cannonFire',
        arrow: 'arrowFire',
        rangerArrow: 'bowRelease',
        mortarShell: 'mortarFire',
        stormBolt: 'boltFire',
        arcanePulse: 'arcaneFire',
        emberOrb: 'emberCast',
        lanceSpark: 'lanceStrike',
        bombardShell: 'mortarFire',
        bastionSlug: 'cannonFire',
        healBeam: 'healPulse',
      };
      this.sound(map[projectileId] ?? 'arrowFire');
    });
    bus.on('battle:impact', ({ kind, x, y, z, radius }) => {
      const world = tileSpaceToWorld(x, z, MAP_TILES);
      const preset =
        kind === 'blast' ? 'blast' : kind === 'arcane' ? 'arcane' : kind === 'heal' ? 'heal' : kind === 'spark' ? 'spark' : 'dust';
      this.particles.burst(preset, world.x, Math.max(0.15, y), world.z, clamp(radius, 0.5, 2.4));
      this.sound(
        kind === 'blast' ? 'impactBlast' : kind === 'arcane' ? 'impactArcane' : kind === 'spark' ? 'impactSpark' : 'impactDust',
      );
    });
    bus.on('battle:buildingDestroyed', ({ x, z }) => {
      const world = tileSpaceToWorld(x, z, MAP_TILES);
      this.particles.burst('debris', world.x, 0.5, world.z, 1.4);
      this.sound('buildingDestroyed');
      if (this.settings.screenShake && !prefersReducedMotion(this.settings)) this.camera.shake(0.22);
    });
    bus.on('battle:trapTriggered', () => this.sound('trapTrigger'));
    bus.on('battle:heal', ({ amount, x, z }) => {
      if (!this.settings.showDamageNumbers) return;
      const world = tileSpaceToWorld(x, z, MAP_TILES);
      this.floatingText.spawn(`+${Math.round(amount)}`, world.x, 1, world.z, 'heal', 0.7);
    });
    bus.on('battle:countdown', ({ secondsLeft }) => {
      if (secondsLeft <= 5) this.sound('countdown');
    });
    bus.on('battle:destructionChanged', ({ crests }) => {
      if (crests > this.lastCrestCount) {
        this.lastCrestCount = crests;
        this.sound('crestEarned');
        this.ui.toast(`${crests} crest${crests === 1 ? '' : 's'} earned`, 'good');
      }
    });
    bus.on('battle:ended', () => this.finishBattle());
    bus.on('error', ({ message, fatal }) => {
      if (fatal) this.handleFatal(message);
      else this.ui.toast(message, 'bad');
    });
  }

  private lastCrestCount = 0;

  private wireWindow(): void {
    const resize = (): void => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      this.renderer.resize(width, height);
      this.camera.setViewport(width, height);
    };
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => setTimeout(resize, 120));
    resize();

    document.addEventListener('visibilitychange', () => {
      const hidden = document.visibilityState === 'hidden';
      this.clock.setRenderPaused(hidden);
      this.audio.setPageVisible(!hidden);
      if (hidden) this.saveNow();
    });
    window.addEventListener('pagehide', () => this.saveNow());
    window.addEventListener('beforeunload', () => this.saveNow());
    window.addEventListener('popstate', () => {
      // Android back: close the top overlay rather than leaving the page.
      this.handleEscape();
    });

    this.renderer.onContextLost = () => {
      this.ui.errorScreen.show('The graphics context was lost. Your kingdom is safe.', [
        { label: 'Reload', primary: true, onClick: () => window.location.reload() },
      ]);
    };
    this.renderer.onContextRestored = () => {
      this.ui.errorScreen.hide();
      this.rebuildVillageEnvironment();
    };

    window.addEventListener('error', (event) => {
      console.error('[window] uncaught', event.error ?? event.message);
    });
    window.addEventListener('unhandledrejection', (event) => {
      console.error('[window] unhandled rejection', event.reason);
    });
  }

  /* ------------------------------------------------------------------ frame */

  private onFrame(frame: FrameInfo): void {
    if (!this.booted) return;
    const { dt, dtMs } = frame;

    this.input.update(dt);
    this.camera.update(dt);
    // The shadow frustum must track the look-at point, not the camera's own position.
    const focus = this.camera.targetPosition;
    this.scenes.followTarget(focus.x, focus.z);

    if (this.states.isVillage() || this.states.state === 'RAID_MAP') {
      this.sim.update(dtMs);
      this.villageRenderer.sync(this.world);
      this.villageRenderer.update(dt, this.world);
      this.villageEnvironment?.update(dt);
    }

    if (this.battle && this.states.state === 'BATTLE_ACTIVE') {
      this.battle.update(dtMs, this.battleSpeed);
    }
    if (this.battle && this.states.isRaidScene()) {
      this.battleRenderer.update(dt, this.battle, this.camera.camera);
      this.battleEnvironment?.update(dt);
    }

    this.particles.update(dt);
    this.floatingText.update(dt, this.camera.camera, window.innerWidth, window.innerHeight);
    this.ui.update(dt);
    this.tutorial.tick();

    this.slowTimer += dt;
    if (this.slowTimer >= 0.25) {
      this.slowTimer = 0;
      this.ui.updateSlow();
      this.updateModeBanner();
      this.updateDebugMetrics();
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 20 && this.states.isVillage()) {
      this.saveTimer = 0;
      this.requestSave();
    }

    // Modal panels take input away from the camera.
    if (this.ui.isModalOpen && this.input.context !== 'ui') this.input.context = 'ui';
    else if (!this.ui.isModalOpen && this.input.context === 'ui') {
      this.input.context = this.states.isBattle() ? 'battle' : 'world';
    }

    if (!this.clock.isRenderPaused) this.renderer.render(this.scenes.scene, this.camera.camera);
  }

  /* ------------------------------------------------------------ scene swaps */

  private rebuildVillageEnvironment(): void {
    this.villageEnvironment?.dispose();
    const tiles = getCitadelLevel(this.world.citadelLevel).buildableTiles;
    this.villageEnvironment = new EnvironmentRenderer(this.materials, {
      size: tiles + 8,
      seed: 1337,
      mood: 'village',
      quality: resolveQuality(this.settings),
    });
    this.villageRoot.add(this.villageEnvironment.group);
  }

  private showVillage(): void {
    this.villageRoot.visible = true;
    this.battleRoot.visible = false;
    this.scenes.setMood('village');
    this.disposeBattleScene();
    this.updateCameraLimits();
  }

  private showBattleScene(baseId: string): void {
    this.villageRoot.visible = false;
    this.battleRoot.visible = true;
    this.scenes.setMood('raid');
    this.selectBuilding(null);

    const base = getEnemyBase(baseId);
    this.battleEnvironment?.dispose();
    this.battleEnvironment = new EnvironmentRenderer(this.materials, {
      size: MAP_TILES,
      seed: 4242,
      mood: 'raid',
      quality: resolveQuality(this.settings),
    });
    this.battleRoot.add(this.battleEnvironment.group);

    const decorations = base.placements
      .filter((p) => getBuilding(p.buildingId).role === 'decoration')
      .map((p) => ({ typeId: p.buildingId, tileX: p.tileX, tileZ: p.tileZ }));
    if (this.battle) this.battleRenderer.build(this.battle, decorations);

    this.camera.limits = { panRadius: MAP_TILES * 0.46, minZoom: 7, maxZoom: 32 };
    this.camera.snapTo(0, 0, 17, Math.PI / 4);
  }

  private disposeBattleScene(): void {
    if (this.battleEnvironment) {
      this.battleEnvironment.dispose();
      this.battleRoot.remove(this.battleEnvironment.group);
      this.battleEnvironment = null;
    }
    this.battleRenderer.clear();
    this.particles.clear();
  }

  private updateCameraLimits(): void {
    const tiles = getCitadelLevel(this.world.citadelLevel).buildableTiles;
    this.camera.limits = { panRadius: tiles * 0.46, minZoom: 6, maxZoom: 26 };
  }

  /* ---------------------------------------------------------- input handling */

  private handleTap(clientX: number, clientY: number): void {
    const rect = this.input.canvasRect;

    if (this.states.isBattle() && this.battle) {
      const tile = this.camera.screenToTile(clientX, clientY, rect);
      if (!tile) return;
      if (this.selectedSpell) {
        if (this.battle.castSpell(this.selectedSpell, tile.x, tile.z)) {
          this.selectedSpell = null;
          this.ui.battleHud.invalidate();
        }
        return;
      }
      if (!this.selectedDeployTroop) {
        this.ui.toast('Pick a troop from the bar first', 'info');
        return;
      }
      if (!this.battle.canDeployAt(tile.x, tile.z)) {
        this.sound('uiError');
        this.ui.toast('Deploy inside the highlighted ring', 'bad');
        return;
      }
      if (!this.battle.deploy(this.selectedDeployTroop, tile.x, tile.z)) {
        this.sound('uiError');
        return;
      }
      if (this.battle.remainingOf(this.selectedDeployTroop) <= 0) {
        const next = Object.entries(this.battle.reserve).find(([, n]) => n > 0);
        this.selectedDeployTroop = next ? next[0] : null;
      }
      this.ui.battleHud.invalidate();
      return;
    }

    if (this.placement) {
      const tile = this.camera.screenToTile(clientX, clientY, rect);
      if (tile) this.movePlacementTo(tile.x, tile.z);
      return;
    }

    if (this.states.state === 'HOME_VILLAGE') {
      const raycaster = this.camera.raycasterFor(clientX, clientY, rect);
      const id = this.villageRenderer.pick(raycaster);
      if (id) {
        const inst = findBuilding(this.world, id);
        // Tapping a producer with something waiting collects immediately.
        if (inst && this.sim.economy.hasCollectable(inst)) {
          this.collectFrom(id);
          this.selectBuilding(id);
          return;
        }
        this.selectBuilding(id);
        this.sound('uiTap');
      } else {
        this.selectBuilding(null);
      }
    }
  }

  private handleHover(clientX: number, clientY: number): void {
    if (!this.placement) return;
    const tile = this.camera.screenToTile(clientX, clientY, this.input.canvasRect);
    if (tile) this.movePlacementTo(tile.x, tile.z);
  }

  private handleWallDrag(
    phase: 'start' | 'move' | 'end' | 'cancel',
    from: { clientX: number; clientY: number },
    to: { clientX: number; clientY: number },
  ): void {
    const rect = this.input.canvasRect;
    const a = this.camera.screenToTile(from.clientX, from.clientY, rect);
    const b = this.camera.screenToTile(to.clientX, to.clientY, rect);
    if (!a || !b) return;

    if (phase === 'cancel') {
      this.wallDragTiles = { valid: [], invalid: [] };
      this.villageRenderer.setWallRunPreview([], []);
      return;
    }

    const preview = this.sim.construction.previewWallRun(a, b);
    this.wallDragTiles = { valid: preview.valid, invalid: preview.invalid };
    this.villageRenderer.setWallRunPreview(preview.valid, preview.invalid);

    if (phase === 'end') {
      const result = this.sim.construction.placeWallRun(a, b);
      if (result.placed > 0) {
        this.sound('buildComplete');
        this.ui.toast(`${result.placed} rampart segment${result.placed === 1 ? '' : 's'} placed`, 'good');
        this.requestSave();
      } else {
        this.sound('uiError');
        this.ui.toast(result.reason ?? 'Nothing placed', 'bad');
      }
      this.wallDragTiles = { valid: [], invalid: [] };
      this.villageRenderer.setWallRunPreview([], []);
    }
  }

  private handleEscape(): void {
    if (this.ui.confirm.isOpen) {
      this.ui.confirm.close(false);
      return;
    }
    if (this.placement) {
      this.cancelPlacement();
      return;
    }
    if (this.openPanelName !== 'none') {
      this.closePanel();
      return;
    }
    if (this.selectedBuilding) {
      this.selectBuilding(null);
      return;
    }
    if (this.states.state === 'RAID_PREVIEW') {
      this.leavePreview();
      return;
    }
    if (this.states.state === 'RAID_MAP') {
      this.goHome();
      return;
    }
    if (this.states.state === 'HOME_VILLAGE') this.openPanel('settings');
  }

  /* ------------------------------------------------------------- placement */

  private movePlacementTo(tileX: number, tileZ: number): void {
    if (!this.placement) return;
    const def = getBuilding(this.placement.typeId);
    // Centre the footprint on the tapped tile so the ghost sits under the finger.
    const offsetX = Math.floor((this.placement.rotation % 2 === 0 ? def.footprint.w : def.footprint.h) / 2);
    const offsetZ = Math.floor((this.placement.rotation % 2 === 0 ? def.footprint.h : def.footprint.w) / 2);
    this.placement.tileX = tileX - offsetX;
    this.placement.tileZ = tileZ - offsetZ;
    this.refreshPlacementValidity();
  }

  private refreshPlacementValidity(): void {
    const p = this.placement;
    if (!p) return;
    if (p.movingId) {
      const check = canPlace(this.world, p.typeId, p.tileX, p.tileZ, p.rotation, p.movingId);
      p.valid = check.ok;
      p.reason = check.reason ?? null;
    } else {
      const reason = this.sim.construction.placementBlockReason(p.typeId, p.tileX, p.tileZ, p.rotation);
      p.valid = reason === null;
      p.reason = reason;
    }
    const inst = p.movingId ? findBuilding(this.world, p.movingId) : null;
    this.villageRenderer.setPlacementPreview({
      typeId: p.typeId,
      level: inst?.level ?? 1,
      tileX: p.tileX,
      tileZ: p.tileZ,
      rotation: p.rotation,
      valid: p.valid,
    });
  }

  private updateModeBanner(): void {
    const p = this.placement;
    if (!p) return;
    if (p.typeId === 'wall' && !p.movingId) {
      this.ui.hud.showModeBanner({
        title: 'Drag to place ramparts',
        status: `${this.wallDragTiles.valid.length} tile(s)`,
        ok: true,
        onCancel: () => this.cancelPlacement(),
      });
      return;
    }
    const def = getBuilding(p.typeId);
    this.ui.hud.showModeBanner({
      title: p.movingId ? `Moving ${def.name}` : `Placing ${def.name}`,
      status: p.valid ? t('build.valid') : (p.reason ?? t('build.invalid')),
      ok: p.valid,
      confirmLabel: p.movingId ? 'Confirm move' : this.placementCostText,
      onConfirm: () => this.confirmPlacement(),
      onRotate: def.footprint.w !== def.footprint.h ? () => this.rotatePlacement() : undefined,
      onCancel: () => this.cancelPlacement(),
    });
  }

  /* ----------------------------------------------------------- UIHost: state */

  get world(): WorldState {
    return this.context.world;
  }

  get state(): GameState {
    return this.states.state;
  }

  get placementTypeId(): string | null {
    return this.placement?.typeId ?? null;
  }

  get placementValid(): boolean {
    return this.placement?.valid ?? false;
  }

  get placementReason(): string | null {
    return this.placement?.reason ?? null;
  }

  get placementCostText(): string {
    if (!this.placement) return t('build.confirm');
    const cost = this.sim.construction.placementCost(this.placement.typeId);
    if (cost.gold > 0) return `${t('build.confirm')} (${cost.gold} gold)`;
    if (cost.aether > 0) return `${t('build.confirm')} (${cost.aether} aether)`;
    return t('build.confirm');
  }

  now(): number {
    return this.context.now();
  }

  sound(name: SoundName): void {
    this.audio.play(name);
  }

  /* --------------------------------------------------- UIHost: navigation */

  startNewGame(): void {
    const begin = (): void => {
      this.context.setWorld(createWorldState(Date.now()));
      this.sim.context.setWorld(this.context.world);
      this.tutorial.reset();
      this.villageRenderer.clear();
      this.lastResult = null;
      this.offlineSummary = null;
      this.rebuildVillageEnvironment();
      this.enterVillage(true);
      this.saveNow();
    };
    void this.saves.hasSave().then(async (exists) => {
      if (!exists) {
        begin();
        return;
      }
      const ok = await this.ui.askConfirm({
        title: t('menu.new'),
        message: t('menu.newConfirm'),
        danger: true,
      });
      if (ok) begin();
    });
  }

  continueGame(): void {
    if (this.pendingSave) {
      this.context.setWorld(this.pendingSave);
      this.pendingSave = null;
      this.villageRenderer.clear();
      this.rebuildVillageEnvironment();
    }
    this.enterVillage(false);
  }

  /** Frames the Citadel Core, which is the readable centre of the village. */
  private frameVillage(): void {
    this.updateCameraLimits();
    const core = citadel(this.world);
    if (core) {
      const rect = footprintFor(core.typeId, core.tileX, core.tileZ, core.rotation);
      const pos = tileSpaceToWorld(rect.x + rect.w / 2, rect.z + rect.h / 2, MAP_TILES);
      this.camera.snapTo(pos.x, pos.z, 11.5, Math.PI / 4);
    } else {
      this.camera.reset(12);
    }
  }

  private enterVillage(fresh: boolean): void {
    this.states.go('HOME_VILLAGE');
    this.ui.mainMenu.hide();
    this.frameVillage();

    if (!fresh) {
      this.offlineSummary = this.sim.applyOfflineProgress();
      if (this.offlineSummary.anything) this.openPanel('offline');
    }
    this.sim.syncNow();
    this.villageRenderer.sync(this.world);
    this.ui.syncVisibility(this.states.state, this.openPanelName, null);
  }

  goHome(): void {
    this.closePanel();
    this.selectedDeployTroop = null;
    this.selectedSpell = null;
    if (this.states.state === 'RAID_PREVIEW') this.states.go('RAID_MAP');
    if (!this.states.go('HOME_VILLAGE')) this.states.forceGo('HOME_VILLAGE');
    this.ui.syncVisibility(this.states.state, this.openPanelName, this.selectedBuilding);
  }

  openMainMenu(): void {
    this.saveNow();
    this.closePanel();
    if (!this.states.go('MAIN_MENU')) this.states.forceGo('MAIN_MENU');
    this.ui.mainMenu.show(true);
    this.ui.syncVisibility(this.states.state, 'none', null);
  }

  /* ----------------------------------------------------- UIHost: village */

  selectBuilding(id: string | null): void {
    this.selectedBuilding = id;
    this.villageRenderer.setSelected(this.world, id);
    this.bus.emit('building:selected', { instanceId: id });
    this.ui.syncVisibility(this.states.state, this.openPanelName, id);
  }

  beginPlacement(typeId: string): void {
    this.closePanel();
    this.selectBuilding(null);
    const centre = Math.floor(MAP_TILES / 2);
    this.placement = {
      typeId,
      tileX: centre,
      tileZ: centre,
      rotation: 0,
      valid: false,
      reason: null,
      movingId: null,
      original: null,
    };
    this.states.go('BUILD_MODE');
    this.input.context = 'placement';
    this.villageRenderer.setGridVisible(true);
    this.refreshPlacementValidity();
    this.updateModeBanner();
  }

  beginWallPlacement(): void {
    this.closePanel();
    this.selectBuilding(null);
    this.placement = {
      typeId: 'wall',
      tileX: 0,
      tileZ: 0,
      rotation: 0,
      valid: true,
      reason: null,
      movingId: null,
      original: null,
    };
    this.states.go('BUILD_MODE');
    this.input.context = 'wallDrag';
    this.villageRenderer.setGridVisible(true);
    this.updateModeBanner();
  }

  beginMove(instanceId: string): void {
    const inst = findBuilding(this.world, instanceId);
    if (!inst) return;
    this.closePanel();
    this.placement = {
      typeId: inst.typeId,
      tileX: inst.tileX,
      tileZ: inst.tileZ,
      rotation: inst.rotation,
      valid: true,
      reason: null,
      movingId: instanceId,
      original: { tileX: inst.tileX, tileZ: inst.tileZ, rotation: inst.rotation },
    };
    this.states.go('MOVE_BUILDING_MODE');
    this.input.context = 'placement';
    this.villageRenderer.setGridVisible(true);
    this.refreshPlacementValidity();
    this.updateModeBanner();
  }

  confirmPlacement(): boolean {
    const p = this.placement;
    if (!p || !p.valid) {
      this.sound('uiError');
      return false;
    }
    if (p.movingId) {
      const result = this.sim.construction.move(p.movingId, p.tileX, p.tileZ, p.rotation);
      if (!result.ok) {
        this.ui.toast(result.reason ?? 'Cannot move there', 'bad');
        return false;
      }
      this.sound('uiConfirm');
    } else {
      const result = this.sim.construction.place(p.typeId, p.tileX, p.tileZ, p.rotation);
      if (!result.ok) {
        this.ui.toast(result.reason ?? 'Cannot build there', 'bad');
        this.sound('uiError');
        return false;
      }
      this.sound('uiConfirm');
    }
    this.placement = null;
    this.states.go('HOME_VILLAGE');
    this.villageRenderer.sync(this.world);
    this.requestSave();
    this.ui.refreshOpenPanels();
    return true;
  }

  cancelPlacement(): void {
    const p = this.placement;
    if (p?.movingId && p.original) {
      // Restore the original position; nothing was committed.
      this.sim.construction.move(p.movingId, p.original.tileX, p.original.tileZ, p.original.rotation);
    }
    this.placement = null;
    this.sound('uiCancel');
    if (this.states.state === 'BUILD_MODE' || this.states.state === 'MOVE_BUILDING_MODE') {
      this.states.go('HOME_VILLAGE');
    }
  }

  rotatePlacement(): void {
    if (!this.placement) return;
    this.placement.rotation = (this.placement.rotation + 1) % 4;
    this.refreshPlacementValidity();
    this.sound('uiTap');
  }

  collectFrom(instanceId: string): void {
    this.sim.economy.collectFrom(instanceId);
    this.requestSave();
  }

  collectAll(): void {
    const result = this.sim.economy.collectAll();
    if (result.gold + result.aether <= 0) this.ui.toast('Nothing to collect yet', 'info');
    this.requestSave();
  }

  upgradeBuilding(instanceId: string): void {
    const inst = findBuilding(this.world, instanceId);
    if (!inst) return;
    const cost = this.sim.construction.upgradeCost(inst);
    const expensive = cost !== null && cost.gold + cost.aether >= 20_000;
    const run = (): void => {
      const result = this.sim.construction.startUpgrade(instanceId);
      if (!result.ok) {
        this.ui.toast(result.reason ?? 'Cannot upgrade', 'bad');
        this.sound('uiError');
        return;
      }
      this.sound('uiConfirm');
      this.requestSave();
      this.ui.refreshOpenPanels();
    };
    if (expensive && this.settings.confirmCostlyUpgrades) {
      void this.ui
        .askConfirm({
          title: 'Confirm upgrade',
          message: `Spend ${cost!.gold > 0 ? `${cost!.gold} gold` : `${cost!.aether} aether`} to upgrade ${getBuilding(inst.typeId).name} to level ${inst.level + 1}?`,
        })
        .then((ok) => {
          if (ok) run();
        });
    } else {
      run();
    }
  }

  removeBuilding(instanceId: string): void {
    void this.ui
      .askConfirm({ title: 'Remove structure', message: 'Remove it and refund half the cost?', danger: true })
      .then((ok) => {
        if (!ok) return;
        const result = this.sim.construction.remove(instanceId);
        if (result.ok) {
          this.selectBuilding(null);
          this.sound('uiConfirm');
          this.requestSave();
        } else {
          this.ui.toast(result.reason ?? 'Cannot remove', 'bad');
        }
      });
  }

  upgradeCitadel(): void {
    const core = citadel(this.world);
    if (core) this.upgradeBuilding(core.id);
  }

  /* -------------------------------------------------------- UIHost: army */

  queueTroop(troopId: string, count = 1): void {
    const result = this.sim.training.queue(troopId, count);
    if (!result.ok) {
      this.ui.toast(result.reason ?? 'Cannot train', 'bad');
      this.sound('uiError');
      return;
    }
    this.sound('uiTap');
    this.requestSave();
  }

  cancelTroop(troopId: string): void {
    const result = this.sim.training.cancelLastOf(troopId);
    if (result.ok) {
      this.sound('uiCancel');
      this.requestSave();
    }
  }

  trainLastArmy(): void {
    const result = this.sim.training.trainLastArmy();
    this.ui.toast(result.ok ? `Queued ${result.queued} troops` : (result.reason ?? 'Nothing to train'), result.ok ? 'good' : 'bad');
    this.requestSave();
  }

  clearArmy(): void {
    void this.ui
      .askConfirm({ title: t('army.clear'), message: t('army.clearConfirm'), danger: true })
      .then((ok) => {
        if (!ok) return;
        this.army.clearAll();
        this.requestSave();
        this.ui.refreshOpenPanels();
      });
  }

  startResearch(troopId: string): void {
    const result = this.sim.research.start(troopId);
    if (!result.ok) {
      this.ui.toast(result.reason ?? 'Cannot research', 'bad');
      this.sound('uiError');
      return;
    }
    this.sound('uiConfirm');
    this.requestSave();
  }

  /* -------------------------------------------------------- UIHost: raid */

  openRaidMap(): void {
    this.closePanel();
    this.selectBuilding(null);
    if (this.states.state !== 'RAID_MAP') {
      if (!this.states.go('RAID_MAP')) return;
    }
    this.ui.syncVisibility(this.states.state, this.openPanelName, null);
    this.sound('uiOpen');
  }

  previewBase(baseId: string): void {
    this.ui.previewBaseId = baseId;
    this.buildBattle(baseId, true);
    if (!this.states.go('RAID_PREVIEW')) return;
    this.showBattleScene(baseId);
    const base = getEnemyBase(baseId);
    this.camera.snapTo(0, 0, 16 * base.previewCamera.zoom, Math.PI / 4 + base.previewCamera.yaw);
    this.ui.syncVisibility(this.states.state, 'none', null);
    this.sound('uiOpen');
  }

  leavePreview(): void {
    this.ui.previewBaseId = null;
    this.battle = null;
    this.disposeBattleScene();
    this.states.go('RAID_MAP');
    this.showVillage();
    this.ui.syncVisibility(this.states.state, this.openPanelName, null);
  }

  startRaid(baseId: string): void {
    if (this.army.totalTroops() <= 0) {
      this.ui.toast(t('raid.emptyArmy'), 'bad');
      this.sound('uiError');
      return;
    }
    const loadout = this.army.buildLoadout(true);
    this.army.commitToRaid(loadout);
    this.buildBattle(baseId, false, loadout);
    this.lastCrestCount = 0;
    this.lastResult = null;
    this.selectedDeployTroop = Object.keys(loadout)[0] ?? null;
    this.selectedSpell = null;
    this.battleSpeed = 1;

    // BATTLE_PREP is reachable from the village, the raid map and the scouting view.
    if (this.states.state !== 'BATTLE_PREP') this.states.go('BATTLE_PREP');
    this.showBattleScene(baseId);
    this.states.go('BATTLE_ACTIVE');
    this.ui.battleHud.invalidate();
    this.ui.syncVisibility(this.states.state, 'none', null);
    this.saveNow();
  }

  private buildBattle(baseId: string, previewOnly: boolean, loadout?: Record<string, number>): void {
    const base = getEnemyBase(baseId);
    this.battle = new BattleSimulation(
      this.bus,
      base,
      previewOnly ? {} : (loadout ?? {}),
      this.world.troopLevels,
      previewOnly ? {} : this.world.spells,
    );
  }

  /* ------------------------------------------------------ UIHost: battle */

  selectDeployTroop(troopId: string | null): void {
    this.selectedDeployTroop = troopId;
    this.selectedSpell = null;
    this.ui.battleHud.invalidate();
    this.sound('troopSelect');
  }

  selectSpell(spellId: string | null): void {
    this.selectedSpell = spellId;
    this.selectedDeployTroop = null;
    this.ui.battleHud.invalidate();
    this.sound('troopSelect');
  }

  togglePause(): void {
    if (!this.battle) return;
    if (this.states.state === 'BATTLE_ACTIVE') {
      this.battle.paused = true;
      this.states.go('BATTLE_PAUSED');
    } else if (this.states.state === 'BATTLE_PAUSED') {
      this.battle.paused = false;
      this.states.go('BATTLE_ACTIVE');
    }
    this.ui.battleHud.invalidate();
  }

  setBattleSpeed(speed: number): void {
    this.battleSpeed = clamp(speed, 1, 2);
    this.ui.battleHud.invalidate();
  }

  retreat(): void {
    if (!this.battle) return;
    void this.ui
      .askConfirm({ title: t('battle.retreat'), message: t('battle.retreatConfirm'), danger: true })
      .then((ok) => {
        if (ok) this.battle?.retreat();
      });
  }

  private finishBattle(): void {
    if (!this.battle) return;
    const summary = this.battle.buildResult();
    const applied = this.rewards.applyBattleResult(summary);
    const returned = this.army.returnUnused(this.battle.survivingReserve());
    void returned;
    this.lastResult = applied;
    this.sound(applied.crests > 0 ? 'victory' : 'defeat');
    this.sim.quests.tick();
    this.states.go('BATTLE_RESULTS');
    this.ui.syncVisibility(this.states.state, 'none', null);
    this.saveNow();
  }

  finishBattleAndReturn(): void {
    this.battle = null;
    this.selectedDeployTroop = null;
    this.disposeBattleScene();
    if (!this.states.go('HOME_VILLAGE')) this.states.forceGo('HOME_VILLAGE');
    this.showVillage();
    this.frameVillage();
    this.sim.syncNow();
    this.ui.syncVisibility(this.states.state, 'none', null);
    this.saveNow();
  }

  /* ------------------------------------------------------ UIHost: quests */

  claimQuest(questId: string): void {
    const result = this.sim.quests.claim(questId);
    if (!result.ok) {
      this.ui.toast(result.reason ?? 'Cannot claim', 'bad');
      return;
    }
    this.ui.toast('Quest reward claimed', 'good');
  }

  claimAllQuests(): void {
    const claimed = this.sim.quests.claimAll();
    this.ui.toast(claimed > 0 ? `${claimed} quest reward(s) claimed` : 'Nothing ready to claim', claimed > 0 ? 'good' : 'info');
  }

  /* ---------------------------------------------------- UIHost: settings */

  updateSettings(patch: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.applySettings();
    this.bus.emit('settings:changed', { key: Object.keys(patch).join(',') });
  }

  private applySettings(): void {
    const quality = resolveQuality(this.settings);
    this.renderer.applyQuality(quality, this.settings.shadows);
    this.scenes.applyQuality(quality, this.settings.shadows);
    this.particles.setQuality(this.settings.particles);
    this.floatingText.setEnabled(this.settings.showDamageNumbers);
    this.battleRenderer.setShowHealthBars(this.settings.showHealthBars);
    this.camera.sensitivity = this.settings.cameraSpeed;
    this.camera.smoothing = !prefersReducedMotion(this.settings);
    this.audio.applySettings(this.settings);
    this.ui.applySettings();
    this.debug.setMetricsVisible(this.settings.showFps);
  }

  resetKingdom(): void {
    void this.ui
      .askConfirm({ title: t('settings.reset'), message: t('settings.resetConfirm'), danger: true })
      .then(async (ok) => {
        if (!ok) return;
        await this.saves.reset();
        window.location.reload();
      });
  }

  exportSave(): string {
    return this.saves.exportToString(this.saves.serialise(this.world, this.settings, Date.now()));
  }

  importSave(text: string): boolean {
    const outcome = this.saves.importFromString(text);
    if (outcome.status !== 'loaded' || !outcome.save) {
      this.ui.toast(outcome.message ?? 'Import failed', 'bad');
      return false;
    }
    this.context.setWorld(outcome.save.world);
    this.settings = { ...this.settings, ...outcome.save.settings };
    this.villageRenderer.clear();
    this.rebuildVillageEnvironment();
    this.applySettings();
    this.enterVillage(false);
    this.saveNow();
    this.ui.toast('Save imported', 'good');
    return true;
  }

  private requestSave(): void {
    this.saves.requestWrite(this.saves.serialise(this.world, this.settings, Date.now()));
  }

  saveNow(): void {
    if (!this.booted) return;
    this.world.lastActiveMs = Date.now();
    this.saves.flush(this.saves.serialise(this.world, this.settings, Date.now()));
  }

  /* ------------------------------------------------------ UIHost: panels */

  openPanel(panel: PanelName): void {
    this.openPanelName = panel;
    if (panel !== 'none') this.selectBuilding(null);
    this.sound('uiOpen');
    this.ui.syncVisibility(this.states.state, panel, this.selectedBuilding);
    this.ui.refreshOpenPanels();
  }

  closePanel(): void {
    if (this.openPanelName === 'none') return;
    this.openPanelName = 'none';
    this.sound('uiClose');
    this.ui.syncVisibility(this.states.state, 'none', this.selectedBuilding);
  }

  /* -------------------------------------------------------------- debug */

  private buildDebugHooks() {
    return {
      addResources: (gold: number, aether: number) => {
        this.sim.economy.award(gold, aether, 0);
        this.ui.refreshOpenPanels();
      },
      completeTimers: () => {
        this.sim.completeAllTimers();
        this.ui.refreshOpenPanels();
      },
      jumpCitadel: (level: number) => {
        this.sim.progression.forceCitadelLevel(level);
        for (const b of this.world.buildings) {
          const cap = getBuildingLevel(b.typeId, 1);
          void cap;
        }
        this.rebuildVillageEnvironment();
        this.villageRenderer.clear();
        this.villageRenderer.sync(this.world);
        this.ui.refreshOpenPanels();
      },
      unlockAllTroops: () => {
        for (const hall of this.world.buildings.filter((b) => b.typeId === 'trainingHall')) {
          hall.level = Math.max(hall.level, 9);
          hall.state = 'complete';
        }
        this.ui.refreshOpenPanels();
      },
      spawnTroop: (troopId: string) => {
        this.world.army[troopId] = (this.world.army[troopId] ?? 0) + 5;
        this.ui.refreshOpenPanels();
      },
      setSpeed: (multiplier: number) => {
        this.context.speedMultiplier = multiplier;
        this.ui.toast(`Timer speed ${multiplier}x`, 'info');
      },
      winBattle: () => {
        if (!this.battle) return;
        for (const b of this.battle.buildings) {
          if (!b.destroyed && b.countsForDestruction) b.health = 1;
        }
        this.ui.toast('All buildings at 1 hp', 'info');
      },
      loseBattle: () => this.battle?.retreat(),
      toggleNavDebug: () => this.ui.toast('Navigation overlay is available via the perf readout', 'info'),
      toggleRangeDebug: () => this.ui.toast('Select a defence at home to see its range', 'info'),
      loadBase: (baseId: string) => {
        if (this.army.totalTroops() <= 0) this.world.army.militiaSwordsman = 20;
        this.openRaidMap();
        this.startRaid(baseId);
      },
      resetTutorial: () => {
        this.tutorial.reset();
        this.ui.toast('Tutorial reset', 'info');
      },
    };
  }

  private updateDebugMetrics(): void {
    if (!this.settings.showFps) return;
    const stats = this.renderer.getStats();
    const lines = [
      `fps ${stats.fps}  frame ${stats.frameMs}ms`,
      `calls ${stats.drawCalls}  tris ${stats.triangles}`,
      `particles ${this.particles.liveCount}`,
    ];
    if (this.battle) {
      lines.push(`troops ${this.battle.aliveTroopCount()}  proj ${this.battle.projectiles.length}`);
      lines.push(`paths ${this.battle.nav.totalRequests}`);
    }
    this.debug.updateMetrics(lines);
  }

  private handleFatal(message: string): void {
    this.states.forceGo('ERROR_RECOVERY');
    this.ui.loading.hide();
    this.ui.errorScreen.show(message, [
      { label: 'Reload', primary: true, onClick: () => window.location.reload() },
      {
        label: 'Reset kingdom',
        onClick: () => {
          void this.saves.reset().then(() => window.location.reload());
        },
      },
    ]);
  }

  /** Test hook: exposes a small surface for Playwright without leaking internals. */
  installTestHooks(): void {
    const api = {
      state: () => this.states.state,
      world: () => this.world,
      gold: () => Math.floor(this.world.resources.gold),
      aether: () => Math.floor(this.world.resources.aether),
      citadel: () => this.world.citadelLevel,
      buildings: () => this.world.buildings.length,
      army: () => ({ ...this.world.army }),
      grant: (gold: number, aether: number) => this.sim.economy.award(gold, aether, 0),
      fillMines: () => {
        for (const b of this.world.buildings) {
          const level = getBuildingLevel(b.typeId, b.level);
          if (!level.production) continue;
          if (level.production.resource === 'gold') b.storedGold = level.production.capacity;
          else b.storedAether = level.production.capacity;
        }
      },
      addTroops: (troopId: string, count: number) => {
        this.world.army[troopId] = (this.world.army[troopId] ?? 0) + count;
      },
      collectAll: () => {
        const result = this.sim.economy.collectAll();
        return result.gold + result.aether;
      },
      completeTimers: () => this.sim.completeAllTimers(),
      select: (typeId: string) => {
        const found = this.world.buildings.find((b) => b.typeId === typeId);
        this.selectBuilding(found ? found.id : null);
        return found?.id ?? null;
      },
      setCitadel: (level: number) => this.sim.progression.forceCitadelLevel(level),
      battle: () =>
        this.battle
          ? {
              destruction: this.battle.destruction.percent,
              crests: this.battle.destruction.crests,
              troops: this.battle.aliveTroopCount(),
              reserve: { ...this.battle.reserve },
              finished: this.battle.finished,
              timeLeft: this.battle.timeLeft,
            }
          : null,
      deployAll: () => {
        if (!this.battle) return 0;
        let deployed = 0;
        const zone = this.battle.zone;
        const spots: { x: number; z: number }[] = [];
        for (let x = zone.outer.x; x < zone.outer.x + zone.outer.w; x += 2) {
          for (let z = zone.outer.z; z < zone.outer.z + zone.outer.h; z += 2) {
            if (this.battle.canDeployAt(x, z)) spots.push({ x, z });
          }
        }
        for (const [troopId, count] of Object.entries({ ...this.battle.reserve })) {
          for (let i = 0; i < count; i++) {
            const spot = spots[(deployed * 3) % Math.max(1, spots.length)];
            if (!spot) break;
            if (this.battle.deploy(troopId, spot.x, spot.z)) deployed += 1;
          }
        }
        this.ui.battleHud.invalidate();
        return deployed;
      },
      endBattle: () => this.battle?.retreat(),
      setSpeed: (multiplier: number) => {
        this.context.speedMultiplier = multiplier;
      },
      stepBattle: (steps: number) => this.battle?.stepFixed(steps),
      save: () => this.saveNow(),
      openPanel: (panel: PanelName) => this.openPanel(panel),
      startRaid: (baseId: string) => this.startRaid(baseId),
    };
    (window as unknown as { clanforge: typeof api }).clanforge = api;
  }
}

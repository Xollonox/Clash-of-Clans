import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  type BufferGeometry,
  type Intersection,
  type Object3D,
  type Raycaster,
} from 'three';
import { getBuilding, getBuildingLevel } from '../content/buildings';
import { getCitadelLevel } from '../content/citadelProgression';
import type { EconomySystem } from '../simulation/EconomySystem';
import { footprintOf, type BuildingInstance, type WorldState } from '../simulation/WorldState';
import { MAP_TILES, footprintWorldCentre, tileSpaceToWorld } from '../utils/grid';
import { BuildingModelFactory } from './BuildingModelFactory';
import { BatchRegistry } from './InstancedBatch';
import { MaterialFactory, PALETTE } from './MaterialFactory';

/** Stylised vertical exaggeration applied to structures (not to ramparts or terrain). */
export const STRUCTURE_HEIGHT_SCALE = 1.22;

interface BuildingView {
  id: string;
  typeId: string;
  level: number;
  state: string;
  group: Group;
  turret: Group | null;
  scaffold: Group | null;
  collectIcon: Mesh | null;
  height: number;
  /** Slot in the rampart instance batch, when this is a wall. */
  wallSlot: number;
  wallKey: string;
  bobPhase: number;
}

export interface PlacementPreviewState {
  typeId: string;
  level: number;
  tileX: number;
  tileZ: number;
  rotation: number;
  valid: boolean;
}

/**
 * Renders the home village from world state.
 *
 * Views are created and destroyed in response to state changes; ramparts are instanced. This
 * class never modifies the world - it only reads it.
 */
export class VillageRenderer {
  readonly group = new Group();
  private readonly structures = new Group();
  private readonly overlays = new Group();
  private readonly wallBatches: BatchRegistry;
  private readonly views = new Map<string, BuildingView>();
  private readonly wallSlotOwners = new Map<string, string>();
  private readonly pickTargets: Object3D[] = [];

  private selectionRing: Mesh | null = null;
  private rangeRing: Mesh | null = null;
  private gridMesh: Mesh | null = null;
  private ghost: Group | null = null;
  private ghostKey = '';
  private readonly ownedGeometries: BufferGeometry[] = [];
  private elapsed = 0;
  private showGrid = false;
  private selectedId: string | null = null;

  constructor(
    private readonly materials: MaterialFactory,
    private readonly models: BuildingModelFactory,
    private readonly economy: EconomySystem,
  ) {
    this.group.name = 'village';
    this.group.add(this.structures);
    this.group.add(this.overlays);
    this.wallBatches = new BatchRegistry(this.structures);
  }

  /* --------------------------------------------------------------------------------------- *
   * Sync
   * --------------------------------------------------------------------------------------- */

  sync(world: WorldState): void {
    const seen = new Set<string>();
    for (const inst of world.buildings) {
      seen.add(inst.id);
      const view = this.views.get(inst.id);
      if (!view) {
        this.createView(inst);
        continue;
      }
      const stale = view.level !== inst.level || view.typeId !== inst.typeId || view.state !== inst.state;
      if (stale) {
        this.destroyView(view);
        this.createView(inst);
        continue;
      }
      this.positionView(view, inst);
    }
    for (const [id, view] of this.views) {
      if (!seen.has(id)) this.destroyView(view);
    }
    this.wallBatches.commit();
    this.refreshGrid(world);
  }

  private createView(inst: BuildingInstance): void {
    const def = getBuilding(inst.typeId);
    const model = this.models.get(inst.typeId, inst.level);
    const rect = footprintOf(inst);
    const centre = footprintWorldCentre(rect, MAP_TILES);

    const view: BuildingView = {
      id: inst.id,
      typeId: inst.typeId,
      level: inst.level,
      state: inst.state,
      group: new Group(),
      turret: null,
      scaffold: null,
      collectIcon: null,
      height: model.height,
      wallSlot: -1,
      wallKey: '',
      bobPhase: (inst.tileX * 7 + inst.tileZ * 13) % 100,
    };

    if (def.role === 'wall') {
      // Ramparts go into an instanced batch instead of getting their own mesh.
      const key = `wall:${inst.level}`;
      const geometry = model.solid;
      if (geometry) {
        const batch = this.wallBatches.get(key, geometry, this.materials.solid(), 160);
        const slot = batch.acquire();
        batch.set(slot, centre.x, 0, centre.z, (inst.rotation * Math.PI) / 2, 1);
        view.wallSlot = slot;
        view.wallKey = key;
        this.wallSlotOwners.set(`${key}:${slot}`, inst.id);
      }
      if (model.glow) {
        const glowBatch = this.wallBatches.get(`${key}:glow`, model.glow, this.materials.glow(), 160, false);
        const slot = view.wallSlot >= 0 ? view.wallSlot : glowBatch.acquire();
        glowBatch.set(slot, centre.x, 0, centre.z, (inst.rotation * Math.PI) / 2, 1);
      }
      this.views.set(inst.id, view);
      return;
    }

    view.group.position.set(centre.x, 0, centre.z);
    view.group.rotation.y = (inst.rotation * Math.PI) / 2;
    view.group.scale.y = STRUCTURE_HEIGHT_SCALE;
    view.group.userData.instanceId = inst.id;

    if (model.solid) {
      const mesh = new Mesh(model.solid, this.materials.solid());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.instanceId = inst.id;
      view.group.add(mesh);
      this.pickTargets.push(mesh);
    }
    if (model.glow) {
      const mesh = new Mesh(model.glow, this.materials.glow());
      mesh.userData.instanceId = inst.id;
      view.group.add(mesh);
    }
    if (model.turretSolid || model.turretGlow) {
      const turret = new Group();
      turret.position.y = model.turretPivotY;
      if (model.turretSolid) {
        const mesh = new Mesh(model.turretSolid, this.materials.solid());
        mesh.castShadow = true;
        mesh.userData.instanceId = inst.id;
        turret.add(mesh);
        this.pickTargets.push(mesh);
      }
      if (model.turretGlow) {
        const mesh = new Mesh(model.turretGlow, this.materials.glow());
        mesh.userData.instanceId = inst.id;
        turret.add(mesh);
      }
      view.group.add(turret);
      view.turret = turret;
    }

    // Under construction / upgrading: scaffold poles and a canvas sheet.
    if (inst.state !== 'complete') {
      view.scaffold = this.createScaffold(rect.w, rect.h, model.height);
      view.group.add(view.scaffold);
    }

    // Collect prompt for producers.
    const levelDef = getBuildingLevel(inst.typeId, inst.level);
    if (levelDef.production) {
      view.collectIcon = this.createCollectIcon(levelDef.production.resource);
      view.collectIcon.position.y = model.height + 0.5;
      view.collectIcon.visible = false;
      view.collectIcon.userData.instanceId = inst.id;
      view.group.add(view.collectIcon);
      this.pickTargets.push(view.collectIcon);
    }

    this.structures.add(view.group);
    this.views.set(inst.id, view);
  }

  private createScaffold(w: number, h: number, height: number): Group {
    const scaffold = new Group();
    const poleGeometry = new CylinderGeometry(0.055, 0.055, height + 0.4, 5);
    this.ownedGeometries.push(poleGeometry);
    const material = this.materials.flat(PALETTE.timberLight);
    const offsets: [number, number][] = [
      [-w / 2 + 0.2, -h / 2 + 0.2],
      [w / 2 - 0.2, -h / 2 + 0.2],
      [-w / 2 + 0.2, h / 2 - 0.2],
      [w / 2 - 0.2, h / 2 - 0.2],
    ];
    for (const [x, z] of offsets) {
      const pole = new Mesh(poleGeometry, material);
      pole.position.set(x, (height + 0.4) / 2, z);
      scaffold.add(pole);
    }
    const sheetGeometry = new BoxGeometry(w * 0.9, height * 0.55, 0.06);
    this.ownedGeometries.push(sheetGeometry);
    const sheet = new Mesh(sheetGeometry, this.materials.flat(PALETTE.parchment));
    sheet.position.set(0, height * 0.42, h / 2 - 0.12);
    scaffold.add(sheet);
    return scaffold;
  }

  private createCollectIcon(resource: 'gold' | 'aether'): Mesh {
    const geometry = new CylinderGeometry(0.26, 0.26, 0.07, 12);
    this.ownedGeometries.push(geometry);
    const mesh = new Mesh(geometry, this.materials.additive(resource === 'gold' ? PALETTE.gold : PALETTE.aether, 1));
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  private positionView(view: BuildingView, inst: BuildingInstance): void {
    const rect = footprintOf(inst);
    const centre = footprintWorldCentre(rect, MAP_TILES);
    if (view.wallSlot >= 0) {
      const batch = this.wallBatches.get(view.wallKey, this.models.get('wall', inst.level).solid!, this.materials.solid(), 160);
      batch.set(view.wallSlot, centre.x, 0, centre.z, (inst.rotation * Math.PI) / 2, 1);
      return;
    }
    view.group.position.set(centre.x, 0, centre.z);
    view.group.rotation.y = (inst.rotation * Math.PI) / 2;
  }

  private destroyView(view: BuildingView): void {
    if (view.wallSlot >= 0) {
      const batch = this.wallBatches.get(view.wallKey, this.models.get('wall', view.level).solid!, this.materials.solid(), 160);
      batch.release(view.wallSlot);
      const glowGeometry = this.models.get('wall', view.level).glow;
      if (glowGeometry) {
        this.wallBatches.get(`${view.wallKey}:glow`, glowGeometry, this.materials.glow(), 160, false).hide(view.wallSlot);
      }
      this.wallSlotOwners.delete(`${view.wallKey}:${view.wallSlot}`);
    } else {
      this.structures.remove(view.group);
      view.group.traverse((child) => {
        const index = this.pickTargets.indexOf(child);
        if (index >= 0) this.pickTargets.splice(index, 1);
      });
      view.group.clear();
    }
    this.views.delete(view.id);
  }

  /* --------------------------------------------------------------------------------------- *
   * Per-frame animation
   * --------------------------------------------------------------------------------------- */

  update(dt: number, world: WorldState): void {
    this.elapsed += dt;
    for (const inst of world.buildings) {
      const view = this.views.get(inst.id);
      if (!view || view.wallSlot >= 0) continue;

      // Idle turret scan so defences feel alive at home.
      if (view.turret) {
        const def = getBuilding(inst.typeId);
        if (def.role === 'defence') {
          view.turret.rotation.y = Math.sin(this.elapsed * 0.25 + view.bobPhase) * 0.9;
        } else {
          view.turret.rotation.y += dt * 0.4;
        }
      }

      // Collect prompt bobs when there is something to bank.
      if (view.collectIcon) {
        const ready = this.economy.hasCollectable(inst) && inst.state === 'complete';
        view.collectIcon.visible = ready;
        if (ready) {
          view.collectIcon.position.y = view.height + 0.5 + Math.sin(this.elapsed * 3 + view.bobPhase) * 0.09;
          view.collectIcon.rotation.z += dt * 2.2;
        }
      }

      // Builders bustle: a gentle rocking sheet on scaffolded projects.
      if (view.scaffold) {
        view.scaffold.rotation.y = Math.sin(this.elapsed * 1.6 + view.bobPhase) * 0.03;
        view.scaffold.position.y = Math.sin(this.elapsed * 2.4 + view.bobPhase) * 0.02;
      }
    }
    this.wallBatches.commit();
  }

  /* --------------------------------------------------------------------------------------- *
   * Selection, grid and placement preview
   * --------------------------------------------------------------------------------------- */

  /** Resolves a click into a building id. */
  pick(raycaster: Raycaster): string | null {
    const hits: Intersection[] = raycaster.intersectObjects(this.pickTargets, false);
    for (const hit of hits) {
      const id = hit.object.userData.instanceId as string | undefined;
      if (id) return id;
    }
    // Ramparts live in instanced meshes, so they need a separate pass.
    const wallMeshes: Object3D[] = [];
    this.structures.traverse((child) => {
      if ((child as Mesh).isMesh && (child as { isInstancedMesh?: boolean }).isInstancedMesh) wallMeshes.push(child);
    });
    const wallHits = raycaster.intersectObjects(wallMeshes, false);
    for (const hit of wallHits) {
      if (hit.instanceId === undefined) continue;
      for (const [key, owner] of this.wallSlotOwners) {
        if (key.endsWith(`:${hit.instanceId}`)) return owner;
      }
    }
    return null;
  }

  setSelected(world: WorldState, id: string | null): void {
    this.selectedId = id;
    if (this.selectionRing) {
      this.overlays.remove(this.selectionRing);
      this.selectionRing = null;
    }
    if (this.rangeRing) {
      this.overlays.remove(this.rangeRing);
      this.rangeRing = null;
    }
    if (!id) return;
    const inst = world.buildings.find((b) => b.id === id);
    if (!inst) return;
    const rect = footprintOf(inst);
    const centre = footprintWorldCentre(rect, MAP_TILES);
    const radius = Math.max(rect.w, rect.h) * 0.62;

    const ringGeometry = new RingGeometry(radius, radius + 0.16, 28);
    this.ownedGeometries.push(ringGeometry);
    const ring = new Mesh(ringGeometry, this.materials.overlay(PALETTE.gold, 0.85));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(centre.x, 0.06, centre.z);
    this.overlays.add(ring);
    this.selectionRing = ring;

    // Range ring only while a defence is selected at home.
    const levelDef = getBuildingLevel(inst.typeId, inst.level);
    if (levelDef.attack) {
      const range = levelDef.attack.range + Math.max(rect.w, rect.h) / 2;
      const rangeGeometry = new RingGeometry(range - 0.1, range, 48);
      this.ownedGeometries.push(rangeGeometry);
      const rangeRing = new Mesh(rangeGeometry, this.materials.overlay(PALETTE.crystal, 0.4));
      rangeRing.rotation.x = -Math.PI / 2;
      rangeRing.position.set(centre.x, 0.05, centre.z);
      this.overlays.add(rangeRing);
      this.rangeRing = rangeRing;
    }
  }

  get selected(): string | null {
    return this.selectedId;
  }

  setGridVisible(visible: boolean): void {
    this.showGrid = visible;
    if (this.gridMesh) this.gridMesh.visible = visible;
  }

  private refreshGrid(world: WorldState): void {
    const key = `grid:${world.citadelLevel}`;
    if (this.gridMesh && this.gridMesh.userData.key === key) {
      this.gridMesh.visible = this.showGrid;
      return;
    }
    if (this.gridMesh) {
      this.overlays.remove(this.gridMesh);
      this.gridMesh = null;
    }
    const area = buildableAreaFor(world);
    const geometry = new PlaneGeometry(area.size, area.size, area.size, area.size);
    this.ownedGeometries.push(geometry);
    const mesh = new Mesh(geometry, this.materials.overlay(PALETTE.white, 0.12));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(area.centreX, 0.035, area.centreZ);
    mesh.visible = this.showGrid;
    mesh.userData.key = key;
    // Wireframe rendering communicates the grid without a texture.
    const material = mesh.material as { wireframe?: boolean };
    material.wireframe = true;
    this.overlays.add(mesh);
    this.gridMesh = mesh;
  }

  /** Semi-transparent ghost that follows the pointer while placing or moving. */
  setPlacementPreview(state: PlacementPreviewState | null): void {
    if (!state) {
      if (this.ghost) {
        this.overlays.remove(this.ghost);
        this.ghost.clear();
        this.ghost = null;
        this.ghostKey = '';
      }
      return;
    }
    const def = getBuilding(state.typeId);
    const w = state.rotation % 2 === 0 ? def.footprint.w : def.footprint.h;
    const h = state.rotation % 2 === 0 ? def.footprint.h : def.footprint.w;
    const key = `${state.typeId}:${state.level}:${state.rotation}:${state.valid}`;

    if (this.ghostKey !== key) {
      if (this.ghost) {
        this.overlays.remove(this.ghost);
        this.ghost.clear();
      }
      const ghost = new Group();
      const model = this.models.get(state.typeId, state.level);
      if (model.solid) {
        const mesh = new Mesh(model.solid, this.materials.ghost());
        ghost.add(mesh);
      }
      if (model.turretSolid) {
        const mesh = new Mesh(model.turretSolid, this.materials.ghost());
        mesh.position.y = model.turretPivotY;
        ghost.add(mesh);
      }
      // Footprint tint. Colour *and* shape differ so validity never relies on hue alone.
      const tintGeometry = new PlaneGeometry(w, h);
      this.ownedGeometries.push(tintGeometry);
      const tint = new Mesh(
        tintGeometry,
        this.materials.overlay(state.valid ? 0x5ce07a : 0xe0503c, 0.45),
      );
      tint.rotation.x = -Math.PI / 2;
      tint.position.y = 0.045;
      ghost.add(tint);

      const markerGroup = new Group();
      if (state.valid) {
        const tickGeometry = new BoxGeometry(0.7, 0.05, 0.16);
        this.ownedGeometries.push(tickGeometry);
        const a = new Mesh(tickGeometry, this.materials.overlay(0xffffff, 0.95));
        a.position.set(0.06, 0.09, 0);
        a.rotation.y = 0;
        a.rotation.z = 0;
        a.rotation.x = 0;
        a.rotation.set(0, 0.9, 0);
        const b = new Mesh(tickGeometry, this.materials.overlay(0xffffff, 0.95));
        b.scale.x = 0.55;
        b.position.set(-0.28, 0.09, 0.2);
        b.rotation.set(0, -0.8, 0);
        markerGroup.add(a, b);
      } else {
        const barGeometry = new BoxGeometry(0.9, 0.05, 0.16);
        this.ownedGeometries.push(barGeometry);
        const a = new Mesh(barGeometry, this.materials.overlay(0xffffff, 0.95));
        a.rotation.set(0, Math.PI / 4, 0);
        a.position.y = 0.09;
        const b = new Mesh(barGeometry, this.materials.overlay(0xffffff, 0.95));
        b.rotation.set(0, -Math.PI / 4, 0);
        b.position.y = 0.09;
        markerGroup.add(a, b);
      }
      ghost.add(markerGroup);
      this.overlays.add(ghost);
      this.ghost = ghost;
      this.ghostKey = key;
    }

    if (this.ghost) {
      const centre = footprintWorldCentre({ x: state.tileX, z: state.tileZ, w, h }, MAP_TILES);
      this.ghost.position.set(centre.x, 0, centre.z);
      this.ghost.rotation.y = (state.rotation * Math.PI) / 2;
    }
  }

  /** Highlights the tiles a rampart drag would fill. */
  setWallRunPreview(valid: { x: number; z: number }[], invalid: { x: number; z: number }[]): void {
    const existing = this.overlays.getObjectByName('wallrun');
    if (existing) {
      this.overlays.remove(existing);
      (existing as Group).clear();
    }
    if (valid.length === 0 && invalid.length === 0) return;
    const group = new Group();
    group.name = 'wallrun';
    const geometry = new PlaneGeometry(0.94, 0.94);
    this.ownedGeometries.push(geometry);
    for (const [tiles, colour] of [
      [valid, 0x5ce07a],
      [invalid, 0xe0503c],
    ] as [{ x: number; z: number }[], number][]) {
      for (const tile of tiles) {
        const mesh = new Mesh(geometry, this.materials.overlay(colour, 0.5));
        const world = tileSpaceToWorld(tile.x + 0.5, tile.z + 0.5, MAP_TILES);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(world.x, 0.05, world.z);
        group.add(mesh);
      }
    }
    this.overlays.add(group);
  }

  clear(): void {
    for (const view of Array.from(this.views.values())) this.destroyView(view);
    this.views.clear();
    this.setPlacementPreview(null);
    this.setWallRunPreview([], []);
  }

  dispose(): void {
    this.clear();
    this.wallBatches.dispose();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    this.ownedGeometries.length = 0;
    this.group.clear();
  }
}

function buildableAreaFor(world: WorldState): { size: number; centreX: number; centreZ: number } {
  const buildableTiles = getCitadelLevel(world.citadelLevel).buildableTiles;
  const offset = Math.floor((MAP_TILES - buildableTiles) / 2);
  const centre = tileSpaceToWorld(offset + buildableTiles / 2, offset + buildableTiles / 2, MAP_TILES);
  return { size: buildableTiles, centreX: centre.x, centreZ: centre.z };
}

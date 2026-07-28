import {
  BoxGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  type BufferGeometry,
  type Camera,
} from 'three';
import { getBuilding } from '../content/buildings';
import { PROJECTILES } from '../content/projectiles';
import type { BattleSimulation } from '../simulation/BattleSimulation';
import type { BattleBuilding, BattleProjectile, BattleTroop } from '../simulation/entities/BattleEntities';
import { MAP_TILES, tileSpaceToWorld } from '../utils/grid';
import { BuildingModelFactory } from './BuildingModelFactory';
import { BatchRegistry } from './InstancedBatch';
import { MaterialFactory, PALETTE } from './MaterialFactory';
import type { ParticleManager } from './ParticleManager';
import { TroopModelFactory } from './TroopModelFactory';
import { STRUCTURE_HEIGHT_SCALE } from './VillageRenderer';

interface StructureView {
  group: Group;
  turret: Group | null;
  turretPivotY: number;
  height: number;
  damageStage: number;
  damageGroup: Group | null;
  wallSlot: number;
  wallKey: string;
  destroyed: boolean;
  collapseTimer: number;
}

interface TroopView {
  group: Group;
  body: Mesh | null;
  bodyGlow: Mesh | null;
  arm: Group | null;
  height: number;
  scale: number;
  lastAttackCount: number;
  swing: number;
  dead: boolean;
}

interface BarView {
  group: Group;
  fill: Mesh;
}

/**
 * Renders a live raid: enemy structures with staged damage and collapse, ten distinct animated
 * troop types, projectiles, health bars and the deployment ring.
 */
export class BattleRenderer {
  readonly group = new Group();
  private readonly structureRoot = new Group();
  private readonly troopRoot = new Group();
  private readonly projectileRoot = new Group();
  private readonly overlayRoot = new Group();
  private readonly barRoot = new Group();
  private readonly wallBatches: BatchRegistry;

  private readonly structures = new Map<number, StructureView>();
  private readonly troops = new Map<number, TroopView>();
  private readonly projectiles = new Map<number, Mesh>();
  private readonly bars = new Map<number, BarView>();
  private readonly barPool: BarView[] = [];
  private readonly projectilePool = new Map<string, Mesh[]>();
  private readonly owned: BufferGeometry[] = [];

  private barGeometry: PlaneGeometry | null = null;
  private showHealthBars = true;
  private elapsed = 0;

  constructor(
    private readonly materials: MaterialFactory,
    private readonly buildingModels: BuildingModelFactory,
    private readonly troopModels: TroopModelFactory,
    private readonly particles: ParticleManager,
  ) {
    this.group.name = 'battle';
    this.group.add(this.structureRoot, this.troopRoot, this.projectileRoot, this.overlayRoot, this.barRoot);
    this.wallBatches = new BatchRegistry(this.structureRoot);
  }

  setShowHealthBars(show: boolean): void {
    this.showHealthBars = show;
    this.barRoot.visible = show;
  }

  /* --------------------------------------------------------------------------------------- *
   * Scene construction
   * --------------------------------------------------------------------------------------- */

  build(sim: BattleSimulation, decorations: { typeId: string; tileX: number; tileZ: number }[]): void {
    this.clear();

    for (const building of sim.buildings) this.createStructure(building);

    // Cosmetic decorations from the base layout.
    for (const deco of decorations) {
      const model = this.buildingModels.get(deco.typeId, 1);
      const world = tileSpaceToWorld(deco.tileX + 0.5, deco.tileZ + 0.5, MAP_TILES);
      const group = new Group();
      group.position.set(world.x, 0, world.z);
      if (model.solid) {
        const mesh = new Mesh(model.solid, this.materials.solid());
        mesh.castShadow = true;
        group.add(mesh);
      }
      if (model.glow) group.add(new Mesh(model.glow, this.materials.glow()));
      this.structureRoot.add(group);
    }

    this.buildDeploymentRing(sim);
    this.wallBatches.commit();
  }

  private createStructure(building: BattleBuilding): void {
    const def = getBuilding(building.typeId);
    const model = this.buildingModels.get(building.typeId, building.level);
    const world = tileSpaceToWorld(building.cx, building.cz, MAP_TILES);

    const view: StructureView = {
      group: new Group(),
      turret: null,
      turretPivotY: model.turretPivotY,
      height: model.height,
      damageStage: 0,
      damageGroup: null,
      wallSlot: -1,
      wallKey: '',
      destroyed: false,
      collapseTimer: 0,
    };

    if (def.role === 'wall' && model.solid) {
      const key = `wall:${building.level}`;
      const batch = this.wallBatches.get(key, model.solid, this.materials.solid(), 200);
      const slot = batch.acquire();
      batch.set(slot, world.x, 0, world.z, 0, 1);
      view.wallSlot = slot;
      view.wallKey = key;
      if (model.glow) {
        this.wallBatches
          .get(`${key}:glow`, model.glow, this.materials.glow(), 200, false)
          .set(slot, world.x, 0, world.z, 0, 1);
      }
      this.structures.set(building.entityId, view);
      return;
    }

    view.group.position.set(world.x, 0, world.z);
    view.group.scale.y = STRUCTURE_HEIGHT_SCALE;
    // Traps are invisible to the attacker until they trigger.
    view.group.visible = !building.hidden;

    if (model.solid) {
      const mesh = new Mesh(model.solid, this.materials.solid());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      view.group.add(mesh);
    }
    if (model.glow) view.group.add(new Mesh(model.glow, this.materials.glow()));
    if (model.turretSolid || model.turretGlow) {
      const turret = new Group();
      turret.position.y = model.turretPivotY;
      if (model.turretSolid) {
        const mesh = new Mesh(model.turretSolid, this.materials.solid());
        mesh.castShadow = true;
        turret.add(mesh);
      }
      if (model.turretGlow) turret.add(new Mesh(model.turretGlow, this.materials.glow()));
      view.group.add(turret);
      view.turret = turret;
    }

    this.structureRoot.add(view.group);
    this.structures.set(building.entityId, view);
  }

  private buildDeploymentRing(sim: BattleSimulation): void {
    const { outer, inner } = sim.zone;
    const geometry = new PlaneGeometry(1, 1);
    this.owned.push(geometry);
    const material = this.materials.overlay(0x6fe0a0, 0.24);
    const edgeMaterial = this.materials.overlay(0x9dffc8, 0.85);

    // Four quads forming the ring between `outer` and `inner`.
    const strips: [number, number, number, number][] = [
      [outer.x, outer.z, outer.w, inner.z - outer.z],
      [outer.x, inner.z + inner.h, outer.w, outer.z + outer.h - (inner.z + inner.h)],
      [outer.x, inner.z, inner.x - outer.x, inner.h],
      [inner.x + inner.w, inner.z, outer.x + outer.w - (inner.x + inner.w), inner.h],
    ];
    const group = new Group();
    group.name = 'deployZone';
    for (const [x, z, w, h] of strips) {
      if (w <= 0 || h <= 0) continue;
      const mesh = new Mesh(geometry, material);
      mesh.scale.set(w, h, 1);
      mesh.rotation.x = -Math.PI / 2;
      const centre = tileSpaceToWorld(x + w / 2, z + h / 2, MAP_TILES);
      mesh.position.set(centre.x, 0.04, centre.z);
      group.add(mesh);
    }
    // A brighter inner boundary line so the edge is unmistakable.
    const border = new Mesh(geometry, edgeMaterial);
    border.scale.set(inner.w + 0.5, 0.5, 1);
    border.rotation.x = -Math.PI / 2;
    let centre = tileSpaceToWorld(inner.x + inner.w / 2, inner.z, MAP_TILES);
    border.position.set(centre.x, 0.06, centre.z);
    group.add(border);
    const border2 = border.clone();
    centre = tileSpaceToWorld(inner.x + inner.w / 2, inner.z + inner.h, MAP_TILES);
    border2.position.set(centre.x, 0.06, centre.z);
    group.add(border2);
    const border3 = new Mesh(geometry, edgeMaterial);
    border3.scale.set(0.5, inner.h + 0.5, 1);
    border3.rotation.x = -Math.PI / 2;
    centre = tileSpaceToWorld(inner.x, inner.z + inner.h / 2, MAP_TILES);
    border3.position.set(centre.x, 0.06, centre.z);
    group.add(border3);
    const border4 = border3.clone();
    centre = tileSpaceToWorld(inner.x + inner.w, inner.z + inner.h / 2, MAP_TILES);
    border4.position.set(centre.x, 0.06, centre.z);
    group.add(border4);

    this.overlayRoot.add(group);
  }

  setDeployZoneVisible(visible: boolean): void {
    const zone = this.overlayRoot.getObjectByName('deployZone');
    if (zone) zone.visible = visible;
  }

  /* --------------------------------------------------------------------------------------- *
   * Per-frame sync
   * --------------------------------------------------------------------------------------- */

  update(dt: number, sim: BattleSimulation, camera: Camera): void {
    this.elapsed += dt;
    this.syncStructures(dt, sim);
    this.syncTroops(dt, sim);
    this.syncProjectiles(sim);
    this.syncSpellZones(sim);
    if (this.showHealthBars) this.syncBars(sim, camera);
    this.wallBatches.commit();
  }

  private syncStructures(dt: number, sim: BattleSimulation): void {
    for (const building of sim.buildings) {
      const view = this.structures.get(building.entityId);
      if (!view) continue;

      if (building.destroyed && !view.destroyed) {
        view.destroyed = true;
        view.collapseTimer = 0.45;
        if (view.wallSlot >= 0) {
          const model = this.buildingModels.get('wall', building.level);
          if (model.solid) {
            this.wallBatches.get(view.wallKey, model.solid, this.materials.solid(), 200).hide(view.wallSlot);
          }
          if (model.glow) {
            this.wallBatches
              .get(`${view.wallKey}:glow`, model.glow, this.materials.glow(), 200, false)
              .hide(view.wallSlot);
          }
        }
        continue;
      }

      if (view.destroyed) {
        // Collapse: sink and flatten, then leave a rubble mound behind.
        if (view.collapseTimer > 0 && view.wallSlot < 0) {
          view.collapseTimer -= dt;
          const t = Math.max(0, view.collapseTimer / 0.45);
          view.group.scale.set(1, Math.max(0.08, t) * STRUCTURE_HEIGHT_SCALE, 1);
          view.group.position.y = -0.15 * (1 - t);
          view.group.rotation.z = (1 - t) * 0.12;
          if (view.collapseTimer <= 0) {
            view.group.visible = false;
            this.addRubble(building);
          }
        }
        continue;
      }

      if (building.hidden) {
        view.group.visible = false;
        continue;
      }
      view.group.visible = true;

      if (view.turret) view.turret.rotation.y = building.aim;

      // Guardian Bastion shield stance reads as a raised, slightly larger shell.
      if (building.typeId === 'guardianBastion' && view.turret) {
        const target = building.shielded ? 1.08 : 1;
        view.turret.scale.setScalar(view.turret.scale.x + (target - view.turret.scale.x) * Math.min(1, dt * 6));
      }

      const fraction = building.health / building.maxHealth;
      const stage = fraction > 0.66 ? 0 : fraction > 0.33 ? 1 : 2;
      if (stage !== view.damageStage && view.wallSlot < 0) {
        view.damageStage = stage;
        this.applyDamageStage(view, building, stage);
      }
    }
  }

  private applyDamageStage(view: StructureView, building: BattleBuilding, stage: number): void {
    if (view.damageGroup) {
      view.group.remove(view.damageGroup);
      view.damageGroup.clear();
      view.damageGroup = null;
    }
    if (stage === 0) {
      view.group.rotation.z = 0;
      return;
    }
    const group = new Group();
    const geometry = new SphereGeometry(0.22, 5, 4);
    this.owned.push(geometry);
    const count = stage === 1 ? 3 : 6;
    for (let i = 0; i < count; i++) {
      const mesh = new Mesh(geometry, this.materials.flat(i % 2 === 0 ? PALETTE.rockDark : PALETTE.rock));
      const angle = (i / count) * Math.PI * 2;
      const radius = Math.max(building.rect.w, building.rect.h) * 0.4;
      mesh.position.set(Math.cos(angle) * radius, 0.12, Math.sin(angle) * radius);
      mesh.scale.setScalar(0.6 + (i % 3) * 0.2);
      group.add(mesh);
    }
    if (stage === 2) {
      // Scorch mark and a lean.
      const scorch = new PlaneGeometry(building.rect.w * 0.8, building.rect.h * 0.8);
      this.owned.push(scorch);
      const mark = new Mesh(scorch, this.materials.overlay(0x241a12, 0.5));
      mark.rotation.x = -Math.PI / 2;
      mark.position.y = 0.03;
      group.add(mark);
      view.group.rotation.z = 0.05;
    }
    view.group.add(group);
    view.damageGroup = group;
  }

  private addRubble(building: BattleBuilding): void {
    const world = tileSpaceToWorld(building.cx, building.cz, MAP_TILES);
    const group = new Group();
    group.position.set(world.x, 0, world.z);
    const geometry = new BoxGeometry(0.4, 0.22, 0.4);
    this.owned.push(geometry);
    const pieces = Math.min(8, Math.max(3, Math.round(building.rect.w * building.rect.h * 0.6)));
    for (let i = 0; i < pieces; i++) {
      const mesh = new Mesh(geometry, this.materials.flat(i % 2 === 0 ? PALETTE.rockDark : PALETTE.stoneDark));
      const angle = (i / pieces) * Math.PI * 2;
      const radius = Math.max(0.3, Math.max(building.rect.w, building.rect.h) * 0.3);
      mesh.position.set(Math.cos(angle) * radius, 0.09, Math.sin(angle) * radius);
      mesh.rotation.set(Math.random() * 0.5, Math.random() * 3, Math.random() * 0.5);
      mesh.scale.setScalar(0.7 + Math.random() * 0.6);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    const scorchGeometry = new PlaneGeometry(building.rect.w * 0.95, building.rect.h * 0.95);
    this.owned.push(scorchGeometry);
    const scorch = new Mesh(scorchGeometry, this.materials.overlay(0x2a1f16, 0.55));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.025;
    group.add(scorch);
    this.structureRoot.add(group);
  }

  private syncTroops(dt: number, sim: BattleSimulation): void {
    const seen = new Set<number>();
    for (const troop of sim.troops) {
      seen.add(troop.entityId);
      let view = this.troops.get(troop.entityId);
      if (!view) {
        view = this.createTroopView(troop);
        this.troops.set(troop.entityId, view);
      }
      this.animateTroop(dt, troop, view);
    }
    for (const [id, view] of this.troops) {
      if (seen.has(id)) continue;
      this.troopRoot.remove(view.group);
      view.group.clear();
      this.troops.delete(id);
      this.releaseBar(id);
    }
  }

  private createTroopView(troop: BattleTroop): TroopView {
    const model = this.troopModels.get(troop.troopId);
    const group = new Group();
    group.scale.setScalar(model.scale);
    let body: Mesh | null = null;
    let bodyGlow: Mesh | null = null;
    let arm: Group | null = null;
    if (model.body) {
      body = new Mesh(model.body, this.materials.solid());
      body.castShadow = true;
      group.add(body);
    }
    if (model.bodyGlow) {
      bodyGlow = new Mesh(model.bodyGlow, this.materials.glow());
      group.add(bodyGlow);
    }
    if (model.arm || model.armGlow) {
      arm = new Group();
      arm.position.set(model.armPivot[0], model.armPivot[1], model.armPivot[2]);
      if (model.arm) {
        const mesh = new Mesh(model.arm, this.materials.solid());
        mesh.castShadow = true;
        arm.add(mesh);
      }
      if (model.armGlow) arm.add(new Mesh(model.armGlow, this.materials.glow()));
      group.add(arm);
    }
    this.troopRoot.add(group);
    return {
      group,
      body,
      bodyGlow,
      arm,
      height: model.height,
      scale: model.scale,
      lastAttackCount: troop.attackCount,
      swing: 0,
      dead: false,
    };
  }

  private animateTroop(dt: number, troop: BattleTroop, view: TroopView): void {
    const world = tileSpaceToWorld(troop.x, troop.z, MAP_TILES);

    if (!troop.alive) {
      if (!view.dead) {
        view.dead = true;
        const preset =
          troop.special === 'shockwave' ? 'arcane' : troop.movement === 'air' ? 'spark' : 'dust';
        this.particles.burst(preset, world.x, troop.y + 0.4, world.z, 1);
      }
      const t = Math.max(0, troop.deathTimer / 0.9);
      view.group.position.set(world.x, troop.y * t, world.z);
      view.group.rotation.set((1 - t) * 1.35, troop.facing, 0);
      view.group.scale.setScalar(view.scale * Math.max(0.05, t));
      return;
    }

    view.group.position.set(world.x, troop.y, world.z);
    view.group.rotation.y = troop.facing;

    // Detect a new attack and start the swing.
    if (troop.attackCount !== view.lastAttackCount) {
      view.lastAttackCount = troop.attackCount;
      view.swing = 1;
    }
    if (view.swing > 0) view.swing = Math.max(0, view.swing - dt * 4.2);

    const walking = troop.state === 'moving';
    const bobSpeed = troop.movement === 'air' ? 3.2 : 9;
    const bob = walking ? Math.sin(troop.animPhase * bobSpeed) * (troop.movement === 'air' ? 0.07 : 0.035) : 0;
    view.group.position.y = troop.y + bob;
    if (troop.movement === 'air') {
      // Banking turn: lean into the direction of travel.
      view.group.rotation.z = Math.sin(troop.animPhase * 1.6) * 0.12;
    } else {
      view.group.rotation.z = walking ? Math.sin(troop.animPhase * bobSpeed) * 0.05 : 0;
    }

    if (view.arm) {
      // Attack anticipation then a fast strike, otherwise a walk swing.
      const strike = view.swing > 0 ? Math.sin((1 - view.swing) * Math.PI) : 0;
      const walk = walking ? Math.sin(troop.animPhase * bobSpeed) * 0.35 : 0;
      view.arm.rotation.x = -strike * 1.5 + walk;
      view.arm.rotation.z = strike * 0.25;
    }
    if (view.bodyGlow) {
      view.bodyGlow.rotation.y += dt * 1.4;
    }
  }

  private syncProjectiles(sim: BattleSimulation): void {
    const seen = new Set<number>();
    for (const projectile of sim.projectiles) {
      seen.add(projectile.entityId);
      let mesh = this.projectiles.get(projectile.entityId);
      if (!mesh) {
        mesh = this.acquireProjectileMesh(projectile);
        this.projectiles.set(projectile.entityId, mesh);
      }
      const world = tileSpaceToWorld(projectile.x, projectile.z, MAP_TILES);
      mesh.position.set(world.x, Math.max(0.1, projectile.y), world.z);
      mesh.rotation.y += 0.35;
    }
    for (const [id, mesh] of this.projectiles) {
      if (seen.has(id)) continue;
      this.projectileRoot.remove(mesh);
      const pool = this.projectilePool.get(mesh.userData.defId as string);
      if (pool) pool.push(mesh);
      this.projectiles.delete(id);
    }
  }

  private acquireProjectileMesh(projectile: BattleProjectile): Mesh {
    const pool = this.projectilePool.get(projectile.defId);
    const reused = pool?.pop();
    if (reused) {
      this.projectileRoot.add(reused);
      return reused;
    }
    const def = PROJECTILES[projectile.defId];
    const geometry = new SphereGeometry(def.radius, 6, 4);
    this.owned.push(geometry);
    const mesh = new Mesh(geometry, this.materials.additive(def.emissive || def.colour, 1));
    mesh.userData.defId = projectile.defId;
    mesh.frustumCulled = false;
    if (!this.projectilePool.has(projectile.defId)) this.projectilePool.set(projectile.defId, []);
    this.projectileRoot.add(mesh);
    return mesh;
  }

  private syncSpellZones(sim: BattleSimulation): void {
    const existing = this.overlayRoot.getObjectByName('spellZones') as Group | undefined;
    const group = existing ?? new Group();
    if (!existing) {
      group.name = 'spellZones';
      this.overlayRoot.add(group);
    }
    group.clear();
    for (const zone of sim.spellZones) {
      const geometry = new RingGeometry(zone.radius * 0.85, zone.radius, 32);
      this.owned.push(geometry);
      const mesh = new Mesh(
        geometry,
        this.materials.overlay(zone.effect === 'rally' ? PALETTE.magicViolet : 0x7ff0d0, 0.6),
      );
      mesh.rotation.x = -Math.PI / 2;
      const world = tileSpaceToWorld(zone.x, zone.z, MAP_TILES);
      mesh.position.set(world.x, 0.07, world.z);
      group.add(mesh);
    }
  }

  /* --------------------------------------------------------------------------------------- *
   * Health bars
   * --------------------------------------------------------------------------------------- */

  private ensureBarGeometry(): PlaneGeometry {
    if (!this.barGeometry) {
      this.barGeometry = new PlaneGeometry(1, 0.14);
      this.owned.push(this.barGeometry);
    }
    return this.barGeometry;
  }

  private acquireBar(): BarView {
    const reused = this.barPool.pop();
    if (reused) {
      this.barRoot.add(reused.group);
      return reused;
    }
    const geometry = this.ensureBarGeometry();
    const group = new Group();
    const background = new Mesh(geometry, this.materials.overlay(0x101820, 0.75));
    background.scale.x = 1.06;
    const fill = new Mesh(geometry, this.materials.overlay(0x6ce07a, 0.95));
    fill.position.z = 0.01;
    group.add(background, fill);
    this.barRoot.add(group);
    return { group, fill };
  }

  private releaseBar(id: number): void {
    const bar = this.bars.get(id);
    if (!bar) return;
    this.barRoot.remove(bar.group);
    this.barPool.push(bar);
    this.bars.delete(id);
  }

  private syncBars(sim: BattleSimulation, camera: Camera): void {
    const active = new Set<number>();

    const place = (id: number, x: number, z: number, y: number, fraction: number, width: number): void => {
      active.add(id);
      let bar = this.bars.get(id);
      if (!bar) {
        bar = this.acquireBar();
        this.bars.set(id, bar);
      }
      const world = tileSpaceToWorld(x, z, MAP_TILES);
      bar.group.position.set(world.x, y, world.z);
      bar.group.quaternion.copy(camera.quaternion);
      bar.group.scale.set(width, width, 1);
      bar.fill.scale.x = Math.max(0.001, fraction);
      bar.fill.position.x = -(1 - fraction) * 0.5;
      const material = bar.fill.material as unknown as { color: { setHex(hex: number): void } };
      material.color.setHex(fraction > 0.5 ? 0x6ce07a : fraction > 0.25 ? 0xe0c14c : 0xe0503c);
    };

    for (const building of sim.buildings) {
      if (building.destroyed || building.hidden || building.isTrap) continue;
      const fraction = building.health / building.maxHealth;
      if (fraction >= 0.999) continue;
      const view = this.structures.get(building.entityId);
      const height = view ? view.height : 1.5;
      place(building.entityId, building.cx, building.cz, height + 0.5, fraction, Math.max(1, building.rect.w * 0.7));
    }
    for (const troop of sim.troops) {
      if (!troop.alive) continue;
      const fraction = troop.health / troop.maxHealth;
      if (fraction >= 0.999) continue;
      const view = this.troops.get(troop.entityId);
      const height = view ? view.height * view.scale : 0.9;
      place(troop.entityId, troop.x, troop.z, troop.y + height + 0.3, fraction, 0.85);
    }

    for (const id of Array.from(this.bars.keys())) {
      if (!active.has(id)) this.releaseBar(id);
    }
  }

  /* --------------------------------------------------------------------------------------- *
   * Lifecycle
   * --------------------------------------------------------------------------------------- */

  clear(): void {
    for (const view of this.structures.values()) {
      this.structureRoot.remove(view.group);
      view.group.clear();
    }
    this.structures.clear();
    for (const view of this.troops.values()) {
      this.troopRoot.remove(view.group);
      view.group.clear();
    }
    this.troops.clear();
    for (const mesh of this.projectiles.values()) this.projectileRoot.remove(mesh);
    this.projectiles.clear();
    this.projectilePool.clear();
    for (const id of Array.from(this.bars.keys())) this.releaseBar(id);
    this.structureRoot.clear();
    this.overlayRoot.clear();
    this.barRoot.clear();
    this.barPool.length = 0;
    this.wallBatches.reset();
    this.group.add(this.structureRoot, this.troopRoot, this.projectileRoot, this.overlayRoot, this.barRoot);
  }

  /** Frees every GPU resource this raid created. Called when leaving the battle scene. */
  dispose(): void {
    this.clear();
    this.wallBatches.dispose();
    for (const geometry of this.owned) geometry.dispose();
    this.owned.length = 0;
    this.barGeometry = null;
    this.group.clear();
  }
}

import type { ResourceKind } from '../../content/balanceTypes';

/**
 * The single event vocabulary shared by simulation, rendering, UI and audio. Rendering and
 * audio only ever *listen*; they never mutate simulation state in a handler.
 */
export interface GameEventMap {
  'resources:changed': { gold: number; aether: number; crests: number };
  'resources:collected': { buildingId: string; resource: ResourceKind; amount: number };
  'resources:blocked': { reason: string };

  'building:placed': { instanceId: string; typeId: string };
  'building:moved': { instanceId: string };
  'building:removed': { instanceId: string };
  'building:constructionStarted': { instanceId: string; typeId: string; endMs: number };
  'building:constructionFinished': { instanceId: string; typeId: string; level: number };
  'building:upgradeStarted': { instanceId: string; typeId: string; toLevel: number; endMs: number };
  'building:selected': { instanceId: string | null };

  'citadel:upgraded': { level: number };
  'kingdom:levelUp': { level: number };
  'xp:gained': { amount: number };

  'training:queued': { troopId: string; count: number };
  'training:completed': { troopId: string };
  'training:cancelled': { troopId: string; refund: number };
  'training:paused': { reason: string };
  'army:changed': { used: number; capacity: number };

  'research:started': { troopId: string; toLevel: number; endMs: number };
  'research:completed': { troopId: string; level: number };

  'quest:progress': { questId: string; progress: number; target: number };
  'quest:completed': { questId: string };
  'quest:claimed': { questId: string };

  'battle:started': { baseId: string };
  'battle:troopDeployed': { troopId: string; x: number; z: number };
  'battle:troopDied': { entityId: number; troopId: string; x: number; z: number };
  'battle:buildingDamaged': { entityId: number; typeId: string; healthFraction: number; x: number; z: number };
  'battle:buildingDestroyed': { entityId: number; typeId: string; x: number; z: number; role: string };
  'battle:projectileFired': { projectileId: string; fromX: number; fromZ: number; toX: number; toZ: number };
  'battle:impact': { kind: string; x: number; y: number; z: number; radius: number };
  'battle:trapTriggered': { entityId: number; typeId: string; x: number; z: number };
  'battle:destructionChanged': { percent: number; crests: number };
  'battle:lootChanged': { gold: number; aether: number };
  'battle:heal': { entityId: number; amount: number; x: number; z: number };
  'battle:ended': { reason: string };
  'battle:countdown': { secondsLeft: number };

  'state:changed': { from: string; to: string };
  'toast': { message: string; tone: 'info' | 'good' | 'bad' };
  'error': { message: string; fatal: boolean };
  'save:written': { at: number };
  'settings:changed': { key: string };
}

export type GameEventName = keyof GameEventMap;

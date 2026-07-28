import type { Difficulty, EnemyBaseDef, EnemyBasePlacement } from './balanceTypes';
import { getBuilding, getBuildingLevel } from './buildings';

/* ------------------------------------------------------------------------------------------- *
 * Hand-authored enemy village layouts.
 *
 * Layouts are written in a tiny text DSL so they stay readable and genuinely curated rather
 * than randomly generated. Coordinates are tile indices on the shared 52x52 map; the design
 * grid uses slots at 9 / 14 / 19 / 24 / 29 / 34 / 39 which fits every footprint up to 4x4 with
 * a one-tile gap, and wall lines at 13 / 18 / 23 / 28 / 33 / 38.
 *
 * Grammar (one statement per line, `#` starts a comment):
 *   <alias> <x>,<z> [L<level>] [r<rotation>]
 *   wallrun <x1>,<z1»<x2>,<z2> [L<level>]     - straight line of ramparts
 *   wallbox <x1>,<z1»<x2>,<z2> [L<level>]     - rectangle perimeter of ramparts
 *
 * When `L` is omitted the base's `defaultLevel` is used, clamped to whatever that building is
 * allowed to reach at the base's Citadel level.
 * ------------------------------------------------------------------------------------------- */

const ALIASES: Readonly<Record<string, string>> = {
  citadel: 'citadelCore',
  lodge: 'builderLodge',
  clanhall: 'clanHall',
  goldmine: 'goldMine',
  aetherwell: 'aetherWell',
  goldvault: 'goldVault',
  reservoir: 'aetherReservoir',
  hall: 'trainingHall',
  camp: 'armyCamp',
  sanctum: 'researchSanctum',
  forge: 'spellForge',
  cannon: 'cannonTurret',
  spire: 'archerSpire',
  mortar: 'blastMortar',
  ballista: 'stormBallista',
  arcane: 'arcaneTower',
  bastion: 'guardianBastion',
  wall: 'wall',
  snare: 'springSnare',
  bombtrap: 'bombTrap',
  heavymine: 'heavyMine',
  airbomb: 'airBomb',
  seeker: 'seekingAirCharge',
  tree: 'decoTree',
  shrub: 'decoShrub',
  banner: 'decoBanner',
  lantern: 'decoLantern',
  pillar: 'decoPillar',
  flowers: 'decoFlowers',
  dummy: 'decoDummy',
};

function cappedLevel(buildingId: string, requested: number, citadelLevel: number): number {
  const def = getBuilding(buildingId);
  const cap = def.maxLevelByCitadel[Math.max(1, Math.min(5, citadelLevel)) - 1] ?? 0;
  return Math.max(1, Math.min(cap || 1, requested));
}

interface ParseContext {
  readonly citadelLevel: number;
  readonly defaultLevel: number;
  readonly baseName: string;
}

function parsePoint(token: string, line: string): { x: number; z: number } {
  const [xs, zs] = token.split(',');
  const x = Number(xs);
  const z = Number(zs);
  if (!Number.isInteger(x) || !Number.isInteger(z)) {
    throw new Error(`Invalid coordinate "${token}" in layout line: ${line}`);
  }
  return { x, z };
}

export function parseLayout(source: string, ctx: ParseContext): EnemyBasePlacement[] {
  const placements: EnemyBasePlacement[] = [];
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  for (const line of lines) {
    const parts = line.split(/\s+/);
    const cmd = (parts[0] ?? '').toLowerCase();
    let level = ctx.defaultLevel;
    let rotation = 0;
    for (const token of parts.slice(2)) {
      if (/^L\d+$/i.test(token)) level = Number(token.slice(1));
      else if (/^r[0-3]$/i.test(token)) rotation = Number(token.slice(1));
      else throw new Error(`Unknown modifier "${token}" in ${ctx.baseName}: ${line}`);
    }

    if (cmd === 'wallrun' || cmd === 'wallbox') {
      const range = parts[1] ?? '';
      const [fromToken, toToken] = range.split('>');
      if (!fromToken || !toToken) throw new Error(`Invalid range "${range}" in ${ctx.baseName}: ${line}`);
      const a = parsePoint(fromToken, line);
      const b = parsePoint(toToken, line);
      const wallLevel = cappedLevel('wall', level, ctx.citadelLevel);
      const push = (x: number, z: number): void => {
        placements.push({ buildingId: 'wall', tileX: x, tileZ: z, level: wallLevel, rotation: 0 });
      };
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minZ = Math.min(a.z, b.z);
      const maxZ = Math.max(a.z, b.z);
      if (cmd === 'wallrun') {
        if (minX !== maxX && minZ !== maxZ) {
          throw new Error(`wallrun must be axis-aligned in ${ctx.baseName}: ${line}`);
        }
        for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) push(x, z);
      } else {
        for (let x = minX; x <= maxX; x++) {
          push(x, minZ);
          if (maxZ !== minZ) push(x, maxZ);
        }
        for (let z = minZ + 1; z <= maxZ - 1; z++) {
          push(minX, z);
          if (maxX !== minX) push(maxX, z);
        }
      }
      continue;
    }

    const buildingId = ALIASES[cmd];
    if (!buildingId) throw new Error(`Unknown layout alias "${cmd}" in ${ctx.baseName}: ${line}`);
    const point = parsePoint(parts[1] ?? '', line);
    placements.push({
      buildingId,
      tileX: point.x,
      tileZ: point.z,
      level: cappedLevel(buildingId, level, ctx.citadelLevel),
      rotation,
    });
  }
  return placements;
}

/* ------------------------------------------------------------------------------------------- *
 * Layout sources
 * ------------------------------------------------------------------------------------------- */

const MOSSGATE = `
# A ring of timber around a sleepy watch-post.
citadel 24,24
wallbox 23,23>28,28
goldmine 18,18
aetherwell 31,18
goldvault 18,31
hall 31,31
cannon 24,18
cannon 24,31
lodge 18,24
tree 15,22
tree 36,27
shrub 16,30
flowers 34,20
`;

const COPPER_HOLLOW = `
# Split yard - resources on the flanks, two cannons watching the gates.
citadel 24,24
wallrun 22,22>29,22
wallrun 22,29>29,29
wallrun 22,23>22,28
wallrun 29,23>29,28
goldmine 17,23
goldmine 31,23
aetherwell 24,17
aetherwell 24,31
goldvault 31,31
cannon 18,18
cannon 18,30
hall 30,17
lodge 15,27
tree 14,20
pillar 36,24
shrub 33,34
`;

const BRIARWATCH = `
# Thorny outer ring, defences tucked into the corners.
citadel 24,24
wallbox 20,19>31,30
cannon 21,20 L2
cannon 28,27 L2
goldmine 15,24 L2
goldmine 34,24 L2
aetherwell 24,14 L2
aetherwell 24,34 L2
goldvault 15,32
reservoir 34,32
hall 15,15
camp 33,14
lodge 20,34
tree 12,29
tree 39,19
pillar 24,10
banner 18,36
`;

const LANTERN_VALE = `
# Lantern-lit terraces. Gentle introduction to Archer Spires.
citadel 24,24
wallbox 23,23>28,28
goldmine 19,19
goldmine 29,19
aetherwell 19,29
aetherwell 29,29
goldvault 24,19
reservoir 24,29
cannon 19,24
cannon 29,24
spire 24,14
hall 14,24
camp 34,24
lodge 14,14
sanctum 34,14
snare 22,22 L2
snare 29,22 L2
lantern 12,20
lantern 38,30
tree 13,34
flowers 33,36
`;

const SPLITSTONE_YARD = `
# Two stone lanes funnel attackers into crossfire.
citadel 24,24
wallbox 23,23>28,28
wallrun 18,18>18,33
wallrun 33,18>33,33
cannon 19,19 L4
cannon 29,29 L4
cannon 29,19 L3
spire 19,29 L3
goldmine 13,24
goldmine 39,24
aetherwell 24,13
aetherwell 24,39
goldvault 13,34
reservoir 39,34
hall 13,13
camp 34,34
sanctum 29,34
lodge 21,36
snare 22,22 L2
snare 27,22 L2
pillar 10,28
tree 43,24
banner 24,9
`;

const EMBER_FORD = `
# Fortified ford with a double wall shell.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
cannon 19,24 L4
cannon 29,24 L4
cannon 24,19 L4
spire 24,29 L3
spire 19,19 L3
spire 29,29 L3
goldmine 13,19
goldmine 13,29
aetherwell 39,19
aetherwell 39,29
goldvault 24,39
reservoir 24,13
hall 13,13
camp 34,39
sanctum 39,13
lodge 13,39
snare 22,22 L2
snare 32,32 L2
snare 22,32 L2
flowers 9,24
tree 45,24
`;

const HIGHWIND_PERCH = `
# Cliff perch with its first Blast Mortar.
citadel 24,24
wallbox 23,23>28,28
wallrun 18,18>33,18
wallrun 18,33>33,33
mortar 24,19 L2
cannon 19,24 L5
cannon 29,24 L5
spire 24,29 L4
goldmine 13,19
goldmine 13,29
aetherwell 39,19
aetherwell 39,29
goldvault 19,39
reservoir 29,39
hall 13,13
camp 34,34
sanctum 39,13
forge 19,13 L1
lodge 13,39
snare 22,22 L3
bombtrap 27,22 L2
bombtrap 22,27 L2
lantern 10,24
tree 44,30
`;

const RUNE_QUARRY = `
# Quarried terraces studded with rune-cut ramparts.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
mortar 19,19 L3
cannon 24,19 L6
cannon 19,24 L6
cannon 29,29 L5
spire 29,19 L5
spire 19,29 L5
spire 24,29 L4
goldmine 13,13
goldmine 13,24
aetherwell 39,13
aetherwell 39,24
goldvault 13,39
reservoir 39,39
hall 24,39
camp 29,39
sanctum 13,34
forge 39,34 L2
lodge 19,39
snare 22,22 L3
snare 27,22 L3
bombtrap 22,32 L2
bombtrap 32,22 L2
pillar 9,19
pillar 44,29
`;

const ASHEN_ORCHARD = `
# Burnt orchard, thick shell, mortar covering the core.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
mortar 24,19 L3
mortar 24,29 L3
cannon 19,19 L6
cannon 29,19 L6
cannon 19,29 L6
cannon 29,29 L6
spire 19,24 L5
spire 29,24 L5
goldmine 13,13
goldmine 13,24
goldmine 13,34
aetherwell 39,13
aetherwell 39,24
aetherwell 39,34
goldvault 24,13
reservoir 24,39
hall 34,39
camp 14,39
sanctum 34,13
forge 19,39 L2
lodge 44,19
snare 22,22 L3
snare 32,32 L3
bombtrap 22,32 L2
bombtrap 32,22 L2
tree 9,29
tree 46,24
`;

const STORMHOOK_BASTION = `
# First base with dedicated anti-air.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
ballista 24,19 L2
arcane 24,29 L2
mortar 19,19 L4
cannon 19,24 L7
cannon 29,24 L7
spire 29,19 L6
spire 19,29 L6
goldmine 13,13
goldmine 13,24
goldmine 13,34
aetherwell 39,13
aetherwell 39,24
aetherwell 39,34
goldvault 24,13
reservoir 24,39
hall 34,39
camp 14,39
sanctum 34,13
forge 29,34 L3
lodge 19,39
snare 22,22 L4
bombtrap 32,32 L3
airbomb 27,22 L2
heavymine 22,27 L2
lantern 9,24
banner 45,24
`;

const GLASSWATER_KEEP = `
# Mirror-smooth channels, layered anti-air, packed core.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
wallrun 13,18>13,33
ballista 19,19 L3
ballista 29,29 L3
arcane 29,19 L3
arcane 19,29 L3
mortar 24,19 L5
mortar 24,29 L5
cannon 19,24 L8
cannon 29,24 L8
spire 19,14 L7
spire 29,14 L7
goldmine 39,13
goldmine 39,24
goldmine 39,34
aetherwell 9,13
aetherwell 9,24
aetherwell 9,34
goldvault 24,13
reservoir 24,39
hall 34,39
camp 14,39
sanctum 34,9
forge 19,39 L4
lodge 44,19
snare 22,22 L4
snare 32,32 L4
bombtrap 32,22 L3
airbomb 22,32 L2
heavymine 27,22 L2
pillar 46,29
tree 4,29
`;

const IRONROOT_HOLD = `
# Iron-braced hold. Everything a Citadel 4 kingdom can field.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
wallrun 18,13>33,13
wallrun 18,38>33,38
wallrun 13,18>13,33
wallrun 38,18>38,33
ballista 19,19 L3
ballista 29,29 L3
arcane 29,19 L3
arcane 19,29 L3
mortar 24,19 L5
mortar 24,29 L5
cannon 19,24 L8
cannon 29,24 L8
cannon 24,34 L8
cannon 24,14 L8
spire 14,19 L7
spire 34,19 L7
spire 14,29 L7
spire 34,29 L7
goldmine 8,14
goldmine 8,24
goldmine 8,34
aetherwell 43,14
aetherwell 43,24
aetherwell 43,34
goldvault 14,43
reservoir 34,43
hall 8,43
camp 39,39
sanctum 39,8
forge 14,8 L4
lodge 24,44
snare 22,22 L4
snare 32,32 L4
bombtrap 32,22 L3
bombtrap 22,32 L3
airbomb 27,22 L2
heavymine 22,27 L2
banner 4,24
banner 48,24
`;

const MOONCOIL_ENCLAVE = `
# Moon-lit enclave guarding a Guardian Bastion.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
bastion 24,19 L1
ballista 19,19 L4
ballista 29,29 L4
arcane 29,19 L4
arcane 19,29 L4
mortar 24,29 L6
cannon 19,24 L9
cannon 29,24 L9
spire 14,24 L8
spire 34,24 L8
goldmine 8,14
goldmine 8,24
goldmine 8,34
aetherwell 43,14
aetherwell 43,24
aetherwell 43,34
goldvault 14,43
reservoir 34,43
hall 14,8
camp 39,39
sanctum 39,8
forge 8,43 L5
clanhall 34,14 L1
lodge 24,44
snare 22,22 L5
snare 32,32 L5
bombtrap 32,22 L4
airbomb 22,32 L3
heavymine 27,22 L3
seeker 22,27 L1
lantern 4,24
tree 48,29
`;

const SKYBREAKER_FORT = `
# Three shells, heavy anti-air, a bastion on the approach.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
wallrun 18,13>33,13
wallrun 18,38>33,38
wallrun 13,18>13,33
wallrun 38,18>38,33
bastion 24,19 L2
ballista 19,19 L5
ballista 29,29 L5
ballista 24,34 L5
arcane 29,19 L5
arcane 19,29 L5
mortar 14,24 L7
mortar 34,24 L7
cannon 19,24 L10
cannon 29,24 L10
cannon 24,14 L10
cannon 14,19 L10
cannon 14,29 L10
spire 34,19 L9
spire 34,29 L9
spire 24,39 L9
goldmine 8,14
goldmine 8,24
goldmine 8,34
aetherwell 43,14
aetherwell 43,24
aetherwell 43,34
goldvault 14,43
reservoir 34,43
hall 8,43
camp 39,43
sanctum 39,8
forge 14,8 L6
clanhall 43,43 L2
lodge 24,44
snare 22,22 L5
snare 32,32 L5
bombtrap 32,22 L4
bombtrap 22,32 L4
airbomb 27,22 L3
airbomb 22,27 L3
heavymine 32,27 L3
seeker 27,32 L2
banner 4,19
banner 48,19
`;

const HOLLOW_CROWN = `
# The Hollow Crown. Everything, everywhere, all at once.
citadel 24,24
wallbox 23,23>28,28
wallbox 18,18>33,33
wallrun 18,13>33,13
wallrun 18,38>33,38
wallrun 13,18>13,33
wallrun 38,18>38,33
bastion 24,19 L3
ballista 19,19 L5
ballista 29,29 L5
ballista 19,29 L5
ballista 29,19 L5
arcane 24,29 L5
arcane 24,14 L5
mortar 14,24 L7
mortar 34,24 L7
cannon 19,24 L10
cannon 29,24 L10
cannon 14,19 L10
cannon 14,29 L10
cannon 34,19 L10
cannon 34,29 L10
spire 24,34 L9
spire 8,24 L9
spire 43,24 L9
spire 24,8 L9
spire 24,39 L9
goldmine 8,14
goldmine 8,34
goldmine 43,8
aetherwell 43,14
aetherwell 43,34
aetherwell 8,44
goldvault 14,43
reservoir 34,43
hall 39,39
camp 14,8
sanctum 39,8
forge 8,8 L6
clanhall 43,43 L2
lodge 24,44
snare 22,22 L5
snare 32,32 L5
snare 22,32 L5
bombtrap 32,22 L4
bombtrap 27,17 L4
airbomb 27,22 L3
airbomb 22,27 L3
heavymine 32,27 L3
seeker 27,32 L2
pillar 4,24
pillar 48,24
banner 24,4
`;

/* ------------------------------------------------------------------------------------------- *
 * Base registry
 * ------------------------------------------------------------------------------------------- */

interface BaseSpec {
  readonly id: string;
  readonly name: string;
  readonly flavour: string;
  readonly citadelLevel: number;
  readonly difficulty: Difficulty;
  readonly requiredCitadel: number;
  readonly suggestedArmy: number;
  readonly defaultLevel: number;
  readonly crestTokens: number;
  readonly layout: string;
  readonly previewZoom: number;
  readonly previewYaw: number;
}

const SPECS: readonly BaseSpec[] = [
  {
    id: 'mossgateCamp',
    name: 'Mossgate Camp',
    flavour: 'A drowsy border camp. The gate has not been shut in years.',
    citadelLevel: 1,
    difficulty: 'Easy',
    requiredCitadel: 1,
    suggestedArmy: 14,
    defaultLevel: 1,
    crestTokens: 2,
    layout: MOSSGATE,
    previewZoom: 1,
    previewYaw: 0,
  },
  {
    id: 'copperHollow',
    name: 'Copper Hollow',
    flavour: 'Two cannons, one narrow yard and a great deal of loose copper.',
    citadelLevel: 1,
    difficulty: 'Balanced',
    requiredCitadel: 1,
    suggestedArmy: 18,
    defaultLevel: 2,
    crestTokens: 2,
    layout: COPPER_HOLLOW,
    previewZoom: 1,
    previewYaw: 0.35,
  },
  {
    id: 'briarwatch',
    name: 'Briarwatch',
    flavour: 'Thorn walls and a garrison that actually keeps watch.',
    citadelLevel: 1,
    difficulty: 'Hard',
    requiredCitadel: 1,
    suggestedArmy: 20,
    defaultLevel: 2,
    crestTokens: 3,
    layout: BRIARWATCH,
    previewZoom: 1.05,
    previewYaw: -0.35,
  },
  {
    id: 'lanternVale',
    name: 'Lantern Vale',
    flavour: 'Terraced lanterns and the vale wardens first Archer Spire.',
    citadelLevel: 2,
    difficulty: 'Easy',
    requiredCitadel: 2,
    suggestedArmy: 32,
    defaultLevel: 3,
    crestTokens: 3,
    layout: LANTERN_VALE,
    previewZoom: 1.05,
    previewYaw: 0,
  },
  {
    id: 'splitstoneYard',
    name: 'Splitstone Yard',
    flavour: 'Stone lanes that push you straight into the crossfire.',
    citadelLevel: 2,
    difficulty: 'Balanced',
    requiredCitadel: 2,
    suggestedArmy: 38,
    defaultLevel: 3,
    crestTokens: 3,
    layout: SPLITSTONE_YARD,
    previewZoom: 1.1,
    previewYaw: 0.35,
  },
  {
    id: 'emberFord',
    name: 'Ember Ford',
    flavour: 'A double shell around the ford. The garrison never sleeps.',
    citadelLevel: 2,
    difficulty: 'Hard',
    requiredCitadel: 2,
    suggestedArmy: 40,
    defaultLevel: 4,
    crestTokens: 4,
    layout: EMBER_FORD,
    previewZoom: 1.15,
    previewYaw: -0.35,
  },
  {
    id: 'highwindPerch',
    name: 'Highwind Perch',
    flavour: 'Perched on a shear cliff with its first Blast Mortar.',
    citadelLevel: 3,
    difficulty: 'Easy',
    requiredCitadel: 3,
    suggestedArmy: 55,
    defaultLevel: 5,
    crestTokens: 4,
    layout: HIGHWIND_PERCH,
    previewZoom: 1.15,
    previewYaw: 0,
  },
  {
    id: 'runeQuarry',
    name: 'Rune Quarry',
    flavour: 'Rune-cut ramparts stacked in quarried terraces.',
    citadelLevel: 3,
    difficulty: 'Balanced',
    requiredCitadel: 3,
    suggestedArmy: 62,
    defaultLevel: 5,
    crestTokens: 4,
    layout: RUNE_QUARRY,
    previewZoom: 1.2,
    previewYaw: 0.35,
  },
  {
    id: 'ashenOrchard',
    name: 'Ashen Orchard',
    flavour: 'Two mortars watch a burnt orchard. Bring something durable.',
    citadelLevel: 3,
    difficulty: 'Hard',
    requiredCitadel: 3,
    suggestedArmy: 70,
    defaultLevel: 6,
    crestTokens: 5,
    layout: ASHEN_ORCHARD,
    previewZoom: 1.2,
    previewYaw: -0.35,
  },
  {
    id: 'stormhookBastion',
    name: 'Stormhook Bastion',
    flavour: 'The first hold with a Storm Ballista. Flyers beware.',
    citadelLevel: 4,
    difficulty: 'Easy',
    requiredCitadel: 4,
    suggestedArmy: 85,
    defaultLevel: 7,
    crestTokens: 5,
    layout: STORMHOOK_BASTION,
    previewZoom: 1.25,
    previewYaw: 0,
  },
  {
    id: 'glasswaterKeep',
    name: 'Glasswater Keep',
    flavour: 'Mirror channels, layered anti-air, and a very tight core.',
    citadelLevel: 4,
    difficulty: 'Balanced',
    requiredCitadel: 4,
    suggestedArmy: 95,
    defaultLevel: 7,
    crestTokens: 5,
    layout: GLASSWATER_KEEP,
    previewZoom: 1.3,
    previewYaw: 0.35,
  },
  {
    id: 'ironrootHold',
    name: 'Ironroot Hold',
    flavour: 'Three iron-braced shells and every Citadel 4 defence in the book.',
    citadelLevel: 4,
    difficulty: 'Hard',
    requiredCitadel: 4,
    suggestedArmy: 100,
    defaultLevel: 8,
    crestTokens: 6,
    layout: IRONROOT_HOLD,
    previewZoom: 1.35,
    previewYaw: -0.35,
  },
  {
    id: 'mooncoilEnclave',
    name: 'Mooncoil Enclave',
    flavour: 'A Guardian Bastion sits where the moon path meets the gate.',
    citadelLevel: 5,
    difficulty: 'Easy',
    requiredCitadel: 5,
    suggestedArmy: 120,
    defaultLevel: 9,
    crestTokens: 6,
    layout: MOONCOIL_ENCLAVE,
    previewZoom: 1.35,
    previewYaw: 0,
  },
  {
    id: 'skybreakerFort',
    name: 'Skybreaker Fort',
    flavour: 'Built to break sky armies. It usually does.',
    citadelLevel: 5,
    difficulty: 'Balanced',
    requiredCitadel: 5,
    suggestedArmy: 135,
    defaultLevel: 10,
    crestTokens: 7,
    layout: SKYBREAKER_FORT,
    previewZoom: 1.4,
    previewYaw: 0.35,
  },
  {
    id: 'hollowCrown',
    name: 'The Hollow Crown',
    flavour: 'The last crown of the old kingdom. Nothing here surrenders.',
    citadelLevel: 5,
    difficulty: 'Hard',
    requiredCitadel: 5,
    suggestedArmy: 140,
    defaultLevel: 10,
    crestTokens: 8,
    layout: HOLLOW_CROWN,
    previewZoom: 1.45,
    previewYaw: -0.35,
  },
];

/** Loot a base holds, derived from the storage/production capacity of its own buildings. */
export function computeBaseLoot(placements: readonly EnemyBasePlacement[]): {
  gold: number;
  aether: number;
} {
  let gold = 0;
  let aether = 0;
  for (const p of placements) {
    const def = getBuilding(p.buildingId);
    if (def.lootFraction <= 0) continue;
    const lv = getBuildingLevel(p.buildingId, p.level);
    // Enemy villages are assumed to be sitting on roughly 70% of their capacity.
    const fill = 0.7;
    if (lv.production) {
      const amount = lv.production.capacity * fill * def.lootFraction;
      if (lv.production.resource === 'gold') gold += amount;
      else aether += amount;
    }
    if (lv.storage) {
      gold += lv.storage.gold * fill * def.lootFraction;
      aether += lv.storage.aether * fill * def.lootFraction;
    }
  }
  return { gold: Math.round(gold), aether: Math.round(aether) };
}

const BASES: readonly EnemyBaseDef[] = SPECS.map((spec, index) => {
  const placements = parseLayout(spec.layout, {
    citadelLevel: spec.citadelLevel,
    defaultLevel: spec.defaultLevel,
    baseName: spec.name,
  });
  return {
    id: spec.id,
    name: spec.name,
    flavour: spec.flavour,
    citadelLevel: spec.citadelLevel,
    difficulty: spec.difficulty,
    requiredCitadel: spec.requiredCitadel,
    suggestedArmy: spec.suggestedArmy,
    firstWinCrestTokens: spec.crestTokens,
    loot: computeBaseLoot(placements),
    placements,
    previewCamera: { zoom: spec.previewZoom, yaw: spec.previewYaw },
    tier: Math.floor(index / 3) + 1,
  };
});

export const ENEMY_BASES: readonly EnemyBaseDef[] = BASES;

export const ENEMY_BASE_MAP: Readonly<Record<string, EnemyBaseDef>> = Object.freeze(
  BASES.reduce<Record<string, EnemyBaseDef>>((acc, b) => {
    acc[b.id] = b;
    return acc;
  }, {}),
);

export function getEnemyBase(id: string): EnemyBaseDef {
  const base = ENEMY_BASE_MAP[id];
  if (!base) throw new Error(`Unknown enemy base "${id}"`);
  return base;
}

export function basesAvailableAt(citadelLevel: number): readonly EnemyBaseDef[] {
  return BASES.filter((b) => b.requiredCitadel <= citadelLevel);
}

/** Bounding box of a base's placements, in tiles. */
export function baseBounds(base: EnemyBaseDef): { minX: number; minZ: number; maxX: number; maxZ: number } {
  let minX = Number.POSITIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const p of base.placements) {
    const def = getBuilding(p.buildingId);
    const w = p.rotation % 2 === 0 ? def.footprint.w : def.footprint.h;
    const h = p.rotation % 2 === 0 ? def.footprint.h : def.footprint.w;
    minX = Math.min(minX, p.tileX);
    minZ = Math.min(minZ, p.tileZ);
    maxX = Math.max(maxX, p.tileX + w);
    maxZ = Math.max(maxZ, p.tileZ + h);
  }
  return { minX, minZ, maxX, maxZ };
}

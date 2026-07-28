import type { SpellDef } from './balanceTypes';

/** Two original tactical sigils brewed at the Spell Forge. Optional stretch content. */
export const SPELLS: readonly SpellDef[] = [
  {
    id: 'rallySigil',
    name: 'Rally Sigil',
    description: 'Boosts movement and attack speed of friendly troops inside the ring.',
    unlockCitadel: 3,
    costAether: 1200,
    brewSeconds: 300,
    radius: 4,
    durationSeconds: 10,
    effect: 'rally',
    magnitude: 0.5,
    icon: 'rally',
  },
  {
    id: 'mendingRain',
    name: 'Mending Rain',
    description: 'Heals friendly ground troops inside the ring over time.',
    unlockCitadel: 4,
    costAether: 2200,
    brewSeconds: 420,
    radius: 4,
    durationSeconds: 8,
    effect: 'mend',
    magnitude: 60,
    icon: 'mend',
  },
];

export const SPELL_MAP: Readonly<Record<string, SpellDef>> = Object.freeze(
  SPELLS.reduce<Record<string, SpellDef>>((acc, s) => {
    acc[s.id] = s;
    return acc;
  }, {}),
);

export function getSpell(id: string): SpellDef {
  const def = SPELL_MAP[id];
  if (!def) throw new Error(`Unknown spell id "${id}"`);
  return def;
}

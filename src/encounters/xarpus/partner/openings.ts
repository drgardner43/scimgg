import type { GearSet } from '../../../core/partners/controller';
import type { PartnerSelf } from '../../../core/partners/view';
import type { PlayableAction } from '../../../core/playerInput';

/**
 * How each Melee lowers his Defence as he gets up, before it settles on the Scythe
 * (docs/encounters/xarpus-facts-spec.md, "How a team opens").
 */

const melee = (weapon: number, attackSpeed: number): GearSet => ({
  worn: { weapon },
  attack: { attackRange: 1, attackSpeed, meleeReach: 'cardinal' },
});

export const RALOS = 28922;

export const WEAPONS = {
  scythe: melee(22325, 5),
  maul: melee(21003, 6),
  godsword: melee(11804, 6),
  /** Thrown, and from beside him like the rest. */
  ralos: { worn: { weapon: RALOS }, attack: { attackRange: 7, attackSpeed: 6, meleeReach: 'cardinal' } },
} as const satisfies Record<string, GearSet>;
export type Weapon = keyof typeof WEAPONS;

/**
 * What each Melee attacks with first, in party order, always with the special of anything but the Scythe. The first
 * Scythe swing after one special comes a tick sooner than after two, so a team falls into two rhythms.
 */
const OPENINGS: readonly (readonly Weapon[])[] = [
  ['maul', 'ralos'],
  ['maul'],
  ['maul', 'godsword'],
  ['scythe', 'ralos'],
];

export const openingOf = (place: number): readonly Weapon[] => OPENINGS[place % OPENINGS.length];

/** What each of these special attacks takes. */
export const SPECIAL_ENERGY = 50;

/** The special attack bar, for an attack that is to be one. */
export function specialClicks({ special }: PartnerSelf, weapon: Weapon): PlayableAction[] {
  return weapon !== 'scythe' && !special.active && special.energy >= SPECIAL_ENERGY
    ? [{ type: 'specialAttackToggle' }]
    : [];
}

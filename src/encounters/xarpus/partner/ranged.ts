import type { GearSet } from '../../../core/partners/controller';
import { partnerStrategy } from '../../../core/partners/partner';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import type { PlayerEquipment } from '../../../rs/model/PlayerModelLoader';
import type { EncounterLoadout } from '../../../types/encounterLoadout';
import type { Inventory } from '../../../types/inventory';
import { PrayerType } from '../../../types/simulation';
import { WEAPONS } from './openings';
import { ANGLERFISH, COMBAT_POTION, XARPUS_PARAMS, type XarpusStyle, xarpusFighter } from './tactics';
import type { XarpusPartnerView } from './view';

/**
 * Shoots from the outer ring while he spits, and changes into the Melee's gear once he stares: his turns keep everyone
 * walking, which costs ranged attacks (docs/encounters/xarpus-facts-spec.md, "Who ranges").
 */

/** Divine ranging potion, 1 dose up to 4. */
const RANGING_POTION: readonly number[] = [23742, 23739, 23736, 23733];

const { max_scythe: melee, max_tbow: ranged } = EQUIPMENT_PRESETS.xarpus;

/** Elite Void in place of the preset's Masori, and the blowpipe in place of its bow. */
const VOID: PlayerEquipment = {
  ...ranged.equipment,
  head: 11664, // Void ranger helm
  body: 13072, // Elite void top
  legs: 13073, // Elite void robe
  hands: 8842, // Void knight gloves
  weapon: 12926, // Toxic blowpipe
};

const BLOWPIPE: GearSet = {
  worn: VOID,
  // On Rapid.
  attack: { attackRange: 5, attackSpeed: 2, meleeReach: 'cardinal' },
};
const SCYTHE: GearSet = { worn: melee.equipment, attack: WEAPONS.scythe.attack };

const items = (count: number, id: number): Inventory => Array.from({ length: count }, () => ({ id }));

const loadout: EncounterLoadout = {
  equipment: VOID,
  inventory: [
    // What it changes into. The boots are the same.
    ...Object.entries(melee.equipment).flatMap(([slot, id]) =>
      id === undefined || VOID[slot as keyof PlayerEquipment] === id ? [] : [{ id }],
    ),
    { id: 23733 }, // Divine ranging potion(4)
    { id: 23685 }, // Divine super combat potion(4)
    { id: 12625 }, // Stamina potion(4)
    ...items(6, 3024), // Super restore(4)
    ...items(11, ANGLERFISH),
  ],
  supplies: { ...melee.supplies!, runePouch: null },
};

const SHOOTS: XarpusStyle = {
  stands: 'back',
  boost: PrayerType.Rigour,
  potion: { raises: 'ranged', doses: RANGING_POTION },
  gear: BLOWPIPE,
};
const SWINGS: XarpusStyle = {
  stands: 'close',
  boost: PrayerType.Piety,
  potion: { raises: 'strength', doses: COMBAT_POTION },
  gear: SCYTHE,
};

/** Once he is dead it keeps on what it has on. */
const styleOf = ({ stage, self }: XarpusPartnerView): XarpusStyle =>
  stage === 3 || (stage === null && self.equipment.weapon === SCYTHE.worn.weapon) ? SWINGS : SHOOTS;

export const xarpusRanged = partnerStrategy<XarpusPartnerView, typeof XARPUS_PARAMS, Record<never, never>>({
  id: 'xarpus-ranged',
  label: 'Ranged',
  about: 'Uses the blowpipe from the outer ring, then swaps to the Scythe when he starts to stare.',
  loadout,
  switchesTo: () => [BLOWPIPE, SCYTHE],
  params: XARPUS_PARAMS,
  create: (params) => xarpusFighter({ style: styleOf }, params),
});

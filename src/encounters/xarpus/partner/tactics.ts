import { canUseAction } from '../../../core/itemActions';
import {
  COMBAT_PARAMS,
  type CombatPlan,
  combatController,
  type GearSet,
  type PartnerController,
} from '../../../core/partners/controller';
import type { ParamSpecs, ParamsOf } from '../../../core/partners/params';
import { supplySlot } from '../../../core/partners/supplies';
import type { PartnerSelf } from '../../../core/partners/view';
import type { PlayableAction } from '../../../core/playerInput';
import { createEmptyCombatSupplies, type EncounterLoadout } from '../../../types/encounterLoadout';
import type { EncounterPreset } from '../../../types/player';
import type { PrayerType } from '../../../types/simulation';
import { XARPUS_ID } from '../constants';
import { standsBack, standsClose, xarpusGround } from './ground';
import type { XarpusPartnerView } from './view';

/** What both roles share: his ground, their supplies and when to drink them. */

export const XARPUS_PARAMS = {
  ...COMBAT_PARAMS,
  hpAfterWading: {
    default: 15,
    min: 5,
    max: 60,
    about: 'Where pools leave no other way back beside him, cross them only if there and back leaves this HP.',
  },
} as const satisfies ParamSpecs;
type XarpusParams = ParamsOf<typeof XARPUS_PARAMS>;

export const ANGLERFISH = 13441;
/** Divine super combat potion, 1 dose up to 4. */
export const COMBAT_POTION: readonly number[] = [23694, 23691, 23688, 23685];
const STAMINA: readonly number[] = [12631, 12629, 12627, 12625];
/** Special attack weapons, brews, and what a thrall takes: food goes in place of what a role does not use. */
const LEFT_OUT: ReadonlySet<number> = new Set([21003, 13652, 11804, 12926, 34681, 6685, 25818, 27281]);

/** `preset` with the special attack weapons in `instead` for those it names, by item, and the rest left out. */
export function xarpusLoadout(
  { equipment, inventory, supplies }: EncounterPreset,
  instead: Readonly<Record<number, number>> = {},
): EncounterLoadout {
  return {
    equipment,
    inventory: inventory.map((item) =>
      item !== null && LEFT_OUT.has(item.id) ? { id: instead[item.id] ?? ANGLERFISH } : item,
    ),
    supplies: supplies ?? createEmptyCombatSupplies(),
  };
}

/** How a role fights at one moment. */
export interface XarpusStyle {
  /** Beside him, or in the back rows. */
  readonly stands: 'close' | 'back';
  readonly boost: PrayerType;
  readonly gear: GearSet;
  /** The skill its potion raises, and the potion's doses, fewest first. */
  readonly potion: { readonly raises: 'strength' | 'ranged'; readonly doses: readonly number[] };
}

export interface XarpusRolePlan {
  readonly style: (view: XarpusPartnerView) => XarpusStyle;
  /** The clicks its next attack needs, made once its weapon is on. */
  readonly readies?: (view: XarpusPartnerView) => PlayableAction[];
}

export function xarpusFighter(role: XarpusRolePlan, params: XarpusParams): PartnerController<XarpusPartnerView> {
  return combatController<XarpusPartnerView>(
    {
      target: ({ npcs }) => npcs.find(({ id, clickable }) => id === XARPUS_ID && clickable)?.id ?? null,
      boost: (view) => role.style(view).boost,
      gear: (view) => role.style(view).gear,
      prepare: (view) => [...(role.readies?.(view) ?? []), ...prepare(view, role.style(view), params)],
      movement: (view) =>
        xarpusGround(view, role.style(view).stands === 'close' ? standsClose(view, params) : standsBack(view)),
    } satisfies CombatPlan<XarpusPartnerView>,
    params,
  );
}

/** Its legs and its boost: one dose at a time, and none on a tick a restore is drunk on. */
function prepare(
  { self, tick, stage }: XarpusPartnerView,
  { potion }: XarpusStyle,
  params: XarpusParams,
): PlayableAction[] {
  const run: PlayableAction[] = !self.running && self.runEnergy > 0 ? [{ type: 'runToggle' }] : [];
  const restores = self.prayerPoints <= params.restoreAtPrayer && supplySlot(self, 'prayer', tick + 1) !== null;
  if (restores || !canUseAction(self.itemCooldowns, 'potion', tick + 1)) return run;
  const { [potion.raises]: skill } = self.stats;
  const slot =
    self.runEnergy <= 25 && self.timers.staminaTicks === 0
      ? doseSlot(self, STAMINA)
      : // A divine potion takes 10 hitpoints.
        stage !== null && skill.current <= skill.max && self.hp > params.eatAtHp + 10
        ? doseSlot(self, potion.doses)
        : -1;
  return slot === -1 ? run : [...run, { type: 'itemAction', inventoryIndex: slot }];
}

const doseSlot = ({ inventory }: PartnerSelf, doses: readonly number[]): number =>
  inventory.findIndex((item) => item !== null && doses.includes(item.id));

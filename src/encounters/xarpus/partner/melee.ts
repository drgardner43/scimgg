import { partnerStrategy } from '../../../core/partners/partner';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { PrayerType } from '../../../types/simulation';
import { specialClicks, WEAPONS, type Weapon } from './openings';
import { COMBAT_POTION, XARPUS_PARAMS, xarpusFighter, xarpusLoadout } from './tactics';
import type { XarpusPartnerView } from './view';

/** The Elder maul and the Bandos godsword stay, and the Ralos goes where the claws are. */
const CARRIES = { 21003: 21003, 11804: 11804, 13652: 28922 } as const;

const next = ({ opening }: XarpusPartnerView): Weapon => opening[0] ?? 'scythe';

export const xarpusMelee = partnerStrategy<XarpusPartnerView, typeof XARPUS_PARAMS, Record<never, never>>({
  id: 'xarpus-melee',
  label: 'Melee',
  about: 'Lowers his Defence first, then fights on a side of its own and swings every five ticks.',
  loadout: xarpusLoadout(EQUIPMENT_PRESETS.xarpus.max_scythe, CARRIES),
  switchesTo: () => Object.values(WEAPONS),
  params: XARPUS_PARAMS,
  create: (params) =>
    xarpusFighter(
      {
        style: (view) => ({
          ...{ stands: 'close', boost: PrayerType.Piety, potion: { raises: 'strength', doses: COMBAT_POTION } },
          gear: WEAPONS[next(view)],
        }),
        readies: (view) => specialClicks(view.self, next(view)),
      },
      params,
    ),
});

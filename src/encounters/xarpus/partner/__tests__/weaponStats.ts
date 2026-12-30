import type { ObjType } from '../../../../rs/config/objtype/ObjType';
import type { ObjTypeLoader } from '../../../../rs/config/objtype/ObjTypeLoader';
import { PARAM_ATTACK_RANGE, PARAM_ATTACK_SPEED } from '../../../../types/equipmentStats';

/** Speed and range of what the partners attack with, before the style. */
const WEAPONS: Readonly<Record<number, readonly [speed: number, range: number]>> = {
  22325: [5, 1], // Scythe of Vitur
  21003: [6, 1], // Elder maul
  11804: [6, 1], // Bandos godsword
  28922: [7, 7], // Tonalztics of Ralos
  12926: [3, 5], // Toxic blowpipe
};

/** Item stats without a bonus in them, so that nobody wins, and with nothing loaded. */
export const weaponStats = {
  load: (id: number) =>
    ({
      ...{ id, name: `item-${id}`, weight: 0, isEquippable: () => true },
      params: new Map(
        WEAPONS[id] && [
          [PARAM_ATTACK_SPEED, WEAPONS[id][0]],
          [PARAM_ATTACK_RANGE, WEAPONS[id][1]],
        ],
      ),
    }) as unknown as ObjType,
  getCount: () => 40_000,
  clearCache: () => {},
} as unknown as ObjTypeLoader;

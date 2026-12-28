import { expect } from 'vitest';
import { CacheManager } from '../../../../cache/CacheManager';
import { OpenRS2Client } from '../../../../cache/OpenRS2Client';
import { setResolvedArenaConfig } from '../../../../core/constants';
import { ENCOUNTER_CORE_MODULES } from '../../../../encounters/modules';
import { refineVerzikArena } from '../../../../encounters/verzik/arena';
import { ArchiveLocTypeLoader } from '../../../../rs/config/loctype/LocTypeLoader';
import { MapLoader } from '../../../../rs/map/MapLoader';
import { openRealCache } from '../../../../test/helpers/real-cache';
import { loadItemStats } from '../../../__tests__/testEngine';

export async function loadRoom() {
  const { cache, info } = await openRealCache([2, 5], 'pinned');
  const manager = new CacheManager(undefined, new OpenRS2Client());
  Reflect.set(manager, 'mapLoader', new MapLoader(cache.getIndex(5)));
  Reflect.set(manager, 'locTypeLoader', new ArchiveLocTypeLoader(info, cache.getIndex(2).getArchive(6)));
  const { descriptor } = ENCOUNTER_CORE_MODULES.find(({ kind }) => kind === 'verzik')!;
  const seed = descriptor.collision?.seed ?? descriptor.playerStart;
  const room = await manager.buildArenaConfig({
    mapX: descriptor.mapSquare.x,
    mapY: descriptor.mapSquare.y,
    seedX: seed[0],
    seedY: seed[1],
  });
  expect(room.collisionMap).not.toBeNull();
  setResolvedArenaConfig('verzik', refineVerzikArena(room));
  return loadItemStats();
}

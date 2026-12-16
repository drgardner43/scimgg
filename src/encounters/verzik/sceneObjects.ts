import { FLOOR_EFFECT_DEPTH_BIAS } from '../../render/effects/spotAnimRenderPolicy';
import type { SceneObjectLocData } from '../../render/graphics/SceneObjectRenderer';
import type {
  SceneObjectController,
  SceneObjectFrameContext,
  SceneObjectSpec,
} from '../../render/graphics/sceneObjectTypes';
import { LocModelType } from '../../rs/config/loctype/LocModelType';
import type { SimulationState } from '../../types/simulation';
import { VERZIK_WEB_NPC_ID } from './constants';

// A:t386 places the visible floor web alongside NPC 8376, whose model only provides the click target.
export const VERZIK_WEB_LOC_ID = 32734;
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export class VerzikSceneObjectController implements SceneObjectController<SimulationState, SceneObjectLocData> {
  consumeEvents(): void {}

  update({ state }: SceneObjectFrameContext<SimulationState>): readonly SceneObjectSpec<SceneObjectLocData>[] {
    if (state.encounter.kind !== 'verzik') return [];
    const webs = new Map<string, SceneObjectSpec<SceneObjectLocData>>();
    for (const npc of state.npcs) {
      if (npc.npcTypeId !== VERZIK_WEB_NPC_ID || !npc.alive) continue;
      const [x, y] = npc.position;
      const id = `verzik-web-tile-${x}-${y}`;
      webs.set(id, {
        id,
        meshId: id,
        materialId: 'osrs-npc',
        modelMatrix: IDENTITY,
        lifecycle: { kind: 'sync' },
        classification: 'groundDecal',
        style: { depthBias: FLOOR_EFFECT_DEPTH_BIAS },
        data: {
          kind: 'loc',
          locId: VERZIK_WEB_LOC_ID,
          modelType: LocModelType.NORMAL,
          // The captures use all four rotations. Keep the tile's rotation stable across overlaps and seeks.
          rotation: (x * 3 + y) & 3,
          seqId: -1,
          localX: x,
          localY: y,
        },
      });
    }
    return [...webs.values()];
  }
}

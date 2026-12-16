import { VERZIK_THRONE } from '../../encounters/verzik/phaseTwoOpening';
import type { NpcSnapshot, SimulationState } from '../../types/simulation';
import { configureEncounterScene } from './encounterSceneBuilder';
import type { SceneBuilderOptions } from './sceneBuilderFactory';
import { SceneCompositor } from './SceneCompositor';

const THRONE_SCENERY: NpcSnapshot = {
  id: VERZIK_THRONE.id,
  archetypeId: VERZIK_THRONE.id,
  npcTypeId: VERZIK_THRONE.npcTypeId,
  role: 'npc',
  alive: true,
  position: [...VERZIK_THRONE.position],
  previousPosition: [...VERZIK_THRONE.position],
  facingAngle: 0,
  size: VERZIK_THRONE.size,
  hp: 1,
  maxHp: 1,
  untargetable: true,
};

class VerzikSceneCompositor extends SceneCompositor {
  protected override syncNpcInstances(
    npcs: NpcSnapshot[],
    is2D: boolean,
    state?: SimulationState,
    paused = false,
  ): void {
    // The transition actor leaves at +3. Its chair model also covers the exposed dais.
    const sceneNpcs = npcs.some(({ id }) => id === VERZIK_THRONE.id) ? npcs : [...npcs, THRONE_SCENERY];
    super.syncNpcInstances(sceneNpcs, is2D, state, paused);
  }

  override getAllNpcHitTestData() {
    return super.getAllNpcHitTestData().filter(({ actorId }) => actorId !== VERZIK_THRONE.id);
  }
}

export function createVerzikSceneBuilder(options: SceneBuilderOptions) {
  return configureEncounterScene(new VerzikSceneCompositor(), options);
}

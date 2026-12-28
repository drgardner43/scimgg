import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  VERZIK_PHASE_THREE_ID,
  VERZIK_TORNADO_NPC_ID,
  VERZIK_WEB_NPC_ID,
} from '../../../../encounters/verzik/constants';
import { runTile } from '../../../../encounters/verzik/partner/webRun';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TrainingDriver } from '../../../driver';
import { landedOnPlayer, swung } from '../binding';
import lesson from '../p3-webs.tech';
import { loadRoom } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  'runs the full clockwise route on the room collision map and swings six times without a bind',
  async () => {
    if (!itemStatsAvailable()) return;
    const driver = new TrainingDriver(plainEngineFor(lesson, await loadRoom()));
    driver.applySituation(lesson);
    const { example, goal, start } = lesson.sections[0];
    expect(start.matches(driver.advance()!)).toBe(true);
    const swings: number[] = [];
    let sawWeb = false;
    for (let offset = 1; offset <= goal.within; offset++) {
      for (const beat of example) {
        if (beat.beforeOffset === offset && beat.input.kind !== 'spawned') driver.apply(beat.input);
      }
      const tick = driver.advance()!;
      expect(tick.state.playerPosition, `tick ${tick.tick}`).toEqual(runTile(6, tick.tick));
      expect(tick.walkHeld).toBe(false);
      expect(landedOnPlayer(tick)).toBe(false);
      expect(tick.state.npcs.some((npc) => npc.npcTypeId === VERZIK_TORNADO_NPC_ID)).toBe(false);
      if (tick.state.npcs.some((npc) => npc.npcTypeId === VERZIK_WEB_NPC_ID)) sawWeb = true;
      if (swung(tick, VERZIK_PHASE_THREE_ID)) swings.push(tick.tick);
    }
    expect(sawWeb).toBe(true);
    expect(swings).toEqual([6, 12, 17, 22, 27, 32]);
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

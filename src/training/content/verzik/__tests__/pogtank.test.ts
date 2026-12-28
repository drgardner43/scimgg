import { afterEach, beforeEach, expect, it } from 'vitest';
import { isCoreEvent } from '../../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import { VERZIK_PHASE_THREE_ID } from '../../../../encounters/verzik/constants';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TrainingDriver } from '../../../driver';
import { variationsOf } from '../../../tech';
import { swung } from '../binding';
import pogtank from '../p3-pogtank.tech';
import { loadRoom } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  'holds Verzik throughout a full lap and the return swing with both openers',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const lesson of variationsOf(pogtank)) {
      const driver = new TrainingDriver(plainEngineFor(lesson, stats));
      const { sample } = driver.applySituation(lesson);
      const { example, goal, start } = lesson.sections[0];
      const opening = driver.advance()!;
      expect(start.matches(opening)).toBe(true);
      expect(opening.tick).toBe(sample.tick + 1);
      const swings: number[] = [];
      const hits: number[] = [];
      for (let offset = 1; offset <= goal.within; offset++) {
        for (const beat of example) {
          if (beat.beforeOffset === offset && beat.input.kind !== 'spawned') driver.apply(beat.input);
        }
        const tick = driver.advance()!;
        const boss = tick.state.npcs.find(({ id }) => id === VERZIK_PHASE_THREE_ID)!;
        expect(boss.position, `tick ${tick.tick}`).toEqual([29, 23]);
        if (swung(tick, VERZIK_PHASE_THREE_ID)) swings.push(tick.tick);
        for (const event of tick.events) {
          if (isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID) {
            expect(event.prayedCorrectly).toBe(true);
            expect(['range_arrow', 'magic_water']).toContain(event.attackKind);
            hits.push(tick.tick);
          }
        }
      }
      expect(swings).toEqual([5, 10, 15, 20, 25]);
      expect(hits).toEqual([9, 14, 19, 24, 29]);
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

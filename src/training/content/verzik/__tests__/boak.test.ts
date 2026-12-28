import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VERZIK_NYLOCAS } from '../../../../encounters/verzik/constants';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TECHS } from '../../../catalog';
import { TrainingDriver } from '../../../driver';
import { bouncing, landedOnPlayer, popsOn, swung } from '../binding';

import { loadRoom } from './room';

describe('P2 Boak on the Verzik room floor', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = saveArena();
  });
  afterEach(() => restore());

  it(
    'keeps all three swings and clears every wave on both routes',
    async () => {
      if (!itemStatsAvailable()) return;
      const stats = await loadRoom();
      const lessons = TECHS.filter((lesson) => lesson.id.startsWith('verzik-p2-boak-'));
      expect(lessons).toHaveLength(10);
      for (const lesson of lessons) {
        const expected = Number(lesson.situation.baseline.seeds.openingNylocas ?? 1);
        const driver = new TrainingDriver(plainEngineFor(lesson, stats));
        const { sample } = driver.applySituation(lesson);
        const { example, goal, start } = lesson.sections[0];
        const opening = driver.advance()!;
        expect(start.matches(opening)).toBe(true);
        expect(opening.tick).toBe(sample.tick + 1);
        const swings: number[] = [];
        const pops: number[] = [];
        for (let offset = 1; offset <= goal.within; offset++) {
          for (const beat of example) {
            if (beat.beforeOffset === offset && beat.input.kind !== 'spawned') driver.apply(beat.input);
          }
          const tick = driver.advance()!;
          if (tick.tick === 3) {
            const crabs = tick.state.npcs.filter((npc) =>
              VERZIK_NYLOCAS.some(({ npcTypeId }) => npcTypeId === npc.npcTypeId),
            );
            expect(crabs, lesson.id).toHaveLength(expected);
            if (expected === 1) expect(crabs[0].position).toEqual([31, 32]);
          }
          if (swung(tick)) swings.push(tick.tick);
          for (let i = 0; i < popsOn(tick); i++) pops.push(tick.tick);
          expect(bouncing(tick), `${lesson.id}, tick ${tick.tick}`).toBe(false);
          expect(landedOnPlayer(tick), `${lesson.id}, tick ${tick.tick}`).toBe(false);
        }
        expect(swings).toEqual([3, 8, 13]);
        expect(pops, lesson.id).toHaveLength(expected);
      }
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );
});

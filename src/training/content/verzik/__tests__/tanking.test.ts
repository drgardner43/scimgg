import { afterEach, beforeEach, expect, it } from 'vitest';
import { isCoreEvent } from '../../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import { VERZIK_PHASE_THREE_ID } from '../../../../encounters/verzik/constants';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TrainingDriver } from '../../../driver';
import { variationsOf } from '../../../tech';
import { swung } from '../binding';
import away from '../p3-tank-away.tech';
import enrage from '../p3-tank-enrage.tech';
import under from '../p3-tank-under.tech';
import { loadRoom } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  'tanks both openers on the room floor without a melee chance, a missed prayer or a tornado hit',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const route of [under, away, enrage]) {
      for (const lesson of variationsOf(route)) {
        const driver = new TrainingDriver(plainEngineFor(lesson, stats));
        driver.applySituation(lesson);
        const { example, goal, start } = lesson.sections[0];
        const opening = driver.advance()!;
        expect(start.matches(opening)).toBe(true);
        const swings: number[] = [];
        const shots: number[] = [];
        for (let offset = 1; offset <= goal.within; offset++) {
          for (const beat of example) {
            if (beat.beforeOffset === offset && beat.input.kind !== 'spawned') driver.apply(beat.input);
          }
          const sample = driver.advance()!;
          if (swung(sample, VERZIK_PHASE_THREE_ID)) swings.push(sample.tick);
          for (const event of sample.events) {
            if (isCoreEvent(event, 'overhead_text')) expect(event.overheadTextPlugin).not.toBe('tobMistakes');
            if (isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID) {
              expect(event.prayedCorrectly, lesson.id).toBe(true);
              expect(['magic_water', 'range_arrow']).toContain(event.attackKind);
              shots.push(sample.tick);
            }
          }
        }
        expect(swings, lesson.id).toEqual(
          route === enrage
            ? Array.from({ length: 21 }, (_, index) => 5 + 5 * index)
            : [
                6, 11, 16, 21, 27, 32, 37, 42, 48, 53, 58, 63, 69, 74, 79, 84, 90, 95, 100, 105, 111, 116, 121, 126,
                132, 137, 142,
              ],
        );
        expect(shots, lesson.id).toHaveLength(20);
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

it(
  'recognizes a late step even when Verzik rolls a projectile instead of melee',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const route of [under, away]) {
      for (const [index, lesson] of variationsOf(route).entries()) {
        const driver = new TrainingDriver(plainEngineFor(lesson, stats));
        driver.applySituation(lesson);
        const { example, goal } = lesson.sections[0];
        const start = driver.advance()!;
        const risk = goal.avoid.find(({ name }) => name === 'Melee range on her attack')!;
        // Move on the windup itself, one tick after the example. Her check has already happened.
        for (let offset = 1; offset <= 8; offset++) {
          for (const beat of example) {
            const due = beat.beforeOffset === 7 ? 8 : beat.beforeOffset;
            if (due === offset && beat.input.kind !== 'spawned' && beat.beforeOffset !== 8) driver.apply(beat.input);
          }
          const sample = driver.advance()!;
          if (offset === 8) {
            expect(sample.tick).toBe(13);
            expect(risk.observe(sample, { start, offset })).toBeTruthy();
            expect(sample.events).toContainEqual(
              expect.objectContaining({
                type: 'overhead_text',
                overheadText: index === 0 ? "I'm PKing my team!" : 'Was I lucky?',
              }),
            );
          }
        }
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

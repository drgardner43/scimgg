import { afterEach, beforeEach, expect, it } from 'vitest';
import { VERZIK_PHASE_THREE_ID } from '../../../../encounters/verzik/constants';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { exampleTake, runAttempt, scriptedPerformer } from '../../../driver';
import { beforeOffset, variationsOf } from '../../../tech';
import { swung } from '../binding';
import away from '../p3-tank-away.tech';
import under from '../p3-tank-under.tech';
import { attackTicks, loadRoom, playExample, roomClicks, shownCounts } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  'needs the step a tick before each attack: any one of the six made on the attack is a melee risk',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const lesson of [under, away]) {
      for (const world of variationsOf(lesson)) {
        const { tank } = exampleTake(world);
        const steps = tank.filter(({ input }) => input.kind === 'walk');
        expect(steps).toHaveLength(6);
        for (const step of steps) {
          const take = {
            // Late on this step, and with no click after it that would replace it on the same tick.
            tank: tank.flatMap((input) =>
              input === step
                ? [beforeOffset(step.beforeOffset + 1, step.input)]
                : input.decision !== undefined && input.beforeOffset === step.beforeOffset + 1
                  ? []
                  : [input],
            ),
          };
          const { verdict } = runAttempt(plainEngineFor(world, stats), world, scriptedPerformer(take, world));
          // The lesson starts on tick 7, so the late step lands on the attack's own tick.
          expect(verdict, `${lesson.id}, step ${step.beforeOffset}`).toMatchObject({
            passed: false,
            evidence: 'Melee range on her attack',
            tick: 7 + step.beforeOffset + 1,
          });
        }
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

it(
  "starts the first step on the learner's first swing, then keeps the count its lines and tip give",
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const lesson of [under, away]) {
      const [opening, rhythm] = lesson.sections[0].example.flatMap(({ say }) => say ?? []);
      const [{ text }] = lesson.tips!;
      for (const world of variationsOf(lesson)) {
        const { frames } = playExample(world, stats);
        const counts = shownCounts(world, frames);
        expect([...counts].flatMap(([tick, count]) => (count === 1 ? [tick] : []))).toEqual(
          attackTicks(frames, VERZIK_PHASE_THREE_ID),
        );
        // The seek is never drawn, so a swing on its last tick is not one the learner sees.
        const clicks = roomClicks(frames);
        expect(frames.slice(1).find(({ sample }) => swung(sample, VERZIK_PHASE_THREE_ID))!.tick, world.id).toBe(
          clicks[0].tick,
        );
        expect(opening).toContain(`First swing is tick ${counts.get(clicks[0].tick)}.`);
        expect(clicks).toHaveLength(12);
        for (const { on, tick } of clicks) {
          const count = counts.get(tick);
          expect(count, `${world.id}, tick ${tick}`).toBe(on === 'boss' ? 7 : 6);
          for (const words of [rhythm.replaceAll('tick ', ''), text]) {
            expect(words).toContain(on === 'boss' ? `Verzik on ${count}.` : ` on ${count},`);
          }
        }
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

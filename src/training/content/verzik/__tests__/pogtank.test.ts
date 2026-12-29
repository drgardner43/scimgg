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
  'holds Verzik throughout five full laps with both openers',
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
      const exits: number[][] = [];
      for (let offset = 1; offset <= goal.within; offset++) {
        const inputs = example.filter((beat) => beat.beforeOffset === offset);
        for (const beat of inputs) {
          if (beat.input.kind !== 'spawned') driver.apply(beat.input);
        }
        const tick = driver.advance()!;
        const boss = tick.state.npcs.find(({ id }) => id === VERZIK_PHASE_THREE_ID)!;
        expect(boss.position, `tick ${tick.tick}`).toEqual([29, 23]);
        if (swung(tick, VERZIK_PHASE_THREE_ID)) {
          expect(inputs.map(({ input }) => input)).toEqual([
            { kind: 'action', action: { type: 'attackTarget', targetId: VERZIK_PHASE_THREE_ID } },
          ]);
          swings.push(tick.tick);
          exits.push([...tick.state.playerPosition]);
        }
        for (const event of tick.events) {
          if (isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID) {
            expect(event.prayedCorrectly).toBe(true);
            expect(['range_arrow', 'magic_water']).toContain(event.attackKind);
            hits.push(tick.tick);
          }
        }
      }
      expect(swings).toEqual(Array.from({ length: 20 }, (_, index) => 5 + 5 * index));
      const lap = [
        [36, 25],
        [33, 30],
        [28, 27],
        [31, 22],
      ];
      expect(exits).toEqual([...lap, ...lap, ...lap, ...lap, ...lap]);
      expect(hits).toEqual(Array.from({ length: 20 }, (_, index) => 9 + 5 * index));
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

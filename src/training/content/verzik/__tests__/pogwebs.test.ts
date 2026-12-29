import { afterEach, beforeEach, expect, it } from 'vitest';
import { isCoreEvent } from '../../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import { VERZIK_PHASE_THREE_ID, VERZIK_TORNADO_NPC_ID } from '../../../../encounters/verzik/constants';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TrainingDriver } from '../../../driver';
import { variationsOf } from '../../../tech';
import pogwebs from '../p3-pogwebs.tech';
import { loadRoom } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  'runs the webs and switches from claws into Pogtank without moving Verzik',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const lesson of variationsOf(pogwebs)) {
      const driver = new TrainingDriver(plainEngineFor(lesson, stats));
      driver.applySituation(lesson);
      const { example, goal, start } = lesson.sections[0];
      const opening = driver.advance()!;
      expect(start.matches(opening)).toBe(true);
      const hits: number[] = [];
      const swings: number[] = [];
      const exits: number[][] = [];
      for (let offset = 1; offset <= goal.within; offset++) {
        const inputs = example.filter((beat) => beat.beforeOffset === offset);
        for (const beat of inputs) {
          if (beat.input.kind !== 'spawned') driver.apply(beat.input);
        }
        const tick = driver.advance()!;
        const boss = tick.state.npcs.find(({ id }) => id === VERZIK_PHASE_THREE_ID)!;
        expect(boss.position, `tick ${tick.tick}`).toEqual([29, 21]);
        expect(tick.walkHeld).toBe(false);
        if (tick.tick >= 36) expect(tick.state.npcs.some((npc) => npc.npcTypeId === VERZIK_TORNADO_NPC_ID)).toBe(true);
        for (const event of tick.events) {
          if (isCoreEvent(event, 'attack_started') && event.sourceId === PLAYER_ACTOR_ID) {
            expect(event.targetId).toBe(VERZIK_PHASE_THREE_ID);
            expect(event.weaponId).toBe(tick.tick === 37 ? 13652 : 22325);
            expect(event.usingSpecialAttack).not.toBe(true);
            swings.push(tick.tick);
            if (tick.tick >= 46) {
              expect(inputs.map(({ input }) => input)).toEqual([
                { kind: 'action', action: { type: 'attackTarget', targetId: VERZIK_PHASE_THREE_ID } },
              ]);
              exits.push([...tick.state.playerPosition]);
            }
          }
          if (isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID) {
            expect(event.prayedCorrectly).toBe(true);
            expect(['range_arrow', 'magic_water']).toContain(event.attackKind);
            hits.push(tick.tick);
          }
        }
      }
      expect(swings).toEqual([6, 12, 17, 22, 27, 32, 37, 41, 46, 51, 56, 61]);
      expect(exits).toEqual([
        [32, 20],
        [28, 25],
        [32, 28],
        [36, 23],
      ]);
      expect(hits).toEqual([50, 55, 60, 65]);
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

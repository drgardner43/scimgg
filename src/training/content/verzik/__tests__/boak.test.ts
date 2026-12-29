import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isEncounterVisualEvent } from '../../../../core/events/encounterVisual';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import {
  VERZIK_NYLOCAS,
  VERZIK_PHASE_TWO_CENTER,
  VERZIK_URNBOMB_PROJECTILE_ID,
} from '../../../../encounters/verzik/constants';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TECHS } from '../../../catalog';
import { exampleTake, runAttempt, scriptedPerformer } from '../../../driver';
import { beforeOffset, variationsOf } from '../../../tech';
import { ATTACK, bouncing, landedOnPlayer, popsOn, swung } from '../binding';

import { loadRoom } from './room';

describe('P2 Boak on the Verzik room floor', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = saveArena();
  });
  afterEach(() => restore());

  it(
    'reproduces the 7 on the early West return and clears the blast by waiting one tick',
    async () => {
      if (!itemStatsAvailable()) return;
      const stats = await loadRoom();
      const lesson = TECHS.find(({ id }) => id === 'verzik-p2-boak-west')!;
      for (const world of variationsOf(lesson)) {
        const take = exampleTake(world);
        const early = {
          ...take,
          boak: take.boak.map((beat) => (beat.beforeOffset === 5 ? beforeOffset(4, ATTACK) : beat)),
        };
        const engine = plainEngineFor(world, stats);
        const result = runAttempt(engine, world, scriptedPerformer(early, world));
        const throwTick = 2 + take.walk.at(-1)!.beforeOffset;
        expect(result.verdict.passed).toBe(false);
        expect(engine.getState().playerPosition).toEqual([28, 27]);
        expect(engine.getDamageHistory().filter(({ source }) => source === 'Verzik Nylocas')).toMatchObject([
          { tick: throwTick + 7, baseDamage: 7 },
        ]);
      }
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );

  it(
    'keeps all three swings and clears every wave on both routes',
    async () => {
      if (!itemStatsAvailable()) return;
      const stats = await loadRoom();
      const lessons = TECHS.filter((lesson) => lesson.id.startsWith('verzik-p2-boak-'));
      expect(lessons).toHaveLength(10);
      for (const lesson of lessons) {
        const expected = Number(lesson.situation.baseline.seeds.openingNylocas ?? 1);
        const east = lesson.id.startsWith('verzik-p2-boak-east');
        const finish = east ? [34, 23] : [28, 27];
        const home = east ? [36, 23] : [28, 29];
        const inside = east ? [34, 25] : [30, 27];
        const step = east ? [35, 24] : [29, 28];
        const markers = lesson.placePack!.markers;
        expect(markers).toContainEqual(expect.objectContaining({ x: home[0], y: home[1] }));
        expect(markers).toContainEqual(expect.objectContaining({ x: finish[0], y: finish[1], label: '3' }));
        if (east) {
          expect(markers).toContainEqual(expect.objectContaining({ x: 32, y: 22, label: '4' }));
          expect(markers).toContainEqual(expect.objectContaining({ x: 36, y: 25, label: '2' }));
          expect(markers.some(({ x, y }) => x === 35 && y === 25)).toBe(false);
        } else {
          expect(markers).toContainEqual(expect.objectContaining({ x: 31, y: 29, label: '1' }));
        }
        const throws: number[] = [];
        for (const world of variationsOf(lesson)) {
          const engine = plainEngineFor(world, stats);
          let reachedE4 = false;
          let throwTick = 0;
          const swings: number[] = [];
          const pops: number[] = [];
          const cabbages: number[] = [];
          const walking: number[][] = [];
          const westTurn: number[][] = [];
          const take = exampleTake(world);
          if (east && expected > 1) {
            expect(take.boak.find(({ beforeOffset }) => beforeOffset === 6)?.input).toEqual({
              kind: 'walk',
              to: [36, 25],
            });
            expect(take.boak.find(({ beforeOffset }) => beforeOffset === 7)?.input).toEqual({
              kind: 'walk',
              to: [32, 22],
            });
          }
          const result = runAttempt(engine, world, scriptedPerformer(take, world), ({ sample }) => {
            const [x, y] = sample.state.playerPosition;
            if (!throwTick && sample.tick >= 3) walking.push([x, y]);
            const center = VERZIK_PHASE_TWO_CENTER[0];
            expect(east ? x >= center : x <= center, `${lesson.id}, tick ${sample.tick}`).toBe(true);
            if (x === 32 && y === 22) reachedE4 = true;
            if (
              sample.events.some(
                (event) =>
                  isEncounterVisualEvent(event) &&
                  event.projectiles.some(({ spotAnimId }) => spotAnimId === VERZIK_URNBOMB_PROJECTILE_ID),
              )
            ) {
              cabbages.push(sample.tick);
            }
            const crabs = sample.state.npcs.filter(
              (npc) =>
                npc.spawnTick === sample.tick && VERZIK_NYLOCAS.some(({ npcTypeId }) => npcTypeId === npc.npcTypeId),
            );
            if (crabs.length) {
              expect(crabs, lesson.id).toHaveLength(expected);
              if (expected === 1) expect(crabs[0].position).toEqual([31, 32]);
              throwTick = sample.tick;
              throws.push(throwTick);
              expect(cabbages).toHaveLength((throwTick - 3) / 4);
              const approaches = take.walk.filter(({ input }) => input.kind === 'action');
              expect(approaches.map(({ beforeOffset }) => beforeOffset + 2)).toEqual([...cabbages, throwTick]);
              for (const { input } of approaches) expect(input).toEqual(ATTACK);
              const expectedWalk = cabbages.flatMap((_, index) => {
                if (index === 0 || index === cabbages.length - 1) return [inside, step, home, home];
                return index === 1 ? [inside, inside, home, home] : [inside, inside, inside, home];
              });
              expect(walking, lesson.id).toEqual([...expectedWalk, inside]);
            }
            if (!east && throwTick) {
              westTurn.push([x, y]);
              if (sample.tick === throwTick + 7) {
                const north = sample.state.npcs.find(
                  (npc) => npc.spawnTick === throwTick && npc.position[0] === 31 && npc.position[1] === 30,
                );
                expect(north, lesson.id).toBeDefined();
                expect(popsOn(sample)).toBe(1);
              }
            }
            if (east && expected > 1 && throwTick && sample.tick === throwTick + 6) {
              expect(sample.state.playerPosition).toEqual([35, 24]);
            }
            if (swung(sample)) swings.push(sample.tick);
            for (let i = 0; i < popsOn(sample); i++) pops.push(sample.tick);
            expect(bouncing(sample), `${lesson.id}, tick ${sample.tick}`).toBe(false);
            if (landedOnPlayer(sample)) {
              const hits = sample.state.damageHistory.filter(
                (hit) => hit.tick === sample.tick && hit.targetId === PLAYER_ACTOR_ID,
              );
              expect(hits.map((hit) => hit.source)).toEqual(['Verzik lightning']);
            }
          });
          expect(result.verdict, lesson.id).toMatchObject({ passed: true });
          if (east) {
            expect(reachedE4, lesson.id).toBe(true);
          } else {
            // A:t28–35 supplies the west opening. Hold W1 through +4 for the solo north spawn.
            expect(westTurn.slice(0, 8)).toEqual([
              inside,
              inside,
              inside,
              [31, 29],
              [31, 29],
              [31, 28],
              [29, 26],
              finish,
            ]);
            if (expected >= 3) {
              // One click per run. The intermediate tiles are reached without a new input.
              expect(westTurn.slice(8, 16)).toEqual([
                [29, 25],
                [31, 23],
                [31, 24],
                [31, 22],
                [31, 21],
                [31, 23],
                [30, 25],
                finish,
              ]);
              expect(
                take.boak.filter(({ beforeOffset }) => beforeOffset > 7).map(({ beforeOffset }) => beforeOffset),
              ).toEqual([8, 10, 11, 13]);
              if (expected >= 4) expect(pops.at(-1)).toBe(throwTick + 16);
            }
          }
          expect(engine.getState().playerPosition, lesson.id).toEqual(finish);
          const openingSwings = [3, 8, 13].slice(0, (throwTick - 3) / 4 - 1);
          expect(swings).toEqual([...openingSwings, throwTick, throwTick + 5, throwTick + 10]);
          expect(pops, lesson.id).toHaveLength(expected);
        }
        expect(throws, lesson.id).toEqual([11, 15, 19]);
      }
    },
    REAL_CACHE_TEST_TIMEOUT_MS,
  );
});

import { afterEach, beforeEach, expect, it } from 'vitest';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import { VERZIK_PHASE_THREE_ID } from '../../../../encounters/verzik/constants';
import { saysMeleeRisk } from '../../../../encounters/verzik/mistakes';
import { distanceToHer } from '../../../../encounters/verzik/partner/steps';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { TrainingDriver } from '../../../driver';
import type { Tile } from '../../../model';
import { tileDistance } from '../../../stepMarks';
import { variationsOf, walkTo } from '../../../tech';
import { swung } from '../binding';
import lesson, { taughtRuns } from '../p3-tank-enrage.tech';
import { ATTACK, boss } from '../phase3';
import { attackTicks, followGuided, loadRoom, playExample, roomClicks, shownCounts } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  'swings on every attack of hers from three tiles clear or more, changing sides, on the count its lines and tip give',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    const [opening] = lesson.sections[0].example.flatMap(({ say }) => say ?? []);
    expect(opening).toBe('Verzik on tick 2, run on tick 3.');
    expect(lesson.tips![0].text).toContain('Verzik on 2, run on 3.');
    for (const world of variationsOf(lesson)) {
      const { engine, frames } = playExample(world, stats);
      const attacks = attackTicks(frames, VERZIK_PHASE_THREE_ID);
      expect(attacks, world.id).toEqual([5, 10, 15, 20, 25, 30, 35]);
      const swings = frames.flatMap(({ tick, sample }) => (swung(sample, VERZIK_PHASE_THREE_ID) ? [tick] : []));
      expect(swings, world.id).toEqual(attacks.map((tick) => tick + 2));
      for (const attack of attacks.slice(1)) {
        const { sample } = frames.find(({ tick }) => tick === attack - 1)!;
        expect(distanceToHer(sample.state.playerPosition, boss(sample)!.position)).toBeGreaterThanOrEqual(3);
      }
      const hits = engine.getDamageHistory().filter(({ targetId }) => targetId === PLAYER_ACTOR_ID);
      expect(hits.some(({ source }) => source === 'Verzik tornado')).toBe(false);
      expect(hits.length).toBeGreaterThan(0);

      const counts = shownCounts(world, frames);
      const clicks = roomClicks(frames);
      for (const { on, tick } of clicks) expect(counts.get(tick), `tick ${tick}`).toBe(on === 'boss' ? 2 : 3);
      const runs = clicks.flatMap(({ on, sample }) =>
        on === 'boss' ? [] : [{ on, from: sample.state.playerPosition }],
      );
      expect(runs).toHaveLength(6);
      // "About six tiles", and never on along the line of the run before.
      for (const { on, from } of runs) expect(Math.abs(tileDistance(on, from) - 6)).toBeLessThanOrEqual(1);
      const headings = runs.map(({ on, from }) => on.map((value, axis) => Math.sign(value - from[axis])).join());
      for (const [index, heading] of headings.slice(1).entries()) expect(heading).not.toBe(headings[index]);
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

it(
  'goes on for as long as the learner keeps making the runs it teaches',
  async () => {
    if (!itemStatsAvailable()) return;
    const driver = new TrainingDriver(plainEngineFor(lesson, await loadRoom()));
    let { sample } = driver.applySituation(lesson);
    let swings = 0;
    for (let tick = 1; tick <= 105; tick++) {
      const count = sample.tick < 5 ? 0 : ((sample.tick - 5) % 5) + 1;
      if (count === 2) driver.apply(ATTACK);
      if (count === 3) driver.apply(walkTo(taughtRuns(sample)[0]));
      sample = driver.advance()!;
      if (swung(sample, VERZIK_PHASE_THREE_ID)) swings += 1;
      expect(saysMeleeRisk(sample.events, PLAYER_ACTOR_ID), `tick ${sample.tick}`).toBe(false);
      expect(sample.state.damageHistory.some(({ source }) => source === 'Verzik tornado')).toBe(false);
    }
    expect(swings).toBe(20);
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

it(
  'takes a run any way that works, not only the marked one',
  async () => {
    if (!itemStatsAvailable()) return;
    const [world] = variationsOf(lesson);
    const { holds, skipped } = followGuided(world, await loadRoom());
    expect(skipped).toEqual([]);
    // From the south of her, with the tornado to the east.
    const { from, marked, refuses } = holds.find(({ tick }) => tick === 17)!;
    expect([from, marked]).toEqual([
      [35, 21],
      [29, 24],
    ]);
    const ways: readonly (readonly [Tile, RegExp | null])[] = [
      [[29, 18], null],
      [[35, 15], null],
      [[41, 16], null],
      [[33, 21], /melee range/],
      [[35, 29], /not under her/],
      [[39, 21], /tornado|melee range/],
    ];
    for (const [tile, why] of ways) {
      if (why === null) expect(refuses(tile), String(tile)).toBeNull();
      else expect(refuses(tile), String(tile)).toMatch(why);
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

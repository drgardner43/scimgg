import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  VERZIK_PHASE_THREE_ID,
  VERZIK_TORNADO_NPC_ID,
  VERZIK_WEB_NPC_ID,
} from '../../../../encounters/verzik/constants';
import { runTile } from '../../../../encounters/verzik/partner/webRun';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { itemStatsAvailable, plainEngineFor, saveArena } from '../../../__tests__/testEngine';
import { exampleTake, runAttempt, scriptedPerformer } from '../../../driver';
import { swung } from '../binding';
import lesson from '../p3-webs.tech';
import { SPIN } from '../webs';
import { loadRoom, playExample, roomClicks } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
});
afterEach(() => restore());

it(
  "runs the team's lap round the webs before the tornadoes come out",
  async () => {
    if (!itemStatsAvailable()) return;
    const engine = plainEngineFor(lesson, await loadRoom());
    let webs = 0;
    const { verdict } = runAttempt(engine, lesson, scriptedPerformer(exampleTake(lesson), lesson), ({ sample }) => {
      const { npcs, playerPosition } = sample.state;
      expect(playerPosition, `tick ${sample.tick}`).toEqual(runTile(SPIN, sample.tick));
      expect(npcs.some(({ npcTypeId }) => npcTypeId === VERZIK_TORNADO_NPC_ID)).toBe(false);
      webs += npcs.filter(({ npcTypeId }) => npcTypeId === VERZIK_WEB_NPC_ID).length;
    });
    expect(verdict).toMatchObject({ passed: true });
    expect(webs).toBeGreaterThan(0);
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

it(
  'swings from the middle of each side, turns the marked corners, and pauses only after the first swing',
  async () => {
    if (!itemStatsAvailable()) return;
    const { frames } = playExample(lesson, await loadRoom());
    const swings = frames.filter(({ sample }) => swung(sample, VERZIK_PHASE_THREE_ID));
    // Clockwise from the south: the middle of a side, then the corner after it.
    const places = lesson.places!;
    const [sides, corners] = [0, 1].map((side) => places.filter((_, index) => index % 2 === side));
    expect(lesson.placeLabels).toEqual(['South', 'SW', 'West', 'NW', 'North', 'NE', 'East', 'SE']);
    const swungFrom = swings.map(({ sample }) => sample.state.playerPosition);
    expect(swungFrom).toHaveLength(6);
    expect(swungFrom).toEqual([...sides, ...sides.slice(0, 2)]);
    const runs = roomClicks(frames).filter(({ on }) => on !== 'boss');
    // From the south, round the whole circuit and on to the west again.
    const circuit = [...places.slice(1), places[0]];
    expect(runs.map(({ on }) => on)).toEqual([...circuit, ...circuit.slice(0, 2)]);
    const turns = runs.filter(({ on }) => corners.some((tile) => String(tile) === String(on)));
    expect(turns.map(({ tick }, index) => tick - swings[index].tick)).toEqual([1, 0, 0, 0, 0]);
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

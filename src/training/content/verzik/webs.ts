import { VERZIK_PLAYER_START, VERZIK_WEB_ANCHOR, VERZIK_WEB_NPC_ID } from '../../../encounters/verzik/constants';
import { WEB_LIFETIME } from '../../../encounters/verzik/hazards';
import { runTile } from '../../../encounters/verzik/partner/webRun';
import { VERZIK_START_KEY, VERZIK_WEBS_HP_KEY } from '../../../encounters/verzik/VerzikEncounter';
import type { OffsetInput, ProjectedMove, Sample, Situation, TickInput, Tile } from '../../model';
import { beforeOffset, beforeTick, decision, walkTo } from '../../tech';
import { sameTile, tileAim } from './binding';
import { ATTACK, CLICK_VERZIK, phaseThree } from './phase3';

/** The tick she starts spinning on in the Webs start, and the learner's first swing. */
export const SPIN = 6;
/** Where she spins. */
export const HER: Tile = [VERZIK_WEB_ANCHOR[0], VERZIK_WEB_ANCHOR[1]];
export const WEB_TILES = {
  south: [VERZIK_PLAYER_START[0], VERZIK_PLAYER_START[1]],
  southwest: [28, 20],
  west: [28, 24],
  northwest: [28, 28],
  north: [32, 28],
  northeast: [36, 28],
  east: [36, 24],
  southeast: [36, 20],
} as const satisfies Record<string, Tile>;
export type WebTile = keyof typeof WEB_TILES;

/** One side of the run: a corner, then the middle of the side, then the swing. */
const LEGS = [
  ['southwest', 'west'],
  ['northwest', 'north'],
  ['northeast', 'east'],
  ['southeast', 'south'],
] as const satisfies readonly (readonly [WebTile, WebTile])[];
const LEG = 5;
/** Ticks of running from one marked tile to the next. */
const RUN = 2;

const CORNER_MIDDLE_SWING = 'Corner, middle, swing.';
/** What the example says on each side: on the run to the corner, and on the run to the middle. */
const LINES: readonly { readonly corner?: string; readonly side?: string }[] = [
  { corner: CORNER_MIDDLE_SWING, side: CORNER_MIDDLE_SWING },
  { corner: 'Click the corner as you swing.' },
  {},
  { side: 'Click her as you reach the middle.' },
  { corner: 'Back west for the last swing.' },
];

const legs = Array.from({ length: 5 }, (_, index) => {
  const [corner, side] = LEGS[index % LEGS.length];
  // She is still for the first swing: the run starts a tick later than after the others.
  return { corner, side, swing: SPIN + 1 + LEG * (index + 1), says: LINES[index] };
});
export const swings = [SPIN, ...legs.map(({ swing }) => swing)];
/** The second swing from the west, a lap after the first. */
export const SECOND_WEST = legs[4].swing;

const isCorner = (place: WebTile) => LEGS.some(([corner]) => corner === place);

const runTo = (place: WebTile) => (isCorner(place) ? `Run to the ${place} corner.` : `Run to the ${place} side.`);

/** The run's inputs, by the tick each lands on. */
const run = [
  { tick: SPIN, input: ATTACK, prompt: 'Click Verzik before she spins.', say: 'Swing, wait one tick, run.' },
  ...legs.flatMap(({ corner, side, swing, says }) => [
    { tick: swing - 4, input: walkTo(WEB_TILES[corner]), prompt: runTo(corner), say: says.corner ?? null },
    { tick: swing - 2, input: walkTo(WEB_TILES[side]), prompt: runTo(side), say: says.side ?? null },
    { tick: swing, input: ATTACK, prompt: CLICK_VERZIK, say: null },
  ]),
];

/** The whole run, for a section that starts on tick `start`. */
export const runExample = (start: number): OffsetInput[] =>
  run.map(({ tick, input, prompt, say }) => decision(prompt, beforeOffset(tick - start, input), say));

/** The run up to and including tick `through`, as inputs of a situation's prefix. */
export const runPrefix = (through: number): TickInput[] =>
  run.flatMap(({ tick, input }) => (tick <= through ? [beforeTick(tick, input)] : []));

export function webSituation(setup: {
  readonly seed: number;
  readonly hp: string;
  readonly mechanics?: Situation['baseline']['mechanics'];
  readonly prefix?: readonly TickInput[];
  readonly throughTick: number;
}): Situation {
  const { seed, hp, mechanics, prefix, throughTick } = setup;
  return phaseThree({
    mechanics: { [VERZIK_START_KEY]: 'webs', [VERZIK_WEBS_HP_KEY]: hp, ...mechanics },
    seed,
    start: WEB_TILES.south,
    prefix,
    throughTick,
  });
}

/**
 * A step of the run: the next marked tile in two ticks. Asked only of a learner who is on the route, since
 * the webs land behind it and the marked tiles can lead a learner who is off it into one.
 */
export function webRunAim(sample: Sample, instruction: string, tile: Tile, check: string) {
  if (!sameTile(sample.state.playerPosition, runTile(SPIN, sample.tick)))
    return { kind: 'not-applicable', reason: "You're off the marked route. Keep moving clear of the webs." } as const;
  const lands = sample.tick + RUN;
  const aim = tileAim(instruction, tile, lands, check);
  const webs = sample.state.npcs.filter(({ npcTypeId }) => npcTypeId === VERZIK_WEB_NPC_ID);
  /** Whether a web binds whoever is on `at` after `tick`: all on one tile go with the first, and it binds a tick later. */
  const binds = (at: Tile, tick: number) => {
    const landed = webs.flatMap(({ position, spawnTick }) => (sameTile(position, at) ? [spawnTick ?? tick] : []));
    return landed.length > 0 && Math.min(...landed) + WEB_LIFETIME > tick + 1;
  };
  return {
    ...aim,
    answeredBy: (move: ProjectedMove) =>
      binds(move.at(lands - 1), lands - 1) || binds(move.at(lands), lands)
        ? ({ accepted: false, reason: 'That click runs you into a web.' } as const)
        : aim.answeredBy(move),
  };
}

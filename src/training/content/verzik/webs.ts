import { playerMoveAutopath } from '../../../core/movement';
import { VERZIK_PHASE_THREE_SIZE, VERZIK_PLAYER_START, VERZIK_WEB_ANCHOR } from '../../../encounters/verzik/constants';
import { WEB_SPIN } from '../../../encounters/verzik/hazards';
import { runTile } from '../../../encounters/verzik/partner/webRun';
import { VERZIK_START_KEY, VERZIK_WEBS_HP_KEY } from '../../../encounters/verzik/VerzikEncounter';
import type {
  GroundClickAim,
  Hazard,
  OffsetInput,
  Outcome,
  ProjectedMove,
  Sample,
  Situation,
  TickInput,
  Tile,
} from '../../model';
import { beforeOffset, beforeTick, decision, walkTo } from '../../tech';
import { type Footprint, NOT_THE_MARK, sameTile, swingsFrom } from './binding';
import { ATTACK, boss, CLICK_VERZIK, DRAWS_HER, depthUnder, holdsHer, phaseThree } from './phase3';

/** The tick she starts spinning on in the Webs start, and the learner's first swing. */
export const SPIN = 6;
/** Where she spins. */
export const HER: Tile = [VERZIK_WEB_ANCHOR[0], VERZIK_WEB_ANCHOR[1]];
const HALF = (VERZIK_PHASE_THREE_SIZE - 1) / 2;
const CENTER: Tile = [HER[0] + HALF, HER[1] + HALF];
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
/** The side of her each swing comes from. */
export const SWING_SIDES: readonly WebTile[] = ['south', ...legs.map(({ side }) => side)];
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

const fromCenter = ([x, y]: Tile): Tile => [x - CENTER[0], y - CENTER[1]];
/** Whether going from one tile to another, less than half a lap apart, goes counterclockwise around her. */
function turnsBack(from: Tile, to: Tile): boolean {
  const [[x, y], [toX, toY]] = [fromCenter(from), fromCenter(to)];
  return x * toY - y * toX > 0;
}
/** Whether `tile` is out past that side of her, corners included. */
function isOut([x, y]: Tile, side: WebTile, { position: [herX, herY] }: Footprint): boolean {
  const [outX, outY] = fromCenter(WEB_TILES[side]).map(Math.sign);
  return (x - herX - HALF) * outX + (y - herY - HALF) * outY > HALF;
}

/** `hit`, which has to come from that side of her as well. */
export const hitFrom = (side: WebTile, hit: Outcome): Outcome => ({
  ...hit,
  observe: (sample, context) => {
    const result = hit.observe(sample, context);
    const her = boss(sample);
    if (!result?.passed || !her || isOut(sample.state.playerPosition, side, her)) return result;
    return { passed: false, reason: `That hit should come from the ${side}.` };
  },
});

const WRONG_WAY = 'Go clockwise, like the rest of your team.';

/** A learner running the other way round while she spins. One who only steps back is still on the team's side of her. */
export const direction: Hazard = {
  name: 'Direction',
  observe: ({ tick, state }) => {
    if (tick < SPIN || tick > SPIN + WEB_SPIN) return null;
    const [[x, y], [teamX, teamY]] = [state.playerPosition, runTile(SPIN, tick)].map(fromCenter);
    const apart = x * teamX + y * teamY < 0;
    return apart && turnsBack(state.playerPreviousPosition, state.playerPosition) ? WRONG_WAY : null;
  },
};

/** The end of a run, where no more corners follow and few webs are left to land. */
export interface RunEnd {
  /** The tick of its last hit, and the side that comes from. */
  readonly hit: number;
  readonly side: WebTile;
  /** Tiles that turn the last corner as safely as the marked one. */
  readonly corner: readonly Tile[];
}

/**
 * A step of the run, in two ticks: the next corner, or level with the middle of the next side and near enough to swing
 * from there. Both are exact while more corners follow, since a learner a tile behind can be caught by a web. The last
 * corner has others, and the last hit can come from any tile of its side the learner is still running on to (facts
 * spec, Webs and yellow pools). Asked only of a learner who is on the run, since the webs land behind it.
 */
export function webRunAim(sample: Sample, instruction: string, check: string, end: RunEnd) {
  const { tick, state } = sample;
  const here = state.playerPosition;
  const her = boss(sample);
  const lands = tick + RUN;
  const last = lands === end.hit - 1;
  // A learner who set off without the wait is a tick ahead all the way round.
  const onRun = [runTile(SPIN, tick), runTile(SPIN, tick + 1), ...(last ? end.corner : [])];
  if (!her || !onRun.some((tile) => sameTile(here, tile)))
    return { kind: 'not-applicable', reason: "You're off the marked route. Keep moving clear of the webs." } as const;
  const mark = runTile(SPIN, lands);
  const corner = fromCenter(mark).every((away) => away !== 0);
  const corners = [mark, ...(lands + RUN === end.hit - 1 ? end.corner : [])];
  const wrong = (tile: Tile, before: Tile): string | null => {
    if (turnsBack(here, tile)) return WRONG_WAY;
    if (corner) return corners.some((turn) => sameTile(turn, tile)) ? null : NOT_THE_MARK;
    const out = swingsFrom(tile, her);
    if (!last) return out !== null && sameTile(out, mark) ? null : NOT_THE_MARK;
    // Once the spin is over she steps after them, unless they are beside her or click her from under her.
    if (lands >= SPIN + WEB_SPIN && !holdsHer(tile, her) && depthUnder(tile, her) < 0) return DRAWS_HER;
    if (out === null || !isOut(out, end.side, her)) return NOT_THE_MARK;
    return sameTile(tile, before) || sameTile(out, before) ? 'A web could catch you if you stop there.' : null;
  };
  return {
    instruction,
    readsThrough: lands,
    checks: [check],
    marks: [mark],
    answeredBy: (move) => {
      const at = roundHer(move, lands);
      const reason = wrong(at(lands), at(lands - 1));
      return reason === null ? { accepted: true } : { accepted: false, reason };
    },
  } satisfies GroundClickAim;
}

/** Where a click takes the learner through tick `through`: she blocks the way while she spins, and the path goes round. */
function roundHer({ tellTick, from, to, ticks }: ProjectedMove, through: number): ProjectedMove['at'] {
  const running = ticks.some(({ steps }) => steps.length > 1);
  const [minX, minY] = HER;
  const her = { minX, minY, maxX: minX + 2 * HALF, maxY: minY + 2 * HALF };
  const on: Tile[] = [from];
  for (let tick = tellTick + 1; tick <= through; tick++) {
    const spinning = tick < SPIN + WEB_SPIN;
    on.push(playerMoveAutopath([...on.at(-1)!], [...to], running, spinning ? her : undefined).position);
  }
  return (tick) => on[tick - tellTick];
}

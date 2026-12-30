import { chebyshevDistance } from '../../../core/coordinates';
import { reachesInOneTick } from '../../../core/movement';
import { VERZIK_PHASE_THREE_SIZE, VERZIK_TORNADO_NPC_ID } from '../../../encounters/verzik/constants';
import { ENRAGE_INTERVAL, TORNADO_FIRST_STEP, tornadoCatches } from '../../../encounters/verzik/hazards';
import type { Comparability, GroundClickAim, Guidance, Hazard, OffsetInput, Sample, Tile, Tip } from '../../model';
import { beforeOffset, decision, walkTo } from '../../tech';
import { besideFrom, type Footprint, landingAim, sameTile } from './binding';
import {
  ATTACK,
  boss,
  CLICK_UNDER,
  CLICK_VERZIK,
  DRAWS_HER,
  depthUnder,
  holdsHer,
  meleeRisk,
  NOT_UNDER,
  swingCheck,
  tornado,
  webBinds,
} from './phase3';

/**
 * Pogtank, the one loop Pogtank and Pogwebs share: from her corner step two tiles straight in under her, click her
 * (the attack takes the player back out on the next side), and run that side to its far corner. The same three rules
 * go either way around. Tiles here are counted from her south-west one.
 */
const LAST = VERZIK_PHASE_THREE_SIZE - 1;
const RUN_TO_CORNER = 'Run to the next corner.';
/** How far under her a click on her still swings on the next tick: its run out is two tiles a tick. */
const DEEPEST = 1;
/** The tiles under her that an attack comes out from in time, in her tiles. */
const beneath = Array.from(
  { length: VERZIK_PHASE_THREE_SIZE ** 2 },
  (_, index): Tile => [index % VERZIK_PHASE_THREE_SIZE, Math.floor(index / VERZIK_PHASE_THREE_SIZE)],
).filter(([x, y]) => Math.min(x, y, LAST - x, LAST - y) <= DEEPEST);
/** Farther from it than this, the learner is still on the run or has turned back. */
const NEAR_CORNER = 2;

const clamp = (value: number) => Math.min(Math.max(value, 0), LAST);
/** Two tiles straight in from beside her. */
const stepIn = ([x, y]: Tile): Tile => {
  const inward = (value: number) => (value < 0 ? value + 2 : value > LAST ? value - 2 : value);
  return [clamp(inward(x)), clamp(inward(y))];
};
/** The far corner of the side a tile beside her is on. */
const farCorner = ([x, y]: Tile): Tile => {
  const far = (value: number) => (2 * value > LAST ? 0 : LAST);
  return x < 0 || x > LAST ? [x, far(y)] : [far(x), y];
};
/** The corners the example runs to, clockwise from the northeast. */
const CORNERS: readonly Tile[] = [
  [LAST, LAST + 1],
  [LAST + 1, 0],
  [0, -1],
  [-1, LAST],
];

const onFloor = ([bx, by]: Tile, [x, y]: Tile): Tile => [bx + x, by + y];
const fromHer = ([bx, by]: Tile, [x, y]: Tile): Tile => [x - bx, y - by];

/** The tile beside her, in her tiles, that a learner on `tile` is on, is nearest to, or would come out on from under her. */
function besideHer(her: Footprint, tile: Tile): Tile {
  if (depthUnder(tile, her) >= 0) return fromHer(her.position, besideFrom(tile, her));
  const [x, y] = fromHer(her.position, tile).map((value) => Math.min(Math.max(value, -1), LAST + 1));
  return [x, y];
}
const nextUnder = (sample: Sample): Tile | null => {
  const her = boss(sample);
  return her ? onFloor(her.position, stepIn(besideHer(her, sample.state.playerPosition))) : null;
};
const nextCorner = (sample: Sample): Tile | null => {
  const her = boss(sample);
  return her ? onFloor(her.position, farCorner(besideHer(her, sample.state.playerPosition))) : null;
};

/** Whether the tornado reaches a learner who is on `target(after)` after each tick, on a tick up to `through`. */
function caught(sample: Sample, through: number, target: (after: number) => Tile): boolean {
  const { tick, state } = sample;
  return state.npcs.some((npc) => {
    if (npc.npcTypeId !== VERZIK_TORNADO_NPC_ID) return false;
    // The first ones came out before the loop, so one that has yet to step replaces one that has hit.
    const stepsFrom = Math.max(tick + 1, (npc.spawnTick ?? 0) + TORNADO_FIRST_STEP.respawn);
    for (let next = tick + 1; next <= through; next++) {
      if (tornadoCatches({ tile: npc.position, stepsFrom }, tick, next, target(next - 1), target)) return true;
    }
    return false;
  });
}

/** Two tiles a tick along the side from `from` to `to`, `ticks` ticks in. */
const alongSide = ([x, y]: Tile, [toX, toY]: Tile, ticks: number): Tile => {
  const run = (from: number, to: number) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), 2 * ticks);
  return [run(x, toX), run(y, toY)];
};

/** What the example says on a lap's three clicks. */
export interface LapLines {
  readonly under?: string;
  readonly click?: string;
  readonly corner?: string;
}
/** On both, it stays up from the step under until the run. */
const RHYTHM = 'Under, Verzik, next corner.';
export const RHYTHM_LAP: LapLines = { under: RHYTHM, corner: RHYTHM };

/** The loop's `count` swings from tick `first` on, for a section that starts on tick `start`, with her on `at`. */
export function pogtankLoop(loop: {
  readonly start: number;
  readonly first: number;
  readonly count: number;
  readonly at: Tile;
  /** The first swing comes a cycle before her first attack: its two clicks are taught apart. `missed`: without it. */
  readonly beforeHerAttack?: { readonly missed: string };
  /** The tick the learner already runs to the first corner on, as from the second on: with an attack of hers. */
  readonly runsFrom?: number;
  /** Its laps' lines, in order: a lap past the last says nothing. */
  readonly says: readonly LapLines[];
}) {
  const { start, first, count, at, beforeHerAttack, runsFrom = first - 2, says } = loop;
  const swings = Array.from({ length: count }, (_, index) => first + index * ENRAGE_INTERVAL);
  const corners = CORNERS.map((corner) => onFloor(at, corner));
  const opening = beforeHerAttack && {
    under: 'Click under Verzik to start Pogtank.',
    click: 'Click Verzik with your Scythe.',
  };
  const example = swings.flatMap((tick, index): OffsetInput[] => {
    const under = stepIn(fromHer(at, corners[index % corners.length]));
    const offset = tick - start;
    const prompts = (index === 0 && opening) || { under: CLICK_UNDER, click: CLICK_VERZIK };
    const say = says[index] ?? {};
    return [
      decision(prompts.under, beforeOffset(offset - 1, walkTo(onFloor(at, under))), say.under ?? null),
      decision(prompts.click, beforeOffset(offset, ATTACK), say.click ?? null),
      ...(index < count - 1
        ? [
            decision(
              RUN_TO_CORNER,
              beforeOffset(offset + 1, walkTo(corners[(index + 1) % corners.length])),
              say.corner ?? null,
            ),
          ]
        : []),
    ];
  });
  const checks = swings.map((tick, index) =>
    swingCheck(
      `Scythe swing ${index + 1}`,
      (index === 0 && beforeHerAttack?.missed) || 'You missed a Scythe swing in the five-tick rhythm.',
      tick,
    ),
  );
  /** Which of the three clicks comes after this sample: the step under, the attack or the run; null for none. */
  const beat = ({ tick }: Sample) =>
    tick < runsFrom || tick > swings.at(-1)! ? null : (tick + 2 - first + ENRAGE_INTERVAL) % ENRAGE_INTERVAL;
  const onSide = (sample: Sample, on: number, tile: Tile | null) => (beat(sample) === on && tile ? [walkTo(tile)] : []);
  /** The tick of the attack she makes with the first or a later swing of the loop. */
  const attacked = checks.slice(opening ? 1 : 0).map(({ name }) => name);
  const tips: Tip[] = [
    ...(opening
      ? [
          {
            text: 'Click two tiles straight under her from NE.',
            decisions: [opening.under],
            checks: [],
            follow: (sample: Sample) => (sample.tick + 2 === first ? onSide(sample, 0, nextUnder(sample)) : []),
          },
          {
            text: "Click Verzik now. You'll swing before her first attack.",
            decisions: [opening.click],
            checks: [checks[0].name],
            follow: (sample: Sample) => (sample.tick + 1 === first ? [ATTACK] : []),
          },
        ]
      : []),
    {
      text: 'From the corner, click two tiles straight under her.',
      decisions: [CLICK_UNDER],
      checks: [meleeRisk.name],
      follow: (sample) => (opening && sample.tick < first ? [] : onSide(sample, 0, nextUnder(sample))),
    },
    {
      text: 'Click her right after stepping under. That keeps her still.',
      decisions: [CLICK_VERZIK],
      checks: attacked,
      follow: (sample) => (beat(sample) === 1 && !(opening && sample.tick < first) ? [ATTACK] : []),
    },
    {
      text: 'As you swing, click the far corner of this side.',
      decisions: [RUN_TO_CORNER],
      checks: [tornado.name],
      follow: (sample) => onSide(sample, 2, nextCorner(sample)),
    },
  ];

  /**
   * What is wrong with stepping to `tile` under her on tick `lands`, having been on `before(after)` after each tick
   * until then: the attack made from it has to come out ahead of the tornado, all along the side it comes out on.
   */
  const wrongUnder = (sample: Sample, tile: Tile, lands: number, before: (after: number) => Tile): string | null => {
    const verzik = boss(sample)!;
    const depth = depthUnder(tile, verzik);
    if (depth < 0) return NOT_UNDER;
    if (depth > DEEPEST) return "That's too far under her to swing on the next tick.";
    const her = verzik.position;
    const out = besideHer(verzik, tile);
    // The webs still lie where the learner has come from.
    if (opening && lands < first && !sameTile(onFloor(at, farCorner(out)), corners[1]))
      return "You'd come out beside the webs. Click two tiles straight in.";
    const chased = caught(sample, lands + ENRAGE_INTERVAL, (after) =>
      after < lands
        ? before(after)
        : after === lands
          ? tile
          : onFloor(her, alongSide(out, farCorner(out), after - lands - 1)),
    );
    return chased ? "You'd come out beside the tornado. Click two tiles straight in." : null;
  };
  const underAim = (sample: Sample, instruction: string): GroundClickAim | undefined => {
    if (!boss(sample)) return undefined;
    const mark = nextUnder(sample);
    const lands = sample.tick + 1;
    return landingAim({
      instruction,
      lands,
      checks: [meleeRisk.name],
      refuse: (tile) => wrongUnder(sample, tile, lands, () => sample.state.playerPosition),
      marks: mark ? [mark] : [],
    });
  };
  /** The run to the far corner, or to a tile near it with a good step under her of its own. */
  const cornerAim = (sample: Sample, instruction: string, lands: number): GroundClickAim | undefined => {
    const corner = nextCorner(sample);
    const verzik = boss(sample);
    if (!corner || !verzik) return undefined;
    return {
      instruction,
      readsThrough: lands,
      checks: [tornado.name],
      marks: [corner],
      answeredBy: (move) => {
        const refuse = (reason: string) => ({ accepted: false, reason }) as const;
        if (caught(sample, lands + 1, move.at)) return refuse('The tornado would catch you on the way.');
        const from = move.at(lands);
        for (let tick = sample.tick + 1; tick <= lands; tick++)
          if (webBinds(sample, move.at(tick), tick)) return refuse('That click runs you into a web.');
        if (chebyshevDistance([...from], [...corner]) > NEAR_CORNER)
          return refuse("That click won't get you to the next corner in time.");
        for (let tick = sample.tick + 1; tick <= lands; tick++)
          if (!holdsHer(move.at(tick), verzik)) return refuse(DRAWS_HER);
        const steps = beneath.filter((tile) => reachesInOneTick([...from], [...onFloor(verzik.position, tile)], true));
        if (steps.length === 0) return refuse("From there, you couldn't step under Verzik in time.");
        return steps.some((tile) => wrongUnder(sample, onFloor(verzik.position, tile), lands + 1, move.at) === null)
          ? { accepted: true }
          : refuse("From there, you'd get caught on the next side.");
      },
    };
  };
  /** Judged from where the learner is, whichever way around they go. */
  const aim: NonNullable<Guidance['groundClickAim']> = ({ sample, input }) => {
    if (beat(sample) === 0) return underAim(sample, input.decision!);
    // In time to step under a tick before the next swing.
    const next = swings.find((tick) => tick > sample.tick + 1);
    return next === undefined ? undefined : cornerAim(sample, input.decision!, next - 2);
  };
  const hasMoved = (sample: Sample) => {
    // Her step toward the player as she first attacks is what puts her on `at`.
    if (sample.tick < start) return null;
    const verzik = boss(sample);
    return verzik && !sameTile(verzik.position, at) ? 'Verzik moved.' : null;
  };
  const moved: Hazard = {
    name: 'Verzik moved',
    reminder: { advice: 'Click Verzik right after stepping under to keep her still.' },
    observe: hasMoved,
  };
  // The example loops round where she stands: once she has moved it shows another loop.
  const comparability: Comparability = { diverged: hasMoved };
  return { swings, corners, example, checks, tips, aim, moved, comparability };
}

import { getPresetById } from '../../../data/tilePackPresets';
import { VERZIK_PHASE_TWO_CENTER } from '../../../encounters/verzik/constants';
import { PHASE_TWO_INTERVAL, PHASE_TWO_OPENING_DELAY } from '../../../encounters/verzik/hazards';
import type { Hazard, OffsetInput, Sample, Tech, Tile, Tip } from '../../model';
import { beforeOffset, decision, walkTo } from '../../tech';
import {
  ATTACK,
  attackGuidance,
  avoid,
  bouncing,
  knockedBack,
  opening,
  popChecks,
  purpleThrow,
  situation,
  swingChecks,
  swingOffsets,
  swung,
  waveTick,
} from './binding';

// The two supplied P2 presets are also the source of the numbered clicks in each lesson.
function standardRoute(side: 'east' | 'west') {
  const pack = getPresetById(`verzik_boak_p2_${side}`);
  if (!pack) throw new Error(`Missing the ${side} Boak pack`);
  const prefix = side === 'east' ? 'E' : 'W';
  const tiles: Record<string, Tile> = {};
  for (const { x, y, label } of pack.markers) {
    if (label) tiles[prefix + label] = [x, y];
  }
  return { pack, tiles };
}

const westRoute = standardRoute('west');
const eastRoute = standardRoute('east');

// A dash is a tick with no new click, including ticks spent running.
// A:t28–35 and N:t124–131 show the hold before W1. For the solo north spawn, waiting
// on W1 through +4 keeps the add one tile farther north when it lights its fuse.
const westOpening = ['attack', '-', '-', 'W1', '-', 'attack', 'W2', 'W3'];
const westReturn = [...westOpening, 'W4', 'attack', '-', 'W3', '-'];
// From W3 a single run passes (29,25) on the way to (31,23). Returning to W4
// here draws the eastern add into the return path. Keep running south after swing three.
const westCrowd = [...westOpening, 'south', '-', 'attack', 'edge', '-', 'W3', '-', '-', '-'];
const eastOpening = ['attack', 'E1', 'E2', 'E3', 'attack', '-'];
const eastCrowd = [...eastOpening, 'E2', 'E4', '-', '-', 'attack', 'SE', '-', '-', 'E3', '-'];
const routes = {
  west: {
    pack: westRoute.pack,
    start: [28, 29],
    step: [29, 28],
    direction: 'northwest',
    tiles: {
      ...westRoute.tiles,
      // Extra dodges for the larger practice waves are only shown as timed steps.
      south: [31, 23],
      edge: [31, 21],
    },
    waves: [
      { layout: 0, pops: [7], steps: westReturn },
      { layout: 1, pops: [7, 10], steps: westReturn },
      { layout: 1, pops: [7, 10, 13], steps: westCrowd.slice(0, -1) },
      { layout: 0, pops: [7, 10, 13, 16], steps: westCrowd },
      { layout: 1, pops: [7, 10, 10, 13, 16], steps: westCrowd },
    ],
  },
  east: {
    pack: eastRoute.pack,
    start: [36, 23],
    step: [35, 24],
    direction: 'southeast',
    tiles: {
      ...eastRoute.tiles,
      SE: [37, 19],
    },
    waves: [
      { layout: 0, pops: [10], steps: [...eastOpening, 'E2', '-', 'E4', '-', 'attack', 'E3'] },
      { layout: 1, pops: [13, 13], steps: eastCrowd },
      { layout: 1, pops: [9, 13, 13], steps: eastCrowd },
      { layout: 0, pops: [9, 13, 13, 14], steps: eastCrowd },
      { layout: 1, pops: [9, 13, 13, 13, 14], steps: eastCrowd },
    ],
  },
} as const;

const sameTile = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];
const stepName = (offset: number) => `Boak step ${offset}`;
const firstAttack = 'Click Verzik on her throw.';
const returnAttack = 'Click Verzik for your next swing.';

function routeNotes(side: keyof typeof routes, count: number) {
  const east = side === 'east';
  const turn = east ? 'south' : 'north';
  const finish = east
    ? count === 1
      ? 'Run to tile 2, turn to 4, swing, then return to 3.'
      : 'Click 2, then 4 next tick. After the third swing, clear the blasts to the southeast and return to tile 3.'
    : count < 3
      ? 'Run to 4, swing, then return to tile 3.'
      : 'Run south from 3, swing, then run south again and return to 3.';
  return {
    about: `Turn ${turn} and pop ${count === 1 ? 'the north Nylocas' : `all ${count} Nylocas`} while swinging every five ticks. ${finish}`,
    summary: east
      ? `Step back after the purple throw. Turn south. ${finish}`
      : `Swing on purple. Wait two ticks, then click 1. Hold one tick and click Verzik. Run to 2, then 3. ${finish}`,
  };
}

// Practice starts with two full cycles, then picks one of three turns for the first purple.
const openings = [2, 3, 4];

function walkIn({ start, step, direction }: (typeof routes)[keyof typeof routes], turns: number) {
  const beats: OffsetInput[] = [];
  for (let turn = 0; turn < turns; turn++) {
    const offset = turn * PHASE_TWO_INTERVAL + 1;
    // The five-tick Scythe falls one tick further behind each four-tick throw.
    // Leave early on the last cabbage so the Scythe is ready for purple.
    const leaveEarly = turn === turns - 1;
    const cue = leaveEarly ? 'Step back while your Scythe is on cooldown.' : `Swing, then move ${direction}.`;
    beats.push(decision(firstAttack, beforeOffset(offset, ATTACK), cue));
    const stepBack = turn === 0 || leaveEarly;
    if (stepBack) {
      // Running straight back would put us on the cabbage's target when it lands.
      beats.push(decision(`Step ${direction}.`, beforeOffset(offset + 1, walkTo(step)), null));
    }
    const returnOffset = stepBack ? offset + 2 : offset + turn + 1;
    beats.push(decision('Return to the starting tile.', beforeOffset(returnOffset, walkTo(start)), null));
  }
  beats.push(decision(firstAttack, beforeOffset(turns * PHASE_TWO_INTERVAL + 1, ATTACK), null));
  return beats;
}

export function boak(side: keyof typeof routes, count = 1): Omit<Tech, 'goalVersion'> {
  const route = routes[side];
  const wave = route.waves[count - 1];
  const tiles: Record<string, Tile> = route.tiles;
  const notes = routeNotes(side, count);
  const east = side === 'east';
  const shortWest = !east && count < 3;
  const westCrowdRun = !east && count >= 3;
  const quickTurn = east && count > 1;
  const turnOffset = 3;
  const { start, direction } = route;
  const plans = openings.map((turns) => ({
    name: `${turns} cabbages before the purple throw`,
    situation: situation(start, count, wave.layout, turns + 1),
    example: { walk: walkIn(route, turns) },
  }));
  // A run can take several ticks. The marker and the judge use the same arrival tick.
  const runTicks: Record<number, number> = east
    ? count === 1
      ? { 6: 2, 8: 2 }
      : { 7: 2, 11: 3, 14: 2 }
    : shortWest
      ? { 11: 2 }
      : { 8: 2, 11: 2, 13: 3 };
  const landingOffset = (offset: number) => offset + (runTicks[offset] ?? 1) - 1;
  // After swing two, the larger waves need the E4 click one tick into the run to E2.
  // The player passes through the diagonal walk tile before changing direction.
  const landingTile = (offset: number, target: Tile) => (quickTurn && offset === 6 ? route.step : target);
  const turnAttack = east ? 'Click Verzik from tile 3.' : 'Click Verzik now from tile 1.';
  const finish = east ? 'E3' : 'W3';
  const finishOffset = wave.steps.lastIndexOf(finish);
  const turnCue = east ? 'Turn south. Click Verzik on tile 3.' : 'Click 1. Hold one tick.';
  const finishPrompt = 'Return to tile 3.';
  const moves = wave.steps.flatMap((label, index) =>
    label === 'attack' || label === '-' ? [] : [{ offset: index, tile: tiles[label] }],
  );
  const example: OffsetInput[] = [];
  const sinceThrow = (sample: Sample) => sample.tick - (waveTick(sample) ?? Infinity);
  const turnPrompt = east ? 'Turn south to tile 3.' : 'Click tile 1 now.';
  const firstMove = 'Step back to tile 1.';
  const tips: Tip[] = [
    {
      text: shortWest
        ? 'Click from 4 to reach melee range for your third swing.'
        : 'Click now. Your third swing lands five ticks after the second.',
      decisions: [returnAttack],
      checks: ['Scythe swing 3'],
      follow: (sample) => (sinceThrow(sample) === (shortWest ? 8 : 9) ? [ATTACK] : []),
    },
    {
      text: east
        ? 'Click on arrival at tile 3. Your Scythe swings on the next tick.'
        : 'You held 1 for one tick. Click now to keep the Nylocas north.',
      decisions: [turnAttack],
      checks: ['Scythe swing 2'],
      follow: (sample) => (sinceThrow(sample) === (east ? 3 : 4) ? [ATTACK] : []),
    },
  ];
  if (east) {
    tips.push({
      text: 'Verzik checks your tile before you move. Leave melee range now.',
      decisions: [firstMove],
      checks: [stepName(1)],
      follow: (sample) => (swung(sample) && sinceThrow(sample) === 0 ? [walkTo(tiles.E1)] : []),
    });
  }
  const away = quickTurn ? 'Click 2, then 4 next tick.' : 'Run to tile 2 after your swing.';
  const finalMove = east ? 'Run southeast after the last swing.' : 'Run straight south after your swing.';
  const southRun = 'Run southeast from tile 3.';
  tips.push(
    {
      text:
        side === 'east'
          ? 'From 2, turn southwest to 3. Click Verzik when you arrive.'
          : 'Two ticks have passed since the swing. Step north to 1 now.',
      decisions: [turnPrompt],
      checks: [stepName(turnOffset)],
      follow: (sample) => (sinceThrow(sample) === turnOffset - 1 ? [walkTo(tiles[wave.steps[turnOffset]])] : []),
    },
    {
      text: east
        ? quickTurn
          ? 'Turn toward 4 before you reach 2. This draws the Nylocas away.'
          : 'Run east, then southwest to 4. Stay on this side.'
        : 'Move right after the swing. A stopped Nylocas explodes two ticks later.',
      decisions: [away],
      checks: [stepName(6)],
      follow: (sample) => (swung(sample) && sinceThrow(sample) === 5 ? [walkTo(tiles[wave.steps[6]])] : []),
    },
  );
  tips.push({
    text: east
      ? 'Finish on tile 3, two tiles east of the center line.'
      : count >= 4
        ? 'Return to 3 in three ticks. Hold there for the last blast.'
        : 'Return to tile 3 after your third swing.',
    decisions: [finishPrompt],
    checks: [stepName(finishOffset)],
    follow: (sample) => {
      const ready = shortWest
        ? swung(sample) &&
          sameTile(sample.state.playerPosition, [31, 28]) &&
          (waveTick(sample) === undefined || sinceThrow(sample) === 10) &&
          sample.tick > PHASE_TWO_OPENING_DELAY
        : sinceThrow(sample) === finishOffset - 1;
      return ready ? [walkTo(tiles[finish])] : [];
    },
  });
  if (westCrowdRun) {
    tips.push({
      text: 'The eastern Nylocas will catch you on 4. Run two ticks southeast.',
      decisions: [southRun],
      checks: [stepName(8)],
      follow: (sample) => (sinceThrow(sample) === 7 ? [walkTo(tiles.south)] : []),
    });
  }
  if (finishOffset !== 11) {
    tips.push({
      text: east
        ? 'Run southeast to clear the blasts, then return to tile 3.'
        : 'Run two ticks south to draw the last Nylocas away from 3.',
      decisions: [finalMove],
      checks: [stepName(11)],
      follow: (sample) => (swung(sample) && sinceThrow(sample) === 10 ? [walkTo(tiles[wave.steps[11]])] : []),
    });
  }
  for (const { offset, tile } of moves) {
    const number = route.pack.markers.find((marker) => marker.x === tile[0] && marker.y === tile[1])?.label;
    const prompt =
      offset === finishOffset
        ? finishPrompt
        : offset === 1
          ? firstMove
          : offset === turnOffset
            ? turnPrompt
            : offset === 6
              ? away
              : westCrowdRun && offset === 8
                ? southRun
                : offset === 11
                  ? finalMove
                  : number
                    ? `Run to tile ${number}.`
                    : 'Run to the marked tile.';
    // Guide every click, but let Watch speak once for each pair of steps.
    const say = offset === finishOffset && finishOffset > 11 ? finishPrompt : offset === turnOffset ? turnCue : null;
    example.push(decision(prompt, beforeOffset(offset, walkTo(tile)), say));
  }
  const attacks = wave.steps.flatMap((label, index) => (label === 'attack' && index > 0 ? [index] : []));
  for (const [index, offset] of attacks.entries()) {
    example.push(
      decision(
        index === 0 ? turnAttack : returnAttack,
        beforeOffset(offset, ATTACK),
        index === 0 ? 'Click back, then run to 2.' : westCrowdRun ? 'Swing, then run south.' : 'Swing, then move away.',
      ),
    );
  }
  example.sort((a, b) => a.beforeOffset - b.beforeOffset);
  const baseId = `verzik-p2-boak-${side}`;

  const crossed = (sample: Sample) => {
    const x = sample.state.playerPosition[0];
    return east ? x < VERZIK_PHASE_TWO_CENTER[0] : x > VERZIK_PHASE_TWO_CENTER[0];
  };
  const crossing: Hazard = {
    name: 'Crossed the center line',
    observe: (sample) => {
      if (crossed(sample)) {
        return east
          ? 'You crossed west of tile 4. Stay on the east side.'
          : 'You crossed to the east. Stay on the west side.';
      }
      return null;
    },
  };
  const steps = moves.map(
    ({ offset: due, tile }): Hazard => ({
      name: stepName(due),
      observe: (sample, { offset }) => {
        // A knockback replaces this walk. Its windup has already failed the bounce check.
        if (
          offset !== landingOffset(due) ||
          knockedBack(sample) ||
          sameTile(sample.state.playerPosition, landingTile(due, tile))
        )
          return null;
        if (quickTurn && due === 6) return 'Click 2 right after your second swing, then 4 next tick.';
        return 'You missed the marked tile. Start the run on the marked tick.';
      },
    }),
  );

  return {
    id: count === 1 ? baseId : `${baseId}-${count}`,
    title: `Phase 2 Boak · ${side === 'west' ? 'West' : 'East'} · ${count} Nylocas`,
    ...(count > 1 ? { buildsOn: count === 2 ? baseId : `${baseId}-${count - 1}` } : {}),
    purpose: 'method',
    topic: side === 'east' ? 'East Boak' : 'West Boak',
    pauseAfterAttempt: true,
    about: `Walk ${direction} and back. ${notes.about}`,
    evidence: [
      'docs/encounters/verzik-facts-spec.md#phase-2-boak-routes',
      'src/data/tilePackPresets.ts',
      'docs/encounters/verzik-facts-spec.md#lightning-and-nylocas',
      'src/encounters/verzik/__tests__/VerzikEncounter.test.ts',
      'src/npcs/verzik/nylocas.ts',
      'src/training/content/verzik/__tests__/boak.test.ts',
    ],
    situation: plans[0].situation,
    variations: plans,
    placePack: route.pack,
    tips,
    guidance: {
      applies: attackGuidance,
      groundClickAim: ({ input, sample, offset, sectionId }) => {
        if (input.input.kind !== 'walk') return undefined;
        // A bounce already in flight overrides even a reachable ground click on the next tick.
        if (bouncing(sample)) return { kind: 'not-applicable', reason: 'Verzik is about to knock you back.' };
        const tile = input.input.to;
        const walking = sectionId === 'walk';
        const landing = sample.tick + (walking ? 1 : (runTicks[offset] ?? 1));
        const expected = walking ? tile : landingTile(offset, tile);
        // Project the uninterrupted click to its destination so Guided points at E2.
        // The next decision interrupts that run after the first step.
        const destinationTick = !walking && quickTurn && offset === 6 ? landing + 1 : landing;
        return {
          instruction: input.decision!,
          marks: [tile],
          readsThrough: destinationTick,
          checks: walking ? ['Verzik or Nylocas hit'] : [stepName(offset)],
          answeredBy: (move) =>
            sameTile(move.at(landing), expected) && sameTile(move.at(destinationTick), tile)
              ? { accepted: true }
              : { accepted: false, reason: 'That click will not put you on the marked tile in time.' },
        };
      },
    },
    comparability: {
      diverged: (sample: Sample) => {
        const offset = sinceThrow(sample);
        if (!Number.isFinite(offset)) return null;
        if (crossed(sample)) return 'You crossed the center line.';
        if (swingOffsets.includes(offset) && !swung(sample)) return 'You missed a Scythe swing.';
        const move = moves.find((move) => landingOffset(move.offset) === offset);
        return move && !sameTile(sample.state.playerPosition, landingTile(move.offset, move.tile))
          ? 'You took a different route.'
          : null;
      },
    },
    sections: [
      {
        id: 'walk',
        name: 'P2 walk',
        start: opening,
        summary: `Click Verzik on each throw. Move ${direction} after your swing or step back on cooldown. Aim to swing on purple. Solo lightning can still hit you.`,
        example: plans[0].example.walk,
        until: {
          signal: purpleThrow,
          within: 5 * PHASE_TWO_INTERVAL,
          onTimeout: { passed: false, reason: 'Keep moving out of melee range before each throw.' },
        },
        goal: {
          expect: [],
          avoid: [...avoid, crossing],
          checkpoints: [],
          within: 5 * PHASE_TWO_INTERVAL,
          timeout: 'Avoid the bounce and the cabbages.',
        },
      },
      {
        id: 'boak',
        start: purpleThrow,
        name: side === 'east' ? 'East turn' : 'West turn',
        summary: notes.summary,
        example,
        goal: {
          expect: [...swingChecks, ...popChecks(wave.pops)],
          avoid: [...avoid, crossing, ...steps],
          checkpoints: [],
          within: wave.steps.length - 1,
          timeout: 'Follow the marked route to pop the whole wave.',
        },
      },
    ],
  };
}

import { VERZIK_PHASE_THREE_POSITION } from '../../../encounters/verzik/constants';
import { ENRAGE_INTERVAL } from '../../../encounters/verzik/hazards';
import type { Hazard, OffsetInput } from '../../model';
import { tech, walkTo } from '../../tech';
import {
  boss,
  holdClick,
  holdTip,
  markedRoute,
  meleeRisk,
  prayer,
  protection,
  type Style,
  sameTile,
  setup,
  stepUnder,
  swing,
  swingCheck,
  tankMeasures,
  tankShots,
  tornado,
} from './tanking';

// Five laps from the east edge. Each leg starts with a two-tick
// run, turns the corner and ends under the next edge. The attack paths out to melee range.
const lap = [
  { under: [35, 25], run: [36, 29], corner: [35, 30] },
  { under: [33, 29], run: [29, 30], corner: [28, 29] },
  { under: [29, 27], run: [28, 23], corner: [29, 22] },
  { under: [31, 23], run: [35, 22], corner: [36, 23] },
] as const;
const legs = Array.from({ length: tankShots }, (_, index) => lap[index % lap.length]);
const start = 3;
const swings = legs.map((_, index) => (index + 1) * ENRAGE_INTERVAL);
const end = swings.at(-1)! + ENRAGE_INTERVAL - 1;
const directions = ['north', 'west', 'south', 'east'];
const steps = legs.flatMap(({ under, run, corner }, index) => {
  const offset = swings[index] - start;

  return [
    { offset: offset - 1, tile: under, travel: 1, prompt: stepUnder, say: 'Step under, then attack.' },
    {
      offset: offset + 1,
      tile: run,
      travel: 2,
      prompt: `Run ${directions[index % 4]} along the edge.`,
      say: null,
    },
    { offset: offset + 3, tile: corner, travel: 1, prompt: 'Turn the corner.', say: null },
  ];
});

const route = markedRoute(steps, 'Pogtank', start);

// The examples switch prayer on the second tick of the run after each indicated attack.
function example(switches: readonly [number, Style][]): OffsetInput[] {
  const inputs = [
    ...route.moves,
    ...swings.map((tick) => holdClick(tick - start)),
    ...switches.map(([shot, style]) => prayer(swings[shot - 1] - start + 2, style)),
  ];
  return inputs.sort((a, b) => a.beforeOffset - b.beforeOffset);
}

const hold: Hazard = {
  name: 'Verzik moved',
  observe: (sample) => {
    const verzik = boss(sample);
    return verzik && !sameTile(verzik.position, VERZIK_PHASE_THREE_POSITION)
      ? 'Verzik moved. Click her as soon as you step under.'
      : null;
  },
};

export default tech({
  id: 'verzik-p3-pogtank',
  title: 'Phase 3 Pogtank',
  goalVersion: 3,
  topic: 'Phase 3 tanking',
  purpose: 'method',
  pauseAfterAttempt: true,
  buildsOn: 'verzik-p3-tank-enrage',
  about:
    'Circle Verzik five times counterclockwise with P3 Specials off. Step under one tick early. Click Verzik to attack and step out, then run along the edge.',
  evidence: [
    'docs/encounters/verzik-facts-spec.md#pogtank',
    'docs/encounters/verzik-facts-spec.md#phase-3-replay-comparison',
    'src/training/content/verzik/__tests__/pogtank.test.ts',
  ],
  situation: setup('enrage', 2, [36, 23]),
  variations: [
    { name: 'Ranged opener' },
    {
      name: 'Magic opener',
      situation: setup('enrage', 24, [36, 23]),
      example: {
        lap: example([
          [1, 'magic'],
          [2, 'range'],
          [4, 'magic'],
          [8, 'range'],
          [9, 'magic'],
          [10, 'range'],
          [12, 'magic'],
          [20, 'range'],
        ]),
      },
    },
  ],
  places: lap.map((leg) => leg.under),
  placeLabels: ['East', 'North', 'West', 'South'],
  tips: [
    route.stepUnderTip,
    holdTip(swings),
    {
      text: 'After the swing, run two ticks along the edge, then turn.',
      decisions: directions.map((side) => `Run ${side} along the edge.`),
      checks: [tornado.name],
      follow: (sample) => {
        const leg = swings.indexOf(sample.tick);
        return leg < 0 ? [] : [walkTo(legs[leg].run)];
      },
    },
    {
      text: 'Turn for one tick. Your next click takes you under her.',
      decisions: ['Turn the corner.'],
      checks: [],
      follow: (sample) => {
        const leg = swings.indexOf(sample.tick - 2);
        return leg < 0 ? [] : [walkTo(legs[leg].corner)];
      },
    },
  ],
  guidance: route.guidance,
  comparability: {
    diverged: (sample) => {
      if (swings.includes(sample.tick) && !swing(sample)) return 'You missed a Scythe swing.';
      const verzik = boss(sample);
      if (verzik && !sameTile(verzik.position, VERZIK_PHASE_THREE_POSITION)) return 'Verzik moved.';
      return null;
    },
  },
  sections: [
    {
      id: 'lap',
      name: 'Five counterclockwise laps',
      start: { name: 'the east edge', within: 2, matches: (sample) => sample.tick === start },
      summary:
        'At enrage, Verzik and your Scythe attack every five ticks. Step under one tick early to avoid melee. Click Verzik as she attacks. Your attack moves you out and keeps her still. After the swing, run north for two ticks, turn the corner and step under again. Continue counterclockwise and pray as usual.',
      example: example([
        [1, 'range'],
        [2, 'magic'],
        [3, 'range'],
        [5, 'magic'],
        [8, 'range'],
        [9, 'magic'],
        [14, 'range'],
      ]),
      goal: {
        expect: [
          ...swings.map(swingCheck),
          ...swings.map((tick, index) => protection(index, tick + 1, tick + ENRAGE_INTERVAL - 1)),
        ],
        avoid: [hold, meleeRisk, tornado, ...route.hazards],
        checkpoints: [],
        measures: tankMeasures,
        within: end - start,
        timeout: 'Keep swinging and step under before each attack.',
      },
    },
  ],
});

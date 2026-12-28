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
  tornado,
} from './tanking';

// One lap from the east edge, then the return swing. Each leg starts with a two-tick
// run, turns the corner and ends under the next edge. The attack click holds Verzik.
const legs = [
  { under: [35, 25], run: [36, 29], corner: [35, 30] },
  { under: [33, 29], run: [29, 30], corner: [28, 29] },
  { under: [29, 27], run: [28, 23], corner: [29, 22] },
  { under: [31, 23], run: [35, 22], corner: [36, 23] },
  { under: [35, 25], run: [36, 29], corner: [35, 30] },
] as const;
const start = 3;
const swings = legs.map((_, index) => (index + 1) * ENRAGE_INTERVAL);
const end = 29;
const directions = ['north', 'west', 'south', 'east'];
const steps = legs.flatMap(({ under, run, corner }, index) => {
  const offset = swings[index] - start;

  return [
    { offset: offset - 1, tile: under, travel: 1, prompt: stepUnder, say: 'Step under, then click her.' },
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

function example(styles: readonly Style[]): OffsetInput[] {
  const inputs = [...route.moves];
  for (const [index, tick] of swings.entries()) {
    inputs.push(holdClick(tick - start));
    if (styles[index] !== styles[index - 1]) inputs.push(prayer(tick - start + 2, styles[index]));
  }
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
  goalVersion: 2,
  topic: 'Phase 3 tanking',
  purpose: 'method',
  pauseAfterAttempt: true,
  buildsOn: 'verzik-p3-tank-enrage',
  about:
    'Circle Verzik counterclockwise from the east. Step under one tick early, click her on the attack and run to the next side.',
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
      example: { lap: example(['magic', 'range', 'range', 'magic', 'range']) },
    },
  ],
  places: legs.slice(0, 4).map((leg) => leg.under),
  placeLabels: ['East', 'North', 'West', 'South'],
  tips: [
    route.stepUnderTip,
    holdTip(swings),
    {
      text: 'Run two ticks along the edge, turn once, then step under again.',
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
      name: 'Counterclockwise lap',
      start: { name: 'the east edge', within: 2, matches: (sample) => sample.tick === start },
      summary:
        'At enrage, Verzik and your Scythe attack every five ticks. Step under one tick early to avoid melee. Click her on the attack to keep her still. Run north for two ticks, turn the corner and step under again. Continue counterclockwise and pray as usual.',
      example: example(['range', 'magic', 'range', 'range', 'range']),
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

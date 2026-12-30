import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, Tile } from '../../model';
import { beforeOffset, walkTo } from '../../tech';
import lesson from './p3-pogtank.tech';

const { start, loop } = exampleTake(lesson);
const clicks = loop.filter(({ decision }) => decision !== undefined);
/** The same clicks at the same ticks, over other tiles: the walks of the example replaced in order. */
const over = (tiles: readonly Tile[]): OffsetInput[] => {
  let next = 0;
  return clicks.map((click) =>
    click.input.kind === 'walk' ? beforeOffset(click.beforeOffset, walkTo(tiles[next++ % tiles.length])) : click,
  );
};
const firstUnder = clicks[0];

export default controls(lesson, [
  {
    name: 'stands still',
    take: {},
    failsOn: { sectionId: 'loop', evidence: 'Tornado', kind: 'hazard', tick: 9 },
  },
  {
    name: 'stands at her corner',
    take: { start },
    failsOn: { sectionId: 'loop', evidence: 'Melee range on her attack', kind: 'hazard', tick: 10 },
  },
  {
    name: 'sets off for the corner two ticks late',
    take: { loop: [beforeOffset(2, start[0].input), ...clicks] },
    failsOn: { sectionId: 'loop', evidence: 'Melee range on her attack', kind: 'hazard', tick: 10 },
  },
  {
    name: 'steps under as she attacks, a tick late',
    take: { start, loop: [beforeOffset(firstUnder.beforeOffset + 1, firstUnder.input)] },
    failsOn: { sectionId: 'loop', evidence: 'Melee range on her attack', kind: 'hazard', tick: 10 },
  },
  {
    name: 'stays where the first swing came out',
    take: { start, loop: clicks.slice(0, 2) },
    failsOn: { sectionId: 'loop', evidence: 'Tornado', kind: 'hazard' },
  },
  {
    name: 'misses the second click on her',
    take: { start, loop: clicks.filter((click) => click !== clicks[4]) },
    failsOn: { sectionId: 'loop', evidence: 'Scythe swing 2', kind: 'outcome', tick: 15 },
  },
  {
    name: 'goes counterclockwise, with no prayer',
    take: {
      start,
      loop: over([
        [35, 30],
        [30, 31],
        [30, 29],
        [29, 24],
        [31, 24],
        [36, 23],
        [36, 25],
        [37, 30],
      ]),
    },
    passes: true,
    reminds: ['Prayer'],
  },
  {
    name: 'clicks across her and past each corner',
    take: {
      start,
      loop: over([
        [35, 28],
        [37, 23],
        [34, 25],
        [29, 23],
        [31, 26],
        [29, 31],
        [32, 29],
        [37, 31],
      ]),
    },
    passes: true,
  },
  {
    name: 'Guided takes the run to the corner on her first attack',
    take: {},
    guidedAnswer: { sectionId: 'start', offset: 1, click: walkTo([36, 31]), expect: 'accepted' },
  },
  {
    name: 'Guided takes the step under that goes clockwise',
    take: { start },
    guidedAnswer: { sectionId: 'loop', offset: 3, click: walkTo([36, 29]), expect: 'accepted' },
  },
  {
    name: 'Guided takes the step under that goes counterclockwise',
    take: { start },
    guidedAnswer: { sectionId: 'loop', offset: 3, click: walkTo([35, 30]), expect: 'accepted' },
  },
  {
    name: 'Guided takes the run to the far corner of the side the counterclockwise start comes out on',
    take: { start, loop: over([[35, 30]]).slice(0, 2) },
    guidedAnswer: { sectionId: 'loop', offset: 5, click: walkTo([30, 31]), expect: 'accepted' },
  },
  {
    name: 'Guided takes the next step under on the way back around',
    take: {
      start,
      loop: over([
        [35, 30],
        [30, 31],
      ]).slice(0, 3),
    },
    guidedAnswer: { sectionId: 'loop', offset: 8, click: walkTo([30, 29]), expect: 'accepted' },
  },
  {
    name: 'Guided takes a run that stops two tiles short of the corner',
    take: { start, loop: clicks.slice(0, 2) },
    guidedAnswer: { sectionId: 'loop', offset: 5, click: walkTo([37, 26]), expect: 'accepted' },
  },
  {
    name: 'Guided refuses a run that would draw her after the learner',
    take: { start, loop: clicks.slice(0, 2) },
    guidedAnswer: { sectionId: 'loop', offset: 5, click: walkTo([38, 24]), expect: { refused: /Verzik would move/ } },
  },
  {
    name: 'Guided refuses a step too far under her',
    // From a corner no click gets there in a tick: this learner is already under the edge of her.
    take: { start, loop: [beforeOffset(2, walkTo([34, 29]))] },
    guidedAnswer: { sectionId: 'loop', offset: 3, click: walkTo([33, 27]), expect: { refused: /too far under/ } },
  },
  {
    name: 'Guided refuses a step under that comes out beside the tornado',
    take: { start, loop: clicks.filter(({ beforeOffset }) => beforeOffset < 13) },
    guidedAnswer: { sectionId: 'loop', offset: 13, click: walkTo([32, 24]), expect: { refused: /tornado/ } },
  },
  {
    name: 'Guided refuses a click that stays out',
    take: { start },
    guidedAnswer: { sectionId: 'loop', offset: 3, click: walkTo([37, 29]), expect: { refused: /under Verzik/ } },
  },
]);

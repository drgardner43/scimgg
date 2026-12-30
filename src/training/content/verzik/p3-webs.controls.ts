import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput } from '../../model';
import { beforeOffset, walkTo } from '../../tech';
import lesson from './p3-webs.tech';

const { webs } = exampleTake(lesson);
/** The run without the wait after the first swing: a tick early from then on. */
const early = (click: OffsetInput, index: number) =>
  index === 0 ? click : beforeOffset(click.beforeOffset - 1, click.input);
/** The runs to the middle of each side, to two tiles further from her. */
const wide = new Map(
  webs.flatMap((click) => {
    if (click.input.kind !== 'walk') return [];
    const [x, y] = [click.input.to[0] - 32, click.input.to[1] - 24];
    return x !== 0 && y !== 0
      ? []
      : [[click.beforeOffset, beforeOffset(click.beforeOffset, walkTo([32 + 1.5 * x, 24 + 1.5 * y]))]];
  }),
);
export default controls(lesson, [
  {
    name: 'misses the first swing',
    take: {},
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 1', kind: 'outcome', tick: 6 },
  },
  {
    name: 'misses the west swing',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset !== 7) },
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 2', kind: 'outcome', tick: 12 },
  },
  {
    name: 'runs right after the first swing, without the wait',
    take: {
      webs: webs.map(early),
    },
    passes: true,
  },
  {
    name: 'stays on the west side after swinging',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 7) },
    failsOn: { sectionId: 'webs', evidence: 'Web', kind: 'hazard' },
  },
  {
    name: 'Guided takes the marked corner',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 7) },
    guidedAnswer: { sectionId: 'webs', offset: 8, click: walkTo([28, 28]), expect: 'accepted' },
  },
  {
    name: 'Guided says another tile is off this route, not unsafe',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 7) },
    guidedAnswer: { sectionId: 'webs', offset: 8, click: walkTo([27, 28]), expect: { refused: /marked tile/ } },
  },
  {
    name: 'swings from two tiles further out on every side',
    take: { webs: webs.map((click) => wide.get(click.beforeOffset) ?? click) },
    passes: true,
  },
  {
    name: 'steps back a tile at a corner and carries on',
    take: {
      webs: [
        ...webs.filter(({ beforeOffset }) => beforeOffset < 23).map(early),
        beforeOffset(22, walkTo([28, 20])),
        beforeOffset(24, walkTo([29, 20])),
        beforeOffset(25, walkTo([28, 22])),
        ...webs.slice(-1),
      ],
    },
    passes: true,
  },
  {
    name: 'makes the last swing from the south again',
    take: {
      webs: webs.map((click) => (click.beforeOffset === 25 ? beforeOffset(25, walkTo([29, 20])) : click)),
    },
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 6', kind: 'outcome', tick: 32 },
  },
  {
    name: 'runs counterclockwise',
    take: {
      webs: webs.map((click) =>
        click.input.kind === 'walk'
          ? beforeOffset(click.beforeOffset, walkTo([64 - click.input.to[0], click.input.to[1]]))
          : click,
      ),
    },
    failsOn: { sectionId: 'webs', evidence: 'Direction', kind: 'hazard', tick: 10 },
  },
  {
    name: 'turns back on the west side',
    take: { webs: [...webs.filter(({ beforeOffset }) => beforeOffset <= 7), beforeOffset(8, walkTo([32, 20]))] },
    failsOn: { sectionId: 'webs', evidence: 'Direction', kind: 'hazard', tick: 15 },
  },
  {
    name: 'Guided takes a tile further out, level with the middle of the side',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 3) },
    guidedAnswer: { sectionId: 'webs', offset: 5, click: walkTo([26, 24]), expect: 'accepted' },
  },
  {
    name: 'Guided refuses the counterclockwise corner',
    take: { webs: webs.slice(0, 1) },
    guidedAnswer: { sectionId: 'webs', offset: 3, click: walkTo([36, 20]), expect: { refused: /^Go clockwise/ } },
  },
  {
    name: 'Guided refuses to turn back',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 17) },
    guidedAnswer: { sectionId: 'webs', offset: 18, click: walkTo([36, 28]), expect: { refused: /^Go clockwise/ } },
  },
]);

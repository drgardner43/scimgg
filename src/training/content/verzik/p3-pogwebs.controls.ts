import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput } from '../../model';
import { beforeOffset, walkTo } from '../../tech';
import lesson from './p3-pogwebs.tech';

const { pogwebs } = exampleTake(lesson);
const without = (type: string, at: number) =>
  pogwebs.filter(({ input, beforeOffset }: OffsetInput) => {
    return !(input.kind === 'action' && input.action.type === type && beforeOffset === at);
  });

export default controls(lesson, [
  {
    name: 'misses the west swing',
    take: {},
    failsOn: { sectionId: 'pogwebs', evidence: 'West swing', kind: 'outcome', tick: 32 },
  },
  {
    name: 'keeps the Scythe for the north hit',
    take: { pogwebs: without('equipFromInventory', 3) },
    failsOn: { sectionId: 'pogwebs', evidence: 'Claw hit', kind: 'outcome', tick: 37 },
  },
  {
    name: 'does not switch back to the Scythe',
    take: { pogwebs: without('equipFromInventory', 8) },
    failsOn: { sectionId: 'pogwebs', evidence: 'Scythe swing 1', kind: 'outcome', tick: 41 },
  },
  {
    name: 'claws her without the special',
    take: { pogwebs: without('specialAttackToggle', 6) },
    passes: true,
  },
  {
    name: 'turns back after the west swing',
    take: { pogwebs: [pogwebs[0], beforeOffset(2, walkTo([32, 20]))] },
    failsOn: { sectionId: 'pogwebs', evidence: 'Direction', kind: 'hazard', tick: 35 },
  },
  {
    name: 'Guided refuses a claw tile that would draw her out as the spin ends',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 3) },
    guidedAnswer: {
      sectionId: 'pogwebs',
      offset: 4,
      click: walkTo([32, 30]),
      expect: { refused: /Verzik would move/ },
    },
  },
  {
    name: 'Guided refuses to turn back after the west swing',
    take: { pogwebs: pogwebs.slice(0, 1) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 2, click: walkTo([28, 20]), expect: { refused: /^Go clockwise/ } },
  },
  {
    name: 'claws her from the west',
    take: { pogwebs: pogwebs.map((click) => (click.beforeOffset === 4 ? beforeOffset(4, walkTo([28, 24])) : click)) },
    failsOn: { sectionId: 'pogwebs', evidence: 'Claw hit', kind: 'outcome', tick: 37 },
    variation: 'Ranged first',
  },
  {
    name: 'claws her from the tile under her north edge',
    take: { pogwebs: pogwebs.map((click) => (click.beforeOffset === 4 ? beforeOffset(4, walkTo([34, 25])) : click)) },
    passes: true,
  },
  {
    name: 'Guided takes the claw tile under her north edge',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 3) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 4, click: walkTo([34, 25]), expect: 'accepted' },
  },
  {
    name: 'starts the loop from a tile as near to two of her sides, coming out east',
    take: { pogwebs: pogwebs.map((click) => (click.beforeOffset === 9 ? beforeOffset(9, walkTo([34, 26])) : click)) },
    passes: true,
  },
  {
    name: 'Guided takes that tile',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 8) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 9, click: walkTo([34, 26]), expect: 'accepted' },
  },
  {
    name: 'Guided takes the step under that starts the loop',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 8) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 9, click: walkTo([35, 26]), expect: 'accepted' },
  },
  {
    name: 'Guided refuses a first step under that comes back out by the webs',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 8) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 9, click: walkTo([33, 27]), expect: { refused: /webs/ } },
  },
]);

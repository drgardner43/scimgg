import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput } from '../../model';
import { walkTo } from '../../tech';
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
    name: 'Guided takes the step under that starts the loop',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 8) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 9, click: walkTo([35, 26]), expect: 'accepted' },
  },
  {
    name: 'Guided refuses a first step under that comes out beside the tornado',
    take: { pogwebs: pogwebs.filter(({ beforeOffset }) => beforeOffset <= 8) },
    guidedAnswer: { sectionId: 'pogwebs', offset: 9, click: walkTo([33, 27]), expect: { refused: /tornado/ } },
  },
]);

import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import pogwebs from './p3-pogwebs.tech';

const { webs } = exampleTake(pogwebs);
export default controls(pogwebs, [
  {
    name: 'misses the opening swing',
    take: {},
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 1', kind: 'outcome', tick: 6 },
  },
  {
    name: 'keeps the Scythe on north',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset !== 31) },
    failsOn: { sectionId: 'webs', evidence: 'North claw hit', kind: 'outcome', tick: 37 },
  },
  {
    name: 'does not switch back',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset !== 34) },
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 7', kind: 'outcome', tick: 41 },
  },
]);

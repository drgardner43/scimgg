import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import lesson from './p3-webs.tech';

const { webs } = exampleTake(lesson);
export default controls(lesson, [
  {
    name: 'misses the opening swing',
    take: {},
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 1', kind: 'outcome', tick: 6 },
  },
  {
    name: 'runs immediately after the opening swing',
    take: { webs: webs.map((beat) => (beat.beforeOffset === 3 ? { ...beat, beforeOffset: 2 } : beat)) },
    failsOn: { sectionId: 'webs', evidence: 'Opening wait', kind: 'hazard', tick: 7 },
  },
  {
    name: 'misses the west swing',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset !== 7) },
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 2', kind: 'outcome', tick: 12 },
  },
]);

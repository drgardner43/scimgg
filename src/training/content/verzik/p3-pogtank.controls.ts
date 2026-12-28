import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import { techVariation } from '../../tech';
import pogtank from './p3-pogtank.tech';

const { lap } = exampleTake(pogtank);
const { lap: magic } = exampleTake(techVariation(pogtank, 1));

export default controls(pogtank, [
  {
    name: 'stands outside the footprint',
    take: {},
    failsOn: { sectionId: 'lap', evidence: 'Pogtank step 1', kind: 'hazard', tick: 4 },
  },
  {
    name: 'steps under but misses the attack click',
    take: { lap: lap.filter(({ beforeOffset }) => beforeOffset === 1) },
    failsOn: { sectionId: 'lap', evidence: 'Verzik moved', kind: 'hazard', tick: 5 },
  },
  {
    name: 'keeps the first prayer on through the second shot',
    variation: 'Magic opener',
    take: { lap: magic.filter(({ beforeOffset }) => beforeOffset !== 9) },
    passes: true,
    reminds: ['Protection on attack 2'],
  },
]);

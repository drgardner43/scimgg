import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { Tech } from '../../model';
import { techVariation } from '../../tech';

export function tankControls(lesson: Tech) {
  const { tank } = exampleTake(lesson);
  const enrage = lesson.id === 'verzik-p3-tank-enrage';
  const magic = exampleTake(techVariation(lesson, 1)).tank;
  return controls(lesson, [
    {
      name: 'never attacks',
      take: {},
      failsOn: {
        sectionId: 'tank',
        evidence: enrage ? 'Tank step 1' : 'Scythe swing 1',
        kind: enrage ? 'hazard' : 'outcome',
        tick: enrage ? 4 : 6,
      },
    },
    {
      name: 'misses the first prayer',
      variation: 'Ranged opener',
      take: { tank: tank.filter(({ beforeOffset }) => beforeOffset !== (enrage ? 4 : 2)) },
      passes: true,
      reminds: ['Protection on attack 1'],
    },
    {
      name: 'misses the first step',
      variation: 'Magic opener',
      take: { tank: magic.filter(({ beforeOffset }) => beforeOffset !== (enrage ? 1 : 7)) },
      failsOn: {
        sectionId: 'tank',
        evidence: enrage ? 'Tank step 1' : 'Tank step 7',
        kind: 'hazard',
        tick: enrage ? 4 : 12,
      },
    },
  ]);
}

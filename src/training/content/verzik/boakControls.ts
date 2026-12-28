import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { Tech } from '../../model';
import { beforeOffset } from '../../tech';
import { ATTACK } from './binding';

export function boakControls(lesson: Tech) {
  const { boak } = exampleTake(lesson);
  return controls(lesson, [
    {
      name: 'stands back and never attacks',
      take: {},
      failsOn: { sectionId: 'boak', evidence: 'Scythe swing 1', kind: 'outcome', tick: 3 },
    },
    {
      name: 'misses the first step back',
      take: { boak: boak.filter(({ beforeOffset }) => beforeOffset !== 2) },
      failsOn: { sectionId: 'boak', evidence: 'Boak step 2', kind: 'hazard', tick: 4 },
    },
    {
      name: 'returns one tick late for the second swing',
      take: {
        boak: [...boak.filter(({ beforeOffset }) => beforeOffset < 6), beforeOffset(7, ATTACK)],
      },
      failsOn: { sectionId: 'boak', evidence: 'Scythe swing 2', kind: 'outcome', tick: 8 },
    },
  ]);
}

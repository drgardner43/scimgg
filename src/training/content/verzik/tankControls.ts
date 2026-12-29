import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { Tech, Tile } from '../../model';
import { beforeOffset, walkTo } from '../../tech';

/** `elsewhere`: another tile that makes the first step as well as the example's. */
export function tankControls(lesson: Tech, elsewhere: Tile) {
  const { tank } = exampleTake(lesson);
  const step = tank.find(({ input }) => input.kind === 'walk')!;
  return controls(lesson, [
    {
      name: 'stands beside her',
      take: {},
      failsOn: { sectionId: 'tank', evidence: 'Melee range on her attack', kind: 'hazard', tick: 13 },
    },
    {
      name: 'steps as she attacks, a tick late',
      take: { tank: [beforeOffset(step.beforeOffset + 1, step.input)] },
      failsOn: { sectionId: 'tank', evidence: 'Melee range on her attack', kind: 'hazard', tick: 13 },
    },
    {
      name: 'steps in time and does not click her again',
      take: { tank: [step] },
      failsOn: { sectionId: 'tank', evidence: 'Swing before attack 3', kind: 'outcome' },
    },
    {
      name: 'makes the first step to another tile, with no prayer',
      take: {
        tank: tank
          .filter(({ decision }) => decision !== undefined)
          .map((input) => (input === step ? beforeOffset(step.beforeOffset, walkTo(elsewhere)) : input)),
      },
      passes: true,
      reminds: ['Prayer'],
    },
  ]);
}

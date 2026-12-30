import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { Tech, Tile } from '../../model';
import { beforeOffset, walkTo } from '../../tech';

/**
 * `elsewhere`: another tile that makes the first step as well as the example's. `other`: the lesson that steps the
 * other way, whose example fails here on `method`.
 */
export function tankControls(lesson: Tech, elsewhere: Tile, other: Tech, method: string) {
  const { tank } = exampleTake(lesson);
  const step = tank.find(({ input }) => input.kind === 'walk')!;
  return controls(lesson, [
    {
      name: 'steps the other way',
      take: { tank: exampleTake(other).tank.filter(({ decision }) => decision !== undefined) },
      failsOn: { sectionId: 'tank', evidence: method, kind: 'hazard', tick: 13 },
    },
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

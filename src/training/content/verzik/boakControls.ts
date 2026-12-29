import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { Tech } from '../../model';
import { beforeOffset, variationName, variationsOf, walkTo } from '../../tech';
import { ATTACK } from './binding';

export function boakControls(lesson: Tech) {
  return controls(
    lesson,
    variationsOf(lesson).flatMap((world) => {
      const { walk, boak } = exampleTake(world);
      const variation = variationName(world)!;
      const throwTick = 2 + walk.at(-1)!.beforeOffset;
      // Reach the same melee tile without attacking so only the swing check fails.
      const approach = walkTo(world.situation.baseline.start[0] === 36 ? [34, 25] : [30, 27]);
      const secondClick = boak.find(({ input }) => input.kind === 'action')!.beforeOffset;
      const firstStep = boak.find(({ input }) => input.kind === 'walk')!.beforeOffset;
      const earlyClick =
        secondClick === 5
          ? [
              {
                name: `draws the north Nylocas too close by clicking back on tick ${throwTick + 4}`,
                variation,
                take: {
                  walk,
                  boak: boak.map((input) => (input.beforeOffset === secondClick ? beforeOffset(4, ATTACK) : input)),
                },
                failsOn: {
                  sectionId: 'boak',
                  evidence: 'Verzik or Nylocas hit',
                  kind: 'hazard' as const,
                  tick: throwTick + 7,
                },
              },
            ]
          : [];
      return [
        ...earlyClick,
        {
          name: `misses the swing on the purple throw at tick ${throwTick}`,
          variation,
          take: { walk: [...walk.slice(0, -1), beforeOffset(walk.at(-1)!.beforeOffset, approach)], boak },
          failsOn: { sectionId: 'boak', evidence: 'Scythe swing 1', kind: 'outcome' as const, tick: throwTick + 1 },
        },
        {
          name: `misses the first step back at tick ${throwTick + firstStep}`,
          variation,
          take: { walk, boak: boak.filter(({ beforeOffset }) => beforeOffset !== firstStep) },
          failsOn: {
            sectionId: 'boak',
            evidence: `Boak step ${firstStep}`,
            kind: 'hazard' as const,
            tick: throwTick + firstStep,
          },
        },
        {
          name: `returns one tick late for the second swing at tick ${throwTick + 5}`,
          variation,
          take: {
            walk,
            boak: [...boak.filter(({ beforeOffset }) => beforeOffset < secondClick), beforeOffset(6, ATTACK)],
          },
          failsOn: { sectionId: 'boak', evidence: 'Scythe swing 2', kind: 'outcome' as const, tick: throwTick + 5 },
        },
      ];
    }),
  );
}

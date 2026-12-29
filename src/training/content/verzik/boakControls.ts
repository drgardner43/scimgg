import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, Tech, Tile } from '../../model';
import { beforeOffset, walkTo } from '../../tech';

/** `beside`: the tile each click on Verzik takes the player to, on the walk and then in the pattern's order. */
export function boakControls(lesson: Tech, beside: readonly Tile[]) {
  const { walk, boak } = exampleTake(lesson);
  const attacks = boak.filter(({ input }) => input.kind === 'action');
  const besideHer = (input: OffsetInput) =>
    input.input.kind === 'action'
      ? beforeOffset(input.beforeOffset, walkTo(beside[attacks.indexOf(input) + 1]))
      : input;
  return controls(lesson, [
    {
      name: 'stands on the start tile',
      take: {},
      failsOn: { sectionId: 'walk', evidence: 'Throw or crab hit', kind: 'hazard', cycle: 1, tick: 5 },
    },
    {
      name: 'stays in melee range for her next attack',
      take: { walk: walk.filter(({ input }) => input.kind === 'action'), boak },
      failsOn: { sectionId: 'walk', evidence: 'Verzik bounce', kind: 'hazard', cycle: 2, tick: 7 },
    },
    {
      name: 'makes the usual step back in place of tile 1',
      take: { walk, boak: [beforeOffset(3, walkTo(lesson.situation.baseline.start)), ...boak.slice(1)] },
      failsOn: { sectionId: 'boak', evidence: 'Tile 1', kind: 'outcome' },
    },
    {
      name: 'clicks every tile after the first a tick late',
      take: {
        walk,
        boak: boak.map((input, index) =>
          index === 0 ? input : beforeOffset(Math.min(input.beforeOffset + 1, boak.at(-1)!.beforeOffset), input.input),
        ),
      },
      failsOn: { sectionId: 'boak', evidence: 'Tile 2', kind: 'outcome' },
    },
    {
      name: 'runs the pattern without swinging',
      take: {
        walk: [beforeOffset(walk[0].beforeOffset, walkTo(beside[0])), walk[1]],
        boak: boak.map(besideHer),
      },
      passes: true,
    },
  ]);
}

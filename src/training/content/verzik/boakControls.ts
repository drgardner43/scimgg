import { type Control, controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { OffsetInput, Tech, Tile } from '../../model';
import { beforeOffset, walkTo } from '../../tech';

interface Tiles {
  /** Where each click on Verzik takes the player, on the walk and then in the pattern's order. */
  readonly beside: readonly Tile[];
  /** Tiles that do the same as the example's, by the prompt for each. */
  readonly others: Readonly<Record<string, Tile>>;
  /** Tiles that do not, on one of its clicks each. */
  readonly refused: readonly {
    readonly name: string;
    readonly sectionId: 'walk' | 'boak';
    readonly offset: number;
    readonly tile: Tile;
    readonly why: RegExp;
  }[];
  /** Clicks past a tile that wait the tick out elsewhere and still do the same. */
  readonly runsOn?: { readonly offset: number; readonly tiles: readonly Tile[] };
}

export function boakControls(lesson: Tech, { beside, others, refused, runsOn }: Tiles) {
  const { walk, boak } = exampleTake(lesson);
  const attacks = boak.filter(({ input }) => input.kind === 'action');
  const besideHer = (input: OffsetInput) =>
    input.input.kind === 'action'
      ? beforeOffset(input.beforeOffset, walkTo(beside[attacks.indexOf(input) + 1]))
      : input;
  const elsewhere = (inputs: readonly OffsetInput[]) =>
    inputs.map((input) => {
      const tile = others[input.decision ?? ''];
      return tile ? beforeOffset(input.beforeOffset, walkTo(tile)) : input;
    });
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
    {
      name: 'takes other tiles that do the same',
      take: { walk: elsewhere(walk), boak: elsewhere(boak) },
      passes: true,
    },
    ...(runsOn?.tiles ?? []).flatMap((tile): Control[] => {
      const click = beforeOffset(runsOn!.offset, walkTo(tile));
      return [
        {
          name: `waits a tick past the tile, clicking ${tile}`,
          take: { walk, boak: boak.map((input) => (input.beforeOffset === click.beforeOffset ? click : input)) },
          passes: true,
        },
        {
          name: `Guided takes the click on ${tile}`,
          take: { walk, boak },
          guidedAnswer: { sectionId: 'boak', offset: click.beforeOffset, click: walkTo(tile), expect: 'accepted' },
        },
      ];
    }),
    ...refused.map(({ name, sectionId, offset, tile, why }) => ({
      name: `Guided refuses ${name}`,
      take: { walk, boak },
      guidedAnswer: { sectionId, offset, click: walkTo(tile), expect: { refused: why } },
    })),
  ]);
}

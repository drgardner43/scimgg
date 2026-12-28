import type { Hazard, OffsetInput, Sample, Tech, Tile, Tip } from '../../model';
import { beforeOffset, decision, walkTo } from '../../tech';
import {
  ATTACK,
  attackGuidance,
  avoid,
  bouncing,
  FIRST_SWING,
  knockedBack,
  opening,
  popChecks,
  situation,
  swingChecks,
  swingOffsets,
  swung,
} from './binding';

// One entry per tick, starting with the first attack. A dash holds position through a blast.
const westOpening = ['attack', 'W1', 'W2', 'W3', 'W4', 'attack'];
const eastOpening = ['attack', 'E1', 'E2', 'E3'];
const westCrowd = [...westOpening, 'W1', 'W2', 'W7', 'W9', 'attack', 'W10', 'W11', 'W12', '-'];
const eastCrowd = [...eastOpening, 'E6', 'attack', 'E7', 'E8', 'E9', 'E10', 'attack', 'E11', 'E12', 'E13', '-'];
const eastPair = [...eastOpening, 'E4', 'attack', 'E3', 'E14', 'E15', 'E16', 'attack', 'E13', 'E17', 'E18'];
const routes = {
  west: {
    start: [28, 27],
    tiles: {
      W1: [29, 26],
      W2: [28, 27],
      W3: [30, 29],
      W4: [29, 30],
      W5: [28, 26],
      W6: [27, 25],
      W7: [29, 25],
      W8: [28, 25],
      W9: [31, 23],
      W10: [33, 23],
      W11: [31, 21],
      W12: [29, 21],
      W13: [28, 23],
      W14: [30, 23],
    },
    waves: [
      { layout: 0, pops: [10], steps: [...westOpening, 'W1', 'W2', 'attack', '-', '-', 'W1'] },
      { layout: 1, pops: [10, 13], steps: [...westOpening, 'W1', 'W5', 'W6', 'W13', 'attack', 'W1'] },
      { layout: 1, pops: [10, 13, 16], steps: [...westOpening, 'W1', 'W5', 'W8', 'W14', 'attack', 'W7', 'W5', 'W8'] },
      { layout: 0, pops: [10, 13, 16, 17], steps: westCrowd },
      { layout: 1, pops: [10, 13, 13, 16, 17], steps: westCrowd },
    ],
  },
  east: {
    start: [36, 25],
    tiles: {
      E1: [35, 26],
      E2: [36, 25],
      E3: [34, 23],
      E4: [32, 22],
      E5: [35, 25],
      E6: [35, 24],
      E7: [36, 27],
      E8: [34, 29],
      E9: [32, 29],
      E10: [30, 29],
      E11: [33, 29],
      E12: [31, 29],
      E13: [29, 27],
      E14: [33, 22],
      E15: [31, 22],
      E16: [29, 24],
      E17: [28, 29],
      E18: [29, 28],
    },
    waves: [
      { layout: 0, pops: [13], steps: [...eastOpening, 'E4', 'attack', 'E3', 'E5', 'E3', 'E4', 'attack', 'E3'] },
      { layout: 1, pops: [15, 16], steps: eastPair },
      { layout: 1, pops: [12, 15, 16], steps: eastPair },
      { layout: 1, pops: [12, 12, 15, 17], steps: eastCrowd },
      { layout: 0, pops: [12, 12, 15, 15, 17], steps: eastCrowd },
    ],
  },
} as const;

const sameTile = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];
const stepName = (offset: number) => `Boak step ${offset}`;
const firstAttack = 'Attack on the first throw.';
const returnAttack = 'Click Verzik for your next swing.';

function routeNotes(side: keyof typeof routes, count: number) {
  const east = side === 'east';
  const turn = east ? 'south' : 'north';
  const finish =
    count === 1
      ? east
        ? 'Cut back east to pull the Nylocas away, then head south for the last swing.'
        : 'Run west after the second swing. Click back early and let the third swing come automatically.'
      : count >= 4
        ? east
          ? 'Turn north after the second swing. Cross the north side, swing again and finish on the west.'
          : 'Turn south after the second swing. Cross the south side, swing again and finish on the west.'
        : east
          ? 'After the second swing, cross the south side and finish northwest.'
          : 'After the second swing, turn south. Keep moving as the next Nylocas closes in.';
  return {
    about: `Turn ${turn} and pop ${count === 1 ? 'the north Nylocas' : `all ${count} Nylocas`} while swinging every five ticks. ${finish}`,
    summary: `Swing on the first throw. Step back next tick to avoid the bounce. Turn ${turn}. ${finish} A Nylocas stops two ticks before it explodes. Keep moving to clear the blast.`,
  };
}

export function boak(side: keyof typeof routes, count = 1): Omit<Tech, 'goalVersion'> {
  const route = routes[side];
  const wave = route.waves[count - 1];
  const tiles: Record<string, Tile> = route.tiles;
  const notes = routeNotes(side, count);
  const earlyReturn = side === 'west' && count === 1;
  const returnPrompt = 'Click Verzik early and hold your tile.';
  const moves = wave.steps.flatMap((label, index) =>
    label === 'attack' || label === '-' ? [] : [{ offset: index + 1, label, tile: tiles[label] }],
  );
  const example: OffsetInput[] = [];
  const tips: Tip[] = [
    {
      text: 'Step back next tick to avoid the bounce. Swing again on five.',
      decisions: [firstAttack],
      checks: ['Scythe swing 1'],
      follow: (sample) => (sample.tick === FIRST_SWING - 1 ? [ATTACK] : []),
    },
    {
      text: 'Click Verzik five ticks after your last swing. Follow the next mark.',
      decisions: [returnAttack],
      checks: earlyReturn ? ['Scythe swing 2'] : ['Scythe swing 2', 'Scythe swing 3'],
      follow: (sample) =>
        sample.tick === FIRST_SWING + 4 || (!earlyReturn && sample.tick === FIRST_SWING + 9) ? [ATTACK] : [],
    },
  ];
  const turn = side === 'east' ? 'south' : 'north';
  if (earlyReturn) {
    tips.push({
      text: 'Click back two ticks early. Stay on Verzik until your Scythe swings.',
      decisions: [returnPrompt],
      checks: ['Scythe swing 3'],
      follow: (sample) => (sample.tick === FIRST_SWING + 7 ? [ATTACK] : []),
    });
  }
  const turnPrompt = `Turn ${turn} to ${wave.steps[3]}.`;
  const firstMove = `Step back to ${wave.steps[1]}.`;
  const away = `Run to ${wave.steps[6]} after your swing.`;
  const finalMove = `Run to ${wave.steps[11]} after the last swing.`;
  tips.push(
    {
      text: 'Verzik checks your tile before you move. Leave melee range now.',
      decisions: [firstMove],
      checks: [stepName(2)],
      follow: (sample) => (swung(sample) && sample.tick === FIRST_SWING ? [walkTo(tiles[wave.steps[1]])] : []),
    },
    {
      text:
        side === 'east'
          ? 'Turn south from the east side. Keep moving until your next swing.'
          : 'Turn north from the west side. Keep moving until your next swing.',
      decisions: [turnPrompt],
      checks: [stepName(4)],
      follow: (sample) => (sample.tick === FIRST_SWING + 2 ? [walkTo(tiles[wave.steps[3]])] : []),
    },
    {
      text:
        count === 1 && side === 'east'
          ? 'Run east to draw the Nylocas away before the last swing.'
          : 'Move right after the swing. A stopped Nylocas explodes two ticks later.',
      decisions: [away],
      checks: [stepName(7)],
      follow: (sample) => (swung(sample) && sample.tick === FIRST_SWING + 5 ? [walkTo(tiles[wave.steps[6]])] : []),
    },
  );
  if (wave.steps[11] !== '-') {
    tips.push({
      text:
        count >= 4
          ? 'Keep moving along the edge. The last Nylocas can still catch you.'
          : 'Move on the tick after your swing to stay clear of the blast.',
      decisions: [finalMove],
      checks: [stepName(12)],
      follow: (sample) => (swung(sample) && sample.tick === FIRST_SWING + 10 ? [walkTo(tiles[wave.steps[11]])] : []),
    });
  }
  for (const { offset, label, tile } of moves) {
    const prompt =
      offset === 2
        ? firstMove
        : offset === 4
          ? turnPrompt
          : offset === 7
            ? away
            : offset === 12
              ? finalMove
              : `Run to ${label}.`;
    // Guide every click, but let Watch speak once for each pair of steps.
    const say = offset === 4 ? `Turn ${turn}.` : offset === 9 && !earlyReturn ? `Run to ${label}.` : null;
    example.push(decision(prompt, beforeOffset(offset, walkTo(tile)), say));
  }
  const attacks = wave.steps.flatMap((label, index) => (label === 'attack' ? [index + 1] : []));
  for (const [index, offset] of attacks.entries()) {
    const next = wave.steps[offset];
    example.push(
      decision(
        index === 0 ? firstAttack : next === '-' ? returnPrompt : returnAttack,
        beforeOffset(offset, ATTACK),
        index === 0
          ? `Swing, then step back to ${next}.`
          : next !== '-'
            ? `Swing, then run to ${next}.`
            : 'Click early and wait for the swing.',
      ),
    );
  }
  example.sort((a, b) => a.beforeOffset - b.beforeOffset);
  const labels = [...new Set(moves.map(({ label }) => label))];
  const baseId = `verzik-p2-boak-${side}`;

  const steps = moves.map(
    ({ offset: due, label, tile }): Hazard => ({
      name: stepName(due),
      observe: (sample, { offset }) => {
        // A knockback replaces this walk. Its windup has already failed the bounce check.
        if (offset !== due || knockedBack(sample) || sameTile(sample.state.playerPosition, tile)) return null;
        return `You missed ${label}. Click it one tick before you need to be there.`;
      },
    }),
  );

  return {
    id: count === 1 ? baseId : `${baseId}-${count}`,
    title: `Phase 2 Boak · ${side === 'west' ? 'West' : 'East'} · ${count} Nylocas`,
    ...(count > 1 ? { buildsOn: count === 2 ? baseId : `${baseId}-${count - 1}` } : {}),
    purpose: 'method',
    topic: side === 'east' ? 'East Boak' : 'West Boak',
    about: notes.about,
    evidence: [
      'docs/encounters/verzik-facts-spec.md#phase-2-boak-routes',
      'docs/encounters/verzik-facts-spec.md#lightning-and-nylocas',
      'src/encounters/verzik/__tests__/VerzikEncounter.test.ts',
      'src/npcs/verzik/nylocas.ts',
      'src/training/content/verzik/__tests__/boak.test.ts',
    ],
    situation: situation(route.start, count, wave.layout),
    places: labels.map((label) => tiles[label]),
    placeLabels: labels,
    tips,
    guidance: {
      applies: attackGuidance,
      groundClickAim: ({ input, sample, offset }) => {
        if (input.input.kind !== 'walk') return undefined;
        // A bounce already in flight overrides even a reachable ground click on the next tick.
        if (bouncing(sample)) return { kind: 'not-applicable', reason: 'Verzik is about to knock you back.' };
        const tile = input.input.to;
        const landing = sample.tick + 1;
        return {
          instruction: input.decision!,
          marks: [tile],
          readsThrough: landing,
          checks: [stepName(offset)],
          answeredBy: (move) =>
            sameTile(move.at(landing), tile)
              ? { accepted: true }
              : { accepted: false, reason: 'That click will not put you on the marked tile in time.' },
        };
      },
    },
    comparability: {
      diverged: (sample: Sample) => {
        const offset = sample.tick - FIRST_SWING + 1;
        if (swingOffsets.includes(offset) && !swung(sample)) return 'You missed a Scythe swing.';
        const move = moves.find((move) => move.offset === offset);
        return move && !sameTile(sample.state.playerPosition, move.tile) ? 'You took a different route.' : null;
      },
    },
    sections: [
      {
        id: 'boak',
        start: opening,
        name: side === 'east' ? 'East turn' : 'West turn',
        summary: notes.summary,
        example,
        goal: {
          expect: [...swingChecks, ...popChecks(wave.pops)],
          avoid: [...avoid, ...steps],
          checkpoints: [],
          within: wave.steps.length,
          timeout: 'Follow the marked route to pop the whole wave.',
        },
      },
    ],
  };
}

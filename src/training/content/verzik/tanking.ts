import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { isCoreEvent } from '../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { RAID_SCALE_KEY } from '../../../encounters/raidScale';
import { VERZIK_PHASE_THREE_ID, VERZIK_PLAYER_START } from '../../../encounters/verzik/constants';
import { BASIC_INTERVAL, canMeleeTank, ENRAGE_INTERVAL } from '../../../encounters/verzik/hazards';
import { phaseThreeOpeningDelay } from '../../../encounters/verzik/phaseThree';
import { VERZIK_P3_SPECIALS_KEY, VERZIK_START_KEY } from '../../../encounters/verzik/VerzikEncounter';
import { footprintDistance } from '../../../npcs/verzik/actors';
import type {
  Guidance,
  Hazard,
  Measure,
  OffsetInput,
  Outcome,
  Sample,
  Situation,
  TakeInput,
  Tech,
  Tile,
  Tip,
} from '../../model';
import { beforeOffset, beforeTick, decision, protect, walkTo } from '../../tech';
import { scytheLoadout, swung, trainingMenu } from './binding';

type Route = 'under' | 'away' | 'enrage';
export type Style = 'magic' | 'range';
export const attack: TakeInput = { kind: 'action', action: { type: 'attackTarget', targetId: VERZIK_PHASE_THREE_ID } };
export const boss = (sample: Sample) => sample.state.npcs.find(({ id }) => id === VERZIK_PHASE_THREE_ID);
export const swing = (sample: Sample) => swung(sample, VERZIK_PHASE_THREE_ID);
const windup = (sample: Sample) =>
  sample.events
    .flatMap((event) => (isEncounterVisualEvent(event) ? event.animations : []))
    .find(({ actorId }) => actorId === VERZIK_PHASE_THREE_ID)?.clipId;

// Watch demonstrates the prayer switches. Guided leaves them to the player.
export const prayer = (tick: number, style: Style) => beforeOffset(tick, protect(style));

export const click = (offset: number, prompt = 'Attack Verzik.', say?: string) =>
  decision(prompt, beforeOffset(offset, attack), say);

const firstAttack = 'Click Verzik to start the cycle.';
const returnAttack = 'Click Verzik to step back out.';
export const stepUnder = 'Step under Verzik.';
const holdAttack = 'Attack Verzik from underneath.';
export function holdTip(swings: readonly number[]): Tip {
  return {
    text: 'Click Verzik. Your attack paths you out and keeps her still.',
    decisions: [holdAttack],
    checks: ['Verzik moved'],
    follow: (sample) => (swings.includes(sample.tick + 1) ? [attack] : []),
  };
}

export function holdClick(offset: number) {
  return click(offset, holdAttack, 'Attack to step out.');
}
const stepAway = 'Step out of melee range.';

export const tankShots = 20;
const approachAttack = 'Click Verzik to step back in.';
// Turn west at the south wall, then lead Verzik north along the west side.
const awayTiles: readonly Tile[] = [
  [32, 21],
  [32, 20],
  [32, 19],
  [32, 18],
  [32, 17],
  [32, 16],
  [32, 15],
  [30, 15],
  [28, 16],
  [27, 17],
  [26, 18],
  [25, 19],
  [25, 20],
  [24, 21],
  [23, 22],
  [22, 23],
  [21, 24],
  [20, 25],
  [19, 26],
];
const stepTile = (under: boolean, index: number): Tile => (under ? [32, 23] : awayTiles[index]);
const stepOffsets = Array.from({ length: tankShots - 1 }, (_, index) => (index + 1) * BASIC_INTERVAL);

function tankTips(under: boolean, opening: number): Tip[] {
  const step = under ? stepUnder : stepAway;
  return [
    {
      text: 'Count from her attack. Swing on 5, move on 6. Pray as usual.',
      decisions: [firstAttack],
      checks: ['Scythe swing 1'],
      follow: (sample) => (sample.tick === opening - 1 ? [attack] : []),
    },
    {
      text: under
        ? 'Verzik attacks every 7 ticks. Step under on 6, click her on 7.'
        : 'Verzik attacks every 7 ticks. Step out on 6, click her on 7.',
      decisions: [step],
      checks: [...stepOffsets.map((offset) => `Tank step ${offset}`), meleeRisk.name],
      follow: (sample) => {
        const index = stepOffsets.indexOf(sample.tick + 2 - opening);
        return index < 0 ? [] : [walkTo(stepTile(under, index))];
      },
    },
    {
      text: 'She picks her attack before you move. Click back on her attack tick.',
      decisions: [under ? returnAttack : approachAttack],
      checks: [],
      follow: (sample) => (stepOffsets.includes(sample.tick - (opening - 1)) ? [attack] : []),
    },
  ];
}

// The first two tiles lead the tornado east. Each turn after that leaves Verzik
// a step to close on the windup. The longer clicks leave time to change prayer.
const finalLap: readonly [number, Tile][] = [
  [61, [35, 32]],
  [63, [33, 33]],
  [64, [31, 32]],
  [66, [27, 33]],
  [68, [26, 31]],
  [69, [26, 29]],
  [71, [26, 25]],
  [73, [26, 24]],
  [76, [30, 24]],
  [78, [34, 24]],
  [81, [37, 27]],
  [83, [37, 29]],
  [84, [36, 31]],
];

const circuit: readonly [number, Tile][] = [
  [4, [38, 25]],
  [6, [38, 29]],
  [8, [37, 31]],
  [9, [36, 33]],
  [11, [34, 33]],
  [12, [32, 33]],
  [13, [30, 33]],
  [14, [28, 33]],
  [16, [28, 29]],
  [18, [28, 27]],
  [19, [28, 25]],
  [21, [28, 21]],
  [23, [29, 19]],
  [24, [31, 19]],
  [26, [35, 19]],
  [28, [37, 20]],
  [29, [39, 22]],
  [31, [38, 26]],
  [33, [38, 28]],
  [34, [38, 30]],
  [36, [35, 32]],
  [38, [33, 32]],
  [39, [31, 32]],
  [41, [28, 32]],
  [43, [26, 30]],
  [44, [26, 28]],
  [46, [26, 24]],
  [48, [27, 22]],
  [49, [27, 21]],
  [51, [31, 23]],
  [53, [35, 23]],
  [56, [37, 27]],
  [58, [37, 29]],
  [59, [36, 31]],
  ...finalLap,
  ...finalLap.map(([tick, tile]): [number, Tile] => [tick + 25, tile]).filter(([tick]) => tick <= 103),
];
// The twentieth projectile lands on the next windup.
const enrageTurns = Array.from({ length: tankShots + 1 }, (_, index) => (index + 1) * ENRAGE_INTERVAL);
const runs = new Set([6, 16, 21, 26, 31, 36, 41, 46, 51, 53, 56, 66, 71, 76, 78, 81, 91, 96, 101, 103]);
const circuitPrompts = [
  'Run north before her first attack.',
  'Run north around the corner.',
  'Run west along the north side.',
  'Run south along the west side.',
  'Turn east along the south side.',
  'Run north along the east side.',
];

function circuitPrompt(tick: number) {
  if (tick === 4) return circuitPrompts[0];
  if (tick < 10) return circuitPrompts[1];
  if (tick < 60) return circuitPrompts[2 + ((Math.floor(tick / 10) - 1) % 4)];
  const leg = (tick - 61) % 25;
  if (leg < 10) return circuitPrompts[2];
  if (leg < 15) return circuitPrompts[3];
  return leg < 20 ? circuitPrompts[4] : circuitPrompts[5];
}

export function setup(route: Route, seed: number, approach: Tile = [38, 23]): Situation {
  const enrage = route === 'enrage';
  return {
    encounter: 'verzik',
    trainingMenu,
    baseline: {
      ...scytheLoadout,
      mechanics: {
        [VERZIK_START_KEY]: enrage ? 'enrage' : 'phase-three',
        [VERZIK_P3_SPECIALS_KEY]: false,
        // At enrage use the five-player HP scale so the Scythe can swing for twenty shots.
        ...(enrage && { [RAID_SCALE_KEY]: '5' }),
        infiniteHealth: true,
        infinitePrayer: true,
      },
      start: enrage ? VERZIK_PLAYER_START : [32, 22],
      seeds: {},
      combatSeed: seed,
    },
    prefix: enrage ? [beforeTick(1, walkTo([34, 20])), beforeTick(2, walkTo(approach))] : [],
    throughTick: enrage ? 2 : 4,
  };
}

function example(route: Route, first: Style): OffsetInput[] {
  if (route === 'enrage') {
    const path = circuit.map(([tick, tile]) =>
      decision(
        circuitPrompt(tick),
        beforeOffset(tick - 3, walkTo(tile)),
        tick === 4 ? 'Move first, then swing.' : null,
      ),
    );
    const attacks = enrageTurns.map((tick) =>
      click(
        tick - 3,
        'Click Verzik on her attack.',
        tick === 5 ? 'Move first, then swing.' : 'Swing, then keep moving.',
      ),
    );
    const prayers =
      first === 'range'
        ? [
            prayer(4, 'range'),
            prayer(14, 'magic'),
            prayer(24, 'range'),
            prayer(49, 'magic'),
            prayer(54, 'range'),
            prayer(69, 'magic'),
            prayer(99, 'range'),
          ]
        : [
            prayer(4, 'magic'),
            prayer(14, 'range'),
            prayer(19, 'magic'),
            prayer(24, 'range'),
            prayer(34, 'magic'),
            prayer(44, 'range'),
            prayer(49, 'magic'),
            prayer(99, 'range'),
          ];
    return [...path, ...attacks, ...prayers].sort((a, b) => a.beforeOffset - b.beforeOffset);
  }
  const under = route === 'under';
  const prompt = under ? stepUnder : stepAway;
  const say = under ? 'Under on 6, click her on 7.' : 'Out on 6, click her on 7.';
  const inputs = [click(1, firstAttack, 'Swing again on 5. Pray as usual.'), prayer(2, first)];
  for (const [index, offset] of stepOffsets.entries()) {
    inputs.push(
      decision(prompt, beforeOffset(offset, walkTo(stepTile(under, index))), say),
      click(offset + 1, under ? returnAttack : approachAttack, say),
    );
  }
  if (first === 'range') {
    inputs.push(
      prayer(9, 'magic'),
      prayer(79, 'range'),
      prayer(107, 'magic'),
      prayer(114, 'range'),
      prayer(135, 'magic'),
    );
  } else {
    inputs.push(prayer(16, 'range'), prayer(30, 'magic'), prayer(58, 'range'), prayer(93, 'magic'));
  }
  return inputs.sort((a, b) => a.beforeOffset - b.beforeOffset);
}

export const meleeRisk: Hazard = {
  name: 'Melee range on her attack',
  observe: (sample) => {
    const verzik = boss(sample);
    if (!verzik || !windup(sample) || sample.tick === phaseThreeOpeningDelay('phase-three')) return null;
    // Both a melee and a lucky projectile count as a mistake, independent of the plugin.
    const before = { position: verzik.previousPosition, size: verzik.size };
    if (!canMeleeTank(sample.state.playerPreviousPosition, before, verzik)) return null;
    return 'Verzik could melee you. Move one tick before she attacks.';
  },
};

export const tornado: Hazard = {
  name: 'Tornado contact',
  observe: (sample) =>
    sample.events.some(
      (event) =>
        isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID && event.attackKind === 'typeless',
    )
      ? 'The tornado caught you. Keep moving between swings.'
      : null,
};

function projectileHit(sample: Sample) {
  return sample.events.find(
    (event) =>
      isCoreEvent(event, 'hit_applied') &&
      event.targetId === PLAYER_ACTOR_ID &&
      (event.attackKind === 'magic_water' || event.attackKind === 'range_arrow'),
  );
}

export const tankMeasures: readonly Measure[] = [
  { name: 'Scythe swings', observe: (sample) => Number(swing(sample)) },
  {
    name: 'Protected hits',
    observe: (sample) => {
      const hit = projectileHit(sample);
      return Number(!!hit && isCoreEvent(hit, 'hit_applied') && hit.prayedCorrectly);
    },
  },
  {
    name: 'Off-prayer hits',
    observe: (sample) => {
      const hit = projectileHit(sample);
      return Number(!!hit && isCoreEvent(hit, 'hit_applied') && !hit.prayedCorrectly);
    },
  },
];

export function protection(index: number, from: number, until: number): Outcome {
  return {
    name: `Protection on attack ${index + 1}`,
    reminder: { advice: 'Keep praying against her attacks as usual.' },
    observe: (sample) => {
      if (sample.tick < from || sample.tick > until) return null;
      const hit = projectileHit(sample);
      if (!hit || !isCoreEvent(hit, 'hit_applied')) return null;
      if (hit.prayedCorrectly) return { passed: true };
      return { passed: false, reason: 'Your prayer was late or did not match her attack.' };
    },
  };
}

export function swingCheck(tick: number, index: number): Outcome {
  return {
    name: `Scythe swing ${index + 1}`,
    observe: (sample) => {
      if (sample.tick !== tick) return null;
      return swing(sample)
        ? { passed: true }
        : {
            passed: false,
            reason: index === 0 ? 'You missed the opening swing.' : 'Your Scythe did not swing on time.',
          };
    },
  };
}

export const tankGuidance: Guidance['applies'] = ({ sample, resolved }) => {
  if (
    resolved.kind === 'action' &&
    resolved.action.type === 'attackTarget' &&
    sample.attacking &&
    sample.state.attackTarget === VERZIK_PHASE_THREE_ID
  )
    return { kind: 'satisfied', reason: 'You are already attacking Verzik.' };
  return undefined;
};

export const sameTile = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];

export function markedRoute(
  steps: readonly { offset: number; tile: Tile; travel: number; prompt: string; say?: string | null }[],
  name: string,
  startTick: number,
  miss = 'You missed the mark. Follow the edge and step under before her attack.',
) {
  const stepName = (offset: number) => `${name} step ${offset}`;
  const hazards = steps.map(
    ({ offset, tile, travel }): Hazard => ({
      name: stepName(offset),
      observe: (sample, cycle) => {
        if (cycle.offset !== offset + travel - 1 || sameTile(sample.state.playerPosition, tile)) return null;
        return miss;
      },
    }),
  );
  const guidance: Guidance = {
    applies: tankGuidance,
    groundClickAim: ({ sample, offset }) => {
      const step = steps.find((step) => step.offset === offset);
      if (!step) return undefined;
      const landing = sample.tick + step.travel;
      return {
        instruction: step.prompt,
        marks: [step.tile],
        checks: [stepName(offset)],
        readsThrough: landing,
        answeredBy: (move) =>
          sameTile(move.at(landing), step.tile)
            ? { accepted: true }
            : { accepted: false, reason: 'That click will not reach the mark in time.' },
      };
    },
  };
  return {
    hazards,
    guidance,
    stepUnderTip: {
      text: 'Step under a tick early. Attack Verzik to step out.',
      decisions: [stepUnder],
      checks: [meleeRisk.name],
      follow: (sample: Sample) => {
        const step = steps.find((step) => step.prompt === stepUnder && step.offset === sample.tick + 1 - startTick);
        return step ? [walkTo(step.tile)] : [];
      },
    },
    moves: steps.map(({ offset, tile, prompt, say }) => decision(prompt, beforeOffset(offset, walkTo(tile)), say)),
  };
}

export function tanking(route: Route): Omit<Tech, 'goalVersion'> {
  const enrage = route === 'enrage';
  const under = route === 'under';
  const opening = phaseThreeOpeningDelay(enrage ? 'enrage' : 'phase-three');
  const start = enrage ? 3 : opening - 1;
  const end = enrage ? enrageTurns.at(-1)! : opening + tankShots * BASIC_INTERVAL - 1;
  const turns = enrage ? enrageTurns : [opening, ...stepOffsets.map((offset) => opening + offset)];
  // A ranged hit can arrive a tick after the next windup on the longer runs.
  const impactDeadline = (tick: number) => tick + ENRAGE_INTERVAL + ([5, 25, 45, 50].includes(tick) ? 1 : 0);
  const impactWindows = turns.slice(0, tankShots).map((tick, index) => {
    if (!enrage) return [tick + 1, tick + BASIC_INTERVAL];
    const from = index === 0 ? tick + 1 : impactDeadline(turns[index - 1]) + 1;
    return [from, impactDeadline(tick)];
  });
  // Each attack click on the seven-tick cycle can only swing once the Scythe is ready.
  const swings = enrage
    ? turns
    : [
        opening,
        11,
        16,
        21,
        27,
        32,
        37,
        42,
        48,
        53,
        58,
        63,
        69,
        74,
        79,
        84,
        90,
        95,
        100,
        105,
        111,
        116,
        121,
        126,
        132,
        137,
        142,
      ];
  const moves = example(route, 'range').filter(({ input }) => input.kind === 'walk');
  const travel = (offset: number) => (enrage && runs.has(start + offset) ? 2 : 1);
  const stepName = (offset: number) => `Tank step ${offset}`;
  const steps = moves.map(
    ({ beforeOffset: due, input }): Hazard => ({
      name: stepName(due),
      observe: (sample, { offset }) => {
        if (offset !== due + travel(due) - 1 || input.kind !== 'walk') return null;
        const verzik = boss(sample);
        if (!verzik) return null;
        const tile = sample.state.playerPosition;
        if (enrage)
          return tile[0] === input.to[0] && tile[1] === input.to[1]
            ? null
            : 'You missed the mark. Keep moving around Verzik.';
        const distance = footprintDistance({ position: verzik.previousPosition, size: verzik.size }, tile);
        if (under) return distance === 0 ? null : 'Step under Verzik one tick before she attacks.';
        return distance >= 2 ? null : 'Step out of melee range one tick before she attacks.';
      },
    }),
  );
  return {
    id: `verzik-p3-tank-${route}`,
    title: enrage ? 'Phase 3 tanking · Enrage' : under ? 'Phase 3 tanking · Step under' : 'Phase 3 tanking · Step away',
    purpose: 'method',
    pauseAfterAttempt: true,
    topic: 'Phase 3 tanking',
    ...(route === 'under' ? {} : { buildsOn: enrage ? 'verzik-p3-tank-away' : 'verzik-p3-tank-under' }),
    about: enrage
      ? 'Circle Verzik at enrage. Swing every five ticks and dodge the tornado for twenty shots. P3 Specials are off.'
      : under
        ? 'Before enrage, Verzik attacks every seven ticks. Count from her attack. Swing on five, step under on six and click her on seven. Practice twenty attacks with P3 Specials off.'
        : 'Count seven ticks between attacks. Step away on six and click Verzik on seven. Turn northwest before the wall. Practice twenty attacks with P3 Specials off.',
    evidence: [
      'docs/encounters/verzik-facts-spec.md#basic-attacks-and-rotation',
      'docs/encounters/verzik-facts-spec.md#tornadoes',
      'src/encounters/verzik/__tests__/VerzikEncounter.test.ts',
      'src/training/content/verzik/__tests__/tanking.test.ts',
    ],
    situation: setup(route, 1),
    variations: [
      { name: 'Ranged opener' },
      { name: 'Magic opener', situation: setup(route, enrage ? 7 : 12), example: { tank: example(route, 'magic') } },
    ],
    tips: enrage
      ? [
          {
            text: 'Verzik attacks every 5 ticks. Keep moving between swings to dodge the tornado.',
            decisions: circuitPrompts,
            checks: [tornado.name],
            follow: (sample) => {
              const next = circuit.find(([tick]) => tick === sample.tick + 1);
              return next ? [walkTo(next[1])] : [];
            },
          },
          {
            text: 'Attack on her tick, then move again. Pray against her shots as usual.',
            decisions: ['Click Verzik on her attack.'],
            checks: swings.map((_, index) => `Scythe swing ${index + 1}`),
            follow: (sample) => (swings.includes(sample.tick + 1) ? [attack] : []),
          },
        ]
      : tankTips(under, opening),
    places: enrage
      ? circuit
          .filter(([tick]) => [4, 9, 14, 19, 24, 29, 34, 39, 44, 49, 53, 59, 64, 69, 73, 78, 84].includes(tick))
          .map(([, tile]) => tile)
      : undefined,
    guidance: {
      applies: tankGuidance,
      groundClickAim: ({ sample, input, offset }) => {
        const verzik = boss(sample);
        if (input.input.kind !== 'walk' || !verzik) return undefined;
        const target = input.input.to;
        const landing = sample.tick + travel(offset);
        return {
          instruction: input.decision!,
          marks: [target],
          readsThrough: landing,
          checks: [stepName(offset)],
          answeredBy: (move) => {
            const tile = move.at(landing);
            const distance = footprintDistance(verzik, [tile[0], tile[1]]);
            const fits = enrage
              ? tile[0] === target[0] && tile[1] === target[1]
              : under
                ? distance === 0
                : distance >= 2;
            return fits
              ? { accepted: true }
              : { accepted: false, reason: 'That click will not get you there in time.' };
          },
        };
      },
    },
    comparability: {
      diverged: (sample) => {
        if (swings.includes(sample.tick) && !swing(sample)) return 'You missed a Scythe swing.';
        if (meleeRisk.observe(sample, { start: sample, offset: sample.tick - start })) return 'Verzik could melee you.';
        return null;
      },
    },
    sections: [
      {
        id: 'tank',
        start: { name: 'the first tanking step', within: 2, matches: (sample) => sample.tick === start },
        name: enrage ? 'Five-tick cycle' : 'Seven-tick cycle',
        summary: enrage
          ? 'At enrage, Verzik attacks every five ticks. Run outside melee range before each attack. Click her as she attacks to step in and swing, then run again next tick. Circle counterclockwise to stay ahead of the tornado. Keep praying as usual.'
          : under
            ? 'Before enrage, Verzik attacks every seven ticks. Count from her attack. Your Scythe swings again on five. Step under on six so she cannot melee you. Click her on seven to step back out. She picks her attack before you move, so stepping under on seven is too late. Keep praying as usual.'
            : 'Count seven ticks from her attack. Step out of melee range on six, then click her on seven. At the south wall, step west, then northwest. Keep praying as usual.',
        example: example(route, 'range'),
        goal: {
          expect: [
            ...swings.map(swingCheck),
            ...impactWindows.map(([first, last], index) => protection(index, first, last)),
          ],
          avoid: [meleeRisk, ...(enrage ? [tornado] : []), ...steps],
          checkpoints: [],
          measures: tankMeasures,
          within: end - start,
          timeout: 'Keep your Scythe rhythm and move before Verzik attacks.',
        },
      },
    ],
  };
}

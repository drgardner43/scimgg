import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { getPresetById } from '../../../data/tilePackPresets';
import { VERZIK_ACTOR_ID, VERZIK_NYLOCAS } from '../../../encounters/verzik/constants';
import { canBounce, PHASE_TWO_INTERVAL, PHASE_TWO_OPENING_DELAY } from '../../../encounters/verzik/hazards';
import { VERZIK_START_KEY } from '../../../encounters/verzik/VerzikEncounter';
import { verzikNylocasBlast } from '../../../npcs/verzik/scaling';
import type { Hazard, Opportunity, Outcome, Sample, Situation, Tech, Tile } from '../../model';
import { beforeOffset, beforeTick, decision, protect, walkTo } from '../../tech';
import { attackApplies, attackOn, sameTile, scytheLoadout, tileAim, trainingMenu } from './binding';

const ATTACK = attackOn(VERZIK_ACTOR_ID);

/** One click of the pattern: the tick it lands on, counted from the purple throw, and its numbered tile (none: Verzik). */
interface Click {
  readonly at: number;
  readonly tile?: string;
  readonly prompt: string;
  /** The line Watch says; none where the line before it covers this click too. */
  readonly say?: string;
  /** The tick a longer run arrives on. */
  readonly arrives?: number;
}

interface Side {
  readonly start: Tile;
  readonly startName: string;
  readonly about: string;
  /** The tiles clicked a tick apart after tile 1, and the line that puts them on the count of her attack. */
  readonly burst: { readonly tiles: readonly string[]; readonly text: string };
  /** The reason for the first one missed. */
  readonly missedBurst: string;
  readonly clicks: readonly Click[];
}

const WAIT_ONE = 'Click Verzik. Wait one tick.';
/** Not the walk's prompt: the walk's count does not hold at the end of the pattern. */
const LAST_CLICK = 'Click Verzik to finish.';
const TILE_ONE = 'Tile 1 instead, then Verzik.';
/** Said as the first blast reaches the example: the pattern takes one from the edge of it. */
const GLANCED = '7 from a crab is fine.';
const KEEP_GOING = "Don't wait for your Scythe.";
/** The tiles are numbers too, so the count says "tick" throughout these lessons. */
const WALK_COUNT = 'Her attack is 1. Click out on tick 3, Verzik on tick 4.';

/** The pattern each side is taught (facts spec, Phase 2 Boak lessons). The tiles are the pack's. */
const SIDES = {
  west: {
    start: [28, 29],
    startName: 'northwest',
    about: "Leave a tick early after tile 1 and hit every numbered tile. Your swings don't count here.",
    burst: { tiles: ['2', '3', '4'], text: 'Click tiles 2, 3 and 4 on ticks 2, 3 and 4' },
    missedBurst:
      'You missed tile 2. After clicking Verzik, wait one tick, then click tiles 2, 3 and 4 on consecutive ticks.',
    clicks: [
      { at: 3, tile: '1', prompt: 'Click tile 1 instead.', say: TILE_ONE },
      { at: 4, prompt: WAIT_ONE },
      { at: 6, tile: '2', prompt: 'Click tile 2.', say: 'Leave one tick early: 2, 3, 4.' },
      { at: 7, tile: '3', prompt: 'Click tile 3.' },
      { at: 8, tile: '4', prompt: 'Click tile 4.' },
      { at: 9, prompt: WAIT_ONE, say: GLANCED },
      { at: 11, tile: '5', prompt: 'Click tile 5. Wait one tick.', say: 'Wait a tick on tile 5.' },
      { at: 13, prompt: WAIT_ONE, say: KEEP_GOING },
      { at: 15, tile: '2', prompt: 'Click tile 2 again.', say: 'Back to 2, then Verzik.' },
      { at: 16, prompt: LAST_CLICK },
    ],
  },
  east: {
    start: [36, 23],
    startName: 'southeast',
    about: "Keep your usual step-out timing and hit every numbered tile. Your swings don't count here.",
    burst: { tiles: ['2', '3'], text: 'Click tiles 2 and 3 on ticks 3 and 4' },
    missedBurst:
      'You missed tile 2. After clicking Verzik, wait two ticks, then click tiles 2 and 3 on consecutive ticks.',
    clicks: [
      { at: 3, tile: '1', prompt: 'Click tile 1 instead.', say: TILE_ONE },
      { at: 4, prompt: 'Click Verzik. Wait two ticks.' },
      { at: 7, tile: '2', prompt: 'Click tile 2.', say: 'Usual timing: tiles 2 and 3.' },
      { at: 8, tile: '3', prompt: 'Click tile 3.' },
      { at: 9, prompt: WAIT_ONE, say: GLANCED },
      { at: 11, tile: '4', prompt: 'Click tile 4.', say: 'Tile 4, then all the way to 2.' },
      { at: 12, tile: '2', prompt: 'Click tile 2. Run all the way.', arrives: 13 },
      { at: 14, prompt: LAST_CLICK, say: KEEP_GOING },
    ],
  },
} as const satisfies Record<string, Side>;

/**
 * The attacks purple comes on, so the learner cannot count on one. Always the full wave: Watch shows each in turn. On
 * these two the pattern costs the Scythe a tick at most; on the third attack it costs two (facts spec, Phase 2 Boak
 * lessons).
 */
const WAVES = [4, 5].map((turn) => ({
  name: `Purple on attack ${turn}`,
  seeds: { openingNylocas: 5, openingLayout: 1, openingPurpleTurn: turn },
}));

function situation(start: Tile, seeds: Situation['baseline']['seeds']): Situation {
  return {
    encounter: 'verzik',
    trainingMenu,
    baseline: {
      ...scytheLoadout,
      mechanics: { [VERZIK_START_KEY]: 'phase-two-combat', infiniteHealth: true, infinitePrayer: true },
      seeds,
      combatSeed: 7,
      start,
    },
    prefix: [beforeTick(1, protect('range'))],
    throughTick: 1,
  };
}

/** Each cycle of the walk opens the tick before she attacks. */
const nextAttack: Opportunity = {
  name: "Verzik's next attack",
  within: PHASE_TWO_INTERVAL,
  matches: ({ tick }) => (tick + 1 - PHASE_TWO_OPENING_DELAY) % PHASE_TWO_INTERVAL === 0,
};

const isCrab = ({ npcTypeId }: { readonly npcTypeId?: number }) =>
  VERZIK_NYLOCAS.some((crab) => crab.npcTypeId === npcTypeId);

const purpleThrow: Opportunity = {
  name: 'the crabs',
  within: PHASE_TWO_INTERVAL,
  matches: ({ state, tick }) => state.npcs.some((npc) => npc.spawnTick === tick && isCrab(npc)),
};

const animates = (sample: Sample, clips: readonly string[]) =>
  sample.events.some(
    (event) =>
      isEncounterVisualEvent(event) &&
      event.animations.some(({ actorId, clipId }) => actorId === VERZIK_ACTOR_ID && clips.includes(clipId)),
  );
const bouncing = (sample: Sample) => animates(sample, ['bounce']);
/** Each of her turns is a throw, the purple included, or a bounce, and the encounter says no other attack start. */
const herAttack = (sample: Sample) => animates(sample, ['urnbomb', 'bounce']);

const bounce: Hazard = {
  name: 'Verzik bounce',
  observe: (sample) => (bouncing(sample) ? 'You were too close when Verzik attacked. She knocked you back.' : null),
};

/** The outermost ring of a crab's blast: the pattern takes it, and it is not a miss. */
const GLANCING_BLAST = verzikNylocasBlast(1).at(-1)!;

const hit: Hazard = {
  name: 'Throw or crab hit',
  observe: ({ state, tick }) => {
    for (const { source, targetId, tick: landed, baseDamage } of state.damageHistory) {
      if (landed !== tick || targetId !== PLAYER_ACTOR_ID) continue;
      if (source === 'Verzik Nylocas') {
        if (baseDamage > GLANCING_BLAST) return 'You were too close when a crab exploded.';
      } else if (source !== 'Verzik lightning' && source !== 'Verzik bounce') {
        return "Verzik's throw caught you before you got clear.";
      }
    }
    return null;
  },
};

export function boak(side: keyof typeof SIDES): Omit<Tech, 'goalVersion'> {
  const { start, startName, about, burst, missedBurst }: Side = SIDES[side];
  const pack = getPresetById(`verzik_boak_p2_${side}`);
  if (!pack) throw new Error(`Missing the ${side} Boak pack`);
  const tileOf = (label: string): Tile => {
    const marker = pack.markers.find((candidate) => candidate.label === label);
    if (!marker) throw new Error(`The ${side} Boak pack has no tile ${label}`);
    return [marker.x, marker.y];
  };
  const clicks: readonly Click[] = SIDES[side].clicks;
  const steps = clicks.flatMap(({ at, tile, arrives = at }, index) =>
    tile === undefined
      ? []
      : [
          {
            at,
            tile,
            arrives,
            to: tileOf(tile),
            ...(clicks.slice(0, index).some((before) => before.tile === tile)
              ? { check: `Tile ${tile} again`, missed: `You didn't get back to tile ${tile} in time.` }
              : {
                  check: `Tile ${tile}`,
                  missed: tile === burst.tiles[0] ? missedBurst : `You weren't on tile ${tile} when you needed to be.`,
                }),
          },
        ],
  );
  const onTiles = steps.map(
    ({ arrives, to, check, missed }): Outcome => ({
      name: check,
      observe: ({ state }, { offset }) => {
        if (offset !== arrives) return null;
        return sameTile(state.playerPosition, to) ? { passed: true } : { passed: false, reason: missed };
      },
    }),
  );
  /** The burst's clicks: the first on each of its tiles. */
  const burstSteps = burst.tiles.map((tile) => steps.find((step) => step.tile === tile)!);
  const stepOut = `Click the ${startName} tile.`;
  const worlds = WAVES.map(({ name, seeds }) => ({ name, situation: situation(start, seeds) }));

  return {
    id: `verzik-p2-boak-${side}`,
    title: `${side === 'west' ? 'West' : 'East'} Boak`,
    purpose: 'method',
    topic: 'Boak',
    pauseAfterAttempt: true,
    about,
    evidence: [
      'docs/encounters/verzik-facts-spec.md#phase-2-boak-lessons',
      'docs/encounters/verzik-facts-spec.md#lightning-and-nylocas',
      'src/data/tilePackPresets.ts',
      'src/training/content/verzik/__tests__/boak.test.ts',
    ],
    situation: worlds[0].situation,
    variations: worlds,
    count: { starts: herAttack, length: PHASE_TWO_INTERVAL },
    placePack: pack,
    tips: [
      {
        text: WALK_COUNT,
        // Not the click on Verzik: the first one comes before there is an attack to count from.
        decisions: [stepOut],
        checks: [bounce.name],
        follow: ({ tick, state }) => {
          // The walk is over once anything else is in the room.
          if (state.npcs.length > 1) return [];
          const count = (tick + 1 - PHASE_TWO_OPENING_DELAY) % PHASE_TWO_INTERVAL;
          return count === 0 ? [ATTACK] : count === 3 ? [walkTo(start)] : [];
        },
      },
      {
        text: `${burst.text}.`,
        decisions: burst.tiles.map((tile) => clicks.find((click) => click.tile === tile)!.prompt),
        checks: burstSteps.map(({ check }) => check),
        follow: ({ tick, state }) => {
          const thrown = state.npcs.find(isCrab)?.spawnTick;
          const step = burstSteps.find(({ at }) => thrown !== undefined && thrown + at === tick + 1);
          return step ? [walkTo(step.to)] : [];
        },
      },
    ],
    guidance: {
      applies: attackApplies,
      groundClickAim: ({ input, sample, sectionId, offset }) => {
        if (input.input.kind !== 'walk') return undefined;
        const step = sectionId === 'boak' ? steps.find(({ at }) => at === offset) : undefined;
        const longer = step ? step.arrives - step.at : 0;
        // A bounce throws the learner the tick after she starts it, so one on the next tick cuts a longer run short.
        const verzik = sample.state.npcs.find(({ id }) => id === VERZIK_ACTOR_ID);
        if (bouncing(sample) || (longer > 0 && verzik && canBounce(sample.state.playerPosition, verzik)))
          return { kind: 'not-applicable', reason: 'Verzik is about to knock you back.' };
        const lands = sample.tick + 1 + longer;
        return tileAim(input.decision!, input.input.to, lands, step?.check ?? bounce.name);
      },
    },
    sections: [
      {
        id: 'walk',
        name: 'Walk',
        start: nextAttack,
        example: [
          decision('Click Verzik.', beforeOffset(1, ATTACK), null),
          decision(stepOut, beforeOffset(PHASE_TWO_INTERVAL, walkTo(start)), 'Out on tick 3, Verzik on tick 4.'),
        ],
        until: {
          signal: purpleThrow,
          within: 5 * PHASE_TWO_INTERVAL,
          onTimeout: { passed: false, reason: 'The crabs did not come.' },
        },
        goal: {
          expect: [],
          avoid: [bounce, hit],
          checkpoints: [],
          within: PHASE_TWO_INTERVAL,
          timeout: 'Keep stepping out and in.',
        },
      },
      {
        id: 'boak',
        name: 'Boak',
        start: purpleThrow,
        example: clicks.map(({ at, tile, prompt, say = null }) =>
          decision(prompt, beforeOffset(at, tile === undefined ? ATTACK : walkTo(tileOf(tile))), say),
        ),
        goal: {
          expect: onTiles,
          avoid: [bounce, hit],
          checkpoints: [],
          within: clicks.at(-1)!.at,
          timeout: 'Run the numbered tiles in order.',
        },
      },
    ],
  };
}

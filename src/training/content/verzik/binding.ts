import { isScythe } from '../../../core/combat/player/scythe';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { isCoreEvent } from '../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { RAID_SCALE_KEY } from '../../../encounters/raidScale';
import { VERZIK_ACTOR_ID, VERZIK_NYLOCAS, VERZIK_PHASE_TWO_SPOTS } from '../../../encounters/verzik/constants';
import { PHASE_TWO_INTERVAL, PHASE_TWO_OPENING_DELAY } from '../../../encounters/verzik/hazards';
import { VERZIK_START_KEY } from '../../../encounters/verzik/VerzikEncounter';
import { cloneCombatSupplies, createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createDefaultStats } from '../../../types/playerState';
import type { Goal, Guidance, Opportunity, Outcome, Sample, Situation, TakeInput, Tile } from '../../model';
import { beforeTick, protect } from '../../tech';

export const ATTACK: TakeInput = { kind: 'action', action: { type: 'attackTarget', targetId: VERZIK_ACTOR_ID } };

const scythe = EQUIPMENT_PRESETS.verzik.max_scythe;
export const trainingMenu = {
  summary: 'Pop Nylocas in Phase 2 or run webs and tank Verzik in Phase 3.',
  topics: {
    'East Boak': 'Turn south from the east side.',
    'West Boak': 'Turn north from the west side.',
    Webs: 'Run clockwise from the south tile and swing on each side.',
    'Phase 3 tanking': 'Avoid melee, pray against her projectiles and keep swinging.',
  },
};

export const scytheLoadout = {
  stats: createDefaultStats(),
  inventory: scythe.inventory.map((slot) => (slot ? { ...slot } : null)),
  equipment: { ...scythe.equipment },
  supplies: cloneCombatSupplies(scythe.supplies ?? createEmptyCombatSupplies()),
  attackStylePerCategory: {},
  prepot: false,
  openingCommands: [],
  reliesOnItemStats: true,
} as const;

export function situation(start: Tile, count: number, layout: number, openingPurpleTurn: number): Situation {
  return {
    encounter: 'verzik',
    trainingMenu,
    baseline: {
      mechanics: {
        [VERZIK_START_KEY]: 'phase-two-combat',
        [RAID_SCALE_KEY]: String(count),
        infiniteHealth: true,
        infinitePrayer: true,
      },
      seeds: { openingPurpleTurn, ...(count === 1 ? {} : { openingNylocas: count, openingLayout: layout }) },
      combatSeed: 7,
      start,
      ...scytheLoadout,
    },
    prefix: [beforeTick(1, protect('range'))],
    throughTick: 1,
  };
}

export const opening: Opportunity = {
  name: "Verzik's first throw",
  within: PHASE_TWO_OPENING_DELAY,
  matches: (sample) => sample.tick === PHASE_TWO_OPENING_DELAY - 1,
};

export function waveTick(sample: Sample) {
  return sample.state.npcs.find((npc) => VERZIK_NYLOCAS.some(({ npcTypeId }) => npcTypeId === npc.npcTypeId))
    ?.spawnTick;
}

export const purpleThrow: Opportunity = {
  name: 'the purple throw',
  within: PHASE_TWO_INTERVAL,
  matches: (sample) => waveTick(sample) === sample.tick,
};

export function swung(sample: Sample, targetId: string = VERZIK_ACTOR_ID): boolean {
  return sample.events.some(
    (event) =>
      isCoreEvent(event, 'attack_started') &&
      event.sourceId === PLAYER_ACTOR_ID &&
      event.targetId === targetId &&
      isScythe(event.weaponId),
  );
}

export function bouncing(sample: Sample): boolean {
  return sample.events.some(
    (event) =>
      isEncounterVisualEvent(event) &&
      event.animations.some(({ actorId, clipId }) => actorId === VERZIK_ACTOR_ID && clipId === 'bounce'),
  );
}

export function popsOn(sample: Sample): number {
  return sample.events
    .flatMap((event) => (isEncounterVisualEvent(event) ? event.animations : []))
    .filter(({ clipId }) => clipId === 'explode').length;
}

export function landedOnPlayer(sample: Sample): boolean {
  return sample.events.some((event) => isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID);
}

export const swingOffsets = [0, 5, 10];
export const swingChecks = swingOffsets.map(
  (due, index): Outcome => ({
    name: `Scythe swing ${index + 1}`,
    observe: (sample, { start, offset }) => {
      // The throw and the first swing share a tick. The first check runs on the next sample.
      if (offset !== Math.max(1, due)) return null;
      if (swung(due === 0 ? start : sample)) return { passed: true };
      return {
        passed: false,
        reason:
          index === 0
            ? 'Swing your Scythe as Verzik throws the purple projectile.'
            : 'Return in time to swing your Scythe five ticks after the last hit.',
      };
    },
  }),
);

export function popChecks(pops: readonly number[]): Outcome[] {
  return [...new Set(pops)].map((tick) => ({
    name: `Nylocas pop ${tick} ticks after the throw`,
    observe: (sample, { offset }) => {
      if (offset !== tick) return null;
      const expected = pops.filter((t) => t === tick).length;
      return popsOn(sample) === expected
        ? { passed: true }
        : { passed: false, reason: 'The Nylocas did not pop on time. Follow the marked route to draw them in.' };
    },
  }));
}

export function knockedBack(sample: Sample): boolean {
  return sample.events.some((event) => isCoreEvent(event, 'player_forced_move'));
}

export const avoid: Goal['avoid'] = [
  {
    name: 'Verzik or Nylocas hit',
    observe: (sample) => {
      if (bouncing(sample)) {
        return 'Verzik bounced you. Step away before her next attack.';
      }
      if (knockedBack(sample)) return null;
      // The solo lightning follows four cabbages and cannot be dodged by stepping away.
      const caught = sample.state.damageHistory.some(
        (hit) => hit.tick === sample.tick && hit.targetId === PLAYER_ACTOR_ID && hit.source !== 'Verzik lightning',
      );
      if (!caught) return null;
      if (popsOn(sample)) return 'The Nylocas caught you. Keep running as soon as it stops.';
      const purple = sample.events.some(
        (event) =>
          isEncounterVisualEvent(event) &&
          event.graphics.some(({ spotAnimId }) => spotAnimId === VERZIK_PHASE_TWO_SPOTS.purpleImpact),
      );
      return purple
        ? 'Move clear of the purple landing tile.'
        : 'A cabbage hit you. Leave the tile she aimed at before it lands.';
    },
  },
];

export const attackGuidance: Guidance['applies'] = ({ resolved, sample }) => {
  if (resolved.kind === 'action' && resolved.action.type === 'attackTarget' && sample.walkHeld) {
    return { kind: 'not-applicable', reason: 'The bounce has stunned you.' };
  }
  if (
    resolved.kind === 'action' &&
    resolved.action.type === 'attackTarget' &&
    sample.attacking &&
    sample.state.attackTarget === VERZIK_ACTOR_ID
  ) {
    return { kind: 'satisfied', reason: 'You are already attacking Verzik.' };
  }
  return undefined;
};

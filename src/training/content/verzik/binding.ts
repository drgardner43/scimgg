import { isScythe } from '../../../core/combat/player/scythe';
import { isCoreEvent } from '../../../core/events/types';
import { playerMoveToNpc } from '../../../core/movement';
import { findPathToNpc } from '../../../core/pathfinder';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { footprintDistance } from '../../../npcs/verzik/actors';
import { cloneCombatSupplies, createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createDefaultStats } from '../../../types/playerState';
import type { GroundClickAim, Guidance, Sample, Situation, TakeInput, Tile } from '../../model';

const scythe = EQUIPMENT_PRESETS.verzik.max_scythe;

export const trainingMenu = {
  summary: 'Boak the Phase 2 crabs, run webs and tank Phase 3.',
  topics: {
    Boak: {
      payoff: 'Pop crabs safely while you keep hitting Verzik.',
      intro:
        'On the purple throw, your team runs a set route on each side of her. West takes the north crabs and east takes the south. You run the full route whatever spawns. It usually costs a tick or two.',
      alternatives: ['verzik-p2-boak-west', 'verzik-p2-boak-east'],
      listHeading: 'Phase 2',
    },
    Webs: {
      payoff: 'Keep swinging your Scythe through webs.',
      intro:
        'Circle Verzik clockwise as she spins. You hit from the middle of each side and turn the corner ahead of the webs.',
      listHeading: 'Phase 3',
    },
    Tanking: {
      payoff: "Avoid Verzik's melee.",
      intro:
        'Step under her between swings to keep her still, or step away to pull her along with you. At enrage she attacks faster and a tornado chases you, so run out after every swing.',
      alternatives: ['verzik-p3-tank-under', 'verzik-p3-tank-away', 'verzik-p3-tank-enrage'],
      listHeading: 'Phase 3',
    },
    Pogtank: {
      payoff: 'Tank enrage without losing a Scythe swing.',
      intro:
        'Run laps around Verzik, ducking under her at each corner. She stays put while you outrun the tornado and swing with her. It pays off most in Hard Mode and small teams, where enrage lasts longer.',
      listHeading: 'Phase 3',
    },
    Pogwebs: {
      payoff: 'Go straight from webs into Pogtank.',
      intro:
        "If tornadoes come out during webs, trade your last north Scythe swing for a claw hit. The faster hit lines up your Scythe with Verzik's attacks.",
      listHeading: 'Phase 3',
    },
  },
} as const satisfies Situation['trainingMenu'];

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

export const attackOn = (targetId: string): TakeInput => ({
  kind: 'action',
  action: { type: 'attackTarget', targetId },
});

export const sameTile = (a: Tile, b: Tile) => a[0] === b[0] && a[1] === b[1];

export type Footprint = Parameters<typeof footprintDistance>[0];

/** Where a click on her takes a running player from `tile` in one tick; null when they cannot swing there yet. */
export function swingsFrom(tile: Tile, her: Footprint): Tile | null {
  const { position } = playerMoveToNpc([...tile], her.position, her.size);
  return footprintDistance(her, position) === 1 ? position : null;
}

/** Where a click on her takes a player on `tile` in the end: where they are, when that is beside her. */
export const besideFrom = (tile: Tile, { position, size }: Footprint): Tile =>
  findPathToNpc([...tile], position, size, 1, true).at(-1) ?? tile;

export function swung(sample: Sample, targetId: string): boolean {
  return sample.events.some(
    (event) =>
      isCoreEvent(event, 'attack_started') &&
      event.sourceId === PLAYER_ACTOR_ID &&
      event.targetId === targetId &&
      isScythe(event.weaponId),
  );
}

/** A click on Verzik asks nothing of a learner who is already attacking her, or who cannot act. */
export const attackApplies: Guidance['applies'] = ({ resolved, sample }) => {
  if (resolved.kind !== 'action' || resolved.action.type !== 'attackTarget') return undefined;
  if (sample.walkHeld) return { kind: 'not-applicable', reason: 'You cannot move yet.' };
  return sample.attacking && sample.state.attackTarget === resolved.action.targetId
    ? { kind: 'satisfied', reason: 'You are already attacking Verzik.' }
    : undefined;
};

/** A ground click judged by where it has the learner standing on tick `lands`: `refuse` says what is wrong with a tile. */
export function landingAim(aim: {
  readonly instruction: string;
  readonly lands: number;
  readonly checks: readonly string[];
  readonly refuse: (tile: Tile) => string | null;
  readonly marks?: readonly Tile[];
}): GroundClickAim {
  const { instruction, lands, checks, refuse, marks } = aim;
  return {
    instruction,
    readsThrough: lands,
    checks,
    marks,
    answeredBy: (move) => {
      const reason = refuse(move.at(lands));
      return reason === null ? { accepted: true } : { accepted: false, reason };
    },
  };
}

/** Why a click is refused that stands the learner anywhere but where the marked tile's would do as well. */
export const NOT_THE_MARK = "That click won't get you to the marked tile in time.";

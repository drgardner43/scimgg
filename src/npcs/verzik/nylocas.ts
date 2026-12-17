import type { NpcActor } from '../../core/actors/NpcActor';
import { chebyshevDistanceToRect } from '../../core/combat/chebyshevDistance';
import type { EncounterContext, EncounterTickResult, NpcMovementRequest } from '../../core/encounters/types';
import { emitEncounterVisual } from '../../core/events/encounterVisual';
import { findNpcMeleeRoute, findNpcTileRoute } from '../../core/npcRouteFinding';
import { createNpcDefinition, type DefinedNpcActor } from '../../core/npcs';
import type { Coordinate } from '../../types/simulation';
import { beginAddExit, createVerzikNpc, footprintDistance, stepToTile, VERZIK_NYLOCAS_STATS } from './actors';

/**
 * Verzik's combat Nylocas (Ischyros, Toxobolos, Hagios): they chase the player, light a fuse on
 * contact or explode on a timeout, and leave three ticks after the blast. When to summon one, which
 * variant, and what happens to survivors at a phase boundary stay with the encounter.
 */

// 57 of 59 captured adds take their first step at +3. H:t406–410 has two at +4.
const APPROACH_DELAY = 3;
// S8:t291–299 and S10:t502–512 show contact before age +5 failing to start the fuse.
const FUSE_READY_AGE = 5;
// S8:t475 steps diagonally adjacent and keeps chasing until cardinal contact at t479.
// The solo model uses a 25-tick timeout. The Wiki's Verzik Vitur article describes an
// explosion when the timer runs out.
const TIMEOUT_AGE = 25;
const CONTACT_FUSE_TICKS = 2;
// C:t366, F:t317 and I:t277 hit as the clip starts. Removal is three ticks later.
const REMOVAL_AFTER_EXPLOSION = 3;
// Use the three-player bands through two tiles (C:t145, D:t49, N:t55)
// pending solo hits at those distances. S5:t330 and H5:t351 give 7 at three tiles.
const EXPLOSION_DAMAGE_BY_DISTANCE = [56, 40, 24, 7];
const NO_DAMAGE: EncounterTickResult = { environmentalDamages: [] };

interface VerzikNylocasState {
  /** The tick its explosion starts, once the fuse is lit or the timeout reached; null before. */
  explodesAt: number | null;
}
type VerzikNylocasActor = DefinedNpcActor<VerzikNylocasState>;

export const verzikNylocasDefinition = createNpcDefinition<VerzikNylocasState, undefined>({ id: 'verzik-nylocas' });

export function isVerzikNylocas(npc: NpcActor): npc is VerzikNylocasActor {
  return verzikNylocasDefinition.isActor(npc);
}

interface VerzikNylocasVariant {
  readonly npcTypeId: number;
  readonly name: string;
}

export function createVerzikNylocas(input: {
  readonly id: string;
  readonly variant: VerzikNylocasVariant;
  readonly position: Coordinate;
  readonly tick: number;
}): VerzikNylocasActor {
  return verzikNylocasDefinition.createActor(
    {
      ...createVerzikNpc({
        id: input.id,
        npcTypeId: input.variant.npcTypeId,
        position: input.position,
        size: 2,
        hp: 25,
        tick: input.tick,
      }),
      archetypeId: input.variant.name,
      role: 'minion',
      formulaStats: structuredClone(VERZIK_NYLOCAS_STATS),
      blocksNpcMovement: false,
    },
    { explodesAt: null },
  );
}

/** Whether its explosion has started by `tick`: it plays out to its removal whatever else happens. */
export function isVerzikNylocasExploding(actor: VerzikNylocasActor, tick: number): boolean {
  return actor.state.explodesAt !== null && actor.state.explodesAt <= tick;
}

/** Its step toward the player's pre-move tile, until the fuse is lit. */
export function moveVerzikNylocas(
  actor: VerzikNylocasActor,
  tick: number,
  playerPos: Coordinate,
): NpcMovementRequest[] {
  if (tick < (actor.spawnTick ?? 0) + APPROACH_DELAY || actor.state.explodesAt !== null) return [];
  if (footprintDistance(actor, playerPos) <= 1) return [];
  // In A:t36, C:t143 and four other cases, the last step from diagonal
  // contact aligns the footprint with the target before the fuse.
  if (chebyshevDistanceToRect(...playerPos, ...actor.position, actor.size) === 1) {
    return stepToTile(actor, playerPos, findNpcMeleeRoute);
  }
  // The other 548 steps take a diagonal-first route to the target's pre-move tile. Against the
  // east or north wall the 2x2 footprint cannot stand there, so it closes to melee contact instead.
  const step = stepToTile(actor, playerPos, findNpcTileRoute);
  return step.length > 0 ? step : stepToTile(actor, playerPos, findNpcMeleeRoute);
}

/** Its turn: the removal after a blast, the fuse, then the blast itself. */
export function advanceVerzikNylocas(actor: VerzikNylocasActor, ctx: EncounterContext): EncounterTickResult {
  const age = ctx.tick - (actor.spawnTick ?? 0);
  if (age < APPROACH_DELAY) return NO_DAMAGE;
  const { state } = actor;
  if (state.explodesAt !== null && ctx.tick === state.explodesAt + REMOVAL_AFTER_EXPLOSION) {
    ctx.despawnNpc(actor.id);
    return NO_DAMAGE;
  }
  if (state.explodesAt === null) {
    if (age >= TIMEOUT_AGE) {
      state.explodesAt = ctx.tick;
    } else if (age >= FUSE_READY_AGE && footprintDistance(actor, ctx.playerPos) <= 1) {
      state.explodesAt = ctx.tick + CONTACT_FUSE_TICKS;
    } else {
      return NO_DAMAGE;
    }
  }
  if (ctx.tick !== state.explodesAt) return NO_DAMAGE;

  beginAddExit(actor);
  emitEncounterVisual(ctx.tickEvents, {
    animations: [{ actorId: actor.id, clipId: 'explode', delayCycles: 0 }],
    projectiles: [],
    graphics: [],
  });
  const distance = chebyshevDistanceToRect(...ctx.playerPos, ...actor.position, actor.size);
  const baseDamage = EXPLOSION_DAMAGE_BY_DISTANCE[distance];
  return baseDamage === undefined
    ? NO_DAMAGE
    : { environmentalDamages: [{ source: 'Verzik Nylocas', attackType: 'typeless', baseDamage }] };
}

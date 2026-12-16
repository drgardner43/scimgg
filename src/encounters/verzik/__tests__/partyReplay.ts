import type { ActorBase } from '../../../core/actors/ActorBase';
import { chebyshevDistanceToRect } from '../../../core/combat/chebyshevDistance';
import { SimulationEngine } from '../../../core/SimulationEngine';
import type { WorldState } from '../../../core/WorldState';
import { type Coordinate, PrayerType } from '../../../types/simulation';
import { VERZIK_ACTOR_ID } from '../constants';
import { phaseTwoProjectileImpactTicks } from '../PhaseTwoCombat';
import { createVerzikNpc } from '../phaseThree';
import { VERZIK_START_KEY, VerzikEncounter } from '../VerzikEncounter';

interface TeammateTile {
  readonly id: string;
  readonly tile: Coordinate;
}

type PhaseTwoCast =
  | { readonly type: 'reds' }
  | { readonly type: 'bounce'; readonly primary: readonly string[] }
  | {
      readonly type: 'urn' | 'lightning' | 'purple' | 'blood';
      readonly primary: readonly string[];
      readonly actualDelay: number;
      readonly actualMarks: readonly Coordinate[];
    };

interface PhaseTwoFrame {
  readonly tick: number;
  readonly player: Coordinate;
  readonly after: Coordinate;
  readonly teammates: readonly TeammateTile[];
  readonly overhead?: 'MAGIC' | 'RANGED' | 'MELEE' | null;
  readonly cast?: PhaseTwoCast;
}

const PROTECTION = {
  MAGIC: PrayerType.ProtectMagic,
  RANGED: PrayerType.ProtectRange,
  MELEE: PrayerType.ProtectMelee,
} as const;

/** Drive ephemeral NPCs with captured pre-movement player tiles. */
export class ReplayParty {
  private readonly activeTeammates = new Set<string>();

  constructor(private readonly world: WorldState) {}

  placeTeammates(tiles: readonly TeammateTile[]): void {
    const current = new Set(tiles.map(({ id }) => id));
    for (const id of this.activeTeammates) {
      if (current.has(id)) continue;
      this.world.removeActor(id);
      this.activeTeammates.delete(id);
    }
    for (const { id, tile } of tiles) {
      const actor = this.world.getNpc(id);
      if (actor) {
        actor.previousPosition = actor.position;
        actor.position = [...tile];
        continue;
      }
      this.world.registerNpc({
        ...createVerzikNpc({ id, npcTypeId: -1, position: [...tile], size: 1, hp: 99, tick: this.world.tick }),
        archetypeId: 'Replay teammate',
        blocksNpcMovement: false,
      });
      this.activeTeammates.add(id);
    }
  }

  getTarget(id: string): ActorBase | undefined {
    return this.world.actors.get(id);
  }
}

/** Replay recorded windup choices, deriving group marks and their timing from the player actors. */
export function replayPhaseTwoParty(start: number, frames: readonly PhaseTwoFrame[], mode: 'party' | 'recorder') {
  const encounter = new VerzikEncounter();
  const engine = new SimulationEngine({
    encounter,
    enableIntro: false,
    mechanics: { [VERZIK_START_KEY]: 'phase-two-combat', infiniteHealth: true, infinitePrayer: true },
    combatRandom: () => 0.5,
  });
  const phaseTwo = encounter['phaseTwo'];
  // Each capture supplies the attack choice. The live hazard resolver handles the damage check.
  phaseTwo.processNpcTick = () => undefined;
  const world = engine['worldState'];
  const player = world.getPlayer()!;
  const boss = world.getNpc(VERZIK_ACTOR_ID)!;
  const party = new ReplayParty(world);
  const recordedUrnExposures = new Set<number>();
  const simulatedUrnDamage = new Set<number>();
  const playerTiles = new Map(frames.map(({ tick, player }) => [tick, player.toString()]));
  const results = {
    urns: 0,
    urnTimingsMatched: 0,
    marks: 0,
    marksMatched: 0,
    extraMarks: 0,
    bounceChecks: 0,
    bounceChecksMatched: 0,
    bounceFalsePositives: 0,
    bounceFalseNegatives: 0,
    projectileChecks: 0,
    projectileChecksMatched: 0,
    ambiguousTargets: 0,
  };
  let damageIndex = 0;
  for (const frame of frames) {
    const tick = frame.tick - start;
    if (tick !== engine.currentTick + 1) throw new Error(`Missing Phase 2 replay frame before ${frame.tick}`);
    player.position = [...frame.player];
    engine['forceSetProtectionPrayer'](frame.overhead ? PROTECTION[frame.overhead] : null);
    if (mode === 'party') party.placeTeammates(frame.teammates);
    const cast = frame.cast;
    if (cast && cast.type !== 'reds') {
      const targetIds = mode === 'party' ? cast.primary : [player.id];
      const targets = targetIds.map((id) => party.getTarget(id)).filter((actor) => actor !== undefined);
      boss.combat.targetId = targets[0]?.id ?? null;
      const reaches = new Set(
        targets.map(({ position }) => chebyshevDistanceToRect(...position, ...boss.position, boss.size) <= 1),
      );
      if (reaches.size === 1) {
        const predictsBounce = reaches.has(true);
        results.bounceChecks++;
        if (predictsBounce === (cast.type === 'bounce')) results.bounceChecksMatched++;
        else if (predictsBounce) results.bounceFalsePositives++;
        else results.bounceFalseNegatives++;
      }
      if (cast.type !== 'bounce') {
        const delays = new Set(targets.map(({ position }) => phaseTwoProjectileImpactTicks(position)));
        const delay = delays.size === 1 ? delays.values().next().value : undefined;
        if (delay === undefined) results.ambiguousTargets++;
        else if (cast.type === 'urn') {
          results.urns++;
          if (delay === cast.actualDelay) results.urnTimingsMatched++;
          const recordedMarks = new Set(cast.actualMarks.map((tile) => tile.toString()));
          const landing = frame.tick + cast.actualDelay;
          results.marks += recordedMarks.size;
          const recordedPlayerTile = playerTiles.get(landing);
          if (recordedPlayerTile !== undefined && recordedMarks.has(recordedPlayerTile))
            recordedUrnExposures.add(landing);
          const markActors =
            mode === 'party' ? [player, ...frame.teammates.map(({ id }) => party.getTarget(id)!)] : [player];
          for (const { position } of markActors) {
            if (!phaseTwo.queueUrnbomb(position, tick, delay)) continue;
            if (recordedMarks.has(position.toString())) results.marksMatched++;
            else results.extraMarks++;
          }
        } else {
          results.projectileChecks++;
          if ((cast.type === 'purple' ? 3 * delay : delay) === cast.actualDelay) results.projectileChecksMatched++;
        }
      }
    }
    engine.advanceTick(frame.after);
    const history = engine.getDamageHistory();
    if (history.slice(damageIndex).some((hit) => hit.source === 'Verzik urnbomb' && hit.effectiveDamage > 0)) {
      simulatedUrnDamage.add(frame.tick);
    }
    damageIndex = history.length;
  }
  return {
    ...results,
    recordedUrnExposures: [...recordedUrnExposures].sort((a, b) => a - b),
    matchedUrnDamage: [...simulatedUrnDamage].filter((tick) => recordedUrnExposures.has(tick)),
    extraUrnDamage: [...simulatedUrnDamage].filter((tick) => !recordedUrnExposures.has(tick)),
  };
}

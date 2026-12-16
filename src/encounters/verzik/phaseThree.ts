import type { NpcActor } from '../../core/actors/NpcActor';
import type { NpcFormulaStats } from '../../core/actors/types';
import type { AttackPlan } from '../../core/combat/npcAttackRequest';
import type { EncounterContext } from '../../core/encounters/types';
import { type EncounterVisualBatch, emitEncounterVisual } from '../../core/events/encounterVisual';
import { npcProjectileSource } from '../../npcs/projectileCue';
import type { Coordinate } from '../../types/simulation';
import {
  VERZIK_PHASE_THREE_ID,
  VERZIK_PHASE_THREE_NPC_ID,
  VERZIK_PHASE_THREE_POSITION,
  VERZIK_PHASE_THREE_SEQS,
  VERZIK_PHASE_THREE_SIZE,
  VERZIK_PHASE_THREE_SPOTS,
} from './constants';

// Normal Mode infobox and Jagex's team scaling. See the facts spec's Normal Mode combat stats.
export const SOLO_HP = 2625;
export const ENRAGE_HP = SOLO_HP / 5;
export const BASIC_INTERVAL = 7;
export const ENRAGE_INTERVAL = 5;
const PHASE_THREE_STATS: NpcFormulaStats = {
  levels: { attack: 400, strength: 400, defence: 150, ranged: 300, magic: 300 },
  offensive: { atk: 80, str: 30, ranged: 80, rangedStr: 5, magic: 80, magicStr: 5 },
  defensive: { stab: 70, slash: 30, crush: 70, rangedLight: 230, rangedStandard: 230, rangedHeavy: 230, magic: 100 },
  magicDefenceUsesDefenceLevel: true,
  elementalWeakness: { element: 'fire', percent: 50 },
  poisonResistance: 100,
};

// Low-defence solo targets until the exact web and Verzik Nylocas rolls are measured.
export const VERZIK_ADD_STATS: NpcFormulaStats = {
  levels: { attack: 1, strength: 1, defence: 1, ranged: 1, magic: 1 },
  offensive: { atk: 0, str: 0, ranged: 0, rangedStr: 0, magic: 0, magicStr: 0 },
  defensive: { stab: 0, slash: 0, crush: 0, rangedLight: 0, rangedStandard: 0, rangedHeavy: 0, magic: 0 },
};

export function createVerzikNpc(input: {
  id: string;
  npcTypeId: number;
  position: Coordinate;
  size: number;
  hp: number;
  tick: number;
}): NpcActor {
  return {
    id: input.id,
    archetypeId: input.id,
    kind: 'npc',
    role: 'npc',
    npcTypeId: input.npcTypeId,
    position: [...input.position],
    previousPosition: [...input.position],
    size: input.size,
    alive: true,
    facing: 0,
    history: new Map(),
    spawnTick: input.tick,
    vitals: { hp: input.hp, maxHp: input.hp },
    combat: {
      attackSpeed: 0,
      attackRange: 0,
      attackStyle: 'typeless',
      targetId: null,
      nextActionTick: 0,
      lastAttackTick: null,
      animations: { idle: null, walk: null, run: null, attack: null, death: null },
    },
  };
}

export function createPhaseThreeBoss(enraged: boolean, spawnTick = 0): NpcActor {
  const boss = createVerzikNpc({
    id: VERZIK_PHASE_THREE_ID,
    npcTypeId: VERZIK_PHASE_THREE_NPC_ID,
    position: VERZIK_PHASE_THREE_POSITION,
    size: VERZIK_PHASE_THREE_SIZE,
    hp: SOLO_HP,
    tick: spawnTick,
  });
  const hp = enraged ? ENRAGE_HP : SOLO_HP;
  return {
    ...boss,
    archetypeId: 'Verzik Vitur',
    role: 'boss',
    vitals: { hp, maxHp: SOLO_HP },
    alwaysShowHealthBar: true,
    defenceDrainFloor: PHASE_THREE_STATS.levels.defence,
    formulaStats: structuredClone(PHASE_THREE_STATS),
    combat: {
      ...boss.combat,
      attackSpeed: enraged ? ENRAGE_INTERVAL : BASIC_INTERVAL,
      attackRange: 1,
      attackStyle: 'melee',
      targetId: 'player',
      // All ten captures open at +6. Enrage opens five ticks after its tornado appears.
      nextActionTick: spawnTick + (enraged ? ENRAGE_INTERVAL : 6),
      animations: { ...boss.combat.animations, death: VERZIK_PHASE_THREE_SEQS.death },
    },
  };
}

export function tileDistance([x, y]: Coordinate, [toX, toY]: Coordinate): number {
  return Math.max(Math.abs(x - toX), Math.abs(y - toY));
}

export function footprintDistance(npc: NpcActor, [x, y]: Coordinate): number {
  const [minX, minY] = npc.position;
  return Math.max(minX - x, x - minX - npc.size + 1, 0) + Math.max(minY - y, y - minY - npc.size + 1, 0);
}

export function faceTile(npc: NpcActor, [x, y]: Coordinate): void {
  const [sourceX, sourceY] = npcProjectileSource(npc);
  const dx = x + 0.5 - sourceX;
  const dy = y + 0.5 - sourceY;
  if (dx !== 0 || dy !== 0) npc.facing = Math.trunc(Math.atan2(-dx, -dy) * (2048 / (2 * Math.PI))) & 2047;
}

export function emitVerzikCue(
  ctx: EncounterContext,
  npc: NpcActor,
  clipId: string,
  {
    delayCycles = 0,
    projectiles = [],
    graphics = [],
  }: Partial<Pick<EncounterVisualBatch, 'projectiles' | 'graphics'>> & { delayCycles?: number } = {},
): void {
  emitEncounterVisual(ctx.tickEvents, {
    animations: [{ actorId: npc.id, clipId, delayCycles }],
    projectiles,
    graphics,
  });
}

export const MELEE_PLAN: AttackPlan = {
  formulaStyle: 'melee_crush',
  damageType: 'melee',
  attackKind: 'melee_crush',
  impactDelayTicks: 2,
  maxHit: 63,
  sourceDeathPolicy: 'cancel-before-impact',
};

// The captures give the fixed release offsets and 15 cycles per tile, with style-specific caps.
const FLIGHTS = {
  magic: { spotAnimId: VERZIK_PHASE_THREE_SPOTS.magic, release: 53, maxDuration: 126 },
  range: { spotAnimId: VERZIK_PHASE_THREE_SPOTS.range, release: 62, maxDuration: 117 },
} as const;

export function projectileBasic(npc: NpcActor, style: keyof typeof FLIGHTS, playerTile: Coordinate) {
  const { spotAnimId, release, maxDuration } = FLIGHTS[style];
  // All 664 recorded basics use the anchor before Verzik's windup-tick step. The
  // melee reach check uses the post-step footprint. A:t474 and B:t211 distinguish them.
  const sourcePosition = npcProjectileSource({ position: npc.previousPosition, size: npc.size });
  const distance = tileDistance(sourcePosition, [playerTile[0] + 0.5, playerTile[1] + 0.5]);
  const endDelayCycles = release + Math.min(maxDuration, 15 * Math.max(distance, 1));
  return {
    spotAnimId,
    sourcePosition,
    startDelayCycles: release,
    endDelayCycles,
    startHeight: 400,
    endHeight: 100,
    slope: 20,
    startOffset: 100,
  };
}

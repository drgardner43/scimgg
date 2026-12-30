import type { MovementPlan, TileOutcome } from '../../../core/partners/movement';
import { sameTile, type Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { isInQuadrant, isUnderXarpus } from '../arena';
import { XARPUS_ACID_DAMAGE, XARPUS_GUANO_DAMAGE } from '../constants';
import { splashDamage } from '../rules';
import type { XarpusQuadrant } from '../snapshot';
import { BACK_RING, closeTilesLeft } from './drops';
import { distance, isOneOf, ring, Walk } from './floor';
import { isOuterCorner } from './sides';
import type { XarpusPartnerView } from './view';

const POOL = XARPUS_ACID_DAMAGE[1];
const BURNED: TileOutcome = { hits: 1, maxDamage: POOL };
const DROPPINGS = XARPUS_GUANO_DAMAGE.reduce((sum, [, most]) => sum + most, 0);
const QUADRANTS: readonly XarpusQuadrant[] = ['nw', 'ne', 'sw', 'se'];
const isUnder = ([x, y]: Tile): boolean => isUnderXarpus([x, y]);
const inQuadrant = ([x, y]: Tile, quadrant: XarpusQuadrant): boolean => isInQuadrant([x, y], quadrant);

/** One whole number for each tile of his room. */
const tileNumber = (tile: Tile): number => tile[0] * 64 + tile[1];

/** How much worse a pool there is than on the tile agreed on, for whoever has to live with it. */
function poolIsInTheWay(tile: Tile, user: Tile | null): number {
  if (user !== null && distance(tile, user) <= 1) return 4;
  const away = ring(tile);
  return away === 3 ? 3 : away === 4 ? 2 : 1;
}

/**
 * What each tile does to a player who holds it as a tick begins, by the fight's own numbers, with the acid a partner
 * brings on itself: where it stands as he aims.
 */
export function xarpusGround(
  view: XarpusPartnerView,
  { distaste, wades, staysFor = null, cutsUnder = false }: XarpusStand,
): MovementPlan {
  const { self, tick: now, pools, acid, spits, stare, turnsOn, droppingsFrom, post } = view;
  const user = view.party.find(({ id, alive }) => id === PLAYER_ACTOR_ID && alive)?.tile ?? null;
  /** The first tick each tile hurts whoever stands on it. */
  const burnsFrom = new Map<number, number>(
    pools.filter((tile) => !isOneOf(tile, wades)).map((tile) => [tileNumber(tile), 0]),
  );
  for (const { tile, from } of acid) {
    const known = burnsFrom.get(tileNumber(tile));
    if (known === undefined || from < known) burnsFrom.set(tileNumber(tile), from);
  }
  const burns = (tick: number, tile: Tile): boolean => {
    const from = burnsFrom.get(tileNumber(tile));
    return from !== undefined && from <= tick;
  };

  const onTile = (tick: number, held: Tile): TileOutcome | null => {
    let hits = 0;
    let maxDamage = 0;
    const hit = (damage: number) => {
      hits += 1;
      maxDamage += damage;
    };
    const spit = spits.find(({ aimsOn }) => aimsOn === tick);
    const swung = spit?.onSwing === true && staysFor !== null;
    // Dragged in by the attack itself, it is on the pool for that one tick.
    const dragged =
      post !== null &&
      staysFor !== null &&
      burns(tick, post.middle) &&
      spits.some(({ aimsOn, onSwing }) => onSwing && aimsOn === tick + 1);
    // The pool there is what the swing costs, and so is what splashes on it there or as it waits.
    const paid = (swung && sameTile(held, staysFor)) || (dragged && sameTile(held, post.behind) && !burns(tick, held));
    if (burns(tick, held) && !paid) hit(POOL);
    for (const { tile, from, until } of acid) {
      const away = distance(tile, held);
      const damage = tick < from || tick > until ? null : splashDamage(away, isOneOf(tile, pools));
      if (damage !== null && !paid) hit(damage[1]);
    }
    // One tick of them is what a short cut costs: the next it could step in for. Under him already, it has had its one.
    const cut = cutsUnder && (tick === now + 1 || (tick === now + 2 && !isUnder(self.tile)));
    if (droppingsFrom !== null && tick >= droppingsFrom && isUnder(held) && !cut) {
      hits += XARPUS_GUANO_DAMAGE.length;
      maxDamage += DROPPINGS;
    }
    const takenOn = swung ? staysFor : (spit?.drop ?? null);
    let missed = 0;
    if (dragged && !sameTile(held, post.behind)) {
      missed = 1;
    } else if ((post !== null || spit?.at.includes(self.id)) && takenOn !== null && !sameTile(held, takenOn)) {
      // For a Melee his own corners are no step back, and the outer ones are a tile too far.
      missed = post !== null && (ring(held) < 3 || isOuterCorner(held)) ? 4 : poolIsInTheWay(held, user);
    } else if (user !== null && turnsOn === null && tick <= now + 2 && sameTile(held, user)) {
      // Two on one tile look like one, and a player who cannot see themselves cannot play. Once he stares it costs swings.
      missed = 1;
    }
    return hits === 0 && missed === 0 ? null : { hits, maxDamage, missed };
  };
  return {
    outcome: onTile,
    // Judged as the next tick begins, by then with what lands on it.
    crossing: (tick, tile) => (burns(tick + 1, tile) ? BURNED : null),
    mayAttack: turnsOn === null ? undefined : (tick, tile) => !strikesBack(tick, tile, stare, turnsOn),
    distaste,
  };
}

/** Ticks from his turn to the first attack there is time to walk for after seeing where he looks. */
const SEES_FIRST = 2;

/**
 * Whether an attack on `tick` from `tile` could be answered. He turns before anyone attacks and never keeps his
 * quadrant, so as he turns only the one he leaves is sure to be safe, its edges being the next ones' too. What is made
 * later is made knowing where he looks, so nothing speaks against it yet.
 */
function strikesBack(tick: number, tile: Tile, stare: XarpusQuadrant | null, turnsOn: number): boolean {
  if (tick < turnsOn) return stare !== null && inQuadrant(tile, stare);
  return tick < turnsOn + SEES_FIRST && QUADRANTS.some((quadrant) => quadrant !== stare && inQuadrant(tile, quadrant));
}

/** Where a role would be. */
export interface XarpusStand {
  readonly distaste: MovementPlan['distaste'];
  /** Pools it will cross, there being no other way to where it fights. */
  readonly wades: readonly Tile[];
  /** The tile it swings from as he aims, pool or not, or null to step back and swing late. */
  readonly staysFor?: Tile | null;
  /** It can take the droppings for one tick, where going around him would cost it a swing. */
  readonly cutsUnder?: boolean;
}

/** A pool it wades into is worth an attack and no more: enough to send it off again at once. */
const ON_A_POOL = 3;
/** From a tile or two beyond the pools to him. */
const WADES_AHEAD = 2;
/** Of two tiles as good, the one on its own side, which also keeps two Melees from choosing the same. */
const TO_ITS_SIDE = 0.2;
/** Once he stares, a place to cross over from next counts for less than being where it swings from now. */
const CROSSES_OVER = 0.5;
/** A cut under him is for saving a swing, not a few steps. */
const UNDER_HIM = 8;
/** No way in is longer; the distaste of a tile that has none. */
const FAR = 20;

/** Beside him, by the shortest clear way, or over a pool when they shut it out and it can take the hits. */
export function standsClose(
  view: XarpusPartnerView,
  { hpAfterWading, eatAtHp }: { readonly hpAfterWading: number; readonly eatAtHp: number },
): XarpusStand {
  const { self, tick, pools, acid, stare, turnsOn, spits, post } = view;
  const user = view.party.find(({ id, alive }) => id === PLAYER_ACTOR_ID && alive) ?? null;
  const swingsOn = Math.max(tick + 1, self.nextAttackTick);
  const taken = [...pools, ...acid.map(({ tile }) => tile)];
  const clear = closeTilesLeft(taken, user);
  // Its own middle is for the swings he aims on, and near its line is where it is back from there in time.
  const coming = spits.filter(({ aimsOn }) => aimsOn > tick + 1);
  const next = coming.find(({ drop, onSwing }) => drop !== null && !onSwing)?.drop ?? null;
  const spare = post === null || turnsOn !== null ? clear : clear.filter((tile) => !sameTile(tile, post.middle));
  const near = next === null ? [] : spare.filter((tile) => distance(tile, next) <= WADES_AHEAD);
  // Before a swing he aims on it comes back straight to that tile and waits there, as long as it is no pool.
  const early = post !== null && coming[0]?.onSwing === true ? clear.filter((tile) => sameTile(tile, post.middle)) : [];
  // On a tile that will do, with nobody else on it, it stands still.
  const stays =
    turnsOn === null && !view.party.some(({ alive, tile }) => alive && sameTile(tile, self.tile))
      ? near.filter((tile) => sameTile(tile, self.tile))
      : [];
  const left = [early, stays, near, spare, clear].find((tiles) => tiles.length > 0) ?? [];
  // With every tile beside him covered, a swing from a pool still does him far more harm than it does.
  const from = left.length > 0 ? left : closeTilesLeft([], user);
  // Once he stares, those its next swing can go from on time: now, or wherever he turns.
  let afterTurn = swingsOn;
  while (turnsOn !== null && afterTurn < turnsOn) afterTurn += self.attackSpeed;
  const turn = turnsOn === null ? null : readyForHisTurn(view, from, taken, Math.max(0, afterTurn - turnsOn - 1));
  const least = turn === null ? 0 : Math.min(...from.map(turn.late));
  const safe =
    turnsOn === null || turn === null
      ? from
      : from.filter((tile) =>
          swingsOn < turnsOn ? !strikesBack(swingsOn, tile, stare, turnsOn) : turn.late(tile) === least,
        );
  // On one of them it stands still until that swing is made: running about between tiles as good gains nothing.
  const holds = turn !== null && isOneOf(self.tile, safe);
  const goals = holds ? [self.tile] : safe.length > 0 ? safe : from;
  const way = new Walk(goals, taken);
  // In time for the swing, and no sooner.
  const inTime = swingsOn - tick <= WADES_AHEAD && (turnsOn === null || safe.length > 0);
  // There already, it stays for a swing that is next.
  const underfoot = swingsOn === tick + 1 && isOneOf(self.tile, goals) && isOneOf(self.tile, pools) ? [self.tile] : [];
  const inTheWay = inTime ? [...underfoot, ...way.poolsOnTheWay(self.tile)] : [];
  // There and back.
  const wades = self.hp - 2 * inTheWay.length * POOL >= hpAfterWading ? inTheWay : [];
  return {
    distaste: preferring(
      view,
      (tile) =>
        Math.min(way.from(tile), FAR) +
        (isOneOf(tile, wades) ? ON_A_POOL : 0) +
        (turn !== null
          ? (holds ? 0 : turn.worse(tile) * CROSSES_OVER) + (isUnder(tile) ? UNDER_HIM : 0)
          : post === null
            ? 0
            : distance(tile, post.middle) * TO_ITS_SIDE),
    ),
    wades,
    // The pool, and a splash as it waits.
    staysFor: post !== null && self.hp - 2 * POOL >= hpAfterWading ? post.middle : null,
    // Not where it would have to eat for it.
    cutsUnder: turnsOn !== null && self.hp - DROPPINGS > eatAtHp,
  };
}

/** A swing a tick late, against a step nearer to where it crosses over. */
const LATE = 8;

interface Readiness {
  /** Ticks the swing after his turn would be late, over the turns he can make. */
  readonly late: (tile: Tile) => number;
  /** That first, and then how far the quadrant he looks at now is. */
  readonly worse: (tile: Tile) => number;
}

/**
 * How good each of `tiles` is to be on as he turns, less being better. He never keeps his quadrant, so in there no turn
 * is in the way of a swing.
 */
function readyForHisTurn(
  { stare }: XarpusPartnerView,
  tiles: readonly Tile[],
  taken: readonly Tile[],
  /** Ticks to walk in between seeing where he looks and that swing. */
  spare: number,
): Readiness {
  const turns = QUADRANTS.filter((quadrant) => quadrant !== stare);
  const ways = turns.map(
    (next) =>
      new Walk(
        tiles.filter((tile) => !inQuadrant(tile, next)),
        taken,
      ),
  );
  const sure = tiles.filter((tile) => turns.every((next) => !inQuadrant(tile, next)));
  const over = sure.length > 0 ? new Walk(sure, taken) : null;
  const late = (tile: Tile): number => {
    let ticks = 0;
    for (const way of ways) ticks += Math.max(0, Math.ceil(Math.min(way.from(tile), FAR) / 2) - spare);
    return ticks;
  };
  return {
    late,
    worse: (tile) => (LATE * late(tile)) / ways.length + (over === null ? 0 : Math.min(over.from(tile), FAR)),
  };
}

/** Along the walls. */
export function standsBack(view: XarpusPartnerView): XarpusStand {
  return { distaste: preferring(view, (tile) => Math.max(0, BACK_RING - ring(tile))), wades: [] };
}

/** Too little to walk for: it only decides between tiles as good. */
const IN_THE_STARE = 0.05;

/** `worse`, and with a little room to the others, the user most of all. Once he stares everyone needs the same few tiles. */
function preferring({ party, turnsOn }: XarpusPartnerView, worse: (tile: Tile) => number): MovementPlan['distaste'] {
  const others = party.filter(({ alive }) => alive);
  const room = turnsOn === null ? 1 : IN_THE_STARE;
  return (tile) => {
    let sum = worse(tile);
    for (const { id, tile: at } of others) {
      const near = distance(at, tile);
      if (near <= 1) sum += room * (id === PLAYER_ACTOR_ID ? 2 : 1) * (2 - near);
    }
    return sum;
  };
}

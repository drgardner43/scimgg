import type { ActorId } from '../../../core/actors/types';
import { getFormulaStyle } from '../../../core/combat/weaponCombatData';
import { isEncounterVisualEvent } from '../../../core/events/encounterVisual';
import { LOOK_AHEAD_TICKS } from '../../../core/partners/movement';
import type { PartnerObservation, PartnerTick } from '../../../core/partners/observation';
import { type PartnerSelf, type PartnerView, sameTile, type Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { isUnderXarpus } from '../arena';
import {
  XARPUS_CENTER,
  XARPUS_FEEDING_ID,
  XARPUS_FIRST_GUANO,
  XARPUS_ID,
  XARPUS_KIND,
  XARPUS_SPIT_INTERVAL,
  XARPUS_SPOTS,
  XARPUS_STARE_INTERVAL,
} from '../constants';
import { XARPUS_BOUNCES_KEY } from '../controls';
import { isAimTick, playersInTurn, spitFlight, splatterFlight, turnAfter, XARPUS_MOST_SPLATTERS } from '../rules';
import type { XarpusQuadrant } from '../snapshot';
import { chooseDrop, isDropLeft } from './drops';
import { CLOSE_TILES, distance, isOneOf, ring } from './floor';
import { openingOf, RALOS, SPECIAL_ENERGY, WEAPONS, type Weapon } from './openings';
import {
  dealPosts,
  followLine,
  nextInLine,
  type Post,
  sideOf,
  startsLine,
  tradePosts,
  whereThereIsRoom,
} from './sides';

/** What one tick of the fight shows, or a practiced player knows of every one. */
export interface XarpusFacts {
  /** He sits, spits or stares: his pose, and the screech between the last two. Null once he is dead. */
  readonly stage: 1 | 2 | 3 | null;
  /** The quadrant he faces once he stares. */
  readonly stare: XarpusQuadrant | null;
  /** The pools on the floor. */
  readonly pools: readonly Tile[];
  /** Acid that left on this tick: its projectile shows the tile it is for and when it gets there. */
  readonly thrown: readonly { readonly tile: Tile; readonly lands: number }[];
  /** Where acid splashed on this tick, on a clear tile or a pool. */
  readonly splashed: readonly Tile[];
  /** Who died to poison on this tick, by the hitsplat. It works after he has aimed, and everything else before. */
  readonly poisoned: readonly ActorId[];
  /** The practice setting that takes the splatters away. */
  readonly splatters: boolean;
  /** The tick of the last practice jump, which replaced the fight before everyone's eyes. */
  readonly jumpedOn: number | null;
  /** The partners who fight with a weapon that shoots, as it is seen in their hands. */
  readonly shooting: readonly ActorId[];
}

/** A Melee only throws the Ralos. */
const shoots = (weapon: number | undefined): boolean => weapon !== RALOS && getFormulaStyle(weapon) === 'ranged';

/**
 * Reads the fight for a partner. What it leaves out: whether one or two splatters come and where a random one goes,
 * until they are thrown; the next stare; his hitpoints; how hard anything will hit; and every seed.
 */
export function xarpusFacts({ state, events }: PartnerTick): XarpusFacts {
  const { encounter, mechanicsConfig, currentTick } = state;
  if (encounter.kind !== XARPUS_KIND) throw new Error(`a Xarpus partner cannot read '${encounter.kind}'`);
  const { stage, stare, cueCutBeforeTick } = encounter.state;
  const visuals = events.filter(isEncounterVisualEvent);
  // It holds the whole fight in order: only this tick's end of it is read.
  let hitsFrom = state.damageHistory.length;
  while (state.damageHistory[hitsFrom - 1]?.tick === currentTick) hitsFrom -= 1;
  return {
    stage: stage ?? null,
    stare: stare ?? null,
    pools: encounter.visuals.pools.map(({ tile: [x, y] }): Tile => [x, y]),
    thrown: visuals.flatMap(({ projectiles }) =>
      projectiles.flatMap(({ spotAnimId, target, endDelayCycles }) =>
        // What he strikes back with is for a player, not a tile.
        spotAnimId === XARPUS_SPOTS.spit && target.kind === 'tile'
          ? [{ tile: [target.position[0], target.position[1]] as Tile, lands: currentTick + endDelayCycles / 30 }]
          : [],
      ),
    ),
    splashed: visuals.flatMap(({ graphics }) =>
      graphics.flatMap(({ spotAnimId, target }) =>
        spotAnimId === XARPUS_SPOTS.splash && target.kind === 'tile'
          ? [[target.position[0], target.position[1]] as Tile]
          : [],
      ),
    ),
    poisoned: state.damageHistory
      .slice(hitsFrom)
      .filter(({ source, hpAfter }) => source === 'Poison' && hpAfter <= 0)
      .map(({ targetId }) => targetId),
    splatters: mechanicsConfig[XARPUS_BOUNCES_KEY] !== false,
    jumpedOn: cueCutBeforeTick ?? null,
    shooting: (state.partners ?? []).filter(({ equipment }) => shoots(equipment.weapon)).map(({ id }) => id),
  };
}

/** Acid in the air. It lands on time or a tick late, and which cannot be told until it has. */
export interface FlyingAcid {
  readonly tile: Tile;
  readonly from: number;
  readonly until: number;
}

/** A tile that is about to be a pool, from tick `from` on at the soonest. */
type ComingPool = Pick<FlyingAcid, 'tile' | 'from'>;

/** The tick a spit aimed on `aimsOn` lands, if it is not late: he spits a tick after he aims. */
const landsOn = (aimsOn: number, tile: Tile): number => aimsOn + 1 + spitFlight(distance(tile, XARPUS_CENTER));

/** A spit still to be aimed. */
export interface SpitToCome {
  /** He reads everyone's tile as this tick begins. */
  readonly aimsOn: number;
  /** Whom it and its splatters will be for, in that order, if everyone stays where they stand. */
  readonly at: readonly ActorId[];
  /** Where this partner takes it: a Melee on its own line, and the Ranged among them all on one tile. */
  readonly drop: Tile | null;
  /** A Melee's next swings come on the tick he reads the tiles after, so that stepping back would delay one. */
  readonly onSwing: boolean;
}

export interface XarpusPartnerView extends PartnerView {
  readonly stage: XarpusFacts['stage'];
  readonly pools: readonly Tile[];
  readonly acid: readonly FlyingAcid[];
  /** The first tick he drops something on whoever is under him, or null while that is not known. */
  readonly droppingsFrom: number | null;
  /** The spits he will aim within the partners' look-ahead, soonest first. */
  readonly spits: readonly SpitToCome[];
  readonly stare: XarpusQuadrant | null;
  /** The tick he turns next, or null before the screech. Where to is a roll. */
  readonly turnsOn: number | null;
  /** The Ranged, whatever they hold now. */
  readonly shooting: readonly ActorId[];
  /** A Melee's side of him, or null for a Ranged. */
  readonly post: Post | null;
  /** What a Melee has still to attack with before it stays on the Scythe. */
  readonly opening: readonly Weapon[];
}

/** The players in his order: the user, then the partners by slot, the dead still in their places. */
const partyOrder = (ids: readonly ActorId[]): readonly ActorId[] =>
  [...ids].sort((a, b) => Number(b === PLAYER_ACTOR_ID) - Number(a === PLAYER_ACTOR_ID) || (a < b ? -1 : 1));

interface Standing {
  readonly id: ActorId;
  readonly tile: Tile;
  readonly alive: boolean;
}

/** Whom he could aim at: anyone alive and not under him. */
const canAimAt =
  (players: readonly Standing[]) =>
  (id: ActorId): boolean =>
    players.some((player) => player.id === id && player.alive && !isUnderXarpus([player.tile[0], player.tile[1]]));

/**
 * What is still in the air after `tick`. Each splash is one landing: first of what was a tick late, which can wait no
 * longer, and then of what was due. More due on a tile than splashed there is late.
 */
function stillFlying(acid: readonly FlyingAcid[], splashed: readonly Tile[], tick: number): FlyingAcid[] {
  const splashes = [...splashed];
  const landed = ({ tile }: FlyingAcid): boolean => {
    const index = splashes.findIndex((splash) => sameTile(splash, tile));
    if (index !== -1) splashes.splice(index, 1);
    return index !== -1;
  };
  for (const flying of acid) if (flying.until <= tick) landed(flying);
  return acid
    .filter((flying) => flying.until > tick && !(flying.from <= tick && landed(flying)))
    .map((flying) => ({ ...flying, from: Math.max(flying.from, tick + 1) }));
}

/** The user finds a side in his first spits. Whoever goes to another later has only followed their own line there. */
const SETTLED_AFTER = 3 * XARPUS_SPIT_INTERVAL;

/** Whether an attack goes on the tick before he aims, if none is delayed. */
function swingsBefore(aimsOn: number, self: PartnerSelf, opening: readonly Weapon[], tick: number): boolean {
  // A weapon as fast as he spits would swing on every one from then on: it steps back once instead.
  if (self.attackSpeed % XARPUS_SPIT_INTERVAL === 0) return false;
  let next = Math.max(tick + 1, self.nextAttackTick);
  for (const weapon of opening) {
    if (next >= aimsOn - 1) break;
    next += WEAPONS[weapon].attack.attackSpeed;
  }
  const since = aimsOn - 1 - next;
  return since >= 0 && since % WEAPONS.scythe.attack.attackSpeed === 0;
}

export function createXarpusObserver(): (seen: PartnerObservation<XarpusFacts>) => XarpusPartnerView {
  let jumpedOn: number | null = null;
  let feeding = false;
  let roseOn: number | null = null;
  let screechedOn: number | null = null;
  let acid: FlyingAcid[] = [];
  /** Whose turn it is, as a place in {@link partyOrder}. */
  let turn = 0;
  let before: readonly Standing[] = [];
  /** Where splatters are due off a spit still in the air, and the first tick each could land: not all of them come. */
  let owed: (ComingPool & { readonly until: number })[] = [];
  /** Whoever has shot at him stays a Ranged after changing to the Scythe, also when practice jumps back to his spits. */
  const shooting = new Set<ActorId>();
  const drops = new Map<number, Tile>();
  /** The sides as first dealt, and as they are with the user where they have gone since. */
  let deal: ReadonlyMap<ActorId, Post> | null = null;
  let posts: ReadonlyMap<ActorId, Post> | null = null;
  /** The side this one was dealt, and the one its line has brought it to since. */
  let dealt: Post | null = null;
  let cameTo: Post | null = null;
  /** The tile of its own line it last stood on as he aimed. */
  let last: Tile | null = null;
  let firstAim: number | null = null;
  /** Attacks of its own since he was there. */
  let made = 0;

  const newFight = () => {
    [feeding, roseOn, screechedOn, acid, turn, before, owed] = [false, null, null, [], 0, [], []];
    drops.clear();
    [deal, posts, dealt, cameTo, firstAim, made, last] = [null, null, null, null, null, 0, null];
  };

  return ({ facts, attacks, ...view }) => {
    const { tick, self, party, npcs } = view;
    if (facts.jumpedOn !== jumpedOn) newFight();
    jumpedOn = facts.jumpedOn;
    const players: readonly Standing[] = [self, ...party];
    for (const id of facts.shooting) shooting.add(id);
    // One who plays the user's own character is not among the partners.
    if (shoots(self.equipment.weapon)) shooting.add(self.id);

    if (feeding && npcs.some(({ id }) => id === XARPUS_ID)) roseOn = tick;
    feeding = npcs.some(({ id }) => id === XARPUS_FEEDING_ID);
    if (facts.stage === 3) screechedOn ??= tick;
    made += attacks.some(({ sourceId }) => sourceId === self.id) ? 1 : 0;

    acid = [
      ...stillFlying(acid, facts.splashed, tick),
      ...facts.thrown.map(({ tile, lands }) => ({ tile, from: lands, until: lands + 1 })),
    ];

    const aims = (on: number): boolean => roseOn !== null && isAimTick(on, roseOn);
    const order = partyOrder(players.map(({ id }) => id));
    if (facts.stage === 2 && aims(tick)) {
      // He read the tiles held as the tick began.
      const asAimed = before.map((player) => ({
        ...player,
        alive: players.some(({ id, alive }) => id === player.id && (alive || facts.poisoned.includes(id))),
      }));
      const [target, ...next] = playersInTurn(order, turn, canAimAt(asAimed));
      if (target !== undefined) {
        turn = turnAfter(order, target);
        const tileOf = (id: ActorId): Tile => asAimed.find((player) => player.id === id)!.tile;
        const at = tileOf(target);
        const lands = landsOn(tick, at);
        for (const id of facts.splatters ? next.slice(0, XARPUS_MOST_SPLATTERS) : []) {
          const tile = tileOf(id);
          // Thrown as the spit lands, which may be a tick late: from then on it is seen.
          owed.push({ tile, from: lands + splatterFlight(distance(at, tile)), until: lands + 1 });
        }
      }
    }
    const held = before.find(({ id }) => id === self.id)?.tile;
    owed = owed.filter(({ until }) => until > tick);
    before = players;

    for (const on of drops.keys()) if (on <= tick) drops.delete(on);
    // Whoever plays the user's own character is a partner to nobody, but looks after itself in the same way.
    const user = self.id === PLAYER_ACTOR_ID ? null : (players.find(({ id }) => id === PLAYER_ACTOR_ID) ?? null);
    const userTile = players.find(({ id }) => id === PLAYER_ACTOR_ID)?.tile;
    if (facts.stage === 2 && aims(tick)) firstAim ??= tick;
    if (userTile !== undefined) {
      deal ??= dealPosts(
        sideOf(userTile),
        order.filter((id) => !shooting.has(id)),
      );
      // Once he is up, only where they are as he aims counts, not the sides they run past. Always from the first deal, so
      // that a way round him moves nobody but whoever had the side it ends on.
      const settling = firstAim === null || tick <= firstAim + SETTLED_AFTER;
      if (posts === null || (settling && (roseOn === null || aims(tick)))) posts = tradePosts(deal, sideOf(userTile));
    }
    const now = shooting.has(self.id) ? null : (posts?.get(self.id) ?? null);
    // A side it has only just been given has no line yet.
    if (now?.side !== dealt?.side) [cameTo, last] = [now, null];
    dealt = now;
    const steppedBack = facts.stage === 2 && aims(tick) && held !== undefined && ring(held) > 3;
    // On the way to a side it has just been given, it is not on its line yet.
    if (cameTo !== null && steppedBack && (last !== null || startsLine(held, cameTo))) {
      last = held;
      cameTo = followLine(cameTo, held);
    }
    // It goes over right after a swing, with all the time there is until the next.
    if (cameTo !== null && facts.stage === 2 && self.nextAttackTick - tick >= self.attackSpeed - 1) {
      const roomy = whereThereIsRoom(cameTo, last, {
        taken: [...facts.pools, ...acid.map(({ tile }) => tile)],
        user: user?.tile ?? null,
        others: party.filter(({ alive }) => alive).map(({ tile }) => tile),
      });
      if (roomy !== cameTo) [cameTo, last] = [roomy, null];
    }
    const post = cameTo;
    // Only as he gets up: by the time he stares a team has long spent its special attacks.
    const opens = post !== null && (feeding || roseOn !== null) && self.special.energy >= SPECIAL_ENERGY;
    const partners = order.filter((id) => id !== PLAYER_ACTOR_ID && !shooting.has(id));
    const opening = opens ? openingOf(Math.max(0, partners.indexOf(self.id))).slice(made) : [];
    const spits: SpitToCome[] = [];
    const coming: ComingPool[] = [...acid, ...owed];
    let next = turn;
    let stood = last;
    for (let on = tick + 1; facts.stage === 2 && on <= tick + LOOK_AHEAD_TICKS; on++) {
      if (!aims(on)) continue;
      const line = playersInTurn(order, next, canAimAt(players));
      const at = line.slice(0, 1 + (facts.splatters ? XARPUS_MOST_SPLATTERS : 0));
      if (line.length > 0) next = turnAfter(order, line[0]);
      const taken = [...facts.pools, ...coming.filter(({ from }) => from <= on).map(({ tile }) => tile)];
      // Its next pool costs nothing: it is one already by the time his spit gets there.
      const due = coming.filter(({ from }) => from > on).map(({ tile }) => tile);
      if (post !== null) {
        // It steps back for every one, as players do, who neither count the turns nor trust a splatter to miss them.
        const onSwing = swingsBefore(on, self, opening, tick);
        const clear = CLOSE_TILES.filter((tile) => !isOneOf(tile, taken) && !sameTile(tile, post.middle));
        const drop = nextInLine({
          ...{ self: self.tile, post, last: stood, taken, due, user: user?.tile ?? null },
          swingsNext: swingsBefore(on + 1, self, opening, tick),
          swingsFrom: clear.length > 0 ? clear : CLOSE_TILES,
          others: party.filter(({ id, alive }) => alive && id !== PLAYER_ACTOR_ID).map(({ tile }) => tile),
        });
        if (!onSwing && drop !== null) stood = drop;
        const takenOn = onSwing ? post.middle : drop;
        if (takenOn !== null && at.includes(self.id)) coming.push({ tile: takenOn, from: landsOn(on, takenOn) });
        spits.push({ aimsOn: on, at, drop, onSwing });
        continue;
      }
      const members = players.filter(({ id }) => shooting.has(id) && at.includes(id));
      const known = drops.get(on);
      const floor = {
        taken,
        due,
        members,
        others: players.filter((player) => player.alive && !members.includes(player)),
        user,
      };
      const drop = known !== undefined && isDropLeft(known, floor) ? known : chooseDrop(floor);
      if (drop === null) drops.delete(on);
      else {
        drops.set(on, drop);
        coming.push({ tile: drop, from: landsOn(on, drop) });
      }
      spits.push({ aimsOn: on, at, drop, onSwing: false });
    }

    const sinceScreech = screechedOn === null ? null : tick - screechedOn;
    return {
      ...view,
      stage: facts.stage,
      pools: facts.pools,
      acid: [...acid],
      droppingsFrom: roseOn === null ? (feeding ? null : 0) : roseOn + XARPUS_FIRST_GUANO,
      spits,
      stare: facts.stare,
      turnsOn: sinceScreech === null ? null : tick + XARPUS_STARE_INTERVAL - (sinceScreech % XARPUS_STARE_INTERVAL),
      shooting: [...shooting],
      post,
      opening,
    };
  };
}

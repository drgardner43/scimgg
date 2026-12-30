import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../../../../core/constants';
import { isEncounterVisualEvent } from '../../../../core/events/encounterVisual';
import { playerMoveToNpc } from '../../../../core/movement';
import { viewWith } from '../../../../core/partners/__tests__/partnerFixtures';
import type { PartnerCertification } from '../../../../core/partners/judge';
import { observeTick, type PartnerTick } from '../../../../core/partners/observation';
import type { PartnerControllerInstance } from '../../../../core/partners/partner';
import { runPartner } from '../../../../core/partners/run';
import { sameTile, type Tile } from '../../../../core/partners/view';
import type { PlayerInput } from '../../../../core/playerInput';
import { PLAYER_ACTOR_ID } from '../../../../core/players/playerIds';
import type { SimulationEngine } from '../../../../core/SimulationEngine';
import type { MechanicsConfig, SimulationState } from '../../../../types/simulation';
import { createPartnerEngine } from '../../../partnerFight';
import { requestedPartners } from '../../../partnerRoster';
import { isInQuadrant, isUnderXarpus, XARPUS_OPEN_TILES } from '../../arena';
import { XARPUS_CENTER, XARPUS_KIND, XARPUS_LEAD_IN_TICKS, XARPUS_SPOTS, XARPUS_STARE_INTERVAL } from '../../constants';
import { XARPUS_BOUNCES_KEY, XARPUS_START_KEY } from '../../controls';
import { spitFlight } from '../../rules';
import type { XarpusEncounter } from '../../XarpusEncounter';
import { xarpusCertification } from '../certification';
import { chooseDrop, isDropLeft } from '../drops';
import { CLOSE_TILES, distance, isOneOf, ring, Walk } from '../floor';
import { standsClose, xarpusGround } from '../ground';
import { xarpusMelee } from '../melee';
import { xarpusRanged } from '../ranged';
import { dealPosts, followLine, nextInLine, type Post, sideOf, tradePosts, whereThereIsRoom } from '../sides';
import { createXarpusObserver, type XarpusFacts, type XarpusPartnerView, xarpusFacts } from '../view';
import { weaponStats } from './weaponStats';

const arena = getArenaConfig();
const unbounded = getArenaAllowUnboundedFallback();
beforeEach(() => clearResolvedArenaConfigs());
afterEach(() => {
  clearResolvedArenaConfigs();
  setArenaConfig(arena, unbounded);
});

/** Hundreds of decisions, on a machine that may be busy with other suites. */
const WHOLE_FIGHT_MS = 60_000;
const ROLES = { m: xarpusMelee, r: xarpusRanged } as const;
type Letter = keyof typeof ROLES;
const SCYTHE_SPEED = 5;

interface Mind {
  readonly views: XarpusPartnerView[];
  readonly inputs: (readonly PlayerInput[])[];
  readonly character: PartnerControllerInstance;
}

/**
 * Plays `letter`'s role and writes down all it was shown and did. Told to change what it is `shown`, it also decides on
 * each view after it went through JSON, which leaves only data: no engine, function or class.
 */
function mind(letter: Letter, shown?: (tick: PartnerTick) => PartnerTick): Mind {
  const views: XarpusPartnerView[] = [];
  const inputs: (readonly PlayerInput[])[] = [];
  const [observe, role] = [createXarpusObserver(), ROLES[letter].create()];
  const character: PartnerControllerInstance = {
    observe: (source) => {
      const tick = shown?.(source) ?? source;
      views.push(observe(observeTick(tick, views.at(-1) ?? null, xarpusFacts(tick))));
    },
    decide: () => {
      const view = views[views.length - 1];
      const decided = role.decide(shown ? (JSON.parse(JSON.stringify(view)) as XarpusPartnerView) : view);
      inputs.push(decided);
      return decided;
    },
  };
  return { views, inputs, character };
}

interface Options {
  readonly mechanics?: Readonly<Partial<MechanicsConfig>>;
  readonly encounterSeed?: number;
  readonly shown?: (tick: PartnerTick) => PartnerTick;
  /** Where the user goes, by tick. */
  readonly walks?: Readonly<Record<number, Tile>>;
}

/** `team`, a letter for each partner, beside a user who only walks where told. Every item bonus is zero, so nobody wins. */
function staged(team: string, seed: number, { mechanics, encounterSeed = seed, shown, walks = {} }: Options = {}) {
  const letters = [...team] as Letter[];
  const minds = letters.map((letter) => mind(letter, shown));
  const certification: PartnerCertification = {
    ...xarpusCertification,
    fight: (number, settings) => ({ ...xarpusCertification.fight(number, settings), seeds: { encounterSeed } }),
  };
  const engine = createPartnerEngine({
    ...{ certification, roleId: xarpusMelee.id, seed, itemStats: weaponStats },
    mechanics: { infiniteHealth: true, ...mechanics },
    partners: requestedPartners(
      XARPUS_KIND,
      letters.map((letter, index) => ({ slot: index + 1, roleId: ROLES[letter].id })),
    ).map((setup, index) => ({ ...setup, createController: () => minds[index].character })),
  });
  let target: Tile = engine.playerPosition;
  const states: SimulationState[] = [engine.getState()];
  /** Tiles acid was thrown at, by the tick it left: him first, then what splashed off. */
  const thrown = new Map<number, { readonly at: Tile; readonly from: Tile; readonly fromHim: boolean }[]>();
  const play = (ticks: number, each: (engine: SimulationEngine) => void = () => {}) => {
    for (let n = 0; n < ticks; n++) {
      target = walks[engine.currentTick + 1] ?? target;
      engine.advanceTick([target[0], target[1]]);
      states.push(engine.getState());
      const acid = engine.getLastTickEvents().flatMap((event) =>
        isEncounterVisualEvent(event)
          ? event.projectiles.flatMap(({ spotAnimId, target: to, startDelayCycles, sourcePosition: [x, y] }) =>
              spotAnimId === XARPUS_SPOTS.spit && to.kind === 'tile'
                ? // What splashes off a landing leaves half a tick later (`splatter`).
                  [
                    {
                      at: [to.position[0], to.position[1]] as Tile,
                      from: [Math.floor(x), Math.floor(y)] as Tile,
                      fromHim: startDelayCycles !== 15,
                    },
                  ]
                : [],
            )
          : [],
      );
      if (acid.length > 0) thrown.set(engine.currentTick, acid);
      each(engine);
    }
  };
  return { engine, minds, states, thrown, play };
}

/** Someone who never leaves a tile: nothing here reads where a path has been. */
const still = (tile: Tile) => ({ heldAfter: () => tile, passedOn: () => null });
const enrage = { [XARPUS_START_KEY]: 'enrage' } as const;

describe('what a partner counts', () => {
  // The user wanders under him and out again, so that turns are passed over.
  const walks: Options['walks'] = {
    14: [34, 34],
    40: [30, 30],
    56: [35, 36],
    66: [38, 31],
    90: [34, 35],
    110: [31, 40],
  };

  it(
    'is whom each spit and its splatters are for, and when he aims',
    () => {
      const { minds, states, thrown, play } = staged('mrr', 4, { walks });
      play(150);
      const { views } = minds[0];
      const tileOf = (tick: number, id: string): string => {
        const { playerPosition, partners = [] } = states[tick];
        return String(
          id === PLAYER_ACTOR_ID ? playerPosition : partners.find((partner) => partner.id === id)?.position,
        );
      };
      const targets = new Set<string>();
      let [aims, splattered] = [0, 0];
      for (const [tick, acid] of thrown) {
        const spit = acid.find(({ fromHim }) => fromHim);
        if (spit === undefined) continue;
        // He aims a tick before he spits, at tiles held as that tick begins; the last view before it had nobody move since.
        const [next] = views[tick - 2].spits;
        expect(next.aimsOn, `spit on ${tick}`).toBe(tick - 1);
        expect(String(spit.at), `spit on ${tick}`).toBe(tileOf(tick - 2, next.at[0]));
        targets.add(next.at[0]);
        aims += 1;
        // The spit before it or after it can be for the same tile.
        const flight = spitFlight(distance(spit.at, XARPUS_CENTER));
        // Every splatter off its landing goes to one of the next, or, with none left, anywhere.
        const lands = [...thrown].find(
          ([left, off]) =>
            left >= tick + flight &&
            left <= tick + flight + 1 &&
            off.some(({ fromHim, from }) => !fromHim && sameTile(from, spit.at)),
        );
        const wanted = next.at.slice(1).map((id) => tileOf(tick - 2, id));
        if (lands === undefined || wanted.length < 2 || wanted.every((tile) => tile === String(spit.at))) continue;
        for (const { at, from } of lands[1])
          if (sameTile(from, spit.at)) expect(wanted, `after ${tick}`).toContain(String(at));
        splattered += 1;
      }
      expect(aims).toBeGreaterThan(30);
      expect(splattered).toBeGreaterThan(8);
      expect(targets.size).toBe(4);
      // And nothing is expected that does not come.
      for (const { spits } of views.slice(0, 140)) {
        for (const { aimsOn } of spits) expect(thrown.get(aimsOn + 1)?.some(({ fromHim }) => fromHim)).toBe(true);
      }
    },
    WHOLE_FIGHT_MS,
  );

  it(
    'is where and when acid can land, on time or late, and no longer',
    () => {
      let [onTime, late] = [0, 0];
      // One alone leaves him with nothing queued behind his spit now and then, which is what makes it late.
      for (const team of ['r', 'mr']) {
        const { minds, engine, play } = staged(team, 1);
        const splashes = new Map<number, string[]>();
        play(120, () => {
          const landed = engine
            .getLastTickEvents()
            .flatMap((event) =>
              isEncounterVisualEvent(event)
                ? event.graphics.flatMap(({ spotAnimId, target }) =>
                    spotAnimId === XARPUS_SPOTS.splash && target.kind === 'tile'
                      ? [String(target.position.slice(0, 2))]
                      : [],
                  )
                : [],
            );
          splashes.set(engine.currentTick, landed);
        });
        for (const { tick, acid } of minds[0].views.slice(0, -1)) {
          const landed = splashes.get(tick + 1) ?? [];
          for (const tile of landed) {
            const expected = acid.filter((flying) => String(flying.tile) === tile);
            expect(
              expected.some(({ from, until }) => from <= tick + 1 && until >= tick + 1),
              `${tile} on ${tick + 1}`,
            ).toBe(true);
          }
          for (const { tile, until } of acid) {
            // Still in the air on its last tick: it was late.
            if (until === tick + 1) expect(landed).toContain(String(tile));
          }
          onTime += acid.filter(
            ({ tile, from, until }) => from === tick + 1 && until === tick + 2 && landed.includes(String(tile)),
          ).length;
          late += acid.filter(({ until }) => until === tick + 1).length;
        }
      }
      expect(onTime).toBeGreaterThan(10);
      expect(late).toBeGreaterThan(3);
    },
    WHOLE_FIGHT_MS,
  );

  it('is each acid on its own, when two are due on one tile', () => {
    const observe = createXarpusObserver();
    const shown = (tick: number, facts: Partial<XarpusFacts> = {}) =>
      observe({
        ...{ ...viewWith({}, []), tick, attacks: [] },
        facts: {
          ...{ stage: 2, stare: null, pools: [], thrown: [], splashed: [], poisoned: [] },
          ...{ splatters: true, jumpedOn: null, shooting: [], ...facts },
        },
      }).acid.map(({ from, until }) => [from, until]);
    const tile: Tile = [30, 30];
    shown(100, { thrown: [{ tile, lands: 104 }] });
    shown(101, { thrown: [{ tile, lands: 104 }] });
    shown(102, { thrown: [{ tile, lands: 105 }] });
    // One of the two due on 104 is late; on 105 the splash is its, and the third is late in turn.
    expect(shown(104, { splashed: [tile] })).toEqual([
      [105, 105],
      [105, 106],
    ]);
    expect(shown(105, { splashed: [tile] })).toEqual([[106, 106]]);
    expect(shown(106, { splashed: [tile] })).toEqual([]);
  });

  it.each([
    ['poison, after he has aimed at it', true],
    ['acid, before he aims', false],
  ])('is whose turn it is after a partner dies on the tick he aims, to %s', (_how, poison) => {
    const { engine, minds, states, thrown, play } = staged('rrr', 2);
    // He aims at the user on 16, and on 20 it is the first partner's turn.
    play(18);
    const actor = engine['worldState'].getPlayerById('partner:1')!;
    // The hit lands on the tick after the counter steps.
    if (poison) actor.poisonState = { ...actor.poisonState, poisonVarp: 10, poisonTickCounter: 1 };
    play(1);
    actor.vitals = { ...actor.vitals, hp: 1 };
    actor.inventory = actor.inventory.map(() => null);
    if (!poison) {
      (engine['encounter'] as XarpusEncounter)['hits'].push({
        tick: 20,
        damage: { targetId: 'partner:1', source: 'Xarpus acid pool', attackType: 'typeless', baseDamage: 99 },
      });
    }
    play(1);
    expect(engine.getState().partners?.[0].alive).toBe(false);
    play(25);
    const { views } = minds[1];
    const next = views.find(({ tick }) => tick === 20)!.spits.map(({ at }) => at[0]);
    expect(next).toEqual(poison ? ['partner:2', 'partner:3'] : ['partner:3', PLAYER_ACTOR_ID]);
    for (const tick of [25, 29, 33, 37, 41]) {
      const { playerPosition, partners = [] } = states[tick - 2];
      const [target] = views.find((view) => view.tick === tick - 2)!.spits[0].at;
      const held = target === PLAYER_ACTOR_ID ? playerPosition : partners.find(({ id }) => id === target)?.position;
      expect(String(thrown.get(tick)?.find(({ fromHim }) => fromHim)?.at), `spit on ${tick}`).toBe(String(held));
    }
  });

  it('is when he turns, and never where to', () => {
    const { minds, play } = staged('r', 3, { mechanics: enrage });
    play(80);
    const { views } = minds[0];
    let turns = 0;
    for (const [index, view] of views.slice(1).entries()) {
      const before = views[index];
      if (view.stare === before.stare) continue;
      expect(before.turnsOn).toBe(view.tick);
      expect(before.tick).toBeGreaterThanOrEqual(XARPUS_LEAD_IN_TICKS);
      turns += 1;
    }
    expect(turns).toBe(Math.floor((80 - XARPUS_LEAD_IN_TICKS) / XARPUS_STARE_INTERVAL));
  });

  it('starts over with a practice jump', () => {
    const { engine, minds, play } = staged('mr', 5);
    play(60);
    const jump = (phase: 'base' | 'enrage') =>
      engine.applyAction({
        type: 'encounterCommand',
        command: { encounter: XARPUS_KIND, type: 'jump-to-phase', phase },
      });
    expect(minds[0].views.at(-1)?.pools.length).toBeGreaterThan(5);
    jump('enrage');
    play(1);
    expect(minds[0].views.at(-1)).toMatchObject({ pools: [], acid: [], spits: [], stare: null, turnsOn: null });
    play(30);
    expect(minds[0].views.at(-1)).toMatchObject({ stage: 3, spits: [] });
    jump('base');
    play(1);
    expect(minds[0].views.at(-1)).toMatchObject({ acid: [], spits: [], stare: null, turnsOn: null });
    play(20);
    // The user is first again.
    const first = minds[0].views.find(({ tick, spits }) => tick > 92 && spits.length > 0);
    expect(first?.spits[0].at[0]).toBe(PLAYER_ACTOR_ID);
  });
});

describe('what it expects of a tile', () => {
  it(
    'is what the fight then does there',
    () => {
      const seen = { pool: 0, crossed: 0, splash: 0, under: 0 };
      for (const seed of [1, 2, 3, 4, 5]) {
        // Somebody who runs about without a thought, over pools and under him, in the first partner's place.
        const wanderer: Tile[] = Array.from({ length: 60 }, (_, n) => {
          const [x, y] = XARPUS_OPEN_TILES[(n * 67 + seed * 31) % XARPUS_OPEN_TILES.length];
          return n % 5 === 0 ? [34, 35] : [x, y];
        });
        const run = staged('m', seed);
        const { minds, engine, play } = run;
        minds[0].character.decide = () => [{ kind: 'walk', to: wanderer[Math.floor(engine.currentTick / 4) % 60] }];
        // Nothing here kills it.
        play(1);
        const actor = engine['worldState'].getPlayerById('partner:1')!;
        play(160, () => {
          actor.vitals = { ...actor.vitals, hp: 99 };
        });
        const { views } = minds[0];
        const history = engine.getState().damageHistory;
        const hitsOn = (tick: number, source: string) =>
          history.filter((hit) => hit.tick === tick && hit.targetId === 'partner:1' && hit.source === source).length;
        for (const view of views.slice(2, 158)) {
          const { tick, self } = view;
          const plan = xarpusGround(view, { distaste: () => 0, wades: [] });
          const outcome = plan.outcome(tick + 1, self.tile, still(self.tile));
          const landing = view.acid.filter(({ from, tile }) => from <= tick + 1 && distance(tile, self.tile) <= 1);
          const splashes = hitsOn(tick + 1, 'Xarpus acid splash');
          // What falls on it shows a tick later, as a pool's hits do, those of the tiles run across among them.
          const droppings = hitsOn(tick + 2, 'Under Xarpus');
          expect(droppings > 0, `droppings on ${tick + 1}`).toBe(
            isUnderXarpus([self.tile[0], self.tile[1]]) &&
              view.droppingsFrom !== null &&
              tick + 1 >= view.droppingsFrom,
          );
          expect(splashes).toBeLessThanOrEqual(landing.length);
          const path = run.states[tick].partners![0].movementPath;
          const run_ = path.filter((through) => !sameTile(through, self.tile));
          const crossed = run_.filter((through) => {
            const before = xarpusGround(views[view.tick - 1], { distaste: () => 0, wades: [] });
            return before.crossing!(tick, through) !== null;
          }).length;
          const pools = hitsOn(tick + 2, 'Xarpus acid pool');
          const onPool = view.pools.some((pool) => sameTile(pool, self.tile));
          if (landing.length === 0) {
            expect(pools, `pools on ${tick + 1}`).toBe(crossed + Number(onPool));
            expect(outcome?.hits ?? 0, `on ${tick + 1}`).toBe(Number(onPool) + droppings);
          } else {
            expect(outcome?.hits ?? 0).toBeGreaterThanOrEqual(splashes + droppings);
          }
          seen.pool += Number(onPool);
          seen.crossed += crossed;
          seen.splash += splashes;
          seen.under += droppings;
        }
      }
      for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(5);
    },
    WHOLE_FIGHT_MS,
  );

  it('allows an attack only where he cannot strike back, whichever way he turns next', () => {
    const { minds, play } = staged('r', 3, { mechanics: enrage });
    play(40);
    const { views } = minds[0];
    const mayAttack = (view: XarpusPartnerView, tick: number, tile: Tile) =>
      xarpusGround(view, { distaste: () => 0, wades: [] }).mayAttack?.(tick, tile);
    const early = views.find(({ stage }) => stage === 3)!;
    const staring = views.find(({ stare }) => stare !== null)!;
    const stare = staring.stare!;
    for (const [x, y] of XARPUS_OPEN_TILES) {
      const tile: Tile = [x, y];
      const watched = isInQuadrant([x, y], stare);
      // Until he first looks anywhere, and until he next turns, what he does is known.
      expect(mayAttack(early, early.turnsOn! - 1, tile)).toBe(true);
      expect(mayAttack(early, early.turnsOn!, tile)).toBe(false);
      expect(mayAttack(staring, staring.turnsOn! - 1, tile)).toBe(!watched);
      const others = (['nw', 'ne', 'sw', 'se'] as const).filter((quadrant) => quadrant !== stare);
      expect(mayAttack(staring, staring.turnsOn!, tile)).toBe(
        !others.some((quadrant) => isInQuadrant([x, y], quadrant)),
      );
    }
    expect(mayAttack({ ...staring, turnsOn: null }, 0, [34, 38])).toBeUndefined();
  });
});

describe('where the Ranged take his spits', () => {
  const standing = (id: string, tile: Tile) => ({ id, tile });
  const floor = {
    taken: [],
    due: [],
    members: [standing('partner:1', [34, 41]), standing('partner:2', [38, 41])],
    others: [],
    user: standing(PLAYER_ACTOR_ID, [34, 32]),
  } as const;

  it('is one tile on the outer ring, off the user', () => {
    const drop = chooseDrop(floor)!;
    expect(distance(drop, floor.user.tile)).toBeGreaterThanOrEqual(3);
    expect(ring(drop)).toBe(7);
  });

  it('is twice the same where the first acid only lands once they have left', () => {
    const first = chooseDrop(floor)!;
    // Beside the one they would otherwise pick, and no nearer.
    const other = XARPUS_OPEN_TILES.map(([x, y]): Tile => [x, y]).find(
      (tile) => ring(tile) === ring(first) && distance(tile, first) === 1 && isDropLeft(tile, floor),
    )!;
    expect(chooseDrop({ ...floor, due: [other] })).toEqual(other);
    expect(chooseDrop({ ...floor, taken: [other] })).not.toEqual(other);
  });

  it('is never on a pool or too near a user who has come over', () => {
    const drop = chooseDrop(floor)!;
    expect(isDropLeft(drop, floor)).toBe(true);
    expect(isDropLeft(drop, { ...floor, taken: [drop] })).toBe(false);
    expect(isDropLeft(drop, { ...floor, user: standing(PLAYER_ACTOR_ID, [drop[0] - 2, drop[1]]) })).toBe(false);
    expect(chooseDrop({ ...floor, taken: XARPUS_OPEN_TILES })).toBeNull();
  });

  it(
    'is where they nearly always all are as he aims, so that they leave one pool between them',
    () => {
      const { minds, thrown, states, play } = staged('rrr', 2);
      play(130);
      let [shared, apart] = [0, 0];
      for (const view of minds[0].views.slice(0, 128)) {
        const [spit] = view.spits;
        if (spit === undefined || spit.aimsOn !== view.tick + 1) continue;
        const members = view.spits[0].at.filter((id) => id !== PLAYER_ACTOR_ID);
        const tiles = new Set(
          states[view.tick].partners!.filter(({ id }) => members.includes(id)).map(({ position }) => String(position)),
        );
        // Acid at random on the tile they had agreed on can leave too little time for another.
        const agreed = minds[0].views[view.tick - 3].spits.find(({ aimsOn }) => aimsOn === spit.aimsOn)?.drop;
        if (String(agreed) !== String(spit.drop)) continue;
        if (tiles.size === 1 && tiles.has(String(spit.drop))) shared += 1;
        else apart += 1;
      }
      expect(shared).toBeGreaterThan(20);
      // Two spits a run apart can leave one of them a tick short.
      expect(apart).toBeLessThan(shared / 3);
      // Nothing splashed off a spit at them but what was for the user.
      expect(thrown.size).toBeGreaterThan(25);
      for (const { views } of minds) {
        for (const { tick, spits } of views) {
          expect(spits.map(({ drop }) => drop)).toEqual(
            minds[0].views[tick - views[0].tick].spits.map(({ drop }) => drop),
          );
        }
      }
    },
    WHOLE_FIGHT_MS,
  );
});

describe('how the Ranged fight', () => {
  const BLOWPIPE = 12926;
  const SCYTHE = 22325;

  /** What each partner attacked with, and from which ring, from now on. */
  const attacksOf = ({ engine, play }: ReturnType<typeof staged>, ticks: number) => {
    const made: { readonly tick: number; readonly weapon: number; readonly from: number }[] = [];
    play(ticks, () => {
      for (const { id, equipment, position } of engine.getState().partners ?? []) {
        const attacked = engine
          .getLastTickEvents()
          .some((event) => event.type === 'attack_started' && event.sourceId === id);
        if (attacked) {
          made.push({ tick: engine.currentTick, weapon: equipment.weapon!, from: ring([position[0], position[1]]) });
        }
      }
    });
    return made;
  };

  it(
    'is with the blowpipe from the outer ring, in full Void, while he spits',
    () => {
      const run = staged('rr', 4);
      const made = attacksOf(run, 110);
      expect(made.length).toBeGreaterThan(60);
      expect(new Set(made.map(({ weapon }) => weapon))).toEqual(new Set([BLOWPIPE]));
      expect(made.filter(({ from }) => from === 7).length / made.length).toBeGreaterThan(0.85);
      for (const { equipment } of run.engine.getState().partners!) {
        expect(equipment).toMatchObject({ head: 11664, body: 13072, legs: 13073, hands: 8842 });
      }
    },
    WHOLE_FIGHT_MS,
  );

  it(
    'is beside him with the Scythe, in the gear of a Melee, once he stares',
    () => {
      const run = staged('rr', 4, { mechanics: enrage });
      const made = attacksOf(run, 90);
      const stares = run.minds[0].views.find(({ stage }) => stage === 3)!.tick;
      const swings = made.filter(({ tick }) => tick > stares + 1);
      expect(new Set(swings.map(({ weapon, from }) => `${weapon} from ${from}`))).toEqual(
        new Set([`${SCYTHE} from 3`]),
      );
      expect(swings.length).toBeGreaterThan(16);
      for (const { equipment } of run.engine.getState().partners!) {
        expect(equipment).toEqual(xarpusMelee.loadout.equipment);
      }
      expect(run.engine.getState().damageHistory.some(({ source }) => source === 'Xarpus retaliation')).toBe(false);
    },
    WHOLE_FIGHT_MS,
  );

  it('is with the blowpipe again when practice jumps back to his spits', () => {
    const observe = createXarpusObserver();
    const { minds, play } = staged('mr', 4, { mechanics: enrage });
    play(20);
    const seen = (view: XarpusPartnerView, facts: Partial<XarpusFacts>) =>
      observe({
        ...view,
        attacks: [],
        facts: {
          ...{ stage: 2, stare: null, pools: [], thrown: [], splashed: [], poisoned: [], splatters: true },
          ...{ jumpedOn: null, shooting: [] },
          ...facts,
        },
      });
    const view = minds[1].views.at(-1)!;
    seen(view, { shooting: ['partner:2'] });
    seen(view, { stage: 3 });
    // Still with the Scythe in hand as the new fight begins.
    const back = seen(view, { jumpedOn: view.tick });
    expect(back).toMatchObject({ shooting: ['partner:2'], post: null });
    const worn = xarpusRanged
      .create()
      .decide({
        ...back,
        self: {
          ...back.self,
          equipment: xarpusMelee.loadout.equipment,
          inventory: [{ id: BLOWPIPE }, ...[11664, 13072, 13073, 8842, 28955, 33639, 28310].map((id) => ({ id }))],
        },
      })
      .flatMap((input) =>
        input.kind === 'action' && input.action.type === 'equipFromInventory' ? [input.action.itemId] : [],
      );
    expect(worn).toContain(BLOWPIPE);
  });
});

/** When each attacks first, in ticks after he gets up (docs/encounters/xarpus-facts-spec.md, "How a team opens"). */
const RECORDED_OPENINGS = [
  [1, 7, 13],
  [1, 7, 12],
  [1, 7, 13],
  [1, 6, 12],
];

describe('how each Melee opens', () => {
  const weapons = { 22325: 'scythe', 21003: 'maul', 11804: 'godsword', 28922: 'ralos' } as Record<number, string>;

  it('is with a special attack or two, and then only the Scythe', () => {
    const { engine, play } = staged('mmmm', 3);
    const attacks: string[][] = [[], [], [], []];
    const spent: number[] = [0, 0, 0, 0];
    play(60, () => {
      const { partners = [] } = engine.getState();
      for (const [index, { id, equipment }] of partners.entries()) {
        const swung = engine
          .getLastTickEvents()
          .some((event) => event.type === 'attack_started' && event.sourceId === id);
        if (!swung) continue;
        attacks[index].push(weapons[equipment.weapon!]);
        const { energy } = engine['worldState'].getPlayerById(id)!.specialAttack;
        if (attacks[index].length === 2) spent[index] = 100 - energy;
      }
    });
    expect(attacks.map((made) => made.slice(0, 3))).toEqual([
      ['maul', 'ralos', 'scythe'],
      ['maul', 'scythe', 'scythe'],
      ['maul', 'godsword', 'scythe'],
      ['scythe', 'ralos', 'scythe'],
    ]);
    expect(spent).toEqual([100, 50, 100, 50]);
    for (const made of attacks) expect(new Set(made.slice(2))).toEqual(new Set(['scythe']));
  });

  it('is left out of a fight that starts with his stare', () => {
    const { minds, play } = staged('mm', 3, { mechanics: enrage });
    play(20);
    for (const { views } of minds) expect(views.every(({ opening }) => opening.length === 0)).toBe(true);
  });

  it('does not make a Ranged of whoever throws the Ralos', () => {
    const { minds, play } = staged('mr', 3);
    play(20);
    for (const { shooting } of minds[1].views) expect(shooting).toEqual(['partner:2']);
  });
});

describe('where each Melee fights', () => {
  const ids = ['partner:1', 'partner:2', 'partner:3', 'partner:4'];

  it('is a side of its own, and a fourth goes the other way along one of them', () => {
    for (const user of ['n', 'e', 's', 'w'] as const) {
      const posts = dealPosts(user, ids);
      const three = ids.slice(0, 3).map((id) => posts.get(id)!);
      expect(new Set([user, ...three.map(({ side }) => side)]).size).toBe(4);
      const fourth = posts.get('partner:4')!;
      const shared = three.find(({ side }) => side === fourth.side)!;
      expect(fourth.way).toBe(-shared.way);
      expect(distance(fourth.middle, shared.middle)).toBe(1);
      for (const { middle, side } of posts.values()) {
        expect(sideOf(middle)).toBe(side);
        expect(CLOSE_TILES.some((tile) => sameTile(tile, middle))).toBe(true);
      }
    }
  });

  it('changes only with whoever had the side the user goes to', () => {
    const posts = dealPosts('s', ids.slice(0, 3));
    const after = tradePosts(posts, 'w');
    const moved = ids.slice(0, 3).filter((id) => after.get(id)!.side !== posts.get(id)!.side);
    expect(moved.map((id) => [posts.get(id)!.side, after.get(id)!.side])).toEqual([['w', 's']]);
    expect(tradePosts(after, 'w')).toBe(after);
  });

  it('is a line of pools, each beside the last, that it can swing on either side of', () => {
    for (const post of [...dealPosts('s', ids).values()]) {
      const taken: Tile[] = [];
      for (let count = 0; count < 3; count++) {
        const swingsFrom = CLOSE_TILES.filter((tile) => !sameTile(tile, post.middle));
        const [self] = [...swingsFrom].sort(
          (a, b) => distance(a, taken.at(-1) ?? post.middle) - distance(b, taken.at(-1) ?? post.middle),
        );
        const drop = nextInLine({
          self,
          post,
          last: taken.at(-1) ?? null,
          swingsFrom,
          taken,
          due: [],
          user: null,
          others: [],
          swingsNext: false,
        })!;
        expect(ring(drop)).toBe(5);
        expect(new Walk(swingsFrom, taken).from(drop)).toBe(2);
        // The one straight behind its middle tile is left out.
        if (count > 0) expect(distance(drop, taken[count - 1])).toBeLessThanOrEqual(2);
        taken.push(drop);
      }
      expect(
        nextInLine({
          self: post.middle,
          post,
          last: null,
          swingsFrom: CLOSE_TILES,
          taken: [],
          due: [],
          user: taken[0],
          others: [],
          swingsNext: false,
        }),
      ).not.toEqual(taken[0]);
    }
  });

  it('goes on from the tile it last stood on, and past his corner from the next side', () => {
    const post = dealPosts('s', ids).get('partner:1')!;
    expect([post.side, post.way]).toEqual(['n', 1]);
    const next = (last: Tile, taken: readonly Tile[]) =>
      nextInLine({
        ...{ self: [36, 38], post: followLine(post, last), last, swingsFrom: CLOSE_TILES, taken },
        ...{ due: [], user: null, others: [], swingsNext: false },
      });
    // The same tile until it is a pool, and then the one beside it, though those behind are clear again.
    expect(next([37, 40], [])).toEqual([37, 40]);
    expect(next([37, 40], [[37, 40]])).toEqual([38, 40]);
    // His corner is cut: over the tile inside the outermost one.
    expect(next([38, 40], [[38, 40]])).toEqual([38, 39]);
    expect(followLine(post, [38, 40])).toBe(post);
    expect(followLine(post, [38, 39])).toBe(post);
    expect(followLine(post, [39, 39])).toMatchObject({ side: 'e', way: 1, middle: [37, 35] });
    expect(followLine(dealPosts('s', ids).get('partner:4')!, [29, 39])).toMatchObject({ side: 'w', way: -1 });
    // A tile of a side it has given up, and all the way round him.
    expect(followLine(post, [39, 35])).toBe(post);
    let now = post;
    for (const [x, y] of [
      [39, 39],
      [38, 30],
      [29, 31],
      [30, 40],
    ])
      now = followLine(now, [x, y]);
    expect(now.side).toBe('n');
  });

  it('is another side once there are pools on both hands, rather one that nobody is on', () => {
    const post = dealPosts('s', ids).get('partner:1')!;
    const corner: Tile = [38, 39];
    const north = [30, 31, 32, 33, 34, 35, 36, 37, 38].map((x): Tile => [x, 40]);
    const east = [31, 32, 33, 34, 35, 36, 37, 38, 39].map((y): Tile => [39, y]);
    const [user, southerner]: Tile[] = [
      [27, 28],
      [34, 32],
    ];
    const boxedIn = { taken: [corner, ...north, ...east], user, others: [user, southerner] };
    expect(whereThereIsRoom(post, corner, { ...boxedIn, taken: [corner, ...north] })).toBe(post);
    expect(whereThereIsRoom(post, corner, boxedIn).side).toBe('w');
    expect(whereThereIsRoom(post, corner, { ...boxedIn, others: [[31, 35]] }).side).not.toBe('n');
    // A tile that lies behind pools is no room.
    const behind: Tile[] = [
      [37, 37],
      [37, 38],
      [38, 37],
      [36, 38],
      [37, 36],
    ];
    expect(whereThereIsRoom(post, [38, 40], { ...boxedIn, taken: [...behind, ...north, ...east] }).side).toBe('w');
  });

  it('is still its own side while only the user is in the way there', () => {
    const post = dealPosts('s', ids).get('partner:1')!;
    for (const user of [
      [35, 38],
      [35, 40],
    ] as const) {
      expect(whereThereIsRoom(post, null, { taken: [], user, others: [user] })).toBe(post);
    }
  });

  it('is as dealt after the user has run round him, and one trade away after half of that', () => {
    const [n, e, s, w]: Tile[] = [
      [34, 40],
      [39, 35],
      [34, 30],
      [29, 35],
    ];
    const up = XARPUS_LEAD_IN_TICKS;
    const sidesAfter = (walks: Options['walks']) => {
      const { minds, play } = staged('mmm', 3, { walks: { 1: s, ...walks } });
      play(up + 24);
      return minds.map(({ views }) => views.at(-1)!.post!.side).join('');
    };
    const dealt = sidesAfter({});
    expect([...dealt].sort().join('')).toBe('enw');
    expect(sidesAfter({ [up + 1]: e, [up + 6]: n, [up + 11]: w, [up + 16]: s })).toBe(dealt);
    expect(sidesAfter({ [up + 4]: e, [up + 10]: n })).toBe(dealt.replace('n', 's'));
  });

  it('is never his outer corner, and on the marked row while that has room', () => {
    const { minds, engine, play } = staged('mm', 3);
    const steps = { onTheRow: 0, off: 0, corner: 0 };
    play(130, () => {
      for (const [index, { id, position }] of engine.getState().partners!.entries()) {
        const { spits } = minds[index].views.at(-2) ?? minds[index].views.at(-1)!;
        const spit = spits.find(({ aimsOn }) => aimsOn === engine.currentTick + 1);
        const swung = engine
          .getLastTickEvents()
          .some((event) => event.type === 'attack_started' && event.sourceId === id);
        if (spit === undefined || swung) continue;
        const [far, near] = [Math.abs(position[0] - XARPUS_CENTER[0]), Math.abs(position[1] - XARPUS_CENTER[1])].sort(
          (a, b) => b - a,
        );
        if (far === 5 && near === 5) steps.corner += 1;
        else if ((far === 5 && near < 5) || (far === 4 && near === 4)) steps.onTheRow += 1;
        else steps.off += 1;
      }
    });
    expect(steps.corner).toBe(0);
    expect(steps.onTheRow).toBeGreaterThan(35);
    expect(steps.off / steps.onTheRow).toBeLessThan(0.1);
  });

  it('is the side the user left, for whoever had the one they go to, also after its next spits', () => {
    const sides: Readonly<Record<string, Tile>> = { n: [34, 38], e: [37, 35], s: [34, 32], w: [31, 35] };
    for (const [from, to] of ['ne', 'es', 'sw', 'wn', 'en', 'ws']) {
      const { minds, play } = staged('mmm', 3, { walks: { 1: sides[from], [XARPUS_LEAD_IN_TICKS + 9]: sides[to] } });
      play(XARPUS_LEAD_IN_TICKS + 32);
      const held = minds.map(({ views }) => views.at(-1)!.post!.side);
      expect([...held, to].sort().join(''), `${from} to ${to}`).toBe('ensw');
    }
  });

  it('is on the outer ring for a Ranged who plays the user', () => {
    const { character, views } = mind('r');
    const engine = createPartnerEngine({
      ...{ certification: xarpusCertification, roleId: xarpusRanged.id, seed: 2, itemStats: weaponStats },
      mechanics: { infiniteHealth: true },
    });
    runPartner({
      ...{ engine, character, certification: xarpusCertification, role: { roleId: xarpusRanged.id }, maxTicks: 100 },
    });
    expect(views.every(({ post }) => post === null)).toBe(true);
    const rings = views.slice(XARPUS_LEAD_IN_TICKS).map(({ self }) => ring(self.tile));
    expect(rings.filter((at) => at === 7).length / rings.length).toBeGreaterThan(0.7);
  });

  it('is nowhere that its next swing would drag it onto a pool from', () => {
    const post = dealPosts('s', ids).get('partner:1')!;
    const floor = { self: post.middle, post, last: null, swingsFrom: CLOSE_TILES, due: [], user: null, others: [] };
    const beside: Tile = [35, 38];
    const drop = nextInLine({ ...floor, taken: [post.middle, beside], swingsNext: true })!;
    const { position } = playerMoveToNpc([drop[0], drop[1]], [32, 33], 5, true);
    expect([post.middle, beside]).not.toContainEqual(position);
  });

  it.each(['mmm', 'mmmm', 'mmr'])(
    '%s step back for every spit and swing every five ticks, dragged onto their middle tile for a swing as he aims',
    (team) => {
      const { minds, engine, play } = staged(team, 5);
      play(1);
      const melees = [...team].flatMap((letter, index) => (letter === 'm' ? [index] : []));
      const swings = melees.map((): number[] => []);
      let [together, onMiddle, elsewhere, dragged, stood, back, stayed] = [0, 0, 0, 0, 0, 0, 0];
      let before: readonly Tile[] = [];
      play(100, () => {
        const { partners = [] } = engine.getState();
        for (const [at, index] of melees.entries()) {
          const id = `partner:${index + 1}`;
          const swung = engine
            .getLastTickEvents()
            .some((event) => event.type === 'attack_started' && event.sourceId === id);
          if (swung) swings[at].push(engine.currentTick);
          const { spits, pools, post } = minds[index].views.at(-2)!;
          // Whoever the spit is for.
          if (!spits.some(({ aimsOn }) => aimsOn === engine.currentTick + 1)) continue;
          const { middle, behind } = post as Post;
          const [x, y] = partners[index].position;
          if (!swung) {
            if (ring([x, y]) > 3) back += 1;
            else stayed += 1;
          } else if (sameTile([x, y], middle)) {
            onMiddle += 1;
            if (!isOneOf(middle, pools)) continue;
            if (sameTile(before[index], behind)) dragged += 1;
            else stood += 1;
          } else elsewhere += 1;
        }
        before = partners.map(({ position: [x, y] }): Tile => [x, y]);
        const tiles = melees.map((index) => String(partners[index].position));
        if (engine.currentTick > XARPUS_LEAD_IN_TICKS && new Set(tiles).size < tiles.length) together += 1;
      });
      expect(new Set(melees.slice(0, 3).map((index) => minds[index].views.at(-1)!.post!.side)).size).toBe(
        melees.length > 3 ? 3 : melees.length,
      );
      // Four share three sides, and recorded fives have two on one tile on a fifth of all ticks.
      expect(together).toBeLessThan(melees.length > 3 ? 20 : 5);
      expect(onMiddle).toBeGreaterThanOrEqual(2 * melees.length);
      expect(elsewhere).toBeLessThanOrEqual(1);
      // The more in the room, the longer until a pool is on every middle tile, and one who has gone round a corner may
      // find a clear one there.
      expect(dragged).toBeGreaterThanOrEqual(melees.length > 3 ? 3 : melees.length);
      expect(stood).toBeLessThanOrEqual(1);
      expect(back).toBeGreaterThan(12 * melees.length);
      expect(stayed / back).toBeLessThan(0.1);
      // He gets up on the last tick of the lead-in. Only the Scythe is left from the third attack on.
      const opened = swings.map((ticks) => ticks.slice(0, 3).map((tick) => tick - XARPUS_LEAD_IN_TICKS));
      expect(opened).toEqual(RECORDED_OPENINGS.slice(0, melees.length));
      const gaps = swings.flatMap((ticks) => ticks.slice(3).map((tick, index) => tick - ticks[index + 2]));
      expect(gaps.filter((gap) => gap === SCYTHE_SPEED).length / gaps.length).toBeGreaterThan(0.85);
      // Now and then one is splashed as it waits for such a swing or makes it, and never otherwise.
      const hits = engine.getState().damageHistory.filter(({ source }) => source === 'Xarpus acid splash');
      const splashed = hits.filter(({ targetId }) => targetId !== PLAYER_ACTOR_ID);
      expect(splashed.length).toBeLessThanOrEqual(melees.length);
      for (const { tick, targetId } of splashed) {
        const { views } = minds[Number(targetId.slice('partner:'.length)) - 1];
        // It holds the tile behind as the tick before his aim begins, and the middle one as the aim does.
        const coming = views.find((view) => view.tick === tick - 2)!.spits;
        expect(
          coming.some(({ aimsOn, onSwing }) => onSwing && (aimsOn === tick || aimsOn === tick + 1)),
          `${targetId} on ${tick}`,
        ).toBe(true);
      }
    },
    WHOLE_FIGHT_MS,
  );

  it(
    'is reached without a step more than it takes: out and in for a spit, and straight to the tile of the next swing',
    () => {
      const { minds, engine, play } = staged('mmm', 5);
      const trails: Tile[][] = minds.map(() => []);
      play(110, () => {
        for (const [index, { position }] of engine.getState().partners!.entries()) {
          trails[index][engine.currentTick] = [position[0], position[1]];
        }
      });
      let [twice, more, waited, late] = [0, 0, 0, 0];
      for (const [index, { views }] of minds.entries()) {
        const trail = trails[index];
        // From the third spit on, when the special attacks are over.
        for (const { tick, spits, pools, post } of views.filter((view) => view.tick > XARPUS_LEAD_IN_TICKS + 16)) {
          const [now, next] = spits;
          if (now?.aimsOn !== tick + 1 || next === undefined || trail[tick + 4] === undefined || now.onSwing) continue;
          if (!next.onSwing) {
            const moves = [1, 2, 3, 4].filter((after) => !sameTile(trail[tick + after], trail[tick + after - 1]));
            if (moves.length <= 2) twice += 1;
            else more += 1;
          } else if (!isOneOf(post!.middle, pools) && sameTile(trail[tick + 4], post!.middle)) {
            if (sameTile(trail[tick + 2], post!.middle)) waited += 1;
            else late += 1;
          }
        }
      }
      expect(twice).toBeGreaterThan(25);
      expect(more / twice).toBeLessThan(0.15);
      expect(waited).toBeGreaterThan(2);
      expect(late).toBeLessThanOrEqual(waited / 2);
    },
    WHOLE_FIGHT_MS,
  );

  it('is back out of his spit in time rather than on a pool it cannot afford', () => {
    const { minds, play } = staged('m', 1);
    play(30);
    const view = minds[0].views.at(-1)!;
    const { middle } = view.post!;
    const drop: Tile = [34, 40];
    const aimed = {
      ...view,
      pools: [middle],
      acid: [],
      spits: [{ aimsOn: view.tick + 1, at: [view.self.id], drop, onSwing: true }],
    };
    const on = (hp: number, tile: Tile) => {
      const now = { ...aimed, self: { ...aimed.self, hp } };
      return xarpusGround(now, standsClose(now, { hpAfterWading: 15, eatAtHp: 50 })).outcome(
        view.tick + 1,
        tile,
        still(tile),
      );
    };
    expect(on(90, middle)).toBeNull();
    expect(on(90, drop)).toMatchObject({ hits: 0, missed: expect.any(Number) });
    expect(on(20, middle)).toMatchObject({ hits: 1 });
    expect(on(20, drop)).toBeNull();
  });
});

describe('how they fight once he stares', () => {
  it.each(['mmr', 'rrr'])(
    '%s swing every five ticks around the pools, and walk only as far as that takes',
    (team) => {
      const { engine, minds, play } = staged(team, 1);
      play(90);
      // His hitpoints never fall here, as no item has a bonus.
      Object.defineProperty(engine['encounter'], 'screechHp', { value: Number.POSITIVE_INFINITY });
      const swings: number[][] = minds.map(() => []);
      const turns: number[] = [];
      let [ahead, waited, stood, steps, ran] = [0, 0, 0, 0, 0];
      let before: readonly Tile[] = [];
      play(150, () => {
        const { stare, turnsOn } = minds[0].views.at(-1)!;
        if (stare !== null && turnsOn === engine.currentTick + XARPUS_STARE_INTERVAL) turns.push(engine.currentTick);
        for (const [index, { id, position }] of engine.getState().partners!.entries()) {
          if (turns.length === 0) continue;
          const swung = engine
            .getLastTickEvents()
            .some((event) => event.type === 'attack_started' && event.sourceId === id);
          if (swung) swings[index].push(engine.currentTick);
          const tile: Tile = [position[0], position[1]];
          ran += distance(tile, before[index] ?? tile);
          const { self, stare: seen, turnsOn: turn } = minds[index].views.at(-1)!;
          if (seen === null || turn === null) continue;
          // Safe where it is, and with time to see him turn before its next swing: no reason to go anywhere.
          const safe = !isInQuadrant([before[index][0], before[index][1]], stare!);
          if (safe && turn < engine.currentTick + XARPUS_STARE_INTERVAL && self.nextAttackTick >= turn + 2) {
            if (sameTile(tile, before[index])) stood += 1;
            else steps += 1;
          }
          // The tick before its next swing, or before the turn that swing is due on, it is where he is sure not to look.
          if (engine.currentTick !== turn - 1 || self.nextAttackTick !== turn) continue;
          waited += 1;
          if (isInQuadrant([position[0], position[1]], seen)) ahead += 1;
        }
        before = engine.getState().partners!.map(({ position: [x, y] }): Tile => [x, y]);
      });
      expect(turns.length).toBeGreaterThan(14);
      for (const made of swings) {
        // Where he looks first cannot be known, so only the swing that meets that turn can come late.
        const after = made.filter((tick) => tick > turns[0] + 2);
        expect(new Set(after.slice(1).map((tick, index) => tick - after[index]))).toEqual(new Set([SCYTHE_SPEED]));
        const perStare = turns
          .slice(1, -1)
          .map((turn) => made.filter((tick) => tick >= turn && tick < turn + XARPUS_STARE_INTERVAL).length)
          .join('');
        expect('22121'.repeat(6)).toContain(perStare);
      }
      expect(waited).toBeGreaterThan(4);
      expect(ahead).toBe(waited);
      expect(stood).toBeGreaterThan(40);
      expect(steps / stood).toBeLessThan(0.05);
      // Recorded players run 3.9 tiles in a stare.
      expect(ran / (turns.length * swings.length)).toBeLessThan(3);
      expect(engine.getState().damageHistory.some(({ source }) => source === 'Xarpus retaliation')).toBe(false);
    },
    WHOLE_FIGHT_MS,
  );

  it('may cut under him for one tick, with the hitpoints to spare', () => {
    const { minds, play } = staged('m', 1, { mechanics: enrage });
    play(30);
    const view = minds[0].views.at(-1)!;
    const under: Tile = [34, 36];
    const on = (hp: number, tile: Tile, tick: number) => {
      const now = { ...view, droppingsFrom: 0, self: { ...view.self, hp, tile } };
      return xarpusGround(now, standsClose(now, { hpAfterWading: 15, eatAtHp: 50 })).outcome(tick, under, still(under));
    };
    expect(on(90, [34, 38], view.tick + 2)).toBeNull();
    expect(on(90, [34, 38], view.tick + 3)).toMatchObject({ hits: 2 });
    expect(on(60, [34, 38], view.tick + 2)).toMatchObject({ hits: 2 });
    expect(on(90, under, view.tick + 2)).toMatchObject({ hits: 2 });
  });
});

describe('what no partner is told', () => {
  it(
    'is what an encounter seed holds: how many splatters come, where, and where he looks next',
    () => {
      const play = (encounterSeed: number, mechanics: Options['mechanics'], ticks: number) => {
        const run = staged('mr', 6, { encounterSeed, mechanics });
        run.play(ticks);
        return run;
      };
      /** The first tick two fights look different on: everything decided before it must be the same. */
      const parted = (a: ReturnType<typeof play>, b: ReturnType<typeof play>): number => {
        const [mine, other] = [a.minds[0].views, b.minds[0].views].map((views) =>
          views.map((view) => JSON.stringify(view)),
        );
        const index = mine.findIndex((view, at) => view !== other[at]);
        expect(index).toBeGreaterThan(0);
        for (const at of a.minds.keys()) {
          expect(a.minds[at].inputs.slice(0, index)).toEqual(b.minds[at].inputs.slice(0, index));
        }
        return a.minds[0].views[index].tick;
      };
      const spitting = [1, 2].map((seed) => play(seed, {}, 60));
      for (const other of spitting.slice(1)) {
        const tick = parted(spitting[0], other);
        const splatters = ({ thrown }: ReturnType<typeof play>) =>
          (thrown.get(tick) ?? []).filter(({ fromHim }) => !fromHim).map(({ at }) => String(at));
        expect(splatters(spitting[0])).not.toEqual(splatters(other));
      }
      const staring = [1, 2].map((seed) => play(seed, enrage, 60));
      const turns = staring.slice(1).map((other) => parted(staring[0], other));
      for (const tick of turns) {
        expect((tick - XARPUS_LEAD_IN_TICKS) % XARPUS_STARE_INTERVAL).toBe(0);
      }
    },
    WHOLE_FIGHT_MS,
  );

  it(
    'moves no decision when it is made up, and nor does deciding on plain data',
    () => {
      const mislead = (source: PartnerTick): PartnerTick => {
        const { state } = source;
        return {
          ...source,
          state: {
            ...state,
            npcs: state.npcs.map((npc) => (npc.hp > 1 ? { ...npc, hp: 1 } : npc)),
            pendingHits: [],
            partners: state.partners?.map((partner) => ({
              ...partner,
              hp: 1,
              attackTarget: 'nobody',
              activePrayer: null,
            })),
          } as typeof state,
        };
      };
      for (const mechanics of [{}, enrage]) {
        const [honest, misled] = [undefined, mislead].map((shown) => {
          const run = staged('mr', 8, { mechanics, ...(shown === undefined ? {} : { shown }) });
          run.play(50);
          return run.minds.map(({ inputs, views }) => ({ inputs, views: JSON.stringify(views) }));
        });
        expect(misled).toEqual(honest);
        expect(honest.flatMap(({ inputs }) => inputs.flat()).length).toBeGreaterThan(20);
      }
    },
    WHOLE_FIGHT_MS,
  );
});

describe('beside a user who stands still', () => {
  it.each(['m', 'r', 'mmrr'])(
    '%s keep out of everything he does',
    (team) => {
      for (const start of ['base', 'enrage']) {
        const { engine, minds, play } = staged(team, 9, { mechanics: { [XARPUS_START_KEY]: start } });
        play(start === 'base' ? 110 : 90);
        const state = engine.getState();
        for (const [index, { inputs }] of minds.entries()) {
          const id = `partner:${index + 1}`;
          const hurt = state.damageHistory.filter(({ targetId, source }) => targetId === id && source !== 'SelfDamage');
          if (team[index] === 'm' && start === 'base') {
            // What it takes for a swing he aims on: the pool there or a splash, and the poison from them.
            for (const { tick, source } of hurt) {
              if (source === 'Poison') continue;
              const swings = minds[index].views
                .filter((view) => view.tick >= tick - 4 && view.tick < tick)
                .some(({ spits }) => spits.some(({ aimsOn, onSwing }) => onSwing && Math.abs(aimsOn - tick) <= 1));
              expect(swings, `${id}, ${source} on ${tick}`).toBe(true);
            }
          } else expect(hurt, `${id}, ${start}`).toEqual([]);
          expect(state.partners?.[index].alive).toBe(true);
          expect(inputs.length).toBeGreaterThan(80);
        }
        // And they fight: each has swung or shot most of the times it could.
        const attacks = new Map<string, number>();
        for (const { sourceId } of state.damageHistory) {
          if (sourceId !== undefined) attacks.set(sourceId, (attacks.get(sourceId) ?? 0) + 1);
        }
        for (const index of minds.keys()) expect(attacks.get(`partner:${index + 1}`) ?? 0).toBeGreaterThan(8);
      }
    },
    WHOLE_FIGHT_MS,
  );

  it('with the bounces off, only whoever his spit is for goes to meet it', () => {
    const { minds, play } = staged('rr', 3, { mechanics: { [XARPUS_BOUNCES_KEY]: false } });
    play(80);
    for (const { spits } of minds[0].views) for (const { at } of spits) expect(at).toHaveLength(1);
  });
});

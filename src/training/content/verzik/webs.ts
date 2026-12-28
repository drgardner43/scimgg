import { VERZIK_PLAYER_START, VERZIK_WEB_ANCHOR, VERZIK_WEB_NPC_ID } from '../../../encounters/verzik/constants';
import { VERZIK_START_KEY, VERZIK_WEBS_HP_KEY } from '../../../encounters/verzik/VerzikEncounter';
import type { Hazard, Opportunity, Situation, Tile, Tip } from '../../model';
import { walkTo } from '../../tech';
import { scytheLoadout, trainingMenu } from './binding';
import { attack, boss, click, sameTile } from './tanking';

// Verzik walks five tiles south. Swing on the spin, hold the south tile
// for one more tick, then run four ticks and swing on each side.
export const start = 5;
export const spin = start + 1;
export const webSwings = [spin, spin + 6, spin + 11, spin + 16, spin + 21, spin + 26];
export const webStart: Opportunity = {
  name: 'Verzik reaching the center',
  within: 2,
  matches: (sample) => {
    const verzik = boss(sample);
    return sample.tick === start && !!verzik && sameTile(verzik.position, VERZIK_WEB_ANCHOR);
  },
};

const directions = ['west', 'north', 'east', 'south'];
const corners = ['southwest', 'northwest', 'northeast', 'southeast'];
const cornerPrompt = (index: number) => `Run to the ${corners[index % 4]} corner.`;
const sidePrompt = (index: number) => `Run to the middle of the ${directions[index % 4]} side.`;
export const webDirection = (index: number) =>
  index % 2 === 0 ? cornerPrompt(index / 2) : sidePrompt((index - 1) / 2);

export const webPlaces: readonly Tile[] = [VERZIK_PLAYER_START, [28, 24], [32, 28], [36, 24]];

export const webPath: readonly [number, Tile, number][] = [
  [8, [28, 20], 2],
  [10, [28, 24], 2],
  [13, [28, 28], 2],
  [15, [32, 28], 2],
  [18, [36, 28], 2],
  [20, [36, 24], 2],
  [23, [36, 20], 2],
  [25, [32, 20], 2],
  [28, [28, 20], 2],
  [30, [28, 24], 2],
  [33, [28, 28], 2],
  [35, [32, 28], 2],
];

export function webSituation(seed: number, hp: string): Situation {
  return {
    encounter: 'verzik',
    trainingMenu,
    baseline: {
      ...scytheLoadout,
      mechanics: { [VERZIK_START_KEY]: 'webs', [VERZIK_WEBS_HP_KEY]: hp, infiniteHealth: true, infinitePrayer: true },
      start: VERZIK_PLAYER_START,
      seeds: {},
      combatSeed: seed,
    },
    prefix: [],
    throughTick: start - 1,
  };
}

export const web: Hazard = {
  name: 'Web bind',
  observe: (sample) =>
    sample.walkHeld &&
    sample.state.npcs.some(
      (npc) => npc.npcTypeId === VERZIK_WEB_NPC_ID && sameTile(npc.position, sample.state.playerPosition),
    )
      ? 'A web caught you. Keep moving after each swing so the webs land behind you.'
      : null,
};

const opening = 'Attack as Verzik starts spinning.';
const sideAttack = 'Click Verzik from the middle of this side.';
export const webTips: Tip[] = [
  {
    text: 'Wait one tick after the swing, then run west. Swing again on six.',
    decisions: [opening],
    checks: ['Scythe swing 1', 'Opening wait'],
    follow: (sample) => (sample.tick === start ? [attack] : []),
  },
  {
    text: 'Run two ticks to the corner, then two to the next attack tile.',
    decisions: directions.map((_, index) => cornerPrompt(index)),
    checks: [],
    follow: (sample) => {
      const leg = webPath.findIndex(([tick]) => tick === sample.tick + 1);
      return leg >= 0 && leg % 2 === 0 ? [walkTo(webPath[leg][1])] : [];
    },
  },
  {
    text: 'Click the middle tile now. Attack as soon as you reach it.',
    decisions: directions.map((_, index) => sidePrompt(index)),
    checks: [],
    follow: (sample) => {
      const leg = webPath.findIndex(([tick]) => tick === sample.tick + 1);
      return leg >= 0 && leg % 2 === 1 ? [walkTo(webPath[leg][1])] : [];
    },
  },
  {
    text: 'Swing on arrival. Run to the next corner on the following tick.',
    decisions: [sideAttack],
    checks: ['Scythe swing 2', 'Scythe swing 3', 'Scythe swing 4', 'Scythe swing 5', 'Scythe swing 6'],
    follow: (sample) => (webSwings.slice(1).includes(sample.tick + 1) ? [attack] : []),
  },
];

export const webClicks = webSwings.map((tick, index) =>
  index === 0
    ? click(1, opening, 'Swing, wait one tick, then run west.')
    : click(tick - start, sideAttack, `Swing, then run ${directions[index % 4]}.`),
);

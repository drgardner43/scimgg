import { isCoreEvent } from '../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { VERZIK_PHASE_THREE_ID, VERZIK_WEB_ANCHOR } from '../../../encounters/verzik/constants';
import { ENRAGE_INTERVAL, WEB_DURATION, WEB_SPIN } from '../../../encounters/verzik/hazards';
import type { Hazard, OffsetInput, Outcome, TakeInput, Tile } from '../../model';
import { beforeOffset, decision, tech } from '../../tech';
import { scytheLoadout } from './binding';
import {
  attack,
  boss,
  click,
  holdClick,
  holdTip,
  markedRoute,
  meleeRisk,
  prayer,
  protection,
  type Style,
  sameTile,
  stepUnder,
  swing,
  swingCheck,
  tankMeasures,
  tornado,
} from './tanking';
import {
  spin,
  start,
  web,
  webClicks,
  webDirection,
  webPath,
  webPlaces,
  webSituation,
  webStart,
  webSwings,
  webTips,
} from './webs';

const scratch = spin + WEB_SPIN + 1;
const firstBasic = spin + WEB_DURATION;
const basics = [firstBasic, firstBasic + 5, firstBasic + 10, firstBasic + 15];
const swings = [...webSwings, scratch + 4, ...basics];
const end = basics[3] + ENRAGE_INTERVAL - 1;
const claws = 13652;
const slot = scytheLoadout.inventory.findIndex((item) => item?.id === claws);
const equipClaws = 'Click Dragon claws on the north tile.';
const scratchPrompt = 'Attack Verzik without using your special.';
const equipScythe = 'Switch back to your Scythe.';

// The first six legs follow the web run. The north claw hit gives four ticks to
// the east Scythe swing. From there each leg ends under the next edge.
const path: readonly [number, Tile, number][] = [
  ...webPath,
  [38, [36, 26], 2],
  [40, [36, 24], 1],
  [42, [36, 21], 2],
  [44, [34, 20], 1],
  [45, [32, 21], 1],
  [47, [28, 21], 2],
  [49, [28, 23], 1],
  [50, [29, 25], 1],
  [52, [28, 27], 1],
  [53, [30, 28], 1],
  [55, [32, 27], 1],
  [57, [36, 27], 2],
  [59, [36, 25], 1],
  [60, [35, 23], 1],
  [62, [36, 21], 1],
  [64, [34, 20], 1],
  [65, [32, 21], 1],
];
const turns = ['south', 'west', 'north', 'east'];
function instruction(tick: number, index: number) {
  if (index < webPath.length) return webDirection(index);
  if (tick < scratch + 4) return 'Run east for your Scythe swing.';
  if ((tick + 1 - firstBasic) % ENRAGE_INTERVAL === 0) return stepUnder;
  const leg = Math.floor((tick - scratch - 4) / ENRAGE_INTERVAL);
  return `Run ${turns[leg % turns.length]} around the corner.`;
}

const route = markedRoute(
  path.map(([tick, tile, travel], index) => ({
    offset: tick - start,
    tile,
    travel,
    say: null,
    prompt: instruction(tick, index),
  })),
  'Pogwebs',
  start,
);

function equip(itemId: number): TakeInput {
  return {
    kind: 'action',
    action: { type: 'equipFromInventory', inventoryIndex: slot, itemId, slot: 'weapon' },
  };
}

const clawsInput = equip(claws);
const scytheInput = equip(scytheLoadout.equipment.weapon!);

function example(styles: readonly Style[]): OffsetInput[] {
  const inputs = [
    ...route.moves,
    ...webClicks,
    click(scratch + 4 - start, 'Click Verzik with your Scythe.', 'Swing, then run south.'),
    ...basics.map((tick) => holdClick(tick - start)),
    decision(equipClaws, beforeOffset(scratch - 1 - start, clawsInput), 'Claws, then a normal attack.'),
    decision(scratchPrompt, beforeOffset(scratch - start, attack), 'Claws, then a normal attack.'),
    decision(equipScythe, beforeOffset(scratch + 2 - start, scytheInput), 'Switch back while running east.'),
  ];
  for (const [index, tick] of basics.entries()) {
    if (styles[index] !== styles[index - 1]) inputs.push(prayer(tick - start + (index === 1 ? 3 : 2), styles[index]));
  }
  return inputs.sort((a, b) => a.beforeOffset - b.beforeOffset);
}

const clawHit: Outcome = {
  name: 'North claw hit',
  observe: (sample) => {
    if (sample.tick !== scratch) return null;
    const attacked = sample.events.some(
      (event) =>
        isCoreEvent(event, 'attack_started') &&
        event.sourceId === PLAYER_ACTOR_ID &&
        event.targetId === VERZIK_PHASE_THREE_ID &&
        event.weaponId === claws &&
        !event.usingSpecialAttack,
    );
    return attacked && sameTile(sample.state.playerPosition, [32, 28])
      ? { passed: true }
      : { passed: false, reason: 'Use a normal Dragon claws attack on the north tile.' };
  },
};

const hold: Hazard = {
  name: 'Verzik moved',
  observe: (sample) => {
    const verzik = boss(sample);
    return sample.tick >= spin && verzik && !sameTile(verzik.position, VERZIK_WEB_ANCHOR)
      ? 'Verzik moved. Click her as soon as you step under.'
      : null;
  },
};

export default tech({
  id: 'verzik-p3-pogwebs',
  title: 'Phase 3 Pogwebs',
  goalVersion: 2,
  purpose: 'method',
  pauseAfterAttempt: true,
  topic: 'Phase 3 tanking',
  buildsOn: 'verzik-p3-pogtank',
  about:
    'Run webs clockwise. On the second north pass, use a normal claws hit. Switch back to your Scythe on the way east and start Pogtank.',
  evidence: [
    'docs/encounters/verzik-facts-spec.md#pogwebs',
    'docs/encounters/verzik-facts-spec.md#webs-and-yellow-pools',
    'docs/encounters/verzik-facts-spec.md#tornadoes',
    'src/training/content/verzik/__tests__/pogwebs.test.ts',
  ],
  situation: webSituation(5, '21'),
  variations: [
    { name: 'Ranged opener' },
    {
      name: 'Magic opener',
      situation: webSituation(2, '21'),
      example: { webs: example(['magic', 'magic', 'magic', 'range']) },
    },
  ],
  places: webPlaces,
  placeLabels: ['Start', 'West', 'Claws', 'East'],
  tips: [
    ...webTips,
    {
      text: 'On your second north pass, switch to claws for a four-tick attack.',
      decisions: [equipClaws],
      checks: [],
      follow: (sample) => (sample.tick === scratch - 2 ? [clawsInput] : []),
    },
    {
      text: 'A normal claw hit lets you swing the Scythe one tick sooner.',
      decisions: [scratchPrompt],
      checks: [clawHit.name],
      follow: (sample) => (sample.tick === scratch - 1 ? [attack] : []),
    },
    {
      text: 'Switch while running east. Swing four ticks after your claw hit.',
      decisions: [equipScythe],
      checks: ['Scythe swing 7'],
      follow: (sample) => (sample.tick === scratch + 1 ? [scytheInput] : []),
    },
    {
      text: 'Swing one tick early. Run south to step under before she attacks.',
      decisions: ['Click Verzik with your Scythe.'],
      checks: [],
      follow: (sample) => (sample.tick === scratch + 3 ? [attack] : []),
    },
    route.stepUnderTip,
    holdTip(basics),
  ],
  guidance: route.guidance,
  comparability: {
    diverged: (sample) => {
      if (swings.includes(sample.tick) && !swing(sample)) return 'You missed a Scythe swing.';
      if (sample.walkHeld) return 'A web caught you.';
      if (sample.tick >= spin && boss(sample) && !sameTile(boss(sample)!.position, VERZIK_WEB_ANCHOR))
        return 'Verzik moved.';
      return null;
    },
  },
  sections: [
    {
      id: 'webs',
      name: 'Webs into Pogtank',
      start: webStart,
      summary:
        'Swing as webs start, wait one tick and run clockwise. On the second north pass, use a normal Dragon claws attack. Switch back while running east. Swing the Scythe four ticks after the claws hit. Step under one tick before each attack. Click Verzik as she attacks to step out and keep her still. Pray as usual.',
      example: example(['range', 'magic', 'magic', 'magic']),
      goal: {
        expect: [
          ...swings.map(swingCheck),
          clawHit,
          ...basics.map((tick, index) => protection(index, tick + 1, tick + ENRAGE_INTERVAL - 1)),
        ],
        avoid: [web, tornado, hold, meleeRisk, ...route.hazards],
        checkpoints: [],
        measures: tankMeasures,
        within: end - start,
        timeout: 'Keep the Scythe rhythm through webs and step under before each attack.',
      },
    },
  ],
});

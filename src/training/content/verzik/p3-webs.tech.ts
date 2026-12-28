import { VERZIK_PLAYER_START } from '../../../encounters/verzik/constants';
import { WEB_SPIN } from '../../../encounters/verzik/hazards';
import type { Hazard } from '../../model';
import { tech } from '../../tech';
import { markedRoute, sameTile, swing, swingCheck } from './tanking';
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

const route = markedRoute(
  webPath.map(([tick, tile, travel], index) => ({
    offset: tick - start,
    tile,
    travel,
    prompt: webDirection(index),
    say: null,
  })),
  'Webs',
  start,
  'You missed the mark. Run clockwise to the corner, then to the middle of the next side.',
);

const wait: Hazard = {
  name: 'Opening wait',
  observe: (sample) =>
    sample.tick === spin + 1 && !sameTile(sample.state.playerPosition, VERZIK_PLAYER_START)
      ? 'Stay south for one tick after your first swing. Then run west.'
      : null,
};

export default tech({
  id: 'verzik-p3-webs',
  title: 'Phase 3 Webs · Clockwise',
  goalVersion: 1,
  purpose: 'method',
  topic: 'Webs',
  about:
    'Swing as webs start. Wait one tick, then run west. Swing on the west tile six ticks after the opener, then every five ticks.',
  evidence: [
    'docs/encounters/verzik-facts-spec.md#webs-and-yellow-pools',
    'src/encounters/verzik/partner/webRun.ts',
    'src/training/content/verzik/__tests__/webs.test.ts',
  ],
  situation: webSituation(7, '40'),
  places: webPlaces,
  placeLabels: ['Start', 'West', 'North', 'East'],
  tips: webTips,
  guidance: route.guidance,
  comparability: {
    diverged: (sample) => {
      if (webSwings.includes(sample.tick) && !swing(sample)) return 'You missed a Scythe swing.';
      if (sample.walkHeld) return 'A web caught you.';
      return null;
    },
  },
  sections: [
    {
      id: 'webs',
      name: 'Clockwise run',
      start: webStart,
      summary:
        'Start south. Click Verzik as she starts spinning. Wait one tick after your swing, then run west. Click the corner, then the middle of the west side. Swing there six ticks after the opener. Keep circling clockwise and swing every five ticks. Keep moving so the webs land behind you.',
      example: [...route.moves, ...webClicks].sort((a, b) => a.beforeOffset - b.beforeOffset),
      goal: {
        expect: webSwings.map(swingCheck),
        avoid: [web, wait, ...route.hazards],
        checkpoints: [],
        within: spin + WEB_SPIN - start,
        timeout: 'Keep running clockwise until you reach the north tile a second time.',
      },
    },
  ],
});

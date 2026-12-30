import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import type { Tile } from '../../model';
import { beforeOffset, walkTo } from '../../tech';
import lesson from './p3-tank-enrage.tech';

const { tank } = exampleTake(lesson);
const clicks = tank.filter(({ decision }) => decision !== undefined);
const [swing, run] = clicks;
/** The first `count` clicks, with the last of them on `tile`. */
const upTo = (count: number, tile: Tile) => [
  ...clicks.slice(0, count - 1),
  beforeOffset(clicks[count - 1].beforeOffset, walkTo(tile)),
];

export default controls(lesson, [
  {
    name: 'stands still',
    take: {},
    failsOn: { sectionId: 'tank', evidence: 'Swing before attack 2', kind: 'outcome', tick: 9 },
  },
  {
    name: 'swings and does not run',
    take: { tank: [swing] },
    failsOn: { sectionId: 'tank', evidence: 'Melee range on her attack', kind: 'hazard', tick: 10 },
  },
  {
    name: 'runs out of her reach and into the tornado',
    take: { tank: upTo(4, [44, 29]) },
    failsOn: { sectionId: 'tank', evidence: 'Tornado', kind: 'hazard' },
  },
  {
    name: 'runs along her side and stays in reach',
    take: { tank: upTo(4, [41, 30]) },
    failsOn: { sectionId: 'tank', evidence: 'Melee range on her attack', kind: 'hazard', tick: 15 },
  },
  {
    name: 'steps under her',
    take: { tank: upTo(4, [38, 28]) },
    failsOn: { sectionId: 'tank', evidence: 'Clear of her', kind: 'hazard', tick: 15 },
  },
  {
    name: 'runs in time and does not click her again',
    take: { tank: [swing, run] },
    failsOn: { sectionId: 'tank', evidence: 'Swing before attack 3', kind: 'outcome', tick: 14 },
  },
  {
    name: 'plays it with no prayer',
    take: { tank: clicks },
    passes: true,
    reminds: ['Prayer'],
  },
]);

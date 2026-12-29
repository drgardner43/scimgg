import { controls } from '../../controls';
import { exampleTake } from '../../driver';
import { beforeOffset, walkTo } from '../../tech';
import lesson from './p3-webs.tech';

const { webs } = exampleTake(lesson);
export default controls(lesson, [
  {
    name: 'misses the first swing',
    take: {},
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 1', kind: 'outcome', tick: 6 },
  },
  {
    name: 'misses the west swing',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset !== 7) },
    failsOn: { sectionId: 'webs', evidence: 'Scythe swing 2', kind: 'outcome', tick: 12 },
  },
  {
    name: 'runs right after the first swing, without the wait',
    take: {
      webs: webs.map((click, index) => (index === 0 ? click : beforeOffset(click.beforeOffset - 1, click.input))),
    },
    passes: true,
  },
  {
    name: 'stays on the west side after swinging',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 7) },
    failsOn: { sectionId: 'webs', evidence: 'Web', kind: 'hazard' },
  },
  {
    name: 'Guided takes the marked corner',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 7) },
    guidedAnswer: { sectionId: 'webs', offset: 8, click: walkTo([28, 28]), expect: 'accepted' },
  },
  {
    name: 'Guided says another tile is off this route, not unsafe',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 7) },
    guidedAnswer: { sectionId: 'webs', offset: 8, click: walkTo([27, 28]), expect: { refused: /marked tile/ } },
  },
  {
    name: 'Guided refuses a click back into a web',
    take: { webs: webs.filter(({ beforeOffset }) => beforeOffset <= 17) },
    guidedAnswer: { sectionId: 'webs', offset: 18, click: walkTo([36, 28]), expect: { refused: /into a web/ } },
  },
]);

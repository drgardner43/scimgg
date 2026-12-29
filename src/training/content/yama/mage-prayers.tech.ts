import { learnerTech } from './learnerPath';

export default learnerTech({
  id: 'yama-mage-prayers',
  title: 'Switch prayers',
  goalVersion: 3,
  about:
    'Switch prayer each time Yama starts an attack. In the real fight, his first attack matches the glyphs nearest the throne.',
  layers: {},
  evidence: ['docs/encounters/yama-facts-spec.md#5-phase-3-damage-numbers'],
  // The first attack after a beat that brings none (his Shadow Crash beat): counting would switch early.
  openingLines: { 33: "Switch when he attacks. Don't count ticks." },
});

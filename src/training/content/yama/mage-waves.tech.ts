import { learnerTech } from './learnerPath';

export default learnerTech({
  id: 'yama-mage-waves',
  title: 'Add shadow waves',
  goalVersion: 3,
  about: 'Skip each shadow wave while you dodge Shadow Crash and pray against each attack.',
  buildsOn: 'yama-mage-crash',
  layers: { fireballs: true, waves: true },
  evidence: [
    'docs/encounters/yama-facts-spec.md#5-phase-3-damage-numbers',
    'docs/encounters/yama-facts-spec.md#wave-timing',
    'src/encounters/yamaP3/waves.ts',
    'src/encounters/yamaP3/fireball.ts',
  ],
});

import { burstTech } from './burstDrill';

export default burstTech({
  id: 'yama-perfect-dodge',
  title: 'Perfect dodge',
  goalVersion: 3,
  // What it gets them is said here: nothing in the example shows it.
  about:
    'Perfect dodge three Shadow Crashes in a row. With Mark of Darkness, a perfect dodge can bring your next attack forward a tick, once per attack.',
  firstLine: 'Step one tile off the center fireball.',
  buildsOn: 'yama-crash-read',
  perfect: true,
  evidence: ['src/__tests__/perfectDodge.integration.test.ts'],
});

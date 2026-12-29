import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { REAL_CACHE_TEST_TIMEOUT_MS } from '../../../../test/helpers/real-cache';
import { type FakeFrame, FakeHost } from '../../../__tests__/fakeHost';
import { memoryStorage } from '../../../__tests__/memoryStorage';
import { engineFor, itemStatsAvailable, saveArena } from '../../../__tests__/testEngine';
import { TECHS } from '../../../catalog';
import { TrainingSession } from '../../../session';
import { variationsOf, walkTo } from '../../../tech';
import { loadRoom } from './room';

let restore: () => void;
beforeEach(() => {
  restore = saveArena();
  vi.stubGlobal('localStorage', memoryStorage());
});
afterEach(() => {
  restore();
  vi.unstubAllGlobals();
});

it(
  'teaches each route through the holds alone, with timing tips at the decisions that change the rhythm',
  async () => {
    if (!itemStatsAvailable()) return;
    const stats = await loadRoom();
    for (const lesson of TECHS.filter((tech) => tech.situation.encounter === 'verzik')) {
      for (const [index, world] of variationsOf(lesson).entries()) {
        const host = new FakeHost(engineFor(world, stats));
        const session = new TrainingSession<FakeFrame>(lesson, host, 'guided', { pickVariation: () => index });
        await host.settle();
        const misses = new Set<string>();
        session.subscribe(() => {
          const note = session.getSnapshot().note;
          if (note && note.kind !== 'reminder') misses.add(note.text);
        });
        session.start();
        const tips = new Map<number, string>();
        const view = () => session.getSnapshot();
        for (let i = 0; i < 160 && view().receipts.length === 0; i++) {
          host.tickUntil(() => view().guided?.state !== 'between' || view().receipts.length > 0, 80);
          const hold = view().guided?.hold;
          if (!hold) break;
          if (hold.tip) tips.set(hold.tick, hold.tip);
          const mark = view().stepMarks?.[0];
          if (hold.prompt === 'Run southeast from tile 3.') expect(mark?.step).toEqual([31, 23]);
          if (hold.prompt === 'Run straight south after your swing.') expect(mark?.step).toEqual([31, 21]);
          if (hold.prompt === 'Click 2, then 4 next tick.') expect(mark?.step).toEqual([36, 25]);
          for (const input of session.getHeldInputs() ?? []) {
            expect(input.input.kind === 'action' && input.input.action.type === 'protectionPrayer').toBe(false);
            if (input.aim) expect(mark, hold.prompt).toBeDefined();
            host.learner(input.aim && mark ? walkTo(mark.step) : input.input);
          }
          expect(view().phase, hold.prompt).not.toBe('holding');
        }
        expect(view().guided?.state, lesson.id).toBe('done');
        expect([...misses], lesson.id).toEqual([]);
        if (lesson.pauseAfterAttempt) {
          expect(view().attemptEnd).toMatchObject({ passed: true, fight: 'paused' });
          expect(host.clock).toBe('held');
          expect(view().stats.attempts).toBe(0);
          session.keepFighting();
          expect(host.tick()).toBe(true);
          expect(view().attemptEnd?.fight).toBe('playing');
          expect(view().stats.attempts).toBe(0);
        }
        expect(tips.size, lesson.id).toBeGreaterThan(1);
        if (lesson.id === 'verzik-p3-tank-under') {
          expect([...tips.keys()]).toEqual([
            5,
            ...Array.from({ length: 19 }, (_, i) => [11 + i * 7, 12 + i * 7]).flat(),
          ]);
          expect(tips.get(5)).toMatch(/Swing on 5, move on 6/);
          expect(tips.get(11)).toMatch(/every 7 ticks.*under on 6.*on 7/);
          expect(tips.get(12)).toContain('before you move');
        }
        if (lesson.id.startsWith('verzik-p2-boak-west')) {
          expect(tips.get(13 + index * 4)).toMatch(/two ticks/i);
          expect(tips.get(15 + index * 4)).toContain('one tick');
          if (Number(lesson.situation.baseline.seeds.openingNylocas) >= 3) {
            expect(tips.get(18 + index * 4)).toContain('two ticks southeast');
            expect(tips.get(21 + index * 4)).toContain('two ticks south');
          }
        }
        if (lesson.id === 'verzik-p3-pogwebs') {
          expect(tips.get(35)).toContain('second north pass');
          expect(tips.get(36)).toContain('one tick sooner');
          expect(tips.get(38)).toContain('running east');
        }
        session.exit();
      }
    }
  },
  REAL_CACHE_TEST_TIMEOUT_MS,
);

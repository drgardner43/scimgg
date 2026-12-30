// @vitest-environment happy-dom

import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseEncounterKind, ENCOUNTER_CATALOG, isEncounterListed } from '../../encounters/catalog';
import { encounterRegistry } from '../../encounters/registry';
import { TECHS } from '../../training/catalog';
import type { TechListing } from '../../training/sessionView';
import { TutorialPickerModal } from '../TutorialPickerModal';
import {
  hasTrainingForEncounter,
  lessonPageOf,
  lessonSearchText,
  trainingCourseForEncounterKind,
  trainingFights,
  trainingIndex,
} from '../trainingCourses';

/** An unlisted encounter's lessons wait, unlisted with it, until it is released. */
const LISTED_TECHS = TECHS.filter((tech) => isEncounterListed(tech.situation.encounter));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the Training picker’s courses', () => {
  it('lists just the listed fights with lessons, once each in the Encounters order', () => {
    const trained = new Set(LISTED_TECHS.map((t) => baseEncounterKind(t.situation.encounter)));
    const fights = trainingFights();
    expect(fights.map((f) => f.id)).toEqual(encounterRegistry.getRegisteredKinds().filter((k) => trained.has(k)));
    expect(new Set(fights.map((f) => f.id))).toEqual(trained);
    for (const f of fights) expect(f.title).not.toBe('');
  });
  it('opens a variant on its owning fight, without listing the variant as another fight', () => {
    const yama = trainingCourseForEncounterKind('yama_p3');
    expect(yama?.title).toBe('Yama');
    for (const variant of encounterRegistry.getDescriptor('yama_p3')!.variants!) {
      expect(trainingCourseForEncounterKind(variant.encounterKind)).toBe(yama);
      // The “No Contract” row enters the base kind itself; only distinct contracts must be absent.
      if (variant.encounterKind !== yama?.id)
        expect(trainingFights().find((f) => f.id === variant.encounterKind)).toBeUndefined();
    }
    expect(trainingCourseForEncounterKind('lobby')).toBeUndefined();
    expect(trainingCourseForEncounterKind(null)).toBeUndefined();
  });
  // Duke's lesson was retired: a registered, playable fight with no lesson has no course and no Train action.
  it('gives a fight with no shipped lesson no course', () => {
    expect(encounterRegistry.getRegisteredKinds()).toContain('duke');
    expect(TECHS.filter((t) => baseEncounterKind(t.situation.encounter) === 'duke')).toEqual([]);
    expect(hasTrainingForEncounter('duke')).toBe(false);
    expect(trainingCourseForEncounterKind('duke')).toBeUndefined();
    expect(trainingFights().map((f) => f.id)).not.toContain('duke');
  });
  it('gives a course the intro its lessons share, and none when they differ', () => {
    for (const fight of trainingFights()) {
      const intros = new Set(
        LISTED_TECHS.filter((t) => baseEncounterKind(t.situation.encounter) === fight.id).map(
          (t) => t.situation.trainingMenu?.intro,
        ),
      );
      expect(fight.intro, fight.id).toBe(intros.size === 1 ? [...intros][0] : undefined);
    }
  });
  it('puts every listed Tech in exactly one fight, without reading another fight’s lessons', () => {
    const ids = trainingFights().flatMap((f) => f.lessons().map((t) => t.id));
    expect(ids.sort()).toEqual(LISTED_TECHS.map((t) => t.id).sort());
    for (const tech of LISTED_TECHS) {
      expect(hasTrainingForEncounter(tech.situation.encounter)).toBe(true);
      expect(
        trainingCourseForEncounterKind(tech.situation.encounter)
          ?.lessons()
          .some((t) => t.id === tech.id),
      ).toBe(true);
    }
  });
  // Relative order and grouping only: other lessons may join either method (exhaustive index shapes
  // are pinned on synthetic listings below).
  it('lists Graardor’s door-altar method before his sergeants, each lesson under its own method, in build order', () => {
    const course = trainingCourseForEncounterKind('bandos')!;
    const index = trainingIndex(course.lessons(), course.topicOrder);
    const topics = index.methods.map((m) => m.topic);
    expect(topics.indexOf('Door-altar')).toBeGreaterThanOrEqual(0);
    expect(topics.indexOf('Door-altar')).toBeLessThan(topics.indexOf('Sergeants'));
    const steps = (topic: string) => index.methods.find((m) => m.topic === topic)!.steps.map((t) => t.id);
    const doorAltar = steps('Door-altar');
    const built = ['bandos-run-under', 'bandos-door-altar-lap', 'bandos-door-altar'];
    expect(built.map((id) => doorAltar.indexOf(id))).toEqual(
      [...built.map((id) => doorAltar.indexOf(id))].sort((a, b) => a - b),
    );
    for (const id of built) expect(doorAltar).toContain(id);
    expect(steps('Sergeants')).toContain('bandos-sergeants');
    expect(index.methods.find((m) => m.topic === 'Door-altar')!.payoff).toMatch(/\S/);
    expect(index.suggested?.id).toBe('bandos-run-under');
  });
  it('offers no course or Train action for an unlisted encounter', () => {
    for (const entry of ENCOUNTER_CATALOG.filter((candidate) => candidate.unlisted)) {
      for (const kind of [entry.kind, ...entry.variantKinds]) {
        expect(hasTrainingForEncounter(kind), kind).toBe(false);
        expect(trainingCourseForEncounterKind(kind), kind).toBeUndefined();
      }
    }
  });
});

describe('a fight page’s index', () => {
  /** Display data only: a listing as `listTechs` gives it. */
  function listing(
    id: string,
    purpose: TechListing['purpose'],
    { topic = null, buildsOn = null, encounter = 'fight', attempts = 0, alternatives, listHeading } = {} as {
      topic?: string | null;
      buildsOn?: string | null;
      encounter?: string;
      attempts?: number;
      alternatives?: Record<string, string>;
      listHeading?: string;
    },
  ): TechListing {
    return {
      id,
      encounter,
      title: id,
      unit: 'attempt',
      progress: attempts ? { goalVersion: 1, attempts, successes: 0 } : null,
      purpose,
      topic,
      topicInfo: topic
        ? {
            payoff: `Why ${topic}.`,
            ...(alternatives && { alternatives }),
            ...(listHeading && { listHeading }),
          }
        : null,
      about: null,
      buildsOn,
    };
  }
  const ids = (techs: readonly TechListing[]) => techs.map((t) => t.id);
  /** Every listing on the page, wherever it is listed. */
  const listed = (index: ReturnType<typeof trainingIndex>) => [
    ...index.path,
    ...index.fights,
    ...index.methods.flatMap((m) => m.steps),
    ...[...index.topics.values()].flat(),
  ];

  it('lists each method of a kind and topic as its own path, in the binding’s order, steps in buildsOn order', () => {
    const techs = [
      listing('lap-3', 'method', { topic: 'Lap', buildsOn: 'lap-2' }),
      listing('cycle-2', 'method', { topic: 'Cycle', buildsOn: 'cycle-1' }),
      listing('intro-2', 'learn', { buildsOn: 'intro-1' }),
      // A first step may build on the introductory path without joining it, or its numbering.
      listing('lap-1', 'method', { topic: 'Lap', buildsOn: 'intro-2' }),
      listing('whole', 'fight'),
      listing('cycle-1', 'method', { topic: 'Cycle' }),
      listing('intro-1', 'learn'),
      listing('lap-2', 'method', { topic: 'Lap', buildsOn: 'lap-1' }),
      listing('solo', 'method', { topic: 'Solo' }),
      // A drill sharing a method's topic is not one of its steps, even when it builds on one.
      listing('lap-drill', 'drill', { topic: 'Lap', buildsOn: 'lap-1' }),
      listing('loose', null),
    ];
    const index = trainingIndex(techs, ['Lap', 'Pairs', 'Cycle']);
    expect(ids(index.path)).toEqual(['intro-1', 'intro-2']);
    expect(ids(index.fights)).toEqual(['whole']);
    expect(index.methods.map((m) => ({ ...m, steps: ids(m.steps), next: m.next?.id }))).toEqual([
      {
        key: 'fight:Lap',
        encounter: 'fight',
        topic: 'Lap',
        payoff: 'Why Lap.',
        steps: ['lap-1', 'lap-2', 'lap-3'],
        next: 'lap-1',
      },
      {
        key: 'fight:Cycle',
        encounter: 'fight',
        topic: 'Cycle',
        payoff: 'Why Cycle.',
        steps: ['cycle-1', 'cycle-2'],
        next: 'cycle-1',
      },
      // A one-lesson method, and one no binding orders, after the ordered ones.
      { key: 'fight:Solo', encounter: 'fight', topic: 'Solo', payoff: 'Why Solo.', steps: ['solo'], next: 'solo' },
    ]);
    expect([...index.topics].map(([topic, rows]) => [topic, ids(rows)])).toEqual([
      ['Lap', ['lap-drill']],
      ['', ['loose']],
    ]);
    expect(index.suggested?.id).toBe('intro-1');
    expect(ids(listed(index)).sort()).toEqual(ids(techs).sort());
  });

  it('keeps one topic on two kinds two methods, each with its own steps', () => {
    const index = trainingIndex([
      listing('base-1', 'method', { topic: 'Melee' }),
      listing('contract-1', 'method', { topic: 'Melee', encounter: 'fight_contract' }),
      listing('base-2', 'method', { topic: 'Melee', buildsOn: 'base-1' }),
      listing('contract-2', 'method', { topic: 'Melee', encounter: 'fight_contract', buildsOn: 'contract-1' }),
    ]);
    expect(index.methods.map((m) => [m.key, ids(m.steps)])).toEqual([
      ['fight:Melee', ['base-1', 'base-2']],
      ['fight_contract:Melee', ['contract-1', 'contract-2']],
    ]);
  });

  it('suggests a method only without an introductory path or fight, the one already started first', () => {
    const lap = (attempts: number[]) =>
      attempts.map((n, i) =>
        listing(`lap-${i + 1}`, 'method', { topic: 'Lap', buildsOn: i ? `lap-${i}` : null, attempts: n }),
      );
    const cycle = (attempts: number[]) =>
      attempts.map((n, i) =>
        listing(`cycle-${i + 1}`, 'method', { topic: 'Cycle', buildsOn: i ? `cycle-${i}` : null, attempts: n }),
      );
    const order = ['Lap', 'Cycle'];
    // Nothing tried: the first method's first step.
    expect(trainingIndex([...cycle([0, 0]), ...lap([0, 0, 0])], order).suggested?.id).toBe('lap-1');
    // Attempts, not successes, move a method on; each method keeps its own next step.
    const started = trainingIndex([...lap([0, 0, 0]), ...cycle([2, 0])], order);
    expect(started.methods.map((m) => m.next?.id)).toEqual(['lap-1', 'cycle-2']);
    expect(started.suggested?.id).toBe('cycle-2');
    // A step tried out of order does not skip the one before it.
    expect(trainingIndex([...lap([0, 1, 0])], order).methods[0].next?.id).toBe('lap-1');
    // Every step tried: no next; the other method is suggested.
    const done = trainingIndex([...lap([1, 1, 1]), ...cycle([0, 0])], order);
    expect(done.methods[0].next).toBeUndefined();
    expect(done.suggested?.id).toBe('cycle-1');
    expect(trainingIndex(lap([1, 1, 1]), order).suggested).toBeUndefined();
    // The introductory path and its fight come first, whatever the methods' state.
    expect(trainingIndex([...lap([1, 0, 0]), listing('intro', 'learn')], order).suggested?.id).toBe('intro');
    expect(
      trainingIndex([...lap([1, 0, 0]), listing('intro', 'learn', { attempts: 1 }), listing('whole', 'fight')], order)
        .suggested?.id,
    ).toBe('whole');
  });

  it('lists alternatives in the order their topic gives, and suggests the first', () => {
    const alternatives = { under: 'Under', away: 'Away' };
    const index = trainingIndex(['away', 'under'].map((id) => listing(id, 'method', { topic: 'Tank', alternatives })));
    expect(ids(index.methods[0].steps)).toEqual(['under', 'away']);
    expect(index.suggested?.id).toBe('under');
  });

  it('never continues alternatives: one way tried, it suggests another method, not another way', () => {
    const labels = (encounter = 'fight') => ({ [`${encounter}-side-1`]: 'West', [`${encounter}-side-2`]: 'East' });
    const sides = (attempts: number[], encounter = 'fight') =>
      attempts.map((n, i) =>
        listing(`${encounter}-side-${i + 1}`, 'method', {
          topic: 'Side',
          encounter,
          attempts: n,
          alternatives: labels(encounter),
        }),
      );
    const lap = listing('lap-1', 'method', { topic: 'Lap' });
    const order = ['Side', 'Lap'];
    // Untouched, it is suggested as any method is.
    const fresh = trainingIndex([...sides([0, 0]), lap], order);
    expect(fresh.methods[0]).toMatchObject({ payoff: 'Why Side.', alternatives: labels() });
    expect(fresh.methods[1]).not.toHaveProperty('alternatives');
    expect(fresh.suggested?.id).toBe('fight-side-1');
    // Whichever way was tried, the rest are not next.
    for (const attempts of [
      [1, 0],
      [0, 1],
    ]) {
      const tried = trainingIndex([...sides(attempts), lap], order);
      expect(ids(tried.methods[0].steps)).toEqual(['fight-side-1', 'fight-side-2']);
      expect(tried.methods[0].next).toBeUndefined();
      expect(tried.suggested?.id).toBe('lap-1');
      expect(trainingIndex(sides(attempts)).suggested).toBeUndefined();
    }
    // Another kind's alternatives are its own: trying a way of one says nothing of the other.
    const contract = trainingIndex([...sides([1, 0]), ...sides([0, 0], 'fight_contract')], order);
    expect(contract.methods.map((m) => [m.key, m.next?.id])).toEqual([
      ['fight:Side', undefined],
      ['fight_contract:Side', 'fight_contract-side-1'],
    ]);
  });

  it('lists neighboring methods with one heading together, changing nothing else of them', () => {
    const alternatives = { west: 'West', east: 'East' };
    const lessons = (listHeading?: string) => [
      listing('cycle-1', 'method', { topic: 'Cycle', listHeading }),
      listing('lap-2', 'method', { topic: 'Lap', buildsOn: 'lap-1', listHeading }),
      listing('lap-1', 'method', { topic: 'Lap', listHeading }),
      listing('west', 'method', { topic: 'Side', alternatives, listHeading: 'Start' }),
      listing('east', 'method', { topic: 'Side', alternatives, listHeading: 'Start' }),
      listing('late', 'method', { topic: 'Late', listHeading }),
    ];
    const order = ['Lap', 'Cycle', 'Side', 'Late'];
    const groups = (index: ReturnType<typeof trainingIndex>) =>
      index.methodGroups.map(({ heading, methods }) => [heading, methods.map((m) => m.topic)]);
    const plain = trainingIndex(lessons(), order);
    const headed = trainingIndex(lessons('End'), order);
    // By itself each is under its topic; topics apart in the fight's order stay apart under one heading.
    expect(groups(plain)).toEqual([
      ['Lap', ['Lap']],
      ['Cycle', ['Cycle']],
      ['Start', ['Side']],
      ['Late', ['Late']],
    ]);
    expect(groups(headed)).toEqual([
      ['End', ['Lap', 'Cycle']],
      ['Start', ['Side']],
      ['End', ['Late']],
    ]);
    const shape = (index: ReturnType<typeof trainingIndex>) =>
      index.methods.map(({ steps, next, ...method }) => ({ ...method, steps: ids(steps), next: next?.id }));
    expect(shape(headed)).toEqual(shape(plain));
    expect(headed.methodGroups.flatMap(({ methods }) => methods)).toEqual(headed.methods);
    expect(headed.suggested?.id).toBe(plain.suggested?.id);
  });

  it('finds a lesson by its title, goal, topic, payoff and intro, but not its heading', () => {
    const lesson: TechListing = {
      ...listing('west', 'method', { topic: 'Side' }),
      about: 'Reach the pillar.',
      topicInfo: { payoff: 'Get a clear shot.', intro: 'When the middle is blocked.', listHeading: 'Opening' },
    };
    expect(lessonSearchText(lesson)).toBe('west Reach the pillar. Side Get a clear shot. When the middle is blocked.');
  });

  it('gives the ways of one method one page, in their topic’s order, and any other lesson its own', () => {
    const alternatives = { west: 'West', east: 'East' };
    const [west, east] = ['west', 'east'].map((id) => listing(id, 'method', { topic: 'Side', alternatives }));
    const ways = [
      { value: 'west', label: 'West' },
      { value: 'east', label: 'East' },
    ];
    expect(lessonPageOf(west)).toEqual({ key: 'fight:Side', title: 'Side', ways });
    expect(lessonPageOf(east)).toEqual(lessonPageOf(west));
    // A drill on the same topic is not one of the ways.
    const drill = listing('side-drill', 'drill', { topic: 'Side', alternatives });
    expect(lessonPageOf(drill)).toEqual({ key: 'side-drill', title: 'side-drill', ways: [] });
    const lap = listing('lap-1', 'method', { topic: 'Lap' });
    expect(lessonPageOf(lap)).toEqual({ key: 'lap-1', title: 'lap-1', ways: [] });
  });

  it('lists a page without methods as before', () => {
    const index = trainingIndex([
      listing('intro-2', 'learn', { buildsOn: 'intro-1' }),
      listing('intro-1', 'learn', { attempts: 1 }),
      listing('drill', 'drill', { topic: 'Pairs' }),
    ]);
    expect(index.methods).toEqual([]);
    expect(ids(index.path)).toEqual(['intro-1', 'intro-2']);
    expect(index.suggested?.id).toBe('intro-2');
  });

  it('still lists each Tech once where a broken catalog forks or loops a method', () => {
    const techs = [
      listing('fork-1', 'method', { topic: 'Fork' }),
      listing('fork-a', 'method', { topic: 'Fork', buildsOn: 'fork-1' }),
      listing('fork-b', 'method', { topic: 'Fork', buildsOn: 'fork-1' }),
      listing('loop-a', 'method', { topic: 'Loop', buildsOn: 'loop-b' }),
      listing('loop-b', 'method', { topic: 'Loop', buildsOn: 'loop-a' }),
      listing('orphan', 'method', { topic: 'Fork', buildsOn: 'missing' }),
    ];
    const index = trainingIndex(techs);
    expect(index.methods.map((m) => ids(m.steps))).toEqual([
      ['fork-1', 'fork-a', 'fork-b', 'orphan'],
      ['loop-a', 'loop-b'],
    ]);
    expect(ids(listed(index)).sort()).toEqual(ids(techs).sort());
  });
});

describe('every discovered Tech in the picker', () => {
  it('opens every listed lesson for reading before Watch starts it', () => {
    const onStartTech = vi.fn();
    for (const course of trainingFights()) {
      for (const tech of course.lessons()) {
        const view = render(
          <TutorialPickerModal
            open
            initialCourseId={course.id}
            dock={null}
            onClose={vi.fn()}
            onStart={vi.fn()}
            onStartTech={onStartTech}
          />,
        );
        const rows = [...document.querySelectorAll<HTMLButtonElement>('[data-tech-id]')];
        // A row for each lesson; the ways of one method share the row of the first.
        const rowOf = (t: TechListing) => lessonPageOf(t).ways[0]?.value ?? t.id;
        expect(rows.map((r) => r.dataset.techId).sort()).toEqual([...new Set(course.lessons().map(rowOf))].sort());
        onStartTech.mockClear();
        fireEvent.click(rows.find((r) => r.dataset.techId === rowOf(tech))!);
        const way = lessonPageOf(tech).ways.find(({ value }) => value === tech.id);
        if (way) fireEvent.click(view.getByRole('radio', { name: way.label }));
        expect(onStartTech).not.toHaveBeenCalled();
        // With a topic the payoff leads and `about` is the goal by the actions; without one `about`
        // leads, and there is no goal to say it again.
        const text = (selector: string) => document.querySelector(selector)?.textContent ?? null;
        const { topicInfo } = tech;
        expect(text('.tp-reading'), tech.id).toContain(topicInfo ? topicInfo.payoff : tech.about);
        if (topicInfo) {
          if (topicInfo.intro) expect(text('.tp-reading'), tech.id).toContain(topicInfo.intro);
          expect(text('.tp-reading'), tech.id).not.toContain(tech.about);
          expect(text('.tp-foot .tp-goal'), tech.id).toContain(tech.about);
        } else expect(text('.tp-goal'), tech.id).toBeNull();
        fireEvent.click(view.getByRole('button', { name: 'Watch' }));
        expect(onStartTech.mock.calls).toEqual([[tech.id, 'watch']]);
        view.unmount();
      }
    }
  });
  it('gives each authored topic a plain-language payoff in its encounter binding', () => {
    for (const tech of TECHS)
      if (tech.topic)
        expect(tech.situation.trainingMenu?.topics[tech.topic]?.payoff, `${tech.id}: ${tech.topic}`).toMatch(/\S/);
  });
});

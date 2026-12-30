import { canonicalJson } from './canonicalJson';
import type { Tech } from './model';
import { attemptTickBound, isOneLine, isValidatedTech, trainingMessage, variationName, variationsOf } from './tech';

/** No drill runs past this tick (ten minutes): an attempt, its pre-roll and its CI run stay cheap. */
export const MAX_TECH_TICKS = 1000;

export interface TechFile {
  /** Repository path. */
  readonly path: string;
  readonly exported: unknown;
}

/** Every Tech file, found by one glob: adding a Tech is adding a file. */
export const TECH_FILES: readonly TechFile[] = Object.entries(
  import.meta.glob<{ readonly default?: unknown }>('./content/**/*.tech.ts', { eager: true }),
)
  .map(([path, module]) => ({ path: `src/training/${path.slice(2)}`, exported: module.default }))
  .sort((a, b) => (a.path < b.path ? -1 : 1));

export const TECHS: readonly Tech[] = TECH_FILES.flatMap(({ exported }) =>
  isValidatedTech(exported) ? [exported] : [],
);

export interface CatalogContext {
  readonly registeredKinds: ReadonlySet<string>;
  /** A repository file's text, or null when it does not exist. */
  readonly readFile: (path: string) => string | null;
}

/** Every problem with the catalog, each naming the Tech, where, what was expected and what to inspect. */
export function validateCatalog(files: readonly TechFile[], context: CatalogContext): string[] {
  const problems: string[] = [];
  const owners = new Map<string, string>();
  for (const { path, exported } of files) {
    if (!isValidatedTech(exported)) {
      problems.push(trainingMessage(path, 'default export', 'expected a Tech made with tech()', 'the file'));
      continue;
    }
    const tech = exported;
    const owner = owners.get(tech.id);
    if (owner !== undefined) {
      problems.push(trainingMessage(tech.id, 'id', `expected a unique id; ${owner} uses it too`, path));
    }
    owners.set(tech.id, path);
    if (!context.registeredKinds.has(tech.situation.encounter)) {
      problems.push(
        trainingMessage(
          tech.id,
          'situation',
          `expected a registered encounter kind, got '${tech.situation.encounter}'`,
          'situation.encounter',
        ),
      );
    }
    for (const world of variationsOf(tech)) {
      const lastTick = world.situation.throughTick + attemptTickBound(world);
      if (lastTick <= MAX_TECH_TICKS) continue;
      const name = variationName(world);
      problems.push(
        trainingMessage(
          tech.id,
          `${name === null ? '' : `variation '${name}', `}tick ${lastTick}`,
          `expected every attempt to end by tick ${MAX_TECH_TICKS}, but its bounds allow tick ${lastTick}`,
          "the seek, the sections' count, start bounds and goal windows",
        ),
      );
    }
    problems.push(...buildsOnProblems(tech, files));
    problems.push(...practicedInProblems(tech, files));
    for (const [index, citation] of tech.evidence.entries()) {
      const [file, anchor] = citation.split('#', 2);
      const text = context.readFile(file);
      if (text === null) {
        problems.push(trainingMessage(tech.id, 'evidence', `expected ${file} to exist`, `evidence[${index}]`));
      } else if (anchor !== undefined && !headingAnchors(text).has(anchor)) {
        problems.push(
          trainingMessage(
            tech.id,
            'evidence',
            `expected ${file} to have a heading for #${anchor}`,
            `evidence[${index}]`,
          ),
        );
      }
    }
  }
  problems.push(...topicProblems(files));
  problems.push(...methodProblems(files));
  problems.push(...alternativesProblems(files));
  return problems;
}

/**
 * A topic of one encounter kind is described once: every Tech's `trainingMenu` that lists it says the
 * same, so what a chooser shows does not depend on which lesson it reads.
 */
function topicProblems(files: readonly TechFile[]): string[] {
  const first = new Map<string, { readonly id: string; readonly info: string }>();
  const differing = new Map<string, { readonly encounter: string; readonly topic: string; readonly ids: string[] }>();
  for (const { exported } of files) {
    if (!isValidatedTech(exported)) continue;
    const { encounter, trainingMenu } = exported.situation;
    for (const [topic, entry] of Object.entries(trainingMenu?.topics ?? {})) {
      const key = `${encounter}:${topic}`;
      const info = canonicalJson(entry);
      const described = first.get(key);
      if (described === undefined) first.set(key, { id: exported.id, info });
      else if (described.info !== info) {
        if (!differing.has(key)) differing.set(key, { encounter, topic, ids: [described.id] });
        differing.get(key)!.ids.push(exported.id);
      }
    }
  }
  return [...differing.values()].map(({ encounter, topic, ids }) =>
    trainingMessage(
      `topic '${topic}' (${encounter})`,
      'trainingMenu.topics',
      `expected one description, but those of ${ids.join(', ')} differ`,
      "their bindings' trainingMenu.topics: share one entry",
    ),
  );
}

/**
 * The `method` Techs of one encounter kind and topic are one method, listed step by step: exactly one
 * first step (building on no step of the method, though it may build on another lesson) and each
 * later step building on the one before it, never two on one. Where the topic declares
 * `alternatives` they are independent instead: none builds on another of them. Unknown ids and
 * cycles are `buildsOnProblems`'.
 */
function methodProblems(files: readonly TechFile[]): string[] {
  const methods = new Map<string, Tech[]>();
  for (const { exported } of files) {
    if (!isValidatedTech(exported) || exported.purpose !== 'method') continue;
    const key = `${exported.situation.encounter}:${exported.topic}`;
    if (!methods.has(key)) methods.set(key, []);
    methods.get(key)!.push(exported);
  }
  const problems: string[] = [];
  for (const steps of methods.values()) {
    const { encounter } = steps[0].situation;
    const topic = steps[0].topic;
    const method = `method '${topic}' (${encounter})`;
    const ids = new Set(steps.map((step) => step.id));
    const list = (techs: readonly Tech[]) => techs.map((step) => step.id).join(', ');
    if (topic !== undefined && steps[0].situation.trainingMenu?.topics[topic]?.alternatives) {
      const chained = steps.filter((step) => step.buildsOn !== undefined && ids.has(step.buildsOn));
      if (chained.length > 0) {
        problems.push(
          trainingMessage(
            method,
            'buildsOn',
            `expected alternatives that stand alone, but ${chained.map((step) => `${step.id} builds on ${step.buildsOn}`).join(', ')}`,
            `their buildsOn: drop it, or drop alternatives from '${topic}' if its lessons are successive steps`,
          ),
        );
      }
      continue;
    }
    const firsts = steps.filter((step) => step.buildsOn === undefined || !ids.has(step.buildsOn));
    if (firsts.length > 1) {
      problems.push(
        trainingMessage(
          method,
          'buildsOn',
          `expected one first step, but ${list(firsts)} each build on no step of the method`,
          `their buildsOn: each step after the first builds on the step of '${topic}' before it, and a separate method takes its own topic`,
        ),
      );
    } else if (firsts.length === 0) {
      problems.push(
        trainingMessage(
          method,
          'buildsOn',
          `expected a first step, but ${list(steps)} all build on steps of the method`,
          `their buildsOn: the first step builds on no step of '${topic}'`,
        ),
      );
    }
    for (const step of steps) {
      const next = steps.filter((other) => other.buildsOn === step.id);
      if (next.length < 2) continue;
      problems.push(
        trainingMessage(
          method,
          'buildsOn',
          `expected one step after each, but ${list(next)} all build on ${step.id}`,
          'their buildsOn: chain them one after another, or give a branch its own topic',
        ),
      );
    }
  }
  return problems;
}

/**
 * A topic's `alternatives` are the one place that orders and names its ways, so they list exactly its
 * `method` Techs of that encounter kind: at least two, each with a label.
 */
function alternativesProblems(files: readonly TechFile[]): string[] {
  const techs = files.map(({ exported }) => exported).filter(isValidatedTech);
  const seen = new Set<string>();
  return techs.flatMap(({ situation: { encounter, trainingMenu } }) =>
    Object.entries(trainingMenu?.topics ?? {}).flatMap(([topic, { alternatives }]) => {
      const key = `${encounter}:${topic}`;
      if (!alternatives || seen.has(key)) return [];
      seen.add(key);
      const lessons = techs
        .filter((t) => t.purpose === 'method' && t.situation.encounter === encounter && t.topic === topic)
        .map((t) => t.id);
      const listed = Object.keys(alternatives);
      const missing = lessons.filter((id) => !listed.includes(id));
      const foreign = listed.filter((id) => !lessons.includes(id));
      const unnamed = listed.filter((id) => !isOneLine(alternatives[id]));
      const problem = (expected: string) =>
        trainingMessage(
          `method '${topic}' (${encounter})`,
          'alternatives',
          expected,
          `the binding's trainingMenu.topics['${topic}'].alternatives: each of its lessons' ids with a short label`,
        );
      return [
        ...(missing.length > 0
          ? [problem(`expected every lesson of the method, but ${missing.join(', ')} is missing`)]
          : []),
        ...(foreign.length > 0 ? [problem(`expected only lessons of the method, got ${foreign.join(', ')}`)] : []),
        ...(listed.length < 2 ? [problem(`expected at least two to choose between, got ${listed.length}`)] : []),
        ...(unnamed.length > 0 ? [problem(`expected a one-line label for ${unnamed.join(', ')}`)] : []),
      ];
    }),
  );
}

/** A check's `practicedIn` must name a Tech in the catalog, of the same encounter. */
function practicedInProblems(tech: Tech, files: readonly TechFile[]): string[] {
  const byId = new Map<string, Tech>();
  for (const { exported } of files) if (isValidatedTech(exported)) byId.set(exported.id, exported);
  const problems = new Set<string>();
  for (const section of tech.sections) {
    const { goal } = section;
    for (const check of [...goal.avoid, ...goal.expect, ...goal.checkpoints]) {
      if (check.practicedIn === undefined) continue;
      const where = `section '${section.id}', check '${check.name}'`;
      const practice = byId.get(check.practicedIn);
      if (practice === undefined) {
        problems.add(
          trainingMessage(
            tech.id,
            where,
            `expected the id of a Tech in the catalog, got '${check.practicedIn}'`,
            'its practicedIn',
          ),
        );
      } else if (practice.situation.encounter !== tech.situation.encounter) {
        problems.add(
          trainingMessage(
            tech.id,
            where,
            `expected a Tech of the same encounter (${tech.situation.encounter}), but '${practice.id}' is in ${practice.situation.encounter}`,
            'its practicedIn',
          ),
        );
      }
    }
  }
  return [...problems];
}

/** A `buildsOn` must name a Tech of the same encounter, and following it must end. */
function buildsOnProblems(tech: Tech, files: readonly TechFile[]): string[] {
  if (tech.buildsOn === undefined) return [];
  const byId = new Map<string, Tech>();
  for (const { exported } of files) if (isValidatedTech(exported)) byId.set(exported.id, exported);
  const base = byId.get(tech.buildsOn);
  const fail = (expected: string) => [trainingMessage(tech.id, 'buildsOn', expected, 'buildsOn')];
  if (base === undefined) return fail(`expected the id of a Tech in the catalog, got '${tech.buildsOn}'`);
  if (base.situation.encounter !== tech.situation.encounter) {
    return fail(
      `expected a Tech of the same encounter (${tech.situation.encounter}), but '${base.id}' is in ${base.situation.encounter}`,
    );
  }
  const seen = new Set([tech.id]);
  for (
    let step: Tech | undefined = base;
    step !== undefined;
    step = step.buildsOn ? byId.get(step.buildsOn) : undefined
  ) {
    if (seen.has(step.id)) {
      return fail(`expected a path that ends, but ${tech.id} builds on ${base.id}, which builds on ${base.buildsOn}`);
    }
    seen.add(step.id);
  }
  return [];
}

/** The anchors GitHub generates for a Markdown file's headings. */
function headingAnchors(markdown: string): Set<string> {
  const anchors = new Set<string>();
  for (const line of markdown.split('\n')) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading === null) continue;
    anchors.add(
      heading[1]
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-'),
    );
  }
  return anchors;
}

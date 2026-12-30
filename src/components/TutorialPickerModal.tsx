import { type CSSProperties, Fragment, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { baseEncounterKind } from '../encounters/catalog';
import { ESC_PRIORITY, useEscapeLayer } from '../hooks/useEscapeLayer';
import type { TrainingStartMode } from '../hooks/useTraining';
import { TrainingChevron } from '../training/components/TrainingChevron';
import type { TechListing } from '../training/sessionView';
import { getStartableTutorials, TRAINING_COURSES } from '../tutorial/content';
import { loadTutorialProgress } from '../tutorial/persistence';
import {
  lessonPageOf,
  lessonSearchText,
  type MethodPath,
  type TrainingFight,
  trainingFights,
  trainingIndex,
} from './trainingCourses';
import { useBackdropDismiss } from './ui/backdropDismiss';
import { CloseButton } from './ui/CloseButton';
import { sheet } from './ui/mobileSheet';
import { OsrsButton } from './ui/OsrsButton';
import { useCenteredModalSnap } from './ui/useCenteredModalSnap';
import './TutorialPickerModal.css';

type Start = Exclude<TrainingStartMode, 'solo'>;
/**
 * The docked panel's width (TutorialPickerModal.css `.tp-overlay[data-presentation="panel"]`): App
 * reserves it beside the scene.
 */
export const TRAINING_PANEL_WIDTH_PX = 440;
const starts = [
  ['watch', 'Watch', 'Pause or step through the example.'],
  ['guided', 'Guided', 'Play with pauses at each decision.'],
  ['drill', 'Drill', 'Play at full speed. Repeats automatically.'],
] as const;

// Short chooser labels and outcomes; the tours themselves own their step copy.
const tourCopy: Record<string, readonly [string, string]> = {
  main: ['Getting started', 'Explore the lobby and find your first fight.'],
  advanced: ['Advanced tools', 'Review replays and customize prayers and spells.'],
  plugins: ['Plugins', 'See how the Plugins panel works.'],
};

export interface TutorialPickerModalProps {
  open: boolean;
  fights?: readonly TrainingFight[];
  initialCourseId?: string | null;
  /** From a running lesson or a practice offer. Reading does not replace the run. */
  initialTechId?: string | null;
  currentSceneKind?: string | null;
  runningTourId?: string | null;
  runningTechId?: string | null;
  onClose: () => void;
  onStart: (id: string) => void;
  onStartTech?: (id: string, mode: Start) => void;
  onEndPreview?: () => void;
  /**
   * Where the chooser may dock beside the live scene (a wide Resizable layout): its encounter page
   * then shows as a panel there, and Watch loops in the scene beside it.
   * Null: always the centred, pausing page.
   */
  dock?: { readonly right: number } | null;
  /** Whether it shows docked now; App reserves the panel's width. Only an intentional preview runs. */
  onDockedChange?: (docked: boolean) => void;
  /** A player's own fight runs (no training session): ask before starting a mode. */
  fightInProgress?: boolean;
  /** The Tech a running preview shows, if one runs. */
  previewTechId?: string | null;
}

/** The paused planning page is separate from the small rail used while playing. */
export function TutorialPickerModal(props: TutorialPickerModalProps) {
  if (!props.open) return null;
  const fights = props.onStartTech ? (props.fights ?? trainingFights()) : [];
  const id = props.initialCourseId ?? baseEncounterKind(props.currentSceneKind ?? '');
  return (
    <Picker key={props.initialCourseId} {...props} fights={fights} initial={fights.find((f) => f.id === id) ?? null} />
  );
}

function Choice({
  label,
  detail,
  onClick,
  primary = false,
  id,
  status,
  node,
  topic,
  suggested = false,
  next = false,
  selected = false,
}: {
  label: string;
  detail?: string | null;
  onClick: () => void;
  primary?: boolean;
  id?: string;
  status?: string;
  /** A place on the learning path: its step number, or `end` for the fight the path leads to. */
  node?: string;
  topic?: string;
  suggested?: boolean;
  next?: boolean;
  /** The lesson open in the dock or a tour awaiting confirmation. */
  selected?: boolean;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      className="tp-choice"
      aria-current={selected || undefined}
      data-selected={selected || undefined}
      data-primary={primary || undefined}
      data-tech-id={id}
      data-node={node}
      onClick={onClick}
    >
      {node && (
        <span className="tp-node" aria-hidden={node === 'end' || undefined}>
          {node === 'end' ? '' : node}
        </span>
      )}
      {topic !== undefined && <span className="tp-topic-label">{topic}</span>}
      <span className="tp-choice-text">
        <b>{label}</b>
        {status && <small>{status}</small>}
        {detail && <span>{detail}</span>}
      </span>
      {next && <span className="tp-next">Next</span>}
      <span className={suggested ? 'tp-open' : 'tp-arrow'} aria-hidden={suggested ? undefined : true}>
        {suggested ? 'View lesson' : <TrainingChevron />}
      </span>
    </button>
  );
}

function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (s: string) => void }) {
  return (
    <div className="tp-search">
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
        <circle cx="6.5" cy="6.5" r="4.5" stroke="currentColor" strokeWidth="1.5" />
        <path d="m10 10 4 4" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <input
        type="text"
        tabIndex={-1}
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button type="button" tabIndex={-1} className="tp-link" aria-label="Clear search" onClick={() => onChange('')}>
          Clear
        </button>
      )}
    </div>
  );
}

function matches(query: string, ...words: (string | null | undefined)[]) {
  const text = words.join(' ').toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

type LessonRowOptions = {
  node?: string;
  topic?: string;
  /** The row stands for this whole method, whose pages link to each other. */
  method?: MethodPath;
  descriptions: boolean;
  recommended: boolean;
  next?: boolean;
};

/** Browse the lesson index without owning or starting a session. Home's stage query follows only if it also names lessons here. */
function LessonDirectory({
  course,
  lessons,
  library,
  homeQuery,
  row: renderRow,
  onBrowse,
}: {
  course: TrainingFight;
  lessons: readonly TechListing[];
  library: boolean;
  homeQuery: string;
  row: (t: TechListing, options: LessonRowOptions) => ReactNode;
  onBrowse: () => void;
}) {
  const index = useMemo(() => trainingIndex(lessons, course.topicOrder), [lessons, course]);
  const canCompare = lessons.length > 1 && lessons.some((t) => t.about);
  const matchesLesson = (query: string, t: TechListing) => matches(query, lessonSearchText(t));
  const [lessonQuery, setLessonQuery] = useState(() =>
    library && homeQuery && !matches(homeQuery, course.title) && lessons.some((t) => matchesLesson(homeQuery, t))
      ? homeQuery
      : '',
  );
  const [group, setGroup] = useState('all');
  const [descriptions, setDescriptions] = useState(false);
  const results = useRef<HTMLDivElement>(null);
  const groups = [
    {
      heading: null,
      items:
        index.path.length || index.fights.length
          ? [{ id: 'path', name: index.path.length ? 'Learn the fight' : 'Whole fight' }]
          : [],
    },
    { heading: 'Methods', items: index.methods.map((m) => ({ id: `method:${m.key}`, name: m.topic })) },
    {
      heading: 'Mechanics',
      items: Array.from(index.topics.keys(), (t) => ({ id: `topic:${t}`, name: t || 'Other lessons' })),
    },
  ].filter((section) => section.items.length);
  const showIndex = library && (groups.length > 1 || groups[0]?.items.length > 1);
  function updateSearch(text: string) {
    setLessonQuery(text);
    setGroup('all');
    onBrowse();
    if (results.current) results.current.scrollTop = 0;
  }
  function chooseGroup(id: string) {
    setGroup(id);
    setLessonQuery('');
    onBrowse();
    if (results.current) results.current.scrollTop = 0;
  }
  const visible = (t: TechListing) => matchesLesson(lessonQuery, t);
  const path = group === 'all' || group === 'path' ? index.path.filter(visible) : [];
  const fights = group === 'all' || group === 'path' ? index.fights.filter(visible) : [];
  const methods = index.methodGroups.flatMap(({ heading, methods }) => {
    const listHeading = heading === methods[0].topic ? null : heading;
    return methods.flatMap((method) => {
      if (group !== 'all' && group !== `method:${method.key}`) return [];
      const steps = method.steps.filter(visible);
      return steps.length ? [{ listHeading, method, steps }] : [];
    });
  });
  const topics = new Map<string, TechListing[]>();
  for (const [topic, rows] of index.topics) {
    const found = rows.filter(visible);
    if (found.length && (group === 'all' || group === `topic:${topic}`)) topics.set(topic, found);
  }
  const hasIntro = path.length + fights.length > 0;
  const hasPaths = hasIntro || methods.length > 0;
  // A group selection limits the recommendation, but a text search only filters the existing rows.
  const suggested = group.startsWith('method:') ? methods[0]?.method.next : index.suggested;
  const row = (t: TechListing, options: Pick<LessonRowOptions, 'node' | 'topic' | 'method' | 'next'>) =>
    renderRow(t, { descriptions, recommended: t === suggested || lessons.length === 1, ...options });
  function heading(label: string, first: boolean) {
    return (
      <>
        <div className="tp-lesson-head">
          <h2>{label}</h2>
          {first && canCompare && (
            <button
              type="button"
              tabIndex={-1}
              className="tp-link"
              aria-expanded={descriptions}
              onClick={() => setDescriptions(!descriptions)}
            >
              {descriptions ? 'Hide descriptions' : 'Show descriptions'}
            </button>
          )}
        </div>
        {first && course.intro && <p className="tp-course-intro">{course.intro}</p>}
      </>
    );
  }
  const lessonRows = (
    <div
      className="tp-columns"
      data-paired={(!library && hasPaths && topics.size > 0) || undefined}
      data-compact={!descriptions || undefined}
    >
      {hasPaths && (
        <section>
          {hasIntro && (
            <>
              {heading(path.length ? 'Learn the fight' : 'Whole fight', true)}
              <div className="tp-path">{path.map((t) => row(t, { node: String(index.path.indexOf(t) + 1) }))}</div>
              {fights.length > 0 && (
                <div className="tp-destination">
                  {fights.map((t) => row(t, { node: path.length ? 'end' : undefined }))}
                </div>
              )}
            </>
          )}
          {methods.map(({ listHeading, method, steps }, i) => {
            const grouped = method.steps.length > 1;
            const numbered = grouped && !method.alternatives;
            const started = method.steps.some((t) => t.progress?.attempts);
            return (
              <Fragment key={method.key}>
                {listHeading !== methods[i - 1]?.listHeading && heading(listHeading ?? 'Methods', !hasIntro && i === 0)}
                <section className="tp-topic" data-grouped={!!listHeading || undefined} aria-label={method.topic}>
                  {(numbered || (descriptions && !method.alternatives)) && (
                    <div className="tp-topic-head">
                      <h3>{method.topic}</h3>
                      {descriptions && grouped && method.payoff && (
                        <p>
                          {method.payoff} {method.intro}
                        </p>
                      )}
                    </div>
                  )}
                  {numbered ? (
                    <div className="tp-path">
                      {steps.map((t) =>
                        row(t, {
                          node: String(method.steps.indexOf(t) + 1),
                          next: started && t === method.next && t !== suggested,
                        }),
                      )}
                    </div>
                  ) : method.alternatives ? (
                    row(method.steps[0], { method })
                  ) : (
                    steps.map((t, i) =>
                      row(t, { topic: descriptions || listHeading ? undefined : i === 0 ? method.topic : '' }),
                    )
                  )}
                </section>
              </Fragment>
            );
          })}
        </section>
      )}
      {topics.size > 0 && (
        <section>
          {heading('Mechanics', !hasPaths)}
          {[...topics].map(([topic, rows]) => {
            const topicInfo = rows.find((t) => t.topicInfo)?.topicInfo;
            return (
              <section key={topic} className="tp-topic" aria-label={topic || undefined}>
                {descriptions && topic && (
                  <div className="tp-topic-head">
                    <h3>{topic}</h3>
                    {rows.length > 1 && topicInfo && (
                      <p>
                        {topicInfo.payoff} {topicInfo.intro}
                      </p>
                    )}
                  </div>
                )}
                {rows.map((t, i) => row(t, { topic: !descriptions && topic ? (i === 0 ? topic : '') : undefined }))}
              </section>
            );
          })}
        </section>
      )}
    </div>
  );
  return library ? (
    <div className="tp-library" data-index={showIndex || undefined}>
      {showIndex && (
        <nav className="tp-library-rail" aria-label="Lesson groups">
          <button type="button" tabIndex={-1} aria-pressed={group === 'all'} onClick={() => chooseGroup('all')}>
            All lessons
          </button>
          {groups.map(({ heading, items }) => (
            <Fragment key={heading ?? 'path'}>
              {heading && <h2>{heading}</h2>}
              {items.map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  tabIndex={-1}
                  aria-pressed={group === id}
                  onClick={() => chooseGroup(id)}
                >
                  {name}
                </button>
              ))}
            </Fragment>
          ))}
        </nav>
      )}
      <div className="tp-library-main">
        <div className="tp-library-tools">
          {showIndex && (
            <select
              className="tp-compact-groups"
              aria-label="Lesson group"
              tabIndex={-1}
              value={group}
              onChange={(e) => chooseGroup(e.target.value)}
            >
              <option value="all">All lessons</option>
              {groups.map(({ heading, items }) => {
                const options = items.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ));
                return heading ? (
                  <optgroup key={heading} label={heading}>
                    {options}
                  </optgroup>
                ) : (
                  options
                );
              })}
            </select>
          )}
          <SearchField label="Search all lessons" value={lessonQuery} onChange={updateSearch} />
        </div>
        <div className="tp-results" ref={results}>
          {hasPaths || topics.size ? lessonRows : <p className="tp-empty">No lessons found.</p>}
        </div>
      </div>
    </div>
  ) : (
    lessonRows
  );
}

/** Reading belongs to the chooser, not the session. A new page resets its scroll; another way on it does not. */
function LessonPage({
  lesson,
  lessons,
  docked,
  watching,
  onHide,
  onWay,
  onStart,
  onStop,
  confirmation,
}: {
  lesson: TechListing;
  lessons: readonly TechListing[];
  docked: boolean;
  watching: boolean;
  onHide: () => void;
  onWay: (id: string) => void;
  onStart: (mode: Start) => void;
  onStop: () => void;
  confirmation: ReactNode;
}) {
  const { ways } = lessonPageOf(lesson);
  const others = ways.flatMap((id) => lessons.filter((t) => t.id === id && t !== lesson));
  const lead = lesson.topicInfo?.payoff ?? lesson.about;
  const repeats = !lesson.pauseAfterAttempt && lesson.purpose !== 'fight';
  return (
    <section className="tp-lesson" data-lesson-id={lesson.id} data-preview-tech-id={watching ? lesson.id : undefined}>
      <div className="tp-reading" {...sheet.body}>
        {docked && (
          <div className="tp-lesson-head">
            <h2>{lesson.title}</h2>
            <button type="button" tabIndex={-1} className="tp-link" onClick={onHide}>
              Hide lesson
            </button>
          </div>
        )}
        {lead && (
          <p className="tp-lead">
            <b>{lead}</b>
          </p>
        )}
        {lesson.topicInfo?.intro && <p className="tp-why">{lesson.topicInfo.intro}</p>}
        {others.map((other) => (
          <button
            type="button"
            tabIndex={-1}
            key={other.id}
            className="tp-link tp-switch"
            aria-label={`Switch to ${other.title}`}
            onClick={() => onWay(other.id)}
          >
            {other.title} <TrainingChevron />
          </button>
        ))}
      </div>
      <footer className="tp-foot">
        {lesson.topicInfo && lesson.about && (
          <div className="tp-goal">
            <b>Goal</b>
            <div>
              {/* Every way's goal takes up room, so switching never moves the page. */}
              {[lesson, ...others].map((t) => (
                <span key={t.id} aria-hidden={t !== lesson || undefined}>
                  {t.about}
                </span>
              ))}
            </div>
          </div>
        )}
        {confirmation ??
          starts.map(([mode, label, detail]) => {
            const playing = mode === 'watch' && watching;
            return (
              <div key={mode} className="tp-start" data-start-mode={mode}>
                <OsrsButton
                  variant={mode === (watching ? 'guided' : 'watch') ? 'primary' : 'secondary'}
                  describedBy={`tp-detail-${mode}`}
                  onClick={playing ? onStop : () => onStart(mode)}
                >
                  {playing ? 'Stop' : label}
                </OsrsButton>
                <span id={`tp-detail-${mode}`}>
                  {playing
                    ? 'Watching the example on repeat.'
                    : mode === 'watch' && docked
                      ? 'See the example on repeat.'
                      : mode === 'drill' && !repeats
                        ? 'Play at full speed. Pause for results.'
                        : detail}
                </span>
              </div>
            );
          })}
      </footer>
    </section>
  );
}

function Picker({
  initial,
  initialTechId,
  fights: fightList,
  runningTechId,
  runningTourId = null,
  onStartTech,
  onEndPreview,
  onStart,
  onClose,
  dock = null,
  onDockedChange,
  fightInProgress = false,
  previewTechId = null,
}: TutorialPickerModalProps & { initial: TrainingFight | null; fights: readonly TrainingFight[] }) {
  // A practice offer always belongs to the current encounter (catalog validation).
  const [course, setCourse] = useState(initial);
  const [mainFinished] = useState(() => loadTutorialProgress('main')?.completed === true);
  const [fightQuery, setFightQuery] = useState('');
  const results = useRef<HTMLDivElement>(null);
  const homePosition = useRef(0);
  const lessons = useMemo(() => course?.lessons() ?? [], [course]);
  // Six fights fit the short landscape home. At 21 lessons the mixed stress course's first
  // mechanic no longer fits below its path in the 900px dock; offer the index on every layout.
  const library = course ? lessons.length > 20 : fightList.length > 6;
  const [selected, setSelected] = useState(initialTechId ?? previewTechId);
  /** The lessons whose pages were open, latest first: a method of several ways reopens on the last one. */
  const [opened, setOpened] = useState(() => [selected, runningTechId].filter((id) => id != null));
  const [armed, setArmed] = useState<string | null>(null);
  const leaveAgreed = useRef(false);
  const shell = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLDivElement>(null);
  // A modal suspends Driver's spotlight and input; a non-modal dock cannot.
  const docked = !!(course && dock && !runningTourId);
  const shown = lessons.find((t) => t.id === selected);
  const page = shown && lessonPageOf(shown);
  const reading = shown && !docked;
  useLayoutEffect(() => onDockedChange?.(docked), [docked, onDockedChange]);
  useLayoutEffect(() => () => onDockedChange?.(false), [onDockedChange]);
  const dismiss = useBackdropDismiss(shell, onClose);
  useCenteredModalSnap(shell, !docked);
  useEscapeLayer(ESC_PRIORITY.ENCOUNTER_PICKER, true, onClose);
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    if (results.current) results.current.scrollTop = course ? 0 : homePosition.current;
  }, [course]);
  useLayoutEffect(() => {
    if (armed) question.current?.scrollIntoView({ block: 'nearest' });
  }, [armed]);
  useLayoutEffect(() => {
    if (docked && page?.key) body.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' });
  }, [docked, page?.key]);
  function read(id: string | null) {
    setSelected(id);
    if (id) setOpened([id, ...opened]);
    setArmed(null);
  }
  function select(id: string | null) {
    if (previewTechId && previewTechId !== id) onEndPreview?.();
    read(id);
  }
  /** Another way on the open page. An example the learner is watching goes on, as that way's. */
  function switchWay(id: string) {
    if (!docked || !previewTechId || previewTechId !== selected) return select(id);
    read(id);
    onStartTech?.(id, 'preview');
  }
  function browse(next: TrainingFight | null) {
    if (!course) homePosition.current = results.current?.scrollTop ?? 0;
    select(null);
    leaveAgreed.current = false;
    setCourse(next);
  }
  function choose(id: string, start: () => void) {
    if (!leaveAgreed.current && (fightInProgress || runningTourId || runningTechId)) setArmed(id);
    else start();
  }
  function notice(id: string, action: string, start: () => void) {
    if (armed !== id) return null;
    return (
      <div className="tp-notice" data-leave-fight="" ref={question}>
        <span>
          {runningTourId
            ? 'This ends your current tour.'
            : runningTechId
              ? 'This ends your current lesson.'
              : 'This leaves your current fight.'}
        </span>
        <div className="tp-notice-actions">
          <button
            type="button"
            tabIndex={-1}
            className="tp-link"
            data-confirm-leave=""
            onClick={() => {
              leaveAgreed.current = true;
              setArmed(null);
              start();
            }}
          >
            {action}
          </button>
          <button type="button" tabIndex={-1} className="tp-link" onClick={() => setArmed(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  let title = 'Lessons',
    subtitle: string | undefined,
    content: ReactNode,
    lessonPage: ReactNode = null;
  if (course) {
    const row = (first: TechListing, { node, topic, method, descriptions, recommended, next }: LessonRowOptions) => {
      const suggested = recommended && !shown;
      const steps = method?.steps ?? [first];
      const lastOpened = opened.find((id) => steps.some((step) => step.id === id));
      const t = steps.find((step) => step.id === lastOpened) ?? first;
      const open = !!shown && steps.includes(shown);
      const running = steps.some((step) => step.id === runningTechId);
      return (
        <Choice
          key={first.id}
          id={t.id}
          node={node}
          topic={topic}
          suggested={suggested}
          next={next && !running && !open}
          label={method?.topic ?? t.title}
          detail={(descriptions || suggested) && !open ? (method?.payoff ?? t.about) : undefined}
          primary={recommended}
          status={running ? 'In progress' : undefined}
          selected={docked && open}
          onClick={() => select(t.id)}
        />
      );
    };
    title = reading ? shown.title : docked ? course.title : `${course.title} lessons`;
    subtitle = reading ? undefined : course.subtitle;
    content = (
      <LessonDirectory
        key={course.id}
        course={course}
        lessons={lessons}
        library={library}
        homeQuery={fightQuery}
        onBrowse={() => setArmed(null)}
        row={row}
      />
    );
    if (shown && page) {
      const launch = (mode: Start) => {
        const preview = mode === 'watch' && docked;
        onStartTech?.(shown.id, preview ? 'preview' : mode);
        if (!preview) onClose();
      };
      const choice = starts.find(([mode]) => mode === armed);
      lessonPage = (
        <LessonPage
          key={page.key}
          lesson={shown}
          lessons={lessons}
          docked={docked}
          watching={docked && previewTechId === shown.id}
          onHide={() => select(null)}
          onWay={switchWay}
          onStop={() => onEndPreview?.()}
          onStart={(mode) => choose(mode, () => launch(mode))}
          confirmation={
            choice &&
            notice(
              choice[0],
              choice[0] === 'watch' ? (docked ? 'Play example' : 'Watch lesson') : `Start ${choice[1]}`,
              () => launch(choice[0]),
            )
          }
        />
      );
    }
  } else {
    const tours = TRAINING_COURSES.filter((c) => c.surface === 'app').flatMap(getStartableTutorials);
    const found = fightList.filter((f) => matches(fightQuery, f.title, f.subtitle, f.summary, f.keywords));
    const fightRows = found.map((c) => (
      <Choice
        key={c.id}
        label={[c.title, c.subtitle].filter(Boolean).join(' · ')}
        detail={c.summary}
        primary={mainFinished && !runningTourId && fightList.length === 1}
        onClick={() => browse(c)}
      />
    ));
    content = (
      <div
        className={library ? 'tp-library tp-large-home' : 'tp-columns tp-home'}
        data-paired={fightList.length > 0 || undefined}
      >
        <section className={library ? 'tp-simulator' : undefined}>
          <h2>Simulator tours</h2>
          {tours.map((t) => {
            const [label, detail] = tourCopy[t.id] ?? [t.title, t.description];
            const start = () => {
              onClose();
              onStart(t.id);
            };
            return (
              <Fragment key={t.id}>
                <Choice
                  label={label}
                  detail={detail}
                  primary={t.id === (runningTourId ?? (mainFinished ? null : 'main'))}
                  status={runningTourId === t.id ? 'Resume tour' : undefined}
                  selected={armed === t.id}
                  onClick={runningTourId === t.id ? onClose : () => choose(t.id, start)}
                />
                {notice(t.id, 'Start tour', start)}
              </Fragment>
            );
          })}
        </section>
        {library ? (
          <section className="tp-library-main">
            <div className="tp-library-tools">
              <h2>Boss lessons</h2>
              <SearchField
                label="Search encounters"
                value={fightQuery}
                onChange={(q) => {
                  setFightQuery(q);
                  if (results.current) results.current.scrollTop = 0;
                }}
              />
            </div>
            <div className="tp-results tp-fight-results" ref={results}>
              {found.length ? fightRows : <p>No encounters found.</p>}
            </div>
          </section>
        ) : (
          fightList.length > 0 && (
            <section>
              <h2>Boss lessons</h2>
              {fightRows}
            </section>
          )
        )}
      </div>
    );
  }
  const presentation = docked ? 'panel' : 'centered';
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop accepts a completed outside press, not keyboard focus.
    <div
      className="tp-overlay"
      data-presentation={presentation}
      // Docked, it is the panel's box beside the scene: no scrim, and a press on the fight is the fight's.
      style={docked ? ({ '--tp-dock-right': `${dock?.right ?? 0}px` } as CSSProperties) : undefined}
      {...(docked ? {} : { ...sheet.overlay, ...dismiss })}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className={docked ? 'tp-shell' : 'tp-shell centered-modal-snap'}
        data-page={reading ? 'lesson' : course ? 'course' : 'home'}
        data-presentation={presentation}
        data-library={(!reading && library) || undefined}
        data-training-menu=""
        {...(docked ? {} : sheet.card)}
        ref={shell}
        role="dialog"
        aria-modal={docked ? undefined : 'true'}
        aria-labelledby="training-page-title"
        onMouseDown={(e) => {
          if ((e.target as Element).closest('button')) e.preventDefault();
        }}
      >
        <header className="tp-head" {...sheet.head}>
          <div className="tp-identity">
            <h1 id="training-page-title">{title}</h1>
            {subtitle && <span className="tp-subtitle">{subtitle}</span>}
          </div>
          <div className="tp-head-actions">
            {course && (
              <>
                <button
                  className="tp-link tp-home-link"
                  type="button"
                  tabIndex={-1}
                  onClick={reading ? () => select(null) : () => browse(null)}
                >
                  <TrainingChevron back /> {reading ? 'Back to lessons' : 'Lessons home'}
                </button>
                <span className="tp-head-divider" aria-hidden="true" />
              </>
            )}
            <CloseButton {...sheet.close} tabIndex={-1} aria-label="Close lessons" onClick={onClose} />
          </div>
        </header>
        <div className="tp-body" {...sheet.body} ref={body} hidden={reading}>
          {content}
        </div>
        {lessonPage}
      </div>
    </div>
  );
}

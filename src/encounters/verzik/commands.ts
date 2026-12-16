export type VerzikPracticePhase = 'phase-two-combat' | 'reds' | 'phase-three' | 'enrage';

export type VerzikEncounterCommand = {
  readonly encounter: 'verzik';
  readonly type: 'jump-to-phase';
  readonly phase: VerzikPracticePhase;
};

// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EncounterInterfaceOverlaySlot } from '../../../components/EncounterInterfaceOverlaySlot';
import type { EncounterSnapshot } from '../../../core/encounters/snapshot';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { encounterPresentationModuleForKind } from '../../presentationModules';
import { VERZIK_START_KEY, VerzikEncounter } from '../VerzikEncounter';
import { VerzikOpeningCue } from '../VerzikOpeningCue';

const VIEW = { width: 800, height: 600 };

afterEach(cleanup);

function phaseThreeRun() {
  const engine = new SimulationEngine({
    encounter: new VerzikEncounter(),
    enableIntro: false,
    startPos: [32, 20],
    combatRandom: () => 0.4,
    mechanics: { [VERZIK_START_KEY]: 'phase-three', infiniteHealth: true },
  });
  const snapshots: EncounterSnapshot[] = [engine.getState().encounter];
  for (let tick = 1; tick <= 7; tick++) {
    engine.advanceTick([32, 20]);
    snapshots.push(engine.getState().encounter);
  }
  return snapshots;
}

function slot(snapshot: EncounterSnapshot, currentTick: number) {
  return (
    <EncounterInterfaceOverlaySlot
      snapshot={snapshot}
      currentTick={currentTick}
      onClick={() => false}
      viewSize={VIEW}
    />
  );
}

const cueText = () => screen.queryByTestId('verzik-opening-cue')?.textContent ?? null;

describe('VerzikOpeningCue', () => {
  it('is the Verzik presentation row’s interface overlay, and leaves the game view clickable', () => {
    const verzik = encounterPresentationModuleForKind('verzik');
    expect(verzik?.interfaceOverlay).toBe(VerzikOpeningCue);
    expect(verzik?.interfaceBlocksGameView).toBeUndefined();
  });

  it('counts the direct P3 opener down from 5 to 1, with nothing on tick 0 or once it is due', () => {
    const snapshots = phaseThreeRun();
    const { rerender } = render(slot(snapshots[0], 0));
    const shown: (string | null)[] = [cueText()];
    for (let tick = 1; tick <= 7; tick++) {
      rerender(slot(snapshots[tick], tick));
      shown.push(cueText());
    }
    expect(shown).toEqual([
      null,
      'Verzik attacks in 5 ticks',
      'Verzik attacks in 4 ticks',
      'Verzik attacks in 3 ticks',
      'Verzik attacks in 2 ticks',
      'Verzik attacks in 1 tick',
      null,
      null,
    ]);
  });

  it('follows a backward replay seek', () => {
    const snapshots = phaseThreeRun();
    const { rerender } = render(slot(snapshots[5], 5));
    expect(cueText()).toBe('Verzik attacks in 1 tick');
    rerender(slot(snapshots[2], 2));
    expect(cueText()).toBe('Verzik attacks in 4 ticks');
  });

  it('counts from the committed tick, not the interpolated cycle', () => {
    const snapshot = phaseThreeRun()[2];
    // The render loop already shows most of tick 4 while the engine still holds tick 2.
    render(
      <VerzikOpeningCue snapshot={snapshot} cycle={4.8 * 30} currentTick={2} viewSize={VIEW} onClick={() => false} />,
    );
    expect(cueText()).toBe('Verzik attacks in 4 ticks');
  });

  it('draws nothing without the field or for another encounter', () => {
    const verzik = { kind: 'verzik', state: { stage: 3 }, visuals: {} } as EncounterSnapshot;
    const { rerender } = render(slot(verzik, 3));
    expect(screen.queryByTestId('verzik-opening-cue-view')).toBeNull();
    const vardorvis = {
      kind: 'vardorvis',
      state: { phase: 'fighting', strangle: null },
      visuals: { tendrilWall: [], openingAttackTick: 6 },
    } as unknown as EncounterSnapshot;
    rerender(slot(vardorvis, 3));
    expect(screen.queryByTestId('verzik-opening-cue-view')).toBeNull();
  });

  it('sits centred near the top of the clear view and takes no pointer', () => {
    const snapshot = phaseThreeRun()[3];
    const { rerender } = render(slot(snapshot, 3));
    const cue = screen.getByTestId('verzik-opening-cue');
    expect(cue.style.left).toBe(`${(VIEW.width - 200) / 2}px`);
    expect(cue.style.top).toBe('8px');
    expect(cue.style.pointerEvents).toBe('none');
    expect(screen.getByTestId('verzik-opening-cue-view').style.pointerEvents).toBe('none');
    expect(cue.querySelector('button, [tabindex]')).toBeNull();
    // Under a Mobile clear area that starts lower, it keeps the same inset below the area's top.
    rerender(
      <EncounterInterfaceOverlaySlot
        snapshot={snapshot}
        currentTick={3}
        onClick={() => false}
        viewSize={VIEW}
        clearArea={{ bounds: { x: 0, y: 40, width: VIEW.width, height: VIEW.height - 40 }, chrome: [] }}
      />,
    );
    expect(screen.getByTestId('verzik-opening-cue').style.top).toBe('48px');
  });

  it('sits the same gap below a boss HP bar at the top centre, and at the top inset once the bar is gone', () => {
    const snapshot = phaseThreeRun()[3];
    const whole = { x: 0, y: 0, width: VIEW.width, height: VIEW.height };
    const bar = { x: (VIEW.width - 208) / 2, y: 4, width: 208, height: 42 };
    const withChrome = (chrome: { x: number; y: number; width: number; height: number }[]) => (
      <EncounterInterfaceOverlaySlot
        snapshot={snapshot}
        currentTick={3}
        onClick={() => false}
        viewSize={VIEW}
        clearArea={{ bounds: whole, chrome }}
      />
    );
    const { rerender } = render(withChrome([bar]));
    const cue = () => screen.getByTestId('verzik-opening-cue');
    expect(cue().style.left).toBe(`${(VIEW.width - 200) / 2}px`);
    expect(cue().style.top).toBe(`${4 + 42 + 8}px`);
    rerender(withChrome([]));
    expect(cue().style.top).toBe('8px');
  });
});

import { PresetButton } from '../../components/BossHealthControl';
import { MechanicsSettings } from '../../components/MechanicsSettings';
import type { EncounterSetupControlsProps } from '../practiceChrome';
import type { VerzikPracticePhase } from './commands';
import { VERZIK_CONTROLS, VERZIK_PHASE_JUMPS } from './VerzikEncounter';

const PHASES = Object.keys(VERZIK_PHASE_JUMPS) as VerzikPracticePhase[];

export function VerzikSetup({ config, onChange, surface, run }: EncounterSetupControlsProps) {
  if (surface === 'rail') {
    return (
      <MechanicsSettings
        config={config}
        onConfigChange={onChange}
        mechanicsToggles={VERZIK_CONTROLS.mechanicsToggles}
        debugActions={[]}
      />
    );
  }
  if (!run) return null;
  return (
    <fieldset className="boss-health-phases">
      <legend className="boss-health-name">Jump to phase</legend>
      <div className="boss-health-presets">
        {PHASES.map((phase) => (
          <PresetButton
            key={phase}
            preset={VERZIK_PHASE_JUMPS[phase]}
            bossName="Verzik Vitur"
            onApply={() => run.execute({ encounter: 'verzik', type: 'jump-to-phase', phase })}
          />
        ))}
      </div>
    </fieldset>
  );
}

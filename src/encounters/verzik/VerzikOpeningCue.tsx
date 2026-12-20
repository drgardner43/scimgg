import { placeInterfaceContent } from '../../layout/interfaceClearArea';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import './VerzikOpeningCue.css';

/** The cue's box in interface pixels: wide enough for "Verzik attacks in 5 ticks" at 16px. */
const CUE_SIZE = { width: 200, height: 26 } as const;
/** From the top of the clear view, above the fight-start countdown's title, and from any chrome it dodges. */
const TOP_INSET = 8;

/**
 * The direct Phase 3 start's opener, "Verzik attacks in N ticks", from the snapshot's
 * `openingAttackTick` and the committed tick, so stepping, pausing, speed changes and replay seeks all
 * show the engine's own count. Drawn from +1 to +5; nothing during the countdown hold on tick 0 or
 * once she attacks. One stationary line near the top of the clear view, horizontally centred, that
 * takes no pointer, focus or keys (AGENTS.md, UI Safeguards). With no view size it draws nothing,
 * since it cannot keep off the player at the view's centre.
 */
export function VerzikOpeningCue({
  snapshot,
  cycle,
  currentTick,
  viewSize,
  clearArea,
}: EncounterInterfaceOverlayProps) {
  const attackTick = snapshot.kind === 'verzik' ? snapshot.visuals.openingAttackTick : undefined;
  if (attackTick === undefined || !viewSize) return null;
  const tick = currentTick ?? Math.floor(cycle / CLIENT_CYCLES_PER_TICK);
  const ticks = attackTick - tick;
  if (ticks < 1) return null;
  // `placeInterfaceContent` centres content in the view it is given: a band from the view's top to
  // just below the cue centres it TOP_INSET under the clear area's top, then dodges the Mobile chrome.
  // The line keeps its size (whole pixels, for crisp text) even where a clear place would shrink it.
  // The chrome is grown by the inset, so the line keeps that gap from it too (below a top-centre
  // boss HP bar) rather than touching it.
  const top = (clearArea?.bounds.y ?? 0) + TOP_INSET;
  const band = { width: viewSize.width, height: top * 2 + CUE_SIZE.height };
  const area = clearArea && {
    bounds: clearArea.bounds,
    chrome: clearArea.chrome.map(({ x, y, width, height }) => ({
      x: x - TOP_INSET,
      y: y - TOP_INSET,
      width: width + TOP_INSET * 2,
      height: height + TOP_INSET * 2,
    })),
  };
  const place = placeInterfaceContent(CUE_SIZE, band, area ?? null);
  return (
    <div
      className="verzik-opening-cue-view"
      data-testid="verzik-opening-cue-view"
      style={{ width: viewSize.width, height: viewSize.height, pointerEvents: 'none' }}
    >
      <div
        className="verzik-opening-cue"
        data-testid="verzik-opening-cue"
        style={{
          left: Math.round(place.x),
          top: Math.round(place.y),
          width: CUE_SIZE.width,
          height: CUE_SIZE.height,
          pointerEvents: 'none',
        }}
      >
        Verzik attacks in <span className="verzik-opening-cue__count">{ticks}</span> {ticks === 1 ? 'tick' : 'ticks'}
      </div>
    </div>
  );
}

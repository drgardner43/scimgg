import type { ActorId } from '../../core/actors/types';
import type { TickEvents } from '../../core/events/TickEvents';
import { NPC_OVERHEAD_TEXT_CYCLES } from '../../core/events/types';

export function emitVerzikDialogue(events: TickEvents, actorId: ActorId, text: string): void {
  events.emit({
    type: 'overhead_text',
    anchor: { kind: 'actor', actorId },
    overheadText: text,
    durationCycles: NPC_OVERHEAD_TEXT_CYCLES,
  });
}

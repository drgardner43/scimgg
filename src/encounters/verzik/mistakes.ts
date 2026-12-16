import { PLAYER_ACTOR_ID } from '../../core/combat/CombatSystem';
import type { TickEvents } from '../../core/events/TickEvents';

const MISTAKE_MESSAGES = {
  bounce: 'Bye!',
  bomb: "I'm eating cabbages!",
  meleeTanked: "I'm PKing my team!",
  meleeChanced: 'Was I lucky?',
  web: 'I was stuck in a web!',
  tornado: "I'm healing Verzik!",
} as const;

export function emitVerzikMistake(events: TickEvents, mistake: keyof typeof MISTAKE_MESSAGES): void {
  events.emit({
    type: 'overhead_text',
    anchor: { kind: 'actor', actorId: PLAYER_ACTOR_ID },
    overheadText: MISTAKE_MESSAGES[mistake],
    overheadTextPlugin: 'verzikMistakes',
    durationCycles: 90,
  });
}

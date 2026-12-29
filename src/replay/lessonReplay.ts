import { isEncounterVisualEvent } from '../core/events/encounterVisual';
import { isCoreEvent } from '../core/events/types';
import { PLAYER_ACTOR_ID } from '../core/players/playerIds';
import type { ReplayDisplayFrame } from '../core/ReplayRecorder';
import { OSRS_TICK_MS } from '../types/simulation';
import type { TileMarker } from '../types/tileMarkers';

// A portable view of the played ticks. Leave out the account, loadout, chat, cursor and settings.
function movementFrame({ state, events, uiState }: ReplayDisplayFrame, exploded: Set<string>) {
  const blasts = new Set<string>();
  for (const event of events) {
    if (!isEncounterVisualEvent(event)) continue;
    for (const { actorId, clipId } of event.animations) {
      if (clipId === 'explode') blasts.add(actorId);
    }
  }
  const hits = events.flatMap((event) =>
    isCoreEvent(event, 'hit_applied') && event.targetId === PLAYER_ACTOR_ID ? [event.damage] : [],
  );
  const shots = events.flatMap((event) =>
    isEncounterVisualEvent(event)
      ? event.projectiles.flatMap(({ target }) => (target.kind === 'tile' ? [target.position] : []))
      : [],
  );
  const frame = {
    tick: state.currentTick,
    player: state.playerPosition,
    path: state.playerMovementPath,
    destination: uiState?.destinationTile,
    swing: events.some((event) => isCoreEvent(event, 'attack_started') && event.sourceId === PLAYER_ACTOR_ID),
    hits,
    shots,
    npcs: state.npcs
      .filter((npc) => npc.alive && !npc.hidden && !exploded.has(npc.id))
      .map(({ id, position, role, size }) => ({
        position,
        size,
        boss: role === 'boss',
        blast: blasts.has(id),
      })),
  };
  for (const id of blasts) exploded.add(id);
  return frame;
}

// The viewer works offline on a phone or desktop. Only the data block varies, and all
// text from the recording goes through textContent, never into markup or executable code.
export function lessonReplayHtml(
  title: string,
  history: readonly ReplayDisplayFrame[],
  markers: readonly TileMarker[],
) {
  const exploded = new Set<string>();
  const frames = history.map((frame) => movementFrame(frame, exploded));
  const tiles = markers.map(({ x, y, label }) => ({ x, y, label }));
  const data = JSON.stringify({ title, frames, tiles, tickMs: OSRS_TICK_MS }).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<title>Scim.GG · Lesson replay</title>
<style>
  body { background: #171613; color: #eee7da; font: 16px system-ui; margin: 1rem auto; width: min(94vw, 680px); }
  h1 { font-size: 1.25rem; margin: .6rem 0; }
  canvas { width: 100%; max-height: 65vh; object-fit: contain; display: block; }
  button { font: inherit; padding: .5rem .9rem; color: #f6e8c6; background: #38332b; border: 1px solid #96846a; border-radius: 4px; }
  nav { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; }
  input { flex: 1; min-width: 100px; accent-color: #efc26c; }
  output { display: block; margin: .75rem 0; font-variant-numeric: tabular-nums; }
  small { color: #d1c8b5; }
</style>
<h1></h1>
<canvas aria-label="North up. Player and NPC positions on the tile grid."></canvas>
<output></output>
<nav>
  <button id="back" aria-label="Previous tick">‹</button>
  <button id="play">Play</button>
  <button id="next" aria-label="Next tick">›</button>
  <input type="range" min="0" value="0" aria-label="Tick">
</nav>
<p><small>North up · Cyan player · Gold attack · Purple boss · Red adds · White outline destination · Orange projectile target</small></p>
<script type="application/json" id="recording">${data}</script>
<script type="module">
  const { title, frames, tiles, tickMs } = JSON.parse(document.getElementById('recording').textContent)
  const find = selector => document.querySelector(selector)
  find('h1').textContent = title
  const canvas = find('canvas'), ctx = canvas.getContext('2d')
  const play = find('#play'), seek = find('input'), end = frames.length - 1
  seek.max = end
  const bounds = tiles.map(t => [t.x, t.y])
  for (const f of frames) {
    bounds.push(f.player, ...f.path, ...f.shots)
    if (f.destination) bounds.push(f.destination)
    for (const n of f.npcs) bounds.push(n.position, n.position.map(v => v + n.size - 1))
  }
  const xs = bounds.map(p => p[0]), ys = bounds.map(p => p[1])
  const left = Math.min(...xs) - 1, north = Math.max(...ys) + 1
  const width = Math.max(...xs) - left + 2, height = north - Math.min(...ys) + 2
  const unit = 48
  canvas.width = width * unit
  canvas.height = height * unit
  const point = ([x,y]) => [(x - left + .5) * unit, (north - y + .5) * unit]
  function tile(pos, size, color, inset = 2, outline = false) {
    const [x,y] = point(pos), edge = size * unit - 2 * inset
    const box = [x - unit / 2 + inset, y + unit / 2 - size * unit + inset, edge, edge]
    if (outline) {
      ctx.lineWidth = 3
      ctx.strokeStyle = color
      ctx.strokeRect(...box)
    } else {
      ctx.fillStyle = color
      ctx.fillRect(...box)
    }
  }
  let index = 0, timer
  function show(i) {
    index = Math.max(0, Math.min(i, end))
    seek.value = index
    const f = frames[index]
    ctx.fillStyle = '#282823'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) tile([left+x, north-y], 1, '#373730', 1)
    for (const n of f.npcs) {
      if (n.blast) tile(n.position, n.size, '#ff933c', 4, true)
      else tile(n.position, n.size, n.boss ? '#755391' : '#a94643', 3)
    }
    for (const t of tiles) {
      tile([t.x,t.y], 1, '#d0a959', 3, true)
      ctx.fillStyle = '#ffdf99'
      ctx.font = 'bold 16px system-ui'
      const [x,y] = point([t.x,t.y])
      ctx.fillText(t.label || '', x - 18, y - 7)
    }
    for (const p of f.shots) tile(p, 1, '#ff933c', 7, true)
    if (f.destination) tile(f.destination, 1, 'white', 1, true)
    ctx.beginPath()
    ctx.moveTo(...point(frames[Math.max(0,index-1)].player))
    for (const p of [...f.path, f.player]) ctx.lineTo(...point(p))
    ctx.lineWidth = 5
    ctx.strokeStyle = '#85dce9'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(...point(f.player), 12, 0, Math.PI * 2)
    ctx.fillStyle = f.swing ? '#ffca56' : '#68e4fa'
    ctx.fill()
    find('output').textContent = 'Tick ' + f.tick + ' · (' + f.player.join(', ') + ')' +
      (f.swing ? ' · Attack' : '') + (f.npcs.some(n => n.blast) ? ' · Explosion' : '') + (f.hits.length ? ' · Hit for ' + f.hits.join(', ') : '')
    if (index === end) pause()
  }
  function pause() {
    clearInterval(timer)
    timer = undefined
    play.textContent = index === end ? 'Replay' : 'Play'
  }
  play.onclick = () => {
    if (timer) return pause()
    if (index === end) show(0)
    play.textContent = 'Pause'
    timer = setInterval(() => show(index + 1), tickMs)
  }
  find('#back').onclick = () => { pause(); show(index - 1) }
  find('#next').onclick = () => { pause(); show(index + 1) }
  seek.oninput = () => { pause(); show(Number(seek.value)) }
  show(0)
</script>
</html>`;
}

export function saveLessonReplay(title: string, frames: readonly ReplayDisplayFrame[], markers: readonly TileMarker[]) {
  const html = lessonReplayHtml(title, frames, markers);
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.html`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

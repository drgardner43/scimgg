import { afterEach, expect, it } from 'vitest';
import { setArenaConfig } from '../../core/constants';
import { recordCapacityFixture } from '../../test/helpers/replayCapacityFixture';
import { lessonReplayHtml } from '../lessonReplay';

afterEach(() => setArenaConfig({ bounds: null, walkableTiles: null, collisionMap: null }, true));

it('exports only the played route and treats marker labels as text', () => {
  const history = recordCapacityFixture(4).getDisplayFrames();
  const label = '</script><script>alert(1)</script>';
  const html = lessonReplayHtml('Step back', history, [{ x: 31, y: 25, color: '#fff', opacity: 1, label }]);
  expect(html).not.toContain(label);
  const replay = JSON.parse(html.match(/id="recording">([^<]+)<\/script>/)![1]);
  expect(replay.tiles).toEqual([{ x: 31, y: 25, label }]);
  expect(replay.frames.map((frame: { player: number[] }) => frame.player)).toEqual(
    history.map(({ state }) => state.playerPosition),
  );
  expect(replay.frames[0]).not.toHaveProperty('state');
  expect(replay.frames[0]).not.toHaveProperty('events');
});

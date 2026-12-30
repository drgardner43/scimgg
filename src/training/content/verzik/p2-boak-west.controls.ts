import { boakControls } from './boakControls';
import lesson from './p2-boak-west.tech';

export default boakControls(lesson, {
  beside: [
    [30, 27],
    [31, 28],
    [31, 28],
    [31, 28],
    [30, 26],
  ],
  others: {
    'Click the northwest tile.': [29, 28],
    'Click tile 1 instead.': [30, 29],
    'Click tile 2.': [30, 26],
    'Click tile 4.': [30, 28],
    'Click tile 5. Wait one tick.': [29, 29],
  },
  runsOn: {
    offset: 11,
    tiles: [
      [27, 31],
      [27, 24],
      [27, 27],
    ],
  },
  refused: [
    { name: 'a step out beside tile 1', sectionId: 'walk', offset: 4, tile: [30, 29], why: /purple/ },
    { name: 'a step out too far from tile 1', sectionId: 'walk', offset: 4, tile: [28, 25], why: /tile 1 in time/ },
    { name: 'the tile beside her for tile 4', sectionId: 'boak', offset: 8, tile: [30, 27], why: /marked tile/ },
    { name: 'tile 5 cut short', sectionId: 'boak', offset: 11, tile: [29, 28], why: /marked tile/ },
    { name: 'a last step next to a crab', sectionId: 'boak', offset: 15, tile: [29, 27], why: /crab/ },
  ],
});

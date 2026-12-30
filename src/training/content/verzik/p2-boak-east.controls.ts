import { boakControls } from './boakControls';
import lesson from './p2-boak-east.tech';

export default boakControls(lesson, {
  beside: [
    [34, 25],
    [34, 26],
    [33, 24],
    [34, 25],
  ],
  others: {
    'Click the southeast tile.': [36, 27],
    'Click tile 1 instead.': [36, 26],
    'Click tile 3.': [35, 23],
    'Click tile 4.': [33, 23],
    'Click tile 2. Run all the way.': [36, 24],
  },
  refused: [
    { name: 'a step out beside tile 1', sectionId: 'walk', offset: 4, tile: [35, 27], why: /purple/ },
    { name: 'another tile for tile 2', sectionId: 'boak', offset: 7, tile: [36, 24], why: /marked tile/ },
    { name: 'tile 4 cut short', sectionId: 'boak', offset: 11, tile: [34, 23], why: /marked tile/ },
    { name: 'a last step that stops by the crab', sectionId: 'boak', offset: 12, tile: [34, 23], why: /crab/ },
  ],
});

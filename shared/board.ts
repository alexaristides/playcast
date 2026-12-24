import type { BoardTile } from './types.js';

/**
 * 24-tile North Pole Star Trail (normalized 0..100 coordinates forming a scenic winding loop)
 */
export const BOARD_TILES: BoardTile[] = [
  { index: 0, x: 14, y: 82, type: 'start', label: 'Santa Village' },
  { index: 1, x: 25, y: 84, type: 'coins', label: '+4 Coins' },
  { index: 2, x: 36, y: 81, type: 'present', label: 'Mystery Gift' },
  { index: 3, x: 47, y: 84, type: 'coins', label: '+4 Coins' },
  { index: 4, x: 58, y: 80, type: 'shortcut', label: 'Candy Boost' },
  { index: 5, x: 70, y: 82, type: 'coins', label: '+4 Coins' },
  { index: 6, x: 82, y: 78, type: 'star_spot', label: 'Star Gazebo' },
  { index: 7, x: 88, y: 66, type: 'coins', label: '+4 Coins' },
  { index: 8, x: 86, y: 52, type: 'blizzard', label: 'Blizzard Gust' },
  { index: 9, x: 89, y: 38, type: 'present', label: 'Mystery Gift' },
  { index: 10, x: 84, y: 24, type: 'coins', label: '+4 Coins' },
  { index: 11, x: 73, y: 18, type: 'bonus', label: 'Golden Bell' },
  { index: 12, x: 61, y: 21, type: 'star_spot', label: 'Star Summit' },
  { index: 13, x: 50, y: 17, type: 'steal', label: 'Grinch Swap' },
  { index: 14, x: 39, y: 22, type: 'coins', label: '+4 Coins' },
  { index: 15, x: 27, y: 18, type: 'present', label: 'Mystery Gift' },
  { index: 16, x: 16, y: 23, type: 'shortcut', label: 'Sleigh Slide' },
  { index: 17, x: 11, y: 35, type: 'coins', label: '+4 Coins' },
  { index: 18, x: 15, y: 48, type: 'star_spot', label: 'Star Pine' },
  { index: 19, x: 11, y: 60, type: 'blizzard', label: 'Snow Drift' },
  { index: 20, x: 19, y: 69, type: 'coins', label: '+4 Coins' },
  { index: 21, x: 31, y: 63, type: 'bonus', label: 'Cocoa Café' },
  { index: 22, x: 25, y: 74, type: 'present', label: 'Mystery Gift' },
  { index: 23, x: 14, y: 73, type: 'coins', label: 'Home Stretch' },
];

export const STAR_SPOT_INDICES = BOARD_TILES.filter((t) => t.type === 'star_spot').map((t) => t.index);
export const BOARD_STAR_COST = 15;

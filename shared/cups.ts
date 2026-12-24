import type { CupDefinition } from './types.js';

export const CUPS: CupDefinition[] = [
  {
    id: 'christmas_gala',
    title: 'Christmas Eve Gala Cup',
    subtitle: '5 iconic festive hits for the whole family',
    icon: '🎄',
    accent: '#E63946',
    games: ['snowball', 'giftstack', 'sleigh', 'cookie', 'chimney'],
  },
  {
    id: 'wii_sports_open',
    title: 'Living Room Sports Open',
    subtitle: 'Bowling, Tennis, Archery, Golf & Home Run Derby',
    icon: '🏆',
    accent: '#2563EB',
    games: ['bowling', 'tennis', 'archery', 'golf', 'homerun'],
  },
  {
    id: 'party_mayhem',
    title: 'Couch Chaos Championship',
    subtitle: 'Nonstop Mario Party-style arena showdowns',
    icon: '🎉',
    accent: '#F59E0B',
    games: ['bumper', 'coinrush', 'hotpotato', 'floorlava', 'tugofwar'],
  },
  {
    id: 'ultimate_mix',
    title: 'Grand Family Mix Cup',
    subtitle: 'A curated best-of across Sports, Rhythm, Trivia & Snow!',
    icon: '⭐',
    accent: '#8B5CF6',
    games: ['bowling', 'rhythm', 'bumper', 'trivia', 'sleigh'],
  },
];

export const RANK_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const RANK_COINS = [12, 9, 7, 5, 4, 3, 2, 2];

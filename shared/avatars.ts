import type { AvatarOption, ColorOption, HatOption } from './types.js';

export const PLAYER_COLORS: ColorOption[] = [
  { id: 'crimson', name: 'Santa Red', hex: '#E63946', light: '#FF7582', dark: '#A81C28' },
  { id: 'cobalt', name: 'Alpine Blue', hex: '#2563EB', light: '#60A5FA', dark: '#1D4ED8' },
  { id: 'emerald', name: 'Pine Green', hex: '#10B981', light: '#34D399', dark: '#047857' },
  { id: 'amber', name: 'Star Gold', hex: '#F59E0B', light: '#FCD34D', dark: '#B45309' },
  { id: 'violet', name: 'Sugar Plum', hex: '#8B5CF6', light: '#C4B5FD', dark: '#6D28D9' },
  { id: 'coral', name: 'Tangerine', hex: '#F97316', light: '#FDBA74', dark: '#C2410C' },
  { id: 'cyan', name: 'Glacier Ice', hex: '#06B6D4', light: '#67E8F9', dark: '#0E7490' },
  { id: 'rose', name: 'Berry Pink', hex: '#EC4899', light: '#F9A8D4', dark: '#BE185D' },
];

export const AVATAR_OPTIONS: AvatarOption[] = [
  { id: 'joy', name: 'Sunny', emoji: '😊', baseSkin: '#FFE0BD', accent: '#E63946', cheek: '#FF9E9E' },
  { id: 'frosty', name: 'Snowy', emoji: '⛄', baseSkin: '#F0F9FF', accent: '#38BDF8', cheek: '#FDA4AF' },
  { id: 'rudolph', name: 'Dasher', emoji: '🦌', baseSkin: '#D9A066', accent: '#DC2626', cheek: '#F87171' },
  { id: 'penguin', name: 'Pip', emoji: '🐧', baseSkin: '#E2E8F0', accent: '#0EA5E9', cheek: '#FB7185' },
  { id: 'ginger', name: 'Cookie', emoji: '🍪', baseSkin: '#C68642', accent: '#10B981', cheek: '#FCA5A5' },
  { id: 'fox', name: 'Mochi', emoji: '🦊', baseSkin: '#FDBA74', accent: '#EA580C', cheek: '#F472B6' },
  { id: 'polar', name: 'Mallow', emoji: '🐻‍❄️', baseSkin: '#FFF7ED', accent: '#6366F1', cheek: '#F9A8D4' },
  { id: 'cat', name: 'Jingle', emoji: '🐱', baseSkin: '#FEF3C7', accent: '#EC4899', cheek: '#FDA4AF' },
  { id: 'robot', name: 'Bleep', emoji: '🤖', baseSkin: '#CBD5E1', accent: '#06B6D4', cheek: '#38BDF8' },
  { id: 'owl', name: 'Hoot', emoji: '🦉', baseSkin: '#E7D3B7', accent: '#8B5CF6', cheek: '#FDBA74' },
];

export const HAT_OPTIONS: HatOption[] = [
  { id: 'santa', name: 'Santa Hat', emoji: '🎅' },
  { id: 'antlers', name: 'Antlers', emoji: '🦌' },
  { id: 'elf', name: 'Elf Cap', emoji: '🧝' },
  { id: 'crown', name: 'Gold Crown', emoji: '👑' },
  { id: 'beanie', name: 'Winter Beanie', emoji: '🧶' },
  { id: 'star', name: 'Star Halo', emoji: '⭐' },
  { id: 'chef', name: 'Chef Hat', emoji: '👨‍🍳' },
  { id: 'none', name: 'No Hat', emoji: '✨' },
];

export const BOT_NAMES = [
  'Elfie',
  'Blitzen',
  'Mochi',
  'Cocoa',
  'Tinsel',
  'Frosty',
  'Pip',
  'Nutmeg',
];

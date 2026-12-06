import { t } from '../i18n/translations.js';

export const DECK_THEMES = {
  default: {
    id: 'default',
    nameKey: 'theme_default_name',
    descKey: 'theme_default_desc',
    name: 'Clássico',
    description: 'O baralho clássico do UNO',
    icon: '🎴',
    shortBadge: '🎴',
    price: 0,
    owned: true,
    cardStyle: '',
    particleColors: ['#ED1C24', '#0956BF', '#379711', '#ECD407'],
    glowColor: 'rgba(255, 255, 255, 0.35)',
    bgAccent: null,
  },
  onepiece: {
    id: 'onepiece',
    nameKey: 'theme_onepiece_name',
    descKey: 'theme_onepiece_desc',
    name: 'One Piece',
    description: 'Aventura pirata épica! Sons de batalha e ondas de energia.',
    icon: '🏴‍☠️',
    shortBadge: '🏴‍☠️ OP',
    price: 800,
    owned: false,
    cardStyle: 'theme-onepiece',
    particleColors: ['#FF4444', '#FFD700', '#FF8C00', '#8B0000'],
    glowColor: 'rgba(255, 68, 68, 0.5)',
    bgAccent: 'linear-gradient(135deg, rgba(139,0,0,0.12), rgba(255,215,0,0.12))',
  },
  naruto: {
    id: 'naruto',
    nameKey: 'theme_naruto_name',
    descKey: 'theme_naruto_desc',
    name: 'Naruto',
    description: 'Poder ninja! Efeitos de chakra e sons dramáticos.',
    icon: '🍥',
    shortBadge: '🍥 NINJA',
    price: 1000,
    owned: false,
    cardStyle: 'theme-naruto',
    particleColors: ['#FF6B00', '#0066FF', '#FFD700', '#FF0000'],
    glowColor: 'rgba(255, 107, 0, 0.5)',
    bgAccent: 'linear-gradient(135deg, rgba(255,107,0,0.12), rgba(0,102,255,0.12))',
  },
  rickandmorty: {
    id: 'rickandmorty',
    nameKey: 'theme_rickandmorty_name',
    descKey: 'theme_rickandmorty_desc',
    name: 'Rick and Morty',
    description: 'Interdimensional! Portais, glitches e sons sci-fi.',
    icon: '🛸',
    shortBadge: '🛸 R&M',
    price: 1200,
    owned: false,
    cardStyle: 'theme-rickandmorty',
    particleColors: ['#00FF88', '#00CCFF', '#9D00FF', '#39FF14'],
    glowColor: 'rgba(0, 255, 136, 0.5)',
    bgAccent: 'linear-gradient(135deg, rgba(0,255,136,0.12), rgba(0,204,255,0.12))',
  },
};

export function getTheme(themeId) {
  const base = DECK_THEMES[themeId] || DECK_THEMES.default;
  return {
    ...base,
    name: t(base.nameKey),
    description: t(base.descKey),
  };
}

export function getAllThemes() {
  return Object.keys(DECK_THEMES).map((id) => getTheme(id));
}

export const DECK_THEMES = {
  default: {
    id: 'default',
    name: 'Clássico',
    description: 'O baralho clássico do UNO',
    icon: '🎴',
    price: 0,
    owned: true,
    cardStyle: '', // no extra class
    particleColors: ['#ED1C24', '#0956BF', '#379711', '#ECD407'],
    glowColor: 'rgba(255, 255, 255, 0.3)',
    bgAccent: null
  },
  onepiece: {
    id: 'onepiece',
    name: 'One Piece',
    description: 'Aventura pirata épica! Sons de batalha e ondas de energia.',
    icon: '🏴☠️',
    price: 800,
    owned: false,
    cardStyle: 'theme-onepiece',
    particleColors: ['#FF4444', '#FFD700', '#FF8C00', '#8B0000'],
    glowColor: 'rgba(255, 68, 68, 0.5)',
    bgAccent: 'linear-gradient(135deg, rgba(139,0,0,0.1), rgba(255,215,0,0.1))'
  },
  naruto: {
    id: 'naruto',
    name: 'Naruto',
    description: 'Poder ninja! Efeitos de chakra e sons dramáticos.',
    icon: '🍥',
    price: 1000,
    owned: false,
    cardStyle: 'theme-naruto',
    particleColors: ['#FF6B00', '#0066FF', '#FFD700', '#FF0000'],
    glowColor: 'rgba(255, 107, 0, 0.5)',
    bgAccent: 'linear-gradient(135deg, rgba(255,107,0,0.1), rgba(0,102,255,0.1))'
  },
  rickandmorty: {
    id: 'rickandmorty',
    name: 'Rick and Morty',
    description: 'Interdimensional! Portais, glitches e sons sci-fi.',
    icon: '🛸',
    price: 1200,
    owned: false,
    cardStyle: 'theme-rickandmorty',
    particleColors: ['#00FF88', '#00CCFF', '#9D00FF', '#39FF14'],
    glowColor: 'rgba(0, 255, 136, 0.5)',
    bgAccent: 'linear-gradient(135deg, rgba(0,255,136,0.1), rgba(0,204,255,0.1))'
  }
};

export function getTheme(themeId) {
  return DECK_THEMES[themeId] || DECK_THEMES.default;
}

export function getAllThemes() {
  return Object.values(DECK_THEMES);
}

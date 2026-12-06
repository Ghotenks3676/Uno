import CoinManager from './CoinManager.js';
import { getTheme } from './DeckThemes.js';

export const ONE_PIECE_CHARACTERS = {
  '0': { name: 'Portgas D. Ace', short: 'Ace', title: 'Hiken', img: '/themes/onepiece/ace.jpg' },
  '1': { name: 'Roronoa Zoro', short: 'Zoro', title: 'Santoryu', img: '/themes/onepiece/zoro.jpg' },
  '2': { name: 'Vinsmoke Sanji', short: 'Sanji', title: 'Diable Jambe', img: '/themes/onepiece/sanji.jpg' },
  '3': { name: 'Marshall D. Teach', short: 'Kurohige', title: 'Yami Yami', img: '/themes/onepiece/blackbeard.jpg' },
  '4': { name: 'Monkey D. Luffy', short: 'Luffy', title: 'Gear 5', img: '/themes/onepiece/luffy.jpg' },
  '5': { name: 'Nami', short: 'Nami', title: 'Clima-Tact', img: '/themes/onepiece/nami.jpg' },
  '6': { name: 'Nico Robin', short: 'Robin', title: 'Hana Hana', img: '/themes/onepiece/robin.jpg' },
  '7': { name: 'Tony Tony Chopper', short: 'Chopper', title: 'Monster Point', img: '/themes/onepiece/chopper.jpg' },
  '8': { name: 'Edward Newgate', short: 'Shirohige', title: 'Gura Gura', img: '/themes/onepiece/whitebeard.jpg' },
  '9': { name: 'Shanks', short: 'Shanks', title: 'Haoshoku', img: '/themes/onepiece/shanks.jpg' },
  reverse: { name: 'Trafalgar D. Law', short: 'Law (ROOM)', title: 'ROOM!', img: '/themes/onepiece/law.jpg' },
  skip: { name: 'Jinbe', short: 'Jinbe', title: 'Gyojin Karate', img: '/themes/onepiece/jinbe.jpg' },
  draw2: { name: 'Monkey D. Garp', short: 'Garp', title: 'Galaxy Impact', img: '/themes/onepiece/garp.jpg' },
  wild_draw4: { name: 'God Usopp', short: 'God Usopp', title: 'Firebird Star', img: '/themes/onepiece/usopp.jpg' },
  wild: { name: 'Sogeking', short: 'Sogeking', title: 'King of Snipers', img: '/themes/onepiece/sogeking.jpg' },
};

export function createCardElement(card, faceUp = true, small = false, overrideThemeId = null) {
  const el = document.createElement('div');
  el.className = `card ${small ? 'small' : ''}`;

  const themeId =
    overrideThemeId !== null
      ? overrideThemeId
      : card?.deckTheme
        ? card.deckTheme
        : CoinManager.getInstance().getEquippedDeck();
  const theme = getTheme(themeId);
  if (theme && theme.cardStyle) {
    el.classList.add(theme.cardStyle);
  }

  if (!faceUp) {
    el.classList.add('card-back');
    if (themeId === 'onepiece') {
      el.classList.add('card-back-op');
      el.innerHTML = `
        <div class="card-back-op-inner">
          <img src="/themes/onepiece/logo.png" class="card-back-op-logo" alt="One Piece" />
          <span class="card-back-op-text">ONE PIECE</span>
        </div>
      `;
      return el;
    }

    let backIcon = 'UNO';
    if (themeId === 'naruto') backIcon = '🍥 UNO';
    else if (themeId === 'rickandmorty') backIcon = '🛸 UNO';

    el.innerHTML = `<span>${backIcon}</span>`;
    return el;
  }

  el.classList.add(card.color);
  const symbol = getSymbol(card.value);

  if (themeId === 'onepiece' && ONE_PIECE_CHARACTERS[card.value]) {
    const char = ONE_PIECE_CHARACTERS[card.value];
    el.innerHTML = `
      <div class="card-corner top-left">${symbol}</div>
      <div class="card-center">
        <div class="card-oval op-character-frame">
          <div class="op-character-wrapper">
            <img src="${char.img}" class="op-character-img" alt="${char.short}" />
            <div class="op-character-overlay"></div>
          </div>
          <div class="op-character-tag">${char.short}</div>
        </div>
      </div>
      <div class="card-corner bottom-right">${symbol}</div>
    `;
    return el;
  }

  const themeEmblem =
    themeId === 'naruto'
      ? '<span class="card-theme-emblem" aria-hidden="true">🍥</span>'
      : themeId === 'rickandmorty'
        ? '<span class="card-theme-emblem" aria-hidden="true">🛸</span>'
        : '';

  el.innerHTML = `
    <div class="card-corner top-left">${symbol}</div>
    <div class="card-center">
      <div class="card-oval">
        ${themeEmblem}
        <span class="card-symbol">${symbol}</span>
      </div>
    </div>
    <div class="card-corner bottom-right">${symbol}</div>
  `;

  return el;
}

export function getSymbol(value) {
  switch (value) {
    case 'skip':
      return '⊘';
    case 'reverse':
      return '⟲';
    case 'draw2':
      return '+2';
    case 'wild':
      return '★';
    case 'wild_draw4':
      return '+4';
    default:
      return value;
  }
}

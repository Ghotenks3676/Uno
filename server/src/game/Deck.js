import { Card } from './Card.js';

/**
 * UNO Deck - Creates and manages the standard 108-card UNO deck
 */
export class Deck {
  constructor() {
    this.cards = [];
    this.discardPile = [];
  }

  initialize() {
    this.cards = [];
    this.discardPile = [];
    const colors = ['red', 'blue', 'green', 'yellow'];
    let idCounter = 0;

    for (const color of colors) {
      // One 0 per color
      this.cards.push(new Card(`card_${idCounter++}`, color, '0'));

      // Two of each 1-9, skip, reverse, draw2
      const values = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];
      for (const value of values) {
        this.cards.push(new Card(`card_${idCounter++}`, color, value));
        this.cards.push(new Card(`card_${idCounter++}`, color, value));
      }
    }

    // 4 Wild and 4 Wild Draw Four
    for (let i = 0; i < 4; i++) {
      this.cards.push(new Card(`card_${idCounter++}`, 'wild', 'wild'));
      this.cards.push(new Card(`card_${idCounter++}`, 'wild', 'wild_draw4'));
    }

    this.shuffle();
  }

  shuffle() {
    // Fisher-Yates shuffle
    for (let i = this.cards.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.cards[i], this.cards[j]] = [this.cards[j], this.cards[i]];
    }
  }

  draw(count = 1) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (this.cards.length === 0) {
        this.reshuffle();
        if (this.cards.length === 0) break;
      }
      drawn.push(this.cards.pop());
    }
    return drawn;
  }

  putBack(card) {
    this.cards.unshift(card);
  }

  remaining() {
    return this.cards.length;
  }

  reshuffle() {
    if (this.discardPile.length <= 1) return;
    const topCard = this.discardPile.pop();
    this.cards = this.discardPile.map(c => new Card(
      `card_reshuffle_${Math.random().toString(36).substr(2, 6)}`,
      c.color,
      c.value
    ));
    this.discardPile = [topCard];
    this.shuffle();
  }
}

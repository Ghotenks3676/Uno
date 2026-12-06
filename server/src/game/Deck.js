import { Card } from './Card.js';

export const VALID_COLORS = Object.freeze(['red', 'blue', 'green', 'yellow']);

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
    let idCounter = 0;

    for (const color of VALID_COLORS) {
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

  /**
   * Draw `count` cards. If the draw pile runs out and `externalDiscardPile`
   * (e.g. Colyseus ArraySchema) is supplied, recycles all cards except the top card.
   */
  draw(count = 1, externalDiscardPile = null) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (this.cards.length === 0) {
        if (externalDiscardPile) {
          this.reshuffleFromDiscard(externalDiscardPile);
        } else {
          this.reshuffle();
        }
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

  /**
   * Recycle an external discard pile (Array or ArraySchema), keeping only the top card.
   */
  reshuffleFromDiscard(discardPile) {
    if (!discardPile || discardPile.length <= 1) return false;
    const len = discardPile.length;
    const topCard = discardPile[len - 1];
    const recycled = [];

    for (let i = 0; i < len - 1; i++) {
      const c = discardPile[i];
      if (c) {
        recycled.push(new Card(c.id || `card_r_${Date.now()}_${i}`, c.color, c.value));
      }
    }

    if (recycled.length === 0) return false;

    // Keep only the top card in the discard pile
    discardPile.splice(0, len - 1);
    if (discardPile.length === 0 && topCard) {
      discardPile.push(topCard);
    }

    this.cards.push(...recycled);
    this.shuffle();
    return true;
  }

  reshuffle() {
    if (this.discardPile.length <= 1) return false;
    const topCard = this.discardPile.pop();
    const recycled = this.discardPile.map(
      (c, i) => new Card(c.id || `card_r_${Date.now()}_${i}`, c.color, c.value)
    );
    this.discardPile = [topCard];
    this.cards.push(...recycled);
    this.shuffle();
    return true;
  }
}

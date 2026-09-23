import { Deck } from './Deck.js';
import { CardSchema } from '../schema/GameState.js';

/**
 * UNO Game Engine
 * Manages all game rules, card validation, stacking, and win detection.
 * Operates on the Colyseus GameStateSchema directly.
 */
export class UnoGame {
  constructor(state, CardSchemaClass) {
    this.state = state;
    this.CardSchema = CardSchemaClass || CardSchema;
    this.deck = new Deck();
  }

  /**
   * Start a new game: shuffle, deal 7 cards to each player, flip starting card
   */
  startGame() {
    this.deck = new Deck();
    this.deck.initialize();

    // Deal 7 cards to each player
    this.state.playerOrder.forEach(playerId => {
      const player = this.state.players.get(playerId);
      if (!player) return;

      player.cards.clear();
      const drawn = this.deck.draw(7);
      drawn.forEach(c => {
        const card = this.createCardSchema(c);
        player.cards.push(card);
      });
      player.cardCount = player.cards.length;
      player.hasCalledUno = false;
    });

    // Flip starting card (must be a number card)
    this.state.discardPile.clear();
    let startCard = this.deck.draw(1)[0];
    while (startCard.color === 'wild' || ['skip', 'reverse', 'draw2'].includes(startCard.value)) {
      this.deck.putBack(startCard);
      this.deck.shuffle();
      startCard = this.deck.draw(1)[0];
    }

    const startCardSchema = this.createCardSchema(startCard);
    this.state.discardPile.push(startCardSchema);
    this.state.currentColor = startCard.color;
    this.state.drawPileCount = this.deck.remaining();
    this.state.currentPlayerIndex = 0;
    this.state.direction = 1;
    this.state.stackCount = 0;
    this.state.stackActive = false;
    this.state.winnerId = '';
    this.state.phase = 'playing';
  }

  createCardSchema(card, deckTheme = 'default') {
    const schema = new this.CardSchema();
    schema.id = card.id;
    schema.color = card.color;
    schema.value = card.value;
    schema.deckTheme = card.deckTheme || deckTheme || 'default';
    return schema;
  }

  /**
   * Get the top card from the discard pile
   */
  getTopCard() {
    if (this.state.discardPile.length === 0) return null;
    return this.state.discardPile[this.state.discardPile.length - 1];
  }

  /**
   * Check if a card can be played on the current top card
   */
  canPlay(card) {
    const topCard = this.getTopCard();
    if (!topCard) return true;

    // During stacking, only matching draw cards can be played
    if (this.state.stackActive) {
      if (topCard.value === 'draw2') {
        return card.value === 'draw2' || card.value === 'wild_draw4';
      }
      if (topCard.value === 'wild_draw4') {
        return card.value === 'wild_draw4';
      }
      return false;
    }

    // Wild cards can always be played
    if (card.color === 'wild') return true;

    // Same color
    if (card.color === this.state.currentColor) return true;

    // Same value/type
    if (card.value === topCard.value) return true;

    return false;
  }

  /**
   * Get all valid cards a player can play
   */
  getValidCards(playerId) {
    const player = this.state.players.get(playerId);
    if (!player) return [];

    const valid = [];
    for (let i = 0; i < player.cards.length; i++) {
      if (this.canPlay(player.cards[i])) {
        valid.push(player.cards[i]);
      }
    }
    return valid;
  }

  /**
   * Play multiple cards of matching value from a player's hand
   * Returns { success: boolean, cards?: array, card?: object }
   */
  playCards(playerId, cardIds, chosenColor = null) {
    if (!Array.isArray(cardIds)) {
      cardIds = [cardIds];
    }
    if (cardIds.length === 0) return { success: false };

    const player = this.state.players.get(playerId);
    if (!player) return { success: false };

    // Verify all cards are in player's hand
    const cardsToPlay = [];
    for (const id of cardIds) {
      let found = null;
      for (let i = 0; i < player.cards.length; i++) {
        if (player.cards[i].id === id) {
          found = player.cards[i];
          break;
        }
      }
      if (!found) return { success: false, error: 'Carta não encontrada' };
      cardsToPlay.push(found);
    }

    // All cards in a stack must have the same value/effect
    const baseValue = cardsToPlay[0].value;
    for (let i = 1; i < cardsToPlay.length; i++) {
      if (cardsToPlay[i].value !== baseValue) {
        return { success: false, error: 'Todas as cartas empilhadas devem ter o mesmo número/efeito' };
      }
    }

    // At least ONE of the cards in the stack must be valid against the top card
    const validIndex = cardsToPlay.findIndex(c => this.canPlay(c));
    if (validIndex === -1) {
      return { success: false, error: 'Nenhuma das cartas selecionadas pode ser jogada na mesa' };
    }

    // Move the valid card to the first position so it enters the discard pile first
    if (validIndex > 0) {
      const [validCard] = cardsToPlay.splice(validIndex, 1);
      cardsToPlay.unshift(validCard);
    }

    // Remove cards from player hand
    for (const card of cardsToPlay) {
      for (let i = 0; i < player.cards.length; i++) {
        if (player.cards[i].id === card.id) {
          player.cards.splice(i, 1);
          break;
        }
      }
    }
    player.cardCount = player.cards.length;

    // Push cards to discard pile and accumulate effects
    let skipCount = 0;
    const playerTheme = player.deckTheme || 'default';
    for (let i = 0; i < cardsToPlay.length; i++) {
      const c = cardsToPlay[i];
      const discardCard = this.createCardSchema({ id: c.id, color: c.color, value: c.value }, playerTheme);
      this.state.discardPile.push(discardCard);

      if (c.value === 'reverse') {
        this.state.direction *= -1;
        if (this.state.playerOrder.length === 2) {
          skipCount++;
        }
      } else if (c.value === 'skip') {
        skipCount++;
      } else if (c.value === 'draw2') {
        this.state.stackCount += 2;
        this.state.stackActive = true;
      } else if (c.value === 'wild_draw4') {
        this.state.stackCount += 4;
        this.state.stackActive = true;
      }
    }

    // Set current color based on the last card played (or chosenColor if wild)
    const lastCard = cardsToPlay[cardsToPlay.length - 1];
    if (lastCard.color === 'wild') {
      this.state.currentColor = chosenColor || 'red';
    } else {
      this.state.currentColor = lastCard.color;
    }

    this.state.drawPileCount = this.deck.remaining();

    // Check for win
    if (player.cardCount === 0) {
      this.state.phase = 'finished';
      this.state.winnerId = playerId;
      this.calculateScores();
      return {
        success: true,
        cards: cardsToPlay.map(c => ({ id: c.id, color: c.color, value: c.value, deckTheme: playerTheme })),
        card: { id: lastCard.id, color: lastCard.color, value: lastCard.value, deckTheme: playerTheme }
      };
    }

    // Move to next turn with skips if any
    let step = this.state.direction;
    const numPlayers = this.state.playerOrder.length;
    if (numPlayers > 0) {
      let totalStep = step * (1 + skipCount);
      let next = (this.state.currentPlayerIndex + totalStep) % numPlayers;
      while (next < 0) next += numPlayers;
      this.state.currentPlayerIndex = next;
    }

    return {
      success: true,
      cards: cardsToPlay.map(c => ({ id: c.id, color: c.color, value: c.value, deckTheme: playerTheme })),
      card: { id: lastCard.id, color: lastCard.color, value: lastCard.value, deckTheme: playerTheme }
    };
  }

  /**
   * Play a single card from a player's hand
   */
  playCard(playerId, cardId, chosenColor = null) {
    return this.playCards(playerId, [cardId], chosenColor);
  }

  /**
   * Draw cards for a player. If stack is active, draws stack amount.
   * Returns { count: number, cards: array, wasPenalty: boolean, canPlayDrawn: boolean }
   */
  drawCards(playerId, advanceTurn = true) {
    const player = this.state.players.get(playerId);
    if (!player) return { count: 0, cards: [], wasPenalty: false, canPlayDrawn: false };

    let countToDraw = 1;
    let wasPenalty = false;
    if (this.state.stackActive) {
      countToDraw = this.state.stackCount;
      this.state.stackCount = 0;
      this.state.stackActive = false;
      wasPenalty = true;
    }

    const drawn = this.deck.draw(countToDraw);
    const drawnSchemas = [];
    drawn.forEach(c => {
      const card = this.createCardSchema(c);
      player.cards.push(card);
      drawnSchemas.push(card);
    });
    player.cardCount = player.cards.length;
    this.state.drawPileCount = this.deck.remaining();

    const canPlayDrawn = drawnSchemas.length === 1 && !wasPenalty ? this.canPlay(drawnSchemas[0]) : false;

    // After drawing, move to next turn if it was a penalty or if explicitly requested
    if (wasPenalty || advanceTurn) {
      this.nextTurn();
    }

    return {
      count: drawn.length,
      cards: drawnSchemas,
      wasPenalty,
      canPlayDrawn
    };
  }

  /**
   * Force a player to draw cards (penalty) without advancing turn
   */
  forceDrawCards(playerId, count) {
    const player = this.state.players.get(playerId);
    if (!player) return;

    const drawn = this.deck.draw(count);
    drawn.forEach(c => {
      const card = this.createCardSchema(c);
      player.cards.push(card);
    });
    player.cardCount = player.cards.length;
    this.state.drawPileCount = this.deck.remaining();
  }

  /**
   * Advance to the next player's turn
   */
  nextTurn(skip = false) {
    const numPlayers = this.state.playerOrder.length;
    if (numPlayers === 0) return;

    let step = this.state.direction;
    if (skip) step *= 2;

    let next = (this.state.currentPlayerIndex + step) % numPlayers;
    if (next < 0) next += numPlayers;

    this.state.currentPlayerIndex = next;
  }

  /**
   * Calculate final scores when someone wins
   */
  calculateScores() {
    let totalScore = 0;

    this.state.players.forEach(player => {
      if (player.id !== this.state.winnerId) {
        for (let i = 0; i < player.cards.length; i++) {
          const card = player.cards[i];
          if (['skip', 'reverse', 'draw2'].includes(card.value)) {
            totalScore += 20;
          } else if (['wild', 'wild_draw4'].includes(card.value)) {
            totalScore += 50;
          } else {
            totalScore += parseInt(card.value, 10) || 0;
          }
        }
      }
    });

    const winner = this.state.players.get(this.state.winnerId);
    if (winner) winner.score += totalScore;
  }
}

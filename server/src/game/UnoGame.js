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
    this.lastColorBeforeWild = null;
  }

  /**
   * Start a new game: shuffle, deal 7 cards to each player, flip starting card
   */
  startGame() {
    this.deck = new Deck();
    this.deck.initialize();

    // Deal 7 cards to each player
    this.state.playerOrder.forEach((playerId, index) => {
      const player = this.state.players.get(playerId);
      if (!player) return;

      if (this.state.houseRules?.teamMode) {
        player.teamId = (index % 2 === 0) ? 'A' : 'B';
      } else {
        player.teamId = '';
      }
      player.isAfk = false;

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
    this.lastColorBeforeWild = null;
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
      this.lastColorBeforeWild = this.state.currentColor;
      this.state.currentColor = chosenColor || 'red';
    } else {
      this.state.currentColor = lastCard.color;
    }

    this.state.drawPileCount = this.deck.remaining();

    // Check for win
    if (player.cardCount === 0) {
      this.state.phase = 'finished';
      this.state.winnerId = playerId;
      if (this.state.houseRules?.teamMode && player.teamId) {
        this.state.winningTeam = player.teamId;
      }
      this.calculateScores();
      return {
        success: true,
        cards: cardsToPlay.map(c => ({ id: c.id, color: c.color, value: c.value, deckTheme: playerTheme })),
        card: { id: lastCard.id, color: lastCard.color, value: lastCard.value, deckTheme: playerTheme }
      };
    }

    // Check 7-0 rule
    let requiresSevenSwap = false;
    let didRotateZero = false;
    if (this.state.houseRules?.sevenZero) {
      if (lastCard.value === '7') {
        requiresSevenSwap = true;
      } else if (lastCard.value === '0') {
        this.rotateHands(this.state.direction);
        didRotateZero = true;
      }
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
      requiresSevenSwap,
      didRotateZero,
      cards: cardsToPlay.map(c => ({ id: c.id, color: c.color, value: c.value, deckTheme: playerTheme })),
      card: { id: lastCard.id, color: lastCard.color, value: lastCard.value, deckTheme: playerTheme }
    };
  }

  /**
   * Swap hands between two players (Rule 7)
   */
  swapHands(player1Id, player2Id) {
    const p1 = this.state.players.get(player1Id);
    const p2 = this.state.players.get(player2Id);
    if (!p1 || !p2) return false;

    const p1Cards = p1.cards.toArray();
    const p2Cards = p2.cards.toArray();

    p1.cards.clear();
    p2Cards.forEach(c => p1.cards.push(this.createCardSchema(c)));
    p1.cardCount = p1.cards.length;

    p2.cards.clear();
    p1Cards.forEach(c => p2.cards.push(this.createCardSchema(c)));
    p2.cardCount = p2.cards.length;

    // Check if swap resulted in win
    if (p1.cardCount === 0 || p2.cardCount === 0) {
      this.state.phase = 'finished';
      this.state.winnerId = p1.cardCount === 0 ? player1Id : player2Id;
      const winner = this.state.players.get(this.state.winnerId);
      if (this.state.houseRules?.teamMode && winner?.teamId) {
        this.state.winningTeam = winner.teamId;
      }
      this.calculateScores();
    }

    return true;
  }

  /**
   * Rotate all player hands in the current direction (Rule 0)
   */
  rotateHands(direction = 1) {
    const order = this.state.playerOrder.toArray ? this.state.playerOrder.toArray() : [...this.state.playerOrder];
    if (order.length <= 1) return;

    const handSnapshots = order.map(id => {
      const p = this.state.players.get(id);
      return p ? p.cards.toArray() : [];
    });

    const n = order.length;
    for (let i = 0; i < n; i++) {
      const fromIdx = direction === 1 ? (i - 1 + n) % n : (i + 1) % n;
      const targetPlayer = this.state.players.get(order[i]);
      if (targetPlayer) {
        targetPlayer.cards.clear();
        handSnapshots[fromIdx].forEach(c => targetPlayer.cards.push(this.createCardSchema(c)));
        targetPlayer.cardCount = targetPlayer.cards.length;
      }
    }
  }

  /**
   * Jump-In (Corte): Play an identical card out of turn
   */
  jumpIn(playerId, cardId) {
    if (!this.state.houseRules?.jumpIn) return { success: false, error: 'Regra de corte desativada' };
    if (this.state.phase !== 'playing') return { success: false, error: 'Partida não está ativa' };

    const topCard = this.getTopCard();
    if (!topCard) return { success: false, error: 'Mesa vazia' };

    const player = this.state.players.get(playerId);
    if (!player) return { success: false, error: 'Jogador inválido' };

    let cardIdx = -1;
    for (let i = 0; i < player.cards.length; i++) {
      if (player.cards[i].id === cardId) {
        cardIdx = i;
        break;
      }
    }
    if (cardIdx === -1) return { success: false, error: 'Carta não encontrada na mão' };
    const card = player.cards[cardIdx];

    // Must be EXACT same color AND value as top card
    if (card.color !== topCard.color || card.value !== topCard.value) {
      return { success: false, error: 'Para cortar, a carta deve ter a mesma cor e o mesmo valor!' };
    }

    // Remove from player hand
    player.cards.splice(cardIdx, 1);
    player.cardCount = player.cards.length;

    // Add to discard pile
    const playerTheme = player.deckTheme || 'default';
    const discardCard = this.createCardSchema({ id: card.id, color: card.color, value: card.value }, playerTheme);
    this.state.discardPile.push(discardCard);

    // Apply special card effects
    if (card.value === 'reverse') {
      this.state.direction *= -1;
    } else if (card.value === 'draw2') {
      this.state.stackCount += 2;
      this.state.stackActive = true;
    }

    // Turn jumps immediately to the NEXT player after the cutter!
    const cutterIdx = this.state.playerOrder.indexOf(playerId);
    if (cutterIdx !== -1) {
      let step = this.state.direction;
      let next = (cutterIdx + step) % this.state.playerOrder.length;
      while (next < 0) next += this.state.playerOrder.length;
      this.state.currentPlayerIndex = next;
    }

    // Check for win
    if (player.cardCount === 0) {
      this.state.phase = 'finished';
      this.state.winnerId = playerId;
      if (this.state.houseRules?.teamMode && player.teamId) {
        this.state.winningTeam = player.teamId;
      }
      this.calculateScores();
    }

    return {
      success: true,
      card: { id: card.id, color: card.color, value: card.value, deckTheme: playerTheme }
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

  /**
   * Check if the last +4 play was a bluff (player had a card matching the previous color)
   */
  checkDraw4Bluff(lastPlayerId) {
    const player = this.state.players.get(lastPlayerId);
    if (!player) return false;

    const prevColor = this.lastColorBeforeWild;
    if (!prevColor) return false;

    let hasMatchingColor = false;
    for (let i = 0; i < player.cards.length; i++) {
      if (player.cards[i].color === prevColor) {
        hasMatchingColor = true;
        break;
      }
    }

    return hasMatchingColor;
  }
}

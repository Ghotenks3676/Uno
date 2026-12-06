import { Deck, VALID_COLORS } from './Deck.js';
import { CardSchema } from '../schema/GameState.js';

/**
 * UNO Game Engine
 * Authoritative rules engine operating on Colyseus GameStateSchema.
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

    this.state.playerOrder.forEach((playerId, index) => {
      const player = this.state.players.get(playerId);
      if (!player) return;

      if (this.state.houseRules?.teamMode) {
        player.teamId = index % 2 === 0 ? 'A' : 'B';
      } else {
        player.teamId = '';
      }
      player.isAfk = false;
      player.score = 0;
      player.cardsPlayed = 0;
      player.unoCalls = 0;
      player.biggestStack = 0;

      player.cards.clear();
      const drawn = this.deck.draw(7);
      drawn.forEach((c) => {
        player.cards.push(this.createCardSchema(c, player.deckTheme || 'default'));
      });
      player.cardCount = player.cards.length;
      player.hasCalledUno = false;
    });

    // Flip starting card (must be a standard number card 0-9)
    this.state.discardPile.clear();
    let startCard = this.deck.draw(1)[0];
    let guard = 0;
    while (
      startCard &&
      (startCard.color === 'wild' || ['skip', 'reverse', 'draw2'].includes(startCard.value)) &&
      guard < 108
    ) {
      this.deck.putBack(startCard);
      this.deck.shuffle();
      startCard = this.deck.draw(1)[0];
      guard++;
    }

    if (startCard) {
      const startCardSchema = this.createCardSchema(startCard);
      this.state.discardPile.push(startCardSchema);
      this.state.currentColor = VALID_COLORS.includes(startCard.color) ? startCard.color : 'red';
    } else {
      this.state.currentColor = 'red';
    }

    this.state.drawPileCount = this.deck.remaining();
    this.state.currentPlayerIndex = 0;
    this.state.direction = 1;
    this.state.stackCount = 0;
    this.state.stackActive = false;
    this.state.winnerId = '';
    this.state.winningTeam = '';
    this.state.pendingActionType = '';
    this.state.pendingActionPlayerId = '';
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

  getTopCard() {
    if (this.state.discardPile.length === 0) return null;
    return this.state.discardPile[this.state.discardPile.length - 1];
  }

  canPlay(card) {
    if (!card) return false;
    const topCard = this.getTopCard();
    if (!topCard) return true;

    // During draw stacking, only matching draw cards can be stacked
    if (this.state.stackActive) {
      if (topCard.value === 'draw2') {
        return card.value === 'draw2' || card.value === 'wild_draw4';
      }
      if (topCard.value === 'wild_draw4') {
        return card.value === 'wild_draw4';
      }
      return false;
    }

    if (card.color === 'wild') return true;
    if (card.color === this.state.currentColor) return true;
    if (card.value === topCard.value) return true;

    return false;
  }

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
   * Play one or more cards of matching value from a player's hand.
   */
  playCards(playerId, cardIds, chosenColor = null) {
    if (this.state.phase !== 'playing') {
      return { success: false, error: 'Partida não está ativa' };
    }
    if (this.state.pendingActionType === 'seven_swap') {
      return { success: false, error: 'Aguardando escolha de troca de mão (Regra 7)' };
    }

    if (!Array.isArray(cardIds)) {
      cardIds = cardIds ? [cardIds] : [];
    }
    if (cardIds.length === 0) {
      return { success: false, error: 'Nenhuma carta selecionada' };
    }

    // Reject duplicate card IDs (prevents card cloning / effect amplification)
    if (new Set(cardIds).size !== cardIds.length) {
      return { success: false, error: 'Cartas duplicadas na jogada' };
    }

    const player = this.state.players.get(playerId);
    if (!player) return { success: false, error: 'Jogador inválido' };

    const cardsToPlay = [];
    for (const id of cardIds) {
      let found = null;
      for (let i = 0; i < player.cards.length; i++) {
        if (player.cards[i].id === id) {
          found = player.cards[i];
          break;
        }
      }
      if (!found) return { success: false, error: 'Carta não encontrada na mão' };
      cardsToPlay.push(found);
    }

    // All cards in a stack must have the same value
    const baseValue = cardsToPlay[0].value;
    for (let i = 1; i < cardsToPlay.length; i++) {
      if (cardsToPlay[i].value !== baseValue) {
        return { success: false, error: 'Todas as cartas empilhadas devem ter o mesmo símbolo' };
      }
    }

    // At least one card in the stack must be playable on the current top card
    const validIndex = cardsToPlay.findIndex((c) => this.canPlay(c));
    if (validIndex === -1) {
      return { success: false, error: 'Nenhuma das cartas selecionadas pode ser jogada na mesa' };
    }

    const lastCardCandidate = cardsToPlay[cardsToPlay.length - 1];
    if (lastCardCandidate.color === 'wild' && chosenColor !== null && chosenColor !== undefined) {
      if (!VALID_COLORS.includes(chosenColor)) {
        return { success: false, error: 'Cor escolhida inválida' };
      }
    }

    // Ensure the valid bridge card enters the discard pile first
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

    // Update discard pile and accumulate effects
    let skipCount = 0;
    const numPlayers = this.state.playerOrder.length;
    const playerTheme = player.deckTheme || 'default';

    for (let i = 0; i < cardsToPlay.length; i++) {
      const c = cardsToPlay[i];
      const discardCard = this.createCardSchema(
        { id: c.id, color: c.color, value: c.value },
        playerTheme
      );
      this.state.discardPile.push(discardCard);

      if (c.value === 'reverse') {
        this.state.direction *= -1;
        if (numPlayers === 2) {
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

    // Cap visible/stored discard pile history while preserving cards for recycling?
    // Deck.reshuffleFromDiscard handles full recycling when drawPile reaches 0.
    const lastCard = cardsToPlay[cardsToPlay.length - 1];
    if (lastCard.color === 'wild') {
      this.lastColorBeforeWild = this.state.currentColor;
      this.state.currentColor = VALID_COLORS.includes(chosenColor) ? chosenColor : 'red';
    } else {
      this.lastColorBeforeWild = null;
      this.state.currentColor = lastCard.color;
    }

    this.state.drawPileCount = this.deck.remaining();

    // Check for win immediately
    if (player.cardCount === 0) {
      this._markWin(playerId);
      return {
        success: true,
        cards: cardsToPlay.map((c) => ({ id: c.id, color: c.color, value: c.value, deckTheme: playerTheme })),
        card: { id: lastCard.id, color: lastCard.color, value: lastCard.value, deckTheme: playerTheme },
      };
    }

    // Check 7-0 rule
    let requiresSevenSwap = false;
    let didRotateZero = false;
    if (this.state.houseRules?.sevenZero) {
      if (lastCard.value === '7' && numPlayers >= 2) {
        requiresSevenSwap = true;
        this.state.pendingActionType = 'seven_swap';
        this.state.pendingActionPlayerId = playerId;
      } else if (lastCard.value === '0') {
        this.rotateHands(this.state.direction);
        didRotateZero = true;
      }
    }

    // Advance turn unless waiting for Rule 7 swap target selection
    if (!requiresSevenSwap && numPlayers > 0) {
      const step = this.state.direction;
      const totalStep = step * (1 + skipCount);
      let next = (this.state.currentPlayerIndex + totalStep) % numPlayers;
      while (next < 0) next += numPlayers;
      this.state.currentPlayerIndex = next;
    }

    return {
      success: true,
      requiresSevenSwap,
      didRotateZero,
      skipCount,
      cards: cardsToPlay.map((c) => ({ id: c.id, color: c.color, value: c.value, deckTheme: playerTheme })),
      card: { id: lastCard.id, color: lastCard.color, value: lastCard.value, deckTheme: playerTheme },
    };
  }

  /**
   * Complete Rule 7 swap and advance to the next player's turn.
   */
  completeSevenSwap(player1Id, player2Id) {
    if (this.state.pendingActionType !== 'seven_swap' || this.state.pendingActionPlayerId !== player1Id) {
      return { success: false, error: 'Nenhuma troca de mão pendente para este jogador' };
    }
    if (!player2Id || player1Id === player2Id) {
      return { success: false, error: 'Alvo de troca inválido' };
    }

    const ok = this.swapHands(player1Id, player2Id);
    if (!ok) {
      return { success: false, error: 'Jogador alvo não encontrado' };
    }

    this.state.pendingActionType = '';
    this.state.pendingActionPlayerId = '';

    if (this.state.phase === 'playing') {
      this.nextTurn();
    }

    return { success: true };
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
    p2Cards.forEach((c) => p1.cards.push(this.createCardSchema(c, p1.deckTheme || 'default')));
    p1.cardCount = p1.cards.length;
    p1.hasCalledUno = false;

    p2.cards.clear();
    p1Cards.forEach((c) => p2.cards.push(this.createCardSchema(c, p2.deckTheme || 'default')));
    p2.cardCount = p2.cards.length;
    p2.hasCalledUno = false;

    if (p1.cardCount === 0 || p2.cardCount === 0) {
      this._markWin(p1.cardCount === 0 ? player1Id : player2Id);
    }

    return true;
  }

  /**
   * Rotate all player hands in the current direction (Rule 0)
   */
  rotateHands(direction = 1) {
    const order = this.state.playerOrder.toArray ? this.state.playerOrder.toArray() : [...this.state.playerOrder];
    if (order.length <= 1) return;

    const handSnapshots = order.map((id) => {
      const p = this.state.players.get(id);
      return p ? p.cards.toArray() : [];
    });

    const n = order.length;
    for (let i = 0; i < n; i++) {
      const fromIdx = direction === 1 ? (i - 1 + n) % n : (i + 1) % n;
      const targetPlayer = this.state.players.get(order[i]);
      if (targetPlayer) {
        targetPlayer.cards.clear();
        handSnapshots[fromIdx].forEach((c) =>
          targetPlayer.cards.push(this.createCardSchema(c, targetPlayer.deckTheme || 'default'))
        );
        targetPlayer.cardCount = targetPlayer.cards.length;
        targetPlayer.hasCalledUno = false;
      }
    }
  }

  /**
   * Jump-In (Corte): Play an identical colored card out of turn.
   */
  jumpIn(playerId, cardId) {
    if (!this.state.houseRules?.jumpIn) return { success: false, error: 'Regra de corte desativada' };
    if (this.state.phase !== 'playing') return { success: false, error: 'Partida não está ativa' };
    if (this.state.pendingActionType === 'seven_swap') {
      return { success: false, error: 'Aguardando conclusão da troca de mão' };
    }

    const topCard = this.getTopCard();
    if (!topCard || topCard.color === 'wild') {
      return { success: false, error: 'Não é possível cortar esta carta' };
    }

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

    if (card.color === 'wild' || card.color !== topCard.color || card.value !== topCard.value) {
      return { success: false, error: 'Para cortar, a carta deve ter a mesma cor e o mesmo valor!' };
    }

    // Remove from player hand
    player.cards.splice(cardIdx, 1);
    player.cardCount = player.cards.length;

    // Add to discard pile
    const playerTheme = player.deckTheme || 'default';
    const discardCard = this.createCardSchema({ id: card.id, color: card.color, value: card.value }, playerTheme);
    this.state.discardPile.push(discardCard);
    this.state.currentColor = card.color;
    this.lastColorBeforeWild = null;

    // Apply special card effects
    let skipCount = 0;
    const numPlayers = this.state.playerOrder.length;
    if (card.value === 'reverse') {
      this.state.direction *= -1;
      if (numPlayers === 2) {
        skipCount++;
      }
    } else if (card.value === 'skip') {
      skipCount++;
    } else if (card.value === 'draw2') {
      this.state.stackCount += 2;
      this.state.stackActive = true;
    }

    const cutterIdx = this.state.playerOrder.indexOf(playerId);
    if (cutterIdx !== -1) {
      this.state.currentPlayerIndex = cutterIdx;
    }

    if (player.cardCount === 0) {
      this._markWin(playerId);
      return {
        success: true,
        card: { id: card.id, color: card.color, value: card.value, deckTheme: playerTheme },
      };
    }

    let requiresSevenSwap = false;
    let didRotateZero = false;
    if (this.state.houseRules?.sevenZero) {
      if (card.value === '7' && numPlayers >= 2) {
        requiresSevenSwap = true;
        this.state.pendingActionType = 'seven_swap';
        this.state.pendingActionPlayerId = playerId;
      } else if (card.value === '0') {
        this.rotateHands(this.state.direction);
        didRotateZero = true;
      }
    }

    if (!requiresSevenSwap && cutterIdx !== -1 && numPlayers > 0) {
      const totalStep = this.state.direction * (1 + skipCount);
      let next = (cutterIdx + totalStep) % numPlayers;
      while (next < 0) next += numPlayers;
      this.state.currentPlayerIndex = next;
    }

    return {
      success: true,
      requiresSevenSwap,
      didRotateZero,
      card: { id: card.id, color: card.color, value: card.value, deckTheme: playerTheme },
    };
  }

  playCard(playerId, cardId, chosenColor = null) {
    return this.playCards(playerId, [cardId], chosenColor);
  }

  /**
   * Draw cards for a player. If stack is active, draws accumulated penalty.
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

    const drawn = this.deck.draw(countToDraw, this.state.discardPile);
    const drawnSchemas = [];
    drawn.forEach((c) => {
      const card = this.createCardSchema(c, player.deckTheme || 'default');
      player.cards.push(card);
      drawnSchemas.push(card);
    });
    player.cardCount = player.cards.length;
    if (player.cardCount > 1) {
      player.hasCalledUno = false;
    }
    this.state.drawPileCount = this.deck.remaining();

    const canPlayDrawn = drawnSchemas.length === 1 && !wasPenalty ? this.canPlay(drawnSchemas[0]) : false;

    if (wasPenalty || advanceTurn || drawnSchemas.length === 0) {
      this.nextTurn();
    }

    return {
      count: drawn.length,
      cards: drawnSchemas,
      wasPenalty,
      canPlayDrawn,
    };
  }

  forceDrawCards(playerId, count) {
    const player = this.state.players.get(playerId);
    if (!player || count <= 0) return 0;

    const drawn = this.deck.draw(count, this.state.discardPile);
    drawn.forEach((c) => {
      const card = this.createCardSchema(c, player.deckTheme || 'default');
      player.cards.push(card);
    });
    player.cardCount = player.cards.length;
    if (player.cardCount > 1) {
      player.hasCalledUno = false;
    }
    this.state.drawPileCount = this.deck.remaining();
    return drawn.length;
  }

  nextTurn(skip = false) {
    const numPlayers = this.state.playerOrder.length;
    if (numPlayers === 0) return;

    let step = this.state.direction;
    if (skip) step *= 2;

    let next = (this.state.currentPlayerIndex + step) % numPlayers;
    while (next < 0) next += numPlayers;

    this.state.currentPlayerIndex = next;
  }

  _markWin(winnerId) {
    this.state.phase = 'finished';
    this.state.winnerId = winnerId;
    this.state.pendingActionType = '';
    this.state.pendingActionPlayerId = '';
    const winner = this.state.players.get(winnerId);
    if (this.state.houseRules?.teamMode && winner?.teamId) {
      this.state.winningTeam = winner.teamId;
    }
    this.calculateScores();
  }

  calculateScores() {
    let totalScore = 0;
    const isTeam = Boolean(this.state.houseRules?.teamMode && this.state.winningTeam);

    this.state.players.forEach((player) => {
      const isWinningSide = isTeam
        ? player.teamId === this.state.winningTeam
        : player.id === this.state.winnerId;

      if (!isWinningSide) {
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

    if (isTeam) {
      this.state.players.forEach((player) => {
        if (player.teamId === this.state.winningTeam) {
          player.score += totalScore;
        }
      });
    } else {
      const winner = this.state.players.get(this.state.winnerId);
      if (winner) winner.score += totalScore;
    }
  }

  checkDraw4Bluff(lastPlayerId) {
    const player = this.state.players.get(lastPlayerId);
    if (!player) return false;

    const prevColor = this.lastColorBeforeWild;
    if (!prevColor) return false;

    for (let i = 0; i < player.cards.length; i++) {
      if (player.cards[i].color === prevColor) {
        return true;
      }
    }
    return false;
  }
}

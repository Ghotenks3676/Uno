/**
 * Bot AI for UNO - Synchronous decision making with 3 difficulty levels
 */
export class BotAI {
  static BOT_NAMES = ['Robô Carlos', 'Maria Bot', 'Botelho', 'Dona Robótica', 'Zé Automático', 'Botinha', 'Computilde', 'Auto Pereira'];
  static usedNames = new Set();

  static getBotName() {
    const available = this.BOT_NAMES.filter(n => !this.usedNames.has(n));
    const name = available.length > 0
      ? available[Math.floor(Math.random() * available.length)]
      : `Bot ${Math.floor(Math.random() * 100)}`;
    this.usedNames.add(name);
    return name;
  }

  /**
   * Get a humanized delay in milliseconds (1000-3000ms)
   */
  static getDelay() {
    return Math.floor(Math.random() * 2000) + 1000;
  }

  /**
   * Execute a bot's turn. Returns { action: 'play'|'draw', card?, calledUno? }
   */
  static playTurn(game, state, botId, difficulty = 'medium') {
    const validCards = game.getValidCards(botId);

    if (validCards.length === 0) {
      const drawResult = game.drawCards(botId, false);
      if (drawResult.wasPenalty || drawResult.count > 1) {
        return { action: 'draw', calledUno: false, count: drawResult.count };
      }
      // If 1 card drawn and it can be played, bot plays it!
      const drawnCard = drawResult.cards[0];
      if (drawnCard && game.canPlay(drawnCard)) {
        let chosenColor = null;
        if (drawnCard.color === 'wild') {
          chosenColor = this.chooseColor(state.players.get(botId));
        }
        const playResult = game.playCards(botId, [drawnCard.id], chosenColor);
        if (playResult.success) {
          return {
            action: 'play',
            cards: playResult.cards || [{ id: drawnCard.id, color: drawnCard.color, value: drawnCard.value }],
            card: playResult.card || { id: drawnCard.id, color: drawnCard.color, value: drawnCard.value },
            stackedCount: 1,
            playedDrawnCard: true
          };
        }
      }
      // Drawn card is not playable, pass turn
      game.nextTurn();
      return { action: 'draw', calledUno: false, count: 1 };
    }

    let cardToPlay = null;
    let chosenColor = null;

    switch (difficulty) {
      case 'easy':
        cardToPlay = this.pickEasy(validCards);
        break;
      case 'hard':
        cardToPlay = this.pickHard(validCards, state, botId);
        break;
      default: // medium
        cardToPlay = this.pickMedium(validCards, state);
        break;
    }

    if (cardToPlay.color === 'wild') {
      chosenColor = this.chooseColor(state.players.get(botId));
    }

    // Check if bot can stack multiple matching cards of the same value
    const cardsToPlay = [cardToPlay.id];
    const playerHand = state.players.get(botId)?.cards || [];
    for (let i = 0; i < playerHand.length; i++) {
      const otherCard = playerHand[i];
      if (otherCard.id !== cardToPlay.id && otherCard.value === cardToPlay.value && otherCard.color !== 'wild') {
        const stackChance = difficulty === 'hard' ? 0.9 : (difficulty === 'medium' ? 0.65 : 0.35);
        if (Math.random() < stackChance) {
          cardsToPlay.push(otherCard.id);
        }
      }
    }

    const result = game.playCards(botId, cardsToPlay, chosenColor);

    return {
      action: 'play',
      cards: result.cards || [{ id: cardToPlay.id, color: cardToPlay.color, value: cardToPlay.value }],
      card: result.card || { id: cardToPlay.id, color: cardToPlay.color, value: cardToPlay.value },
      stackedCount: cardsToPlay.length,
      chosenColor
    };
  }

  // Easy: random valid card
  static pickEasy(validCards) {
    return validCards[Math.floor(Math.random() * validCards.length)];
  }

  // Medium: prioritize action cards, then same color, save wilds for last
  static pickMedium(validCards, state) {
    const actionCards = validCards.filter(c => ['skip', 'reverse', 'draw2'].includes(c.value));
    const colorCards = validCards.filter(c => c.color === state.currentColor && c.color !== 'wild');
    const numberCards = validCards.filter(c => c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value));
    const wilds = validCards.filter(c => c.color === 'wild');

    if (actionCards.length > 0) return actionCards[0];
    if (colorCards.length > 0) return colorCards[0];
    if (numberCards.length > 0) return numberCards[0];
    if (wilds.length > 0) return wilds[0];
    return validCards[0];
  }

  // Hard: play high value first, save wilds, strategic color management
  static pickHard(validCards, state, botId) {
    const nonWild = validCards.filter(c => c.color !== 'wild');
    const wilds = validCards.filter(c => c.color === 'wild');

    if (nonWild.length > 0) {
      // Sort by value (highest first) to dump points
      nonWild.sort((a, b) => {
        const getVal = (v) => {
          if (v === 'wild_draw4') return 50;
          if (v === 'wild') return 50;
          if (v === 'draw2') return 20;
          if (v === 'skip' || v === 'reverse') return 20;
          return parseInt(v, 10) || 0;
        };
        return getVal(b.value) - getVal(a.value);
      });
      return nonWild[0];
    }

    // Only wilds left - prefer regular wild over +4
    const regularWilds = wilds.filter(c => c.value === 'wild');
    if (regularWilds.length > 0) return regularWilds[0];
    return wilds[0];
  }

  /**
   * Choose the best color based on remaining hand
   */
  static chooseColor(player) {
    if (!player) return 'red';

    const counts = { red: 0, blue: 0, green: 0, yellow: 0 };
    for (let i = 0; i < player.cards.length; i++) {
      const c = player.cards[i];
      if (counts[c.color] !== undefined) {
        counts[c.color]++;
      }
    }

    let bestColor = 'red';
    let bestCount = -1;
    for (const [color, count] of Object.entries(counts)) {
      if (count > bestCount) {
        bestCount = count;
        bestColor = color;
      }
    }
    return bestColor;
  }
}

import { VALID_COLORS } from './Deck.js';

/**
 * Bot AI for UNO with 3 distinct difficulty levels (easy, medium, hard).
 * Strictly uses ONLY public table information + the bot's own hand.
 */
export class BotAI {
  static BOT_NAMES = [
    'Robô Carlos',
    'Maria Bot',
    'Botelho',
    'Dona Robótica',
    'Zé Automático',
    'Botinha',
    'Computilde',
    'Auto Pereira',
  ];

  static getBotName(existingNames = new Set()) {
    const available = this.BOT_NAMES.filter((n) => !existingNames.has(n));
    if (available.length > 0) {
      return available[Math.floor(Math.random() * available.length)];
    }
    let counter = 1;
    while (existingNames.has(`Bot ${counter}`)) counter++;
    return `Bot ${counter}`;
  }

  static getDelay(isBlitz = false) {
    if (isBlitz) return Math.floor(Math.random() * 800) + 600;
    return Math.floor(Math.random() * 1400) + 900;
  }

  static getCardPointValue(card) {
    if (!card) return 0;
    if (card.value === 'wild_draw4' || card.value === 'wild') return 50;
    if (card.value === 'draw2' || card.value === 'skip' || card.value === 'reverse') return 20;
    return parseInt(card.value, 10) || 0;
  }

  static getNeighborInfo(state, botId) {
    const order = state.playerOrder ? [...state.playerOrder] : [];
    const n = order.length;
    if (n === 0) return { nextPlayer: null, prevPlayer: null, minOpponentCards: 99 };

    const myIdx = order.indexOf(botId);
    const bot = state.players.get(botId);
    const dir = state.direction || 1;
    const isTeam = Boolean(state.houseRules?.teamMode && bot?.teamId);

    const nextIdx = ((myIdx + dir) % n + n) % n;
    const prevIdx = ((myIdx - dir) % n + n) % n;
    const nextPlayer = state.players.get(order[nextIdx]) || null;
    const prevPlayer = state.players.get(order[prevIdx]) || null;

    let minOpponentCards = 99;
    let lowestOpponent = null;
    order.forEach((id) => {
      if (id === botId) return;
      const p = state.players.get(id);
      if (!p) return;
      if (isTeam && p.teamId === bot.teamId) return;
      if (p.cardCount < minOpponentCards) {
        minOpponentCards = p.cardCount;
        lowestOpponent = p;
      }
    });

    return {
      nextPlayer,
      prevPlayer,
      minOpponentCards,
      lowestOpponent,
      isTeam,
      botTeamId: bot?.teamId || '',
      numPlayers: n,
    };
  }

  /**
   * Execute a bot's turn. Returns { action: 'play'|'draw', cards?, card?, chosenColor?, ... }
   */
  static playTurn(game, state, botId, difficulty = 'medium') {
    const validCards = game.getValidCards(botId);
    const botPlayer = state.players.get(botId);

    if (validCards.length === 0) {
      const drawResult = game.drawCards(botId, false);
      if (drawResult.wasPenalty || drawResult.count > 1 || drawResult.cards.length === 0) {
        return { action: 'draw', calledUno: false, count: drawResult.count };
      }

      const drawnCard = drawResult.cards[0];
      if (drawnCard && game.canPlay(drawnCard)) {
        // Easy bots sometimes miss playing an immediately drawn card
        const shouldPlayDrawn = difficulty === 'easy' ? Math.random() < 0.65 : true;
        if (shouldPlayDrawn) {
          let chosenColor = null;
          if (drawnCard.color === 'wild') {
            chosenColor = this.chooseColor(botPlayer, difficulty);
          }
          const playResult = game.playCards(botId, [drawnCard.id], chosenColor);
          if (playResult.success) {
            return {
              action: 'play',
              cards: playResult.cards,
              card: playResult.card,
              chosenColor,
              stackedCount: 1,
              playedDrawnCard: true,
              requiresSevenSwap: playResult.requiresSevenSwap,
              didRotateZero: playResult.didRotateZero,
            };
          }
        }
      }

      game.nextTurn();
      return { action: 'draw', calledUno: false, count: 1 };
    }

    let cardToPlay = null;
    switch (difficulty) {
      case 'easy':
        cardToPlay = this.pickEasy(validCards);
        break;
      case 'hard':
        cardToPlay = this.pickHard(validCards, state, botId);
        break;
      default:
        cardToPlay = this.pickMedium(validCards, state, botId);
        break;
    }

    // Build stack of matching value cards (never duplicating IDs)
    const cardsToPlay = [cardToPlay.id];
    const hand = botPlayer?.cards || [];
    const matchingExtras = [];
    for (let i = 0; i < hand.length; i++) {
      const other = hand[i];
      if (other.id !== cardToPlay.id && other.value === cardToPlay.value && other.color !== 'wild') {
        matchingExtras.push(other);
      }
    }

    if (matchingExtras.length > 0) {
      const stackChance = difficulty === 'hard' ? 0.95 : difficulty === 'medium' ? 0.65 : 0.25;
      if (difficulty === 'hard') {
        // Sort so the LAST card played lands on bot's dominant color
        const colorCounts = this.getColorCounts(botPlayer);
        matchingExtras.sort((a, b) => (colorCounts[a.color] || 0) - (colorCounts[b.color] || 0));
      }
      for (const extra of matchingExtras) {
        if (Math.random() < stackChance) {
          cardsToPlay.push(extra.id);
        }
      }
    }

    let chosenColor = null;
    if (cardToPlay.color === 'wild') {
      chosenColor = this.chooseColor(botPlayer, difficulty, cardsToPlay);
    }

    const result = game.playCards(botId, cardsToPlay, chosenColor);
    if (!result.success) {
      // Fallback to single valid card
      const singleColor = validCards[0].color === 'wild' ? this.chooseColor(botPlayer, difficulty) : null;
      const fallback = game.playCards(botId, [validCards[0].id], singleColor);
      return {
        action: 'play',
        cards: fallback.cards || [{ id: validCards[0].id, color: validCards[0].color, value: validCards[0].value }],
        card: fallback.card || { id: validCards[0].id, color: validCards[0].color, value: validCards[0].value },
        stackedCount: 1,
        chosenColor: singleColor,
        requiresSevenSwap: fallback.requiresSevenSwap,
        didRotateZero: fallback.didRotateZero,
      };
    }

    return {
      action: 'play',
      cards: result.cards,
      card: result.card,
      stackedCount: cardsToPlay.length,
      chosenColor,
      requiresSevenSwap: result.requiresSevenSwap,
      didRotateZero: result.didRotateZero,
    };
  }

  // Easy: mostly random, minimal planning
  static pickEasy(validCards) {
    const nonWild4 = validCards.filter((c) => c.value !== 'wild_draw4');
    if (nonWild4.length > 0 && Math.random() < 0.7) {
      return nonWild4[Math.floor(Math.random() * nonWild4.length)];
    }
    return validCards[Math.floor(Math.random() * validCards.length)];
  }

  // Medium: saves wilds, plays action cards when opponents are low
  static pickMedium(validCards, state, botId) {
    const { nextPlayer, isTeam, botTeamId } = this.getNeighborInfo(state, botId);
    const nextIsEnemy = nextPlayer && (!isTeam || nextPlayer.teamId !== botTeamId);
    const nextThreat = nextIsEnemy && nextPlayer.cardCount <= 3;

    const actionCards = validCards.filter((c) => ['skip', 'reverse', 'draw2'].includes(c.value));
    const colorCards = validCards.filter((c) => c.color === state.currentColor && c.color !== 'wild');
    const numberCards = validCards.filter(
      (c) => c.color !== 'wild' && !['skip', 'reverse', 'draw2'].includes(c.value)
    );
    const wilds = validCards.filter((c) => c.color === 'wild');

    if (nextThreat && actionCards.length > 0) return actionCards[0];
    if (colorCards.length > 0) {
      colorCards.sort((a, b) => this.getCardPointValue(b) - this.getCardPointValue(a));
      return colorCards[0];
    }
    if (numberCards.length > 0) return numberCards[0];
    if (actionCards.length > 0) return actionCards[0];
    if (wilds.length > 0) {
      const regWild = wilds.find((c) => c.value === 'wild');
      return regWild || wilds[0];
    }
    return validCards[0];
  }

  // Hard: evaluates table threats, team synergy, 7-0 impact, and color dominance
  static pickHard(validCards, state, botId) {
    const bot = state.players.get(botId);
    const info = this.getNeighborInfo(state, botId);
    const colorCounts = this.getColorCounts(bot);
    const sevenZero = Boolean(state.houseRules?.sevenZero);

    const nextIsTeammate = info.isTeam && info.nextPlayer?.teamId === info.botTeamId;
    const prevIsTeammate = info.isTeam && info.prevPlayer?.teamId === info.botTeamId;

    let bestCard = validCards[0];
    let bestScore = -Infinity;

    for (const card of validCards) {
      let score = this.getCardPointValue(card);

      // Prefer non-wilds over burning wilds early
      if (card.color === 'wild') {
        score -= card.value === 'wild_draw4' ? 45 : 30;
      } else {
        // Bonus for steering into our strongest color
        score += (colorCounts[card.color] || 0) * 6;
      }

      // Bonus for duplicates of same value (we can dump multiple!)
      let dupCount = 0;
      for (let i = 0; i < (bot?.cards?.length || 0); i++) {
        if (bot.cards[i].id !== card.id && bot.cards[i].value === card.value && bot.cards[i].color !== 'wild') {
          dupCount++;
        }
      }
      score += dupCount * 14;

      // Threat response against next opponent
      if (info.nextPlayer && !nextIsTeammate) {
        const oppCards = info.nextPlayer.cardCount;
        if (oppCards <= 2) {
          if (card.value === 'wild_draw4') score += 75;
          else if (card.value === 'draw2') score += 60;
          else if (card.value === 'skip') score += 50;
          else if (card.value === 'reverse' && info.numPlayers === 2) score += 50;
        } else if (oppCards <= 4) {
          if (card.value === 'draw2' || card.value === 'skip') score += 18;
        }
      }

      // Team Mode 2v2: protect teammate, help teammate close out
      if (nextIsTeammate) {
        if (card.value === 'draw2' || card.value === 'wild_draw4') score -= 80;
        if (card.value === 'skip') score -= 65;
        if (card.value === 'reverse' && info.numPlayers > 2 && info.prevPlayer && !prevIsTeammate && info.prevPlayer.cardCount <= 2) {
          score -= 35;
        }
      }

      // Avoid reversing back into an opponent about to win
      if (card.value === 'reverse' && info.numPlayers > 2 && info.prevPlayer && !prevIsTeammate) {
        if (info.prevPlayer.cardCount <= 2) score -= 45;
      }

      // 7-0 awareness
      if (sevenZero) {
        if (card.value === '7' && info.minOpponentCards <= 3 && bot && bot.cardCount > info.minOpponentCards + 1) {
          score += 55;
        }
        if (card.value === '0') {
          const feeder = state.direction === 1 ? info.prevPlayer : info.nextPlayer;
          if (feeder && bot) {
            score += (bot.cardCount - feeder.cardCount) * 8;
          }
        }
      }

      // Small tie-breaker noise so hard bots don't behave identically
      score += Math.random() * 2;

      if (score > bestScore) {
        bestScore = score;
        bestCard = card;
      }
    }

    return bestCard;
  }

  static getColorCounts(player, excludeCardIds = []) {
    const counts = { red: 0, blue: 0, green: 0, yellow: 0 };
    if (!player?.cards) return counts;
    const excluded = new Set(excludeCardIds);
    for (let i = 0; i < player.cards.length; i++) {
      const c = player.cards[i];
      if (!excluded.has(c.id) && counts[c.color] !== undefined) {
        counts[c.color]++;
      }
    }
    return counts;
  }

  static chooseColor(player, difficulty = 'medium', excludeCardIds = []) {
    if (difficulty === 'easy' && Math.random() < 0.5) {
      return VALID_COLORS[Math.floor(Math.random() * VALID_COLORS.length)];
    }

    const counts = this.getColorCounts(player, excludeCardIds);
    let bestColor = VALID_COLORS[0];
    let bestCount = -1;
    for (const [color, count] of Object.entries(counts)) {
      if (count > bestCount) {
        bestCount = count;
        bestColor = color;
      }
    }
    return bestColor;
  }

  /**
   * Choose target for Rule 7 hand swap using only public cardCount & teamId.
   */
  static chooseSevenTarget(state, botId, difficulty = 'medium') {
    const bot = state.players.get(botId);
    const isTeam = Boolean(state.houseRules?.teamMode && bot?.teamId);
    const candidates = [];

    state.playerOrder.forEach((id) => {
      if (id === botId) return;
      const p = state.players.get(id);
      if (p) candidates.push(p);
    });

    if (candidates.length === 0) return null;

    if (difficulty === 'easy') {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    // Prefer non-teammate opponents first
    const opponents = isTeam ? candidates.filter((p) => p.teamId !== bot.teamId) : candidates;
    const pool = opponents.length > 0 ? opponents : candidates;

    pool.sort((a, b) => a.cardCount - b.cardCount);
    return pool[0];
  }

  /**
   * Decide whether bot challenges a +4 based purely on public info.
   */
  static shouldChallengeDraw4(state, sourcePlayerId, difficulty = 'medium') {
    const source = state.players.get(sourcePlayerId);
    if (!source) return false;
    if (difficulty === 'easy') return Math.random() < 0.15;
    if (difficulty === 'medium') {
      return source.cardCount >= 4 ? Math.random() < 0.45 : Math.random() < 0.2;
    }
    // Hard: higher probability of bluff when opponent holds many cards
    if (source.cardCount >= 6) return Math.random() < 0.7;
    if (source.cardCount >= 4) return Math.random() < 0.45;
    return Math.random() < 0.15;
  }
}

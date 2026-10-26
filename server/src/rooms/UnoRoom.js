import colyseus from 'colyseus';
const { Room } = colyseus;
import { GameStateSchema, PlayerSchema, CardSchema } from '../schema/GameState.js';
import { UnoGame } from '../game/UnoGame.js';
import { BotAI } from '../game/BotAI.js';
import { userDatabase } from '../database/UserDatabase.js';

export class UnoRoom extends Room {
  onCreate(options) {
    this.maxClients = 8;
    this.setState(new GameStateSchema());
    this.state.roomCode = (options?.instanceId && options.instanceId.length <= 6 && options.instanceId !== 'uno-main-room')
      ? options.instanceId.toUpperCase()
      : this.generateRoomCode();
    this.game = null;
    this.timerInterval = null;
    this.botUnoTimers = new Map();
    this.botChallengeTimer = null;
    this.turnDrawnCard = null;
    this.lastDraw4PlayerId = null;
    this.missedTurns = new Map();
    this.playerStatsMap = new Map();

    this.onMessage('play_card', (client, message) => this.handlePlayCard(client, message));
    this.onMessage('draw_card', (client) => this.handleDrawCard(client));
    this.onMessage('pass_turn', (client) => this.handlePassTurn(client));
    this.onMessage('call_uno', (client) => this.handleCallUno(client));
    this.onMessage('challenge_uno', (client, message) => this.handleChallengeUno(client, message));
    this.onMessage('challenge_draw4', (client, message) => this.handleChallengeDraw4(client, message));
    this.onMessage('choose_color', (client, message) => this.handleChooseColor(client, message));
    this.onMessage('toggle_ready', (client) => this.handleToggleReady(client));
    this.onMessage('set_deck_theme', (client, message) => this.handleSetDeckTheme(client, message));
    this.onMessage('add_bot', (client, message) => this.handleAddBot(client, message));
    this.onMessage('remove_bot', (client, message) => this.handleRemoveBot(client, message));
    this.onMessage('start_game', (client) => this.handleStartGame(client));
    this.onMessage('restart_game', (client) => this.handleRestartGame(client));
    this.onMessage('update_house_rules', (client, message) => this.handleUpdateHouseRules(client, message));
    this.onMessage('jump_in', (client, message) => this.handleJumpIn(client, message));
    this.onMessage('swap_hand_seven', (client, message) => this.handleSwapHandSeven(client, message));
    this.onMessage('send_emote', (client, message) => this.handleSendEmote(client, message));
    this.onMessage('suggest_card', (client, message) => this.handleSuggestCard(client, message));
    this.onMessage('suggest_color', (client, message) => this.handleSuggestColor(client, message));
    this.onMessage('chat_message', (client, message) => this.handleChatMessage(client, message));
  }

  onJoin(client, options) {
    const player = new PlayerSchema();
    player.id = options?.userId || options?.id || client.sessionId;
    player.sessionId = client.sessionId;
    player.name = options?.name || 'Jogador';
    player.avatar = options?.avatar || '';

    // Load or create player record in user database
    const dbUser = userDatabase.getOrCreateUser(player.id, {
      name: player.name,
      avatar: player.avatar
    });
    player.deckTheme = options?.deckTheme || dbUser?.equippedDeck || 'default';

    this.state.players.set(player.id, player);
    this.state.playerOrder.push(player.id);

    if (this.state.players.size === 1) {
      this.state.hostId = player.id;
    }

    this.setMessage(`${player.name} entrou na sala!`, 'info');
  }

  async onLeave(client, consented) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;

    const player = this.state.players.get(playerId);

    if (this.state.phase === 'lobby') {
      this.state.players.delete(playerId);
      const idx = this.state.playerOrder.indexOf(playerId);
      if (idx !== -1) this.state.playerOrder.splice(idx, 1);

      // Reassign host if needed
      if (playerId === this.state.hostId && this.state.playerOrder.length > 0) {
        this.state.hostId = this.state.playerOrder[0];
      }
    } else if (this.state.phase === 'playing') {
      player.isConnected = false;
      player.isBot = true;
      player.name = `${player.name} (Bot)`;
      this.setMessage(`${player.name} desconectou. Um bot assumiu!`, 'warning');

      // If it's this player's turn, execute bot turn
      const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
      if (currentPlayerId === playerId) {
        this.scheduleBotTurn(playerId);
      }
    }
  }

  setMessage(text, type = 'info') {
    this.state.message = text;
    this.state.messageType = type;
  }

  broadcastAction(text, type = 'info', meta = {}) {
    this.setMessage(text, type);
    this.broadcast('game_action_log', {
      text,
      type,
      meta,
      timestamp: Date.now()
    });
  }

  resetAfk(playerId) {
    const player = this.state.players.get(playerId);
    if (!player) return;
    const wasAfk = player.isAfk;
    this.missedTurns.set(playerId, 0);
    player.isAfk = false;
    if (wasAfk) {
      this.broadcastAction(`👋 ${player.name} voltou ao jogo!`, 'success');
    }
  }

  trackPlayerStat(playerId, type, val = 1) {
    if (!this.playerStatsMap.has(playerId)) {
      this.playerStatsMap.set(playerId, { cardsPlayed: 0, biggestStack: 0, unoCalls: 0 });
    }
    const stats = this.playerStatsMap.get(playerId);
    if (type === 'cardsPlayed') stats.cardsPlayed += val;
    if (type === 'biggestStack' && val > stats.biggestStack) stats.biggestStack = val;
    if (type === 'unoCalls') stats.unoCalls += val;
  }

  handleUpdateHouseRules(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (playerId !== this.state.hostId) return;
    if (this.state.phase !== 'lobby') return;

    if (message?.rules) {
      const r = message.rules;
      if (typeof r.jumpIn === 'boolean') this.state.houseRules.jumpIn = r.jumpIn;
      if (typeof r.sevenZero === 'boolean') this.state.houseRules.sevenZero = r.sevenZero;
      if (typeof r.draw4Challenge === 'boolean') this.state.houseRules.draw4Challenge = r.draw4Challenge;
      if (typeof r.blitzTimer === 'boolean') this.state.houseRules.blitzTimer = r.blitzTimer;
      if (typeof r.teamMode === 'boolean') this.state.houseRules.teamMode = r.teamMode;

      this.broadcastAction('⚙️ Regras da sala atualizadas pelo anfitrião!', 'info');
    }
  }

  handleJumpIn(client, message) {
    if (this.state.phase !== 'playing') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    if (!player) return;

    const cardId = message?.cardId;
    if (!cardId) return;

    const result = this.game.jumpIn(playerId, cardId);
    if (result.success) {
      this.resetAfk(playerId);
      this.trackPlayerStat(playerId, 'cardsPlayed', 1);
      const card = result.card;
      this.broadcastAction(`⚡ ${player.name} CORTOU a jogada com ${card.value === 'wild' ? 'Coringa' : card.value}!`, 'warning', {
        type: 'jump_in',
        playerId,
        card
      });

      this.broadcast('card_played', {
        playerId,
        card: { id: card.id, color: card.color, value: card.value },
        cards: [card],
        deckTheme: player.deckTheme || 'default'
      });
      this.broadcast('jump_in_alert', { playerId, playerName: player.name });

      this.afterTurn();
    }
  }

  handleSwapHandSeven(client, message) {
    if (this.state.phase !== 'playing') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!targetId || targetId === playerId) return;

    const p1 = this.state.players.get(playerId);
    const p2 = this.state.players.get(targetId);
    if (!p1 || !p2) return;

    const success = this.game.swapHands(playerId, targetId);
    if (success) {
      this.resetAfk(playerId);
      this.broadcastAction(`🔄 ${p1.name} trocou de mão com ${p2.name}!`, 'warning');
      this.broadcast('hand_swapped', { player1Id: playerId, player2Id: targetId });
    }
  }

  handleSendEmote(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    if (!player || !message?.emote) return;

    this.resetAfk(playerId);
    this.broadcast('player_emote', {
      playerId,
      playerName: player.name,
      emote: message.emote
    });
  }

  getPlayerIdBySession(sessionId) {
    let foundId = null;
    this.state.players.forEach((player, key) => {
      if (player.sessionId === sessionId) foundId = key;
    });
    return foundId;
  }

  handleToggleReady(client) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;
    const player = this.state.players.get(playerId);
    player.isReady = !player.isReady;
  }

  handleSetDeckTheme(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;
    const player = this.state.players.get(playerId);
    if (player && message?.deckTheme) {
      player.deckTheme = message.deckTheme;
    }
  }

  handleAddBot(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (playerId !== this.state.hostId) return;
    if (this.state.players.size >= this.state.maxPlayers) return;

    const botId = `bot_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    const bot = new PlayerSchema();
    bot.id = botId;
    bot.sessionId = botId;
    bot.name = BotAI.getBotName();
    bot.isBot = true;
    bot.isReady = true;
    bot.botDifficulty = message?.difficulty || 'medium';
    bot.deckTheme = 'default';

    this.state.players.set(botId, bot);
    this.state.playerOrder.push(botId);

    this.setMessage(`${bot.name} entrou na sala!`, 'info');
  }

  handleRemoveBot(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (playerId !== this.state.hostId) return;
    const botId = message?.botId || message?.id;
    if (!botId) return;

    const bot = this.state.players.get(botId);
    if (!bot || !bot.isBot) return;

    this.state.players.delete(botId);
    const idx = this.state.playerOrder.indexOf(botId);
    if (idx !== -1) this.state.playerOrder.splice(idx, 1);
  }

  handleStartGame(client) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (playerId !== this.state.hostId) return;

    if (this.state.playerOrder.length < 2) {
      this.setMessage('É necessário pelo menos 2 jogadores!', 'error');
      return;
    }

    // Check if all human players are ready
    let allReady = true;
    this.state.players.forEach(player => {
      if (!player.isBot && !player.isReady) allReady = false;
    });
    if (!allReady) {
      this.setMessage('Nem todos os jogadores estão prontos!', 'error');
      return;
    }

    this.state.phase = 'playing';
    this.game = new UnoGame(this.state, CardSchema);
    this.game.startGame();
    this.startTurnTimer();
    this.setMessage('O jogo começou! Boa sorte! 🎴', 'success');

    this.checkBotTurn();
  }

  handleRestartGame(client) {
    this.stopTurnTimer();
    this.clearAllUnoTimers();

    // Reset players
    this.state.players.forEach(player => {
      player.cards.clear();
      player.cardCount = 0;
      player.hasCalledUno = false;
      player.score = 0;
    });

    this.state.phase = 'playing';
    this.state.winnerId = '';
    this.state.stackCount = 0;
    this.state.stackActive = false;
    this.state.currentPlayerIndex = 0;
    this.state.direction = 1;
    this.state.discardPile.clear();

    this.game = new UnoGame(this.state, CardSchema);
    this.game.startGame();
    this.startTurnTimer();
    this.setMessage('Nova partida! Boa sorte! 🎴', 'success');

    this.checkBotTurn();
  }

  handlePlayCard(client, message) {
    if (this.state.phase !== 'playing') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (playerId !== currentPlayerId) return;

    const cardIds = message.cardIds || (message.cardId ? [message.cardId] : []);
    const result = this.game.playCards(playerId, cardIds, message.chosenColor);
    if (result.success) {
      const player = this.state.players.get(playerId);
      const card = result.card;

      this.resetAfk(playerId);

      // Reset UNO status if player has more than 1 card
      if (player.cardCount > 1) {
        player.hasCalledUno = false;
      }

      // Build message based on card type
      const count = result.cards ? result.cards.length : 1;
      this.trackPlayerStat(playerId, 'cardsPlayed', count);
      this.trackPlayerStat(playerId, 'biggestStack', count);

      let msg = count > 1 ? `${player.name} jogou ${count} cartas empilhadas!` : `${player.name} jogou uma carta!`;
      if (card.value === 'skip') msg = `${player.name} pulou o próximo jogador! ⊘`;
      else if (card.value === 'reverse') msg = `${player.name} inverteu a direção! ⟲`;
      else if (card.value === 'draw2') msg = `${player.name} jogou +2! (${this.state.stackCount} no total) 😈`;
      else if (card.value === 'wild_draw4') msg = `${player.name} jogou +4! (${this.state.stackCount} no total) 🔥`;
      else if (card.value === 'wild') msg = `${player.name} mudou a cor!`;

      this.broadcastAction(msg, 'info', {
        type: 'card_played',
        playerId,
        card: { id: card.id, color: card.color, value: card.value },
        count
      });

      // Broadcast card played event to all
      this.broadcast('card_played', {
        playerId,
        card: { id: card.id, color: card.color, value: card.value },
        cards: result.cards || [{ id: card.id, color: card.color, value: card.value }],
        chosenColor: message.chosenColor,
        deckTheme: player.deckTheme || 'default'
      });

      // Check 7-0 handling
      if (result.requiresSevenSwap) {
        if (player.isBot) {
          // Bot picks opponent with fewest cards
          let bestTarget = null;
          let minCards = 999;
          this.state.playerOrder.forEach(id => {
            if (id !== playerId) {
              const p = this.state.players.get(id);
              if (p && p.cardCount < minCards) {
                minCards = p.cardCount;
                bestTarget = p;
              }
            }
          });
          if (bestTarget) {
            this.game.swapHands(playerId, bestTarget.id);
            this.broadcastAction(`🔄 ${player.name} trocou de mão com ${bestTarget.name}!`, 'warning');
            this.broadcast('hand_swapped', { player1Id: playerId, player2Id: bestTarget.id });
          }
        } else {
          // Prompt human player to pick swap target
          const swapTargets = [];
          this.state.playerOrder.forEach(id => {
            if (id !== playerId) {
              const p = this.state.players.get(id);
              if (p) swapTargets.push({ id: p.id, name: p.name, cardCount: p.cardCount });
            }
          });
          client.send('choose_swap_target', { targets: swapTargets });
        }
      }

      if (result.didRotateZero) {
        this.broadcastAction('🌀 O 0 fez todas as mãos da mesa rodarem!', 'warning');
        this.broadcast('hands_rotated', {});
      }

      // Track +4 and prompt recipient if draw4Challenge is enabled
      if (card.value === 'wild_draw4') {
        this.lastDraw4PlayerId = playerId;
        if (this.state.houseRules?.draw4Challenge) {
          const nextPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
          const nextPlayer = this.state.players.get(nextPlayerId);
          if (nextPlayer && !nextPlayer.isBot) {
            const nextClient = this.clients.find(c => this.getPlayerIdBySession(c.sessionId) === nextPlayerId);
            if (nextClient) {
              nextClient.send('prompt_challenge_draw4', {
                targetId: playerId,
                targetName: player.name,
                stackCount: this.state.stackCount
              });
            }
          }
        }
      } else {
        this.lastDraw4PlayerId = null;
      }

      // If human player just reached 1 card and has NOT called UNO yet, schedule bot challenge!
      if (!player.isBot && player.cardCount === 1 && !player.hasCalledUno) {
        this.scheduleBotChallengeHuman(playerId);
      }

      this.turnDrawnCard = null;
      this.afterTurn();
    }
  }

  handleDrawCard(client) {
    if (this.state.phase !== 'playing') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (playerId !== currentPlayerId) return;

    this.resetAfk(playerId);

    // Prevent duplicate draw on same turn
    if (this.turnDrawnCard && this.turnDrawnCard.playerId === playerId) {
      return;
    }

    const drawResult = this.game.drawCards(playerId, false);
    const player = this.state.players.get(playerId);

    if (player && player.cardCount > 1) {
      player.hasCalledUno = false;
    }

    if (drawResult.wasPenalty || drawResult.count > 1) {
      this.turnDrawnCard = null;
      this.broadcastAction(`😱 ${player.name} comprou ${drawResult.count} cartas acumuladas!`, 'warning');
      this.afterTurn();
      return;
    }

    // Normal draw of 1 card
    const drawnCard = drawResult.cards[0];
    const canPlayDrawn = drawResult.canPlayDrawn;

    this.turnDrawnCard = {
      playerId,
      cardId: drawnCard?.id,
      canPlay: canPlayDrawn
    };

    this.broadcastAction(`${player.name} comprou uma carta.`, 'info');

    // Notify client specifically about the drawn card
    if (drawnCard) {
      client.send('card_drawn', {
        card: { id: drawnCard.id, color: drawnCard.color, value: drawnCard.value },
        canPlay: canPlayDrawn
      });
    }
  }

  handlePassTurn(client) {
    if (this.state.phase !== 'playing') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (playerId !== currentPlayerId) return;

    if (!this.turnDrawnCard || this.turnDrawnCard.playerId !== playerId) return;

    this.resetAfk(playerId);
    const player = this.state.players.get(playerId);
    this.turnDrawnCard = null;
    this.game.nextTurn();
    this.broadcastAction(`${player.name} passou a vez.`, 'info');
    this.afterTurn();
  }

  handleCallUno(client) {
    if (this.state.phase !== 'playing') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    if (!player) return;

    this.resetAfk(playerId);

    // 1. Is there ANY opponent who has 1 card and has NOT called UNO yet?
    let vulnerableOpponent = null;
    this.state.players.forEach((p) => {
      if (p.id !== playerId && p.cardCount === 1 && !p.hasCalledUno) {
        vulnerableOpponent = p;
      }
    });

    if (vulnerableOpponent) {
      // Clear pending bot timers for vulnerableOpponent
      if (this.botUnoTimers && this.botUnoTimers.has(vulnerableOpponent.id)) {
        this.botUnoTimers.get(vulnerableOpponent.id).clear();
        this.botUnoTimers.delete(vulnerableOpponent.id);
      }
      if (this.botChallengeTimer) {
        this.botChallengeTimer.clear();
        this.botChallengeTimer = null;
      }

      // Penalty: opponent draws 2 cards
      this.game.forceDrawCards(vulnerableOpponent.id, 2);
      vulnerableOpponent.hasCalledUno = false;

      this.broadcastAction(`🚨 ${player.name} pegou ${vulnerableOpponent.name} sem gritar UNO! (+2 cartas)`, 'warning');
      this.broadcast('uno_penalized', {
        challengerId: playerId,
        targetId: vulnerableOpponent.id,
        challengerName: player.name,
        targetName: vulnerableOpponent.name
      });
      return;
    }

    // 2. Caller has 1 or 2 cards and has NOT called UNO yet
    if (player.cardCount <= 2 && !player.hasCalledUno) {
      player.hasCalledUno = true;
      this.trackPlayerStat(playerId, 'unoCalls', 1);

      if (this.botChallengeTimer) {
        this.botChallengeTimer.clear();
        this.botChallengeTimer = null;
      }
      if (this.botUnoTimers && this.botUnoTimers.has(playerId)) {
        this.botUnoTimers.get(playerId).clear();
        this.botUnoTimers.delete(playerId);
      }

      this.broadcastAction(`🎉 ${player.name} gritou UNO!`, 'success');
      this.broadcast('uno_called', { playerId });
      return;
    }

    // 3. False UNO shout! Caller pressed UNO when they shouldn't (already called, or has > 2 cards without vulnerable opponent)
    this.game.forceDrawCards(playerId, 2);
    this.broadcastAction(`⚠️ ${player.name} gritou UNO indevidamente e recebeu +2 cartas de penalidade!`, 'warning');
    this.broadcast('uno_penalized', {
      challengerId: 'system',
      targetId: playerId,
      challengerName: 'Regras do UNO',
      targetName: player.name
    });
  }

  handleChallengeUno(client, message) {
    const challengerId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!targetId) return;

    const target = this.state.players.get(targetId);
    const challenger = this.state.players.get(challengerId);
    if (!target || !challenger) return;

    this.resetAfk(challengerId);

    if (target.cardCount === 1 && !target.hasCalledUno) {
      // Clear pending bot UNO shout timer if target was a bot
      if (this.botUnoTimers && this.botUnoTimers.has(targetId)) {
        this.botUnoTimers.get(targetId).clear();
        this.botUnoTimers.delete(targetId);
      }
      if (this.botChallengeTimer) {
        this.botChallengeTimer.clear();
        this.botChallengeTimer = null;
      }

      // Penalty: draw 2 cards
      this.game.forceDrawCards(targetId, 2);
      target.hasCalledUno = false;

      this.broadcastAction(`🚨 ${challenger.name} desafiou ${target.name}! Penalidade: +2 cartas! 😤`, 'warning');
      this.broadcast('uno_penalized', {
        challengerId,
        targetId,
        targetName: target.name,
        challengerName: challenger.name,
        penaltyCards: 2
      });
    } else {
      this.setMessage(`${target.name} já gritou UNO! Desafio não autorizado.`, 'info');
    }
  }

  handleChallengeDraw4(client, message) {
    if (this.state.phase !== 'playing') return;
    const challengerId = this.getPlayerIdBySession(client.sessionId);
    if (!challengerId || !this.lastDraw4PlayerId) return;

    const challenger = this.state.players.get(challengerId);
    const target = this.state.players.get(this.lastDraw4PlayerId);
    if (!challenger || !target) return;

    // Only the player whose turn it currently is (recipient of +4) can challenge
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (challengerId !== currentPlayerId) return;

    this.resetAfk(challengerId);

    const wasBluff = this.game.checkDraw4Bluff(this.lastDraw4PlayerId);

    if (wasBluff) {
      // Bluff! The +4 player draws 4 cards instead
      this.game.forceDrawCards(this.lastDraw4PlayerId, 4);
      // Remove the pending stack for the challenger
      this.state.stackCount = 0;
      this.state.stackActive = false;
      this.broadcastAction(`🎭 ${challenger.name} desafiou o +4 de ${target.name} e estava certo! ${target.name} compra 4 cartas!`, 'warning');
    } else {
      // Not a bluff! Challenger draws 6 (4 + 2 penalty) and passes turn
      this.game.forceDrawCards(challengerId, 6);
      this.state.stackCount = 0;
      this.state.stackActive = false;
      this.game.nextTurn();
      this.broadcastAction(`✅ ${challenger.name} desafiou o +4 mas era legítimo! ${challenger.name} compra 6 cartas de penalidade!`, 'warning');
    }

    this.broadcast('draw4_challenged', {
      challengerId,
      targetId: this.lastDraw4PlayerId,
      challengerName: challenger.name,
      targetName: target.name,
      wasBluff
    });

    this.lastDraw4PlayerId = null;
    this.afterTurn();
  }

  handleChooseColor(client, message) {
    // Color is handled in play_card with chosenColor
  }

  // Helper: send action log only to players on a specific team
  sendTeamAction(teamId, text, type = 'info', meta = {}) {
    this.clients.forEach(c => {
      const pId = this.getPlayerIdBySession(c.sessionId);
      const player = pId ? this.state.players.get(pId) : null;
      if (player && player.teamId === teamId) {
        c.send('game_action_log', {
          text,
          type,
          meta: { ...meta, private: true, teamOnly: true },
          timestamp: Date.now()
        });
      }
    });
  }

  handleSuggestCard(client, message) {
    if (this.state.phase !== 'playing') return;
    const senderId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!senderId || !targetId) return;

    const sender = this.state.players.get(senderId);
    const target = this.state.players.get(targetId);
    if (!sender || !target) return;

    // Both must be on the same team
    if (!this.state.houseRules?.teamMode || sender.teamId !== target.teamId) return;

    this.resetAfk(senderId);
    const cardName = message.cardName || `${message.cardColor} ${message.cardValue}`;

    // Send log ONLY to teammates (not opponents)
    this.sendTeamAction(sender.teamId, `💡 ${sender.name} sugeriu que ${target.name} jogue ${cardName}!`, 'info');

    // Send suggestion event ONLY to the target partner
    const targetClient = this.clients.find(c => this.getPlayerIdBySession(c.sessionId) === targetId);
    if (targetClient) {
      targetClient.send('partner_card_suggested', {
        senderId,
        senderName: sender.name,
        targetId,
        targetName: target.name,
        cardId: message.cardId,
        cardName
      });
    }

    // Send confirmation to the sender
    client.send('partner_card_suggested_confirm', {
      targetName: target.name,
      cardName
    });
  }

  handleSuggestColor(client, { targetId, suggestedColor }) {
    if (this.state.phase !== 'playing') return;
    if (!this.state.houseRules?.teamMode) return;

    const senderId = this.getPlayerIdBySession(client.sessionId);
    const sender = senderId ? this.state.players.get(senderId) : null;
    const target = targetId ? this.state.players.get(targetId) : null;
    if (!sender || !target) return;
    if (sender.teamId !== target.teamId) return;

    const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo' };
    const colorName = colorNames[suggestedColor] || suggestedColor;

    // Send ONLY to the target partner
    const targetClient = this.clients.find(c => this.getPlayerIdBySession(c.sessionId) === targetId);
    if (targetClient) {
      targetClient.send('partner_color_suggested', {
        senderId,
        senderName: sender.name,
        suggestedColor,
        colorName
      });
    }

    // Confirmation to the sender
    client.send('game_action_log', {
      text: `🎨 Sugeriste ${colorName} para ${target.name}!`,
      type: 'info',
      meta: { private: true, teamOnly: true },
      timestamp: Date.now()
    });
  }

  handleChatMessage(client, { text, channel = 'all' }) {
    const senderId = this.getPlayerIdBySession(client.sessionId);
    const sender = senderId ? this.state.players.get(senderId) : null;
    if (!sender) return;
    if (sender.isBot) return;

    // Sanitize text
    const cleanText = (text || '').trim().substring(0, 150);
    if (!cleanText) return;

    // Rate limit: max 1 message per second
    const now = Date.now();
    if (!this.chatCooldowns) this.chatCooldowns = new Map();
    const lastMsg = this.chatCooldowns.get(client.sessionId) || 0;
    if (now - lastMsg < 1000) return;
    this.chatCooldowns.set(client.sessionId, now);

    const msgData = {
      senderId,
      senderName: sender.name,
      senderAvatar: sender.avatar,
      text: cleanText,
      channel,
      timestamp: Date.now()
    };

    if (channel === 'team' && this.state.houseRules?.teamMode) {
      // Team chat — send only to teammates
      this.clients.forEach(c => {
        const pId = this.getPlayerIdBySession(c.sessionId);
        const player = pId ? this.state.players.get(pId) : null;
        if (player && player.teamId === sender.teamId) {
          c.send('chat_message', msgData);
        }
      });
    } else {
      // Global chat
      msgData.channel = 'all';
      this.broadcast('chat_message', msgData);
    }
  }

  afterTurn() {
    this.turnDrawnCard = null;
    if (this.state.phase === 'finished') {
      this.lastDraw4PlayerId = null;
      this.stopTurnTimer();
      const winner = this.state.players.get(this.state.winnerId);
      const isTeam = this.state.houseRules?.teamMode;
      const winningTeam = this.state.winningTeam;

      if (isTeam && winningTeam) {
        this.broadcastAction(`🏆 A Dupla da Equipe ${winningTeam} Venceu o Jogo! Parabéns! 🎉`, 'success');
      } else if (winner) {
        this.broadcastAction(`🏆 ${winner.name} venceu a partida! Parabéns! 🎉`, 'success');
      }

      // Record stats and award coins in database for each real player
      const sortedPlayers = [];
      this.state.players.forEach(p => sortedPlayers.push(p));
      sortedPlayers.sort((a, b) => a.cardCount - b.cardCount);

      sortedPlayers.forEach((p, idx) => {
        if (!p.isBot) {
          const isWinner = isTeam ? (p.teamId === winningTeam) : (p.id === this.state.winnerId);
          // Base reward: Team victory or 1st place gets 150 coins; 2nd gets 60; participation gets 30
          const baseCoins = isWinner ? 150 : (isTeam ? 40 : (idx === 1 ? 60 : 30));
          const stats = this.playerStatsMap.get(p.id) || { cardsPlayed: 0, biggestStack: 0, unoCalls: 0 };
          
          // Individual performance bonus:
          // Cards played bonus (up to 25), stack bonus, and UNO call bonus
          const cardBonus = Math.min(25, (stats.cardsPlayed || 0) * 2);
          const stackBonus = (stats.biggestStack || 0) >= 2 ? (stats.biggestStack * 5) : 0;
          const unoBonus = (stats.unoCalls || 0) > 0 ? 15 : 0;
          const individualBonus = cardBonus + stackBonus + unoBonus;

          const totalCoins = baseCoins + individualBonus;
          userDatabase.recordGameStats(p.id, isWinner, totalCoins, stats);
        }
      });
      this.playerStatsMap.clear();
      return;
    }

    this.startTurnTimer();
    this.checkBotTurn();
  }

  startTurnTimer() {
    this.stopTurnTimer();
    const duration = this.state.houseRules?.blitzTimer ? 15 : 30;
    this.state.turnTimer = duration;

    this.timerInterval = this.clock.setInterval(() => {
      this.state.turnTimer -= 1;
      if (this.state.turnTimer <= 0) {
        this.stopTurnTimer();
        this.handleTimeout();
      }
    }, 1000);
  }

  stopTurnTimer() {
    if (this.timerInterval) {
      this.timerInterval.clear();
      this.timerInterval = null;
    }
  }

  handleTimeout() {
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    const player = this.state.players.get(currentPlayerId);
    if (!player) return;

    // Track missed turns for Anti-AFK
    const missed = (this.missedTurns.get(currentPlayerId) || 0) + 1;
    this.missedTurns.set(currentPlayerId, missed);

    if (missed >= 2 && !player.isBot) {
      player.isAfk = true;
      this.broadcastAction(`💤 ${player.name} está ausente. O bot assumiu temporariamente!`, 'warning');
      this.scheduleBotTurn(currentPlayerId);
      return;
    }

    if (this.turnDrawnCard && this.turnDrawnCard.playerId === currentPlayerId) {
      this.turnDrawnCard = null;
      this.game.nextTurn();
      this.broadcastAction(`⏰ Tempo esgotado! ${player.name} passou a vez.`, 'info');
    } else {
      this.game.drawCards(currentPlayerId, true);
      this.broadcastAction(`⏰ Tempo esgotado! ${player.name} comprou carta(s).`, 'warning');
    }
    this.afterTurn();
  }

  checkBotTurn() {
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    const player = this.state.players.get(currentPlayerId);

    if (player && player.isBot) {
      this.scheduleBotTurn(currentPlayerId);
    }
  }

  scheduleBotTurn(botId) {
    const player = this.state.players.get(botId);
    const difficulty = player?.botDifficulty || 'medium';
    const delay = BotAI.getDelay();

    this.clock.setTimeout(() => {
      if (this.state.phase !== 'playing') return;
      const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
      if (currentPlayerId !== botId) return;

      const result = BotAI.playTurn(this.game, this.state, botId, difficulty);

      if (result.action === 'play') {
        const card = result.card;
        const count = result.cards ? result.cards.length : 1;
        let msg = count > 1
          ? `${player.name} jogou ${count} cartas empilhadas!`
          : (result.playedDrawnCard ? `${player.name} comprou e jogou ${card.value === 'wild' ? 'Coringa' : card.value}!` : `${player.name} jogou uma carta.`);
        if (card.value === 'skip') msg = `${player.name} pulou! ⊘`;
        else if (card.value === 'reverse') msg = `${player.name} inverteu! ⟲`;
        else if (card.value === 'draw2') msg = `${player.name} jogou +2! (${this.state.stackCount} acumulados) 😈`;
        else if (card.value === 'wild_draw4') msg = `${player.name} jogou +4! (${this.state.stackCount} acumulados) 🔥`;

        if (player.cardCount > 1) {
          player.hasCalledUno = false;
        }

        this.broadcastAction(msg, 'info', {
          type: 'card_played',
          playerId: botId,
          card: { id: card.id, color: card.color, value: card.value },
          count
        });
        this.broadcast('card_played', {
          playerId: botId,
          card: { id: card.id, color: card.color, value: card.value },
          cards: result.cards || [{ id: card.id, color: card.color, value: card.value }],
          chosenColor: result.chosenColor,
          deckTheme: player.deckTheme || 'default'
        });

        // Bot 7-0 rule handling
        if (this.state.houseRules?.sevenZero) {
          if (card.value === '7') {
            let bestTarget = null;
            let minCards = 999;
            this.state.playerOrder.forEach(id => {
              if (id !== botId) {
                const p = this.state.players.get(id);
                if (p && p.cardCount < minCards) {
                  minCards = p.cardCount;
                  bestTarget = p;
                }
              }
            });
            if (bestTarget) {
              this.game.swapHands(botId, bestTarget.id);
              this.broadcastAction(`🔄 ${player.name} trocou de mão com ${bestTarget.name}!`, 'warning');
              this.broadcast('hand_swapped', { player1Id: botId, player2Id: bestTarget.id });
            }
          } else if (card.value === '0') {
            this.game.rotateHands(this.state.direction);
            this.broadcastAction('🌀 O 0 fez todas as mãos da mesa rodarem!', 'warning');
            this.broadcast('hands_rotated', {});
          }
        }

        // If bot reached 1 card, schedule delayed UNO shout so human players can challenge!
        if (player.cardCount === 1 && !player.hasCalledUno) {
          this.scheduleBotUnoShout(botId, difficulty);
        }
      } else {
        if (player.cardCount > 1) {
          player.hasCalledUno = false;
        }
        this.broadcastAction(`${player.name} comprou carta e passou a vez.`, 'info');
      }

      this.afterTurn();
    }, delay);
  }

  scheduleBotUnoShout(botId, difficulty = 'medium') {
    if (this.botUnoTimers.has(botId)) {
      this.botUnoTimers.get(botId).clear();
      this.botUnoTimers.delete(botId);
    }

    // Realistic human-like delay (2.5s to 4.2s) giving players a fair window to catch the bot!
    const delay = Math.floor(Math.random() * 1700) + 2500;
    const forgetChance = difficulty === 'easy' ? 0.45 : (difficulty === 'medium' ? 0.25 : 0.10);

    const timer = this.clock.setTimeout(() => {
      this.botUnoTimers.delete(botId);
      if (this.state.phase !== 'playing') return;
      const bot = this.state.players.get(botId);
      if (!bot || bot.cardCount !== 1 || bot.hasCalledUno) return;

      if (Math.random() > forgetChance) {
        bot.hasCalledUno = true;
        this.setMessage(`${bot.name} gritou UNO! 🤖`, 'success');
        this.broadcast('uno_called', { playerId: botId });
      } else {
        this.setMessage(`👀 ${bot.name} esqueceu de gritar UNO! Desafie-o agora!`, 'warning');
      }
    }, delay);

    this.botUnoTimers.set(botId, timer);
  }

  scheduleBotChallengeHuman(humanPlayerId) {
    if (this.botChallengeTimer) {
      this.botChallengeTimer.clear();
      this.botChallengeTimer = null;
    }

    // 3.5s to 5.0s window for human to press UNO before a bot catches them!
    const delay = Math.floor(Math.random() * 1500) + 3500;
    this.botChallengeTimer = this.clock.setTimeout(() => {
      this.botChallengeTimer = null;
      if (this.state.phase !== 'playing') return;
      const human = this.state.players.get(humanPlayerId);
      if (!human || human.cardCount !== 1 || human.hasCalledUno) return;

      // Select an active bot to perform the challenge
      const bots = [];
      this.state.players.forEach(p => {
        if (p.isBot && p.isConnected) bots.push(p);
      });
      if (bots.length === 0) return;
      const bot = bots[Math.floor(Math.random() * bots.length)];

      this.game.forceDrawCards(humanPlayerId, 2);
      this.setMessage(`🚨 ${bot.name} pegou ${human.name} sem gritar UNO! Penalidade: +2 cartas! 😤`, 'warning');
      this.broadcast('uno_penalized', {
        challengerId: bot.id,
        targetId: humanPlayerId,
        targetName: human.name,
        challengerName: bot.name,
        penaltyCards: 2
      });
    }, delay);
  }

  clearAllUnoTimers() {
    if (this.botChallengeTimer) {
      this.botChallengeTimer.clear();
      this.botChallengeTimer = null;
    }
    this.botUnoTimers.forEach(t => t.clear());
    this.botUnoTimers.clear();
  }

  handleSetDeckTheme(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;
    const player = this.state.players.get(playerId);
    if (player && message?.deckTheme) {
      player.deckTheme = message.deckTheme;
      userDatabase.equipDeck(playerId, message.deckTheme);
    }
  }

  generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }
}

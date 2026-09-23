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

    this.onMessage('play_card', (client, message) => this.handlePlayCard(client, message));
    this.onMessage('draw_card', (client) => this.handleDrawCard(client));
    this.onMessage('pass_turn', (client) => this.handlePassTurn(client));
    this.onMessage('call_uno', (client) => this.handleCallUno(client));
    this.onMessage('challenge_uno', (client, message) => this.handleChallengeUno(client, message));
    this.onMessage('choose_color', (client, message) => this.handleChooseColor(client, message));
    this.onMessage('toggle_ready', (client) => this.handleToggleReady(client));
    this.onMessage('set_deck_theme', (client, message) => this.handleSetDeckTheme(client, message));
    this.onMessage('add_bot', (client, message) => this.handleAddBot(client, message));
    this.onMessage('remove_bot', (client, message) => this.handleRemoveBot(client, message));
    this.onMessage('start_game', (client) => this.handleStartGame(client));
    this.onMessage('restart_game', (client) => this.handleRestartGame(client));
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

      // Reset UNO status if player has more than 1 card
      if (player.cardCount > 1) {
        player.hasCalledUno = false;
      }

      // Build message based on card type
      const count = result.cards ? result.cards.length : 1;
      let msg = count > 1 ? `${player.name} jogou ${count} cartas empilhadas!` : `${player.name} jogou uma carta!`;
      if (card.value === 'skip') msg = `${player.name} pulou o próximo jogador! ⊘`;
      else if (card.value === 'reverse') msg = `${player.name} inverteu a direção! ⟲`;
      else if (card.value === 'draw2') msg = `${player.name} jogou +2! (${this.state.stackCount} no total) 😈`;
      else if (card.value === 'wild_draw4') msg = `${player.name} jogou +4! (${this.state.stackCount} no total) 🔥`;
      else if (card.value === 'wild') msg = `${player.name} mudou a cor!`;

      this.setMessage(msg, 'info');

      // Broadcast card played event to all
      this.broadcast('card_played', {
        playerId,
        card: { id: card.id, color: card.color, value: card.value },
        cards: result.cards || [{ id: card.id, color: card.color, value: card.value }],
        chosenColor: message.chosenColor,
        deckTheme: player.deckTheme || 'default'
      });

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
      this.setMessage(`${player.name} comprou ${drawResult.count} cartas acumuladas! 😱`, 'warning');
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

    this.setMessage(`${player.name} comprou uma carta.`, 'info');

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

    const player = this.state.players.get(playerId);
    this.turnDrawnCard = null;
    this.game.nextTurn();
    this.setMessage(`${player.name} passou a vez.`, 'info');
    this.afterTurn();
  }

  handleCallUno(client) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    if (!player) return;

    if (player.cardCount <= 2) {
      player.hasCalledUno = true;

      // Cancel any pending bot challenge against this player
      if (this.botChallengeTimer) {
        this.botChallengeTimer.clear();
        this.botChallengeTimer = null;
      }
      if (this.botUnoTimers && this.botUnoTimers.has(playerId)) {
        this.botUnoTimers.get(playerId).clear();
        this.botUnoTimers.delete(playerId);
      }

      this.setMessage(`${player.name} gritou UNO! 🎉`, 'success');
      this.broadcast('uno_called', { playerId });
    }
  }

  handleChallengeUno(client, message) {
    const challengerId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!targetId) return;

    const target = this.state.players.get(targetId);
    const challenger = this.state.players.get(challengerId);
    if (!target || !challenger) return;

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

      this.setMessage(`🚨 ${challenger.name} desafiou ${target.name}! Penalidade: +2 cartas! 😤`, 'warning');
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

  handleChooseColor(client, message) {
    // Color is handled in play_card with chosenColor
  }

  afterTurn() {
    this.turnDrawnCard = null;
    if (this.state.phase === 'finished') {
      this.stopTurnTimer();
      const winner = this.state.players.get(this.state.winnerId);
      if (winner) {
        this.setMessage(`🏆 ${winner.name} venceu a partida! Parabéns!`, 'success');
      }

      // Record stats and award coins in database for each real player
      const sortedPlayers = [];
      this.state.players.forEach(p => sortedPlayers.push(p));
      sortedPlayers.sort((a, b) => a.cardCount - b.cardCount);

      sortedPlayers.forEach((p, idx) => {
        if (!p.isBot) {
          const isWinner = p.id === this.state.winnerId;
          const coinsEarned = isWinner ? 150 : (idx === 1 ? 60 : 25);
          userDatabase.recordGameStats(p.id, isWinner, coinsEarned);
        }
      });

      return;
    }

    this.startTurnTimer();
    this.checkBotTurn();
  }

  startTurnTimer() {
    this.stopTurnTimer();
    this.state.turnTimer = 30;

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

    if (this.turnDrawnCard && this.turnDrawnCard.playerId === currentPlayerId) {
      this.turnDrawnCard = null;
      this.game.nextTurn();
      this.setMessage(`⏰ Tempo esgotado! ${player.name} passou a vez.`, 'info');
    } else {
      this.game.drawCards(currentPlayerId, true);
      this.setMessage(`⏰ Tempo esgotado! ${player.name} comprou carta(s).`, 'warning');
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

        this.setMessage(msg, 'info');
        this.broadcast('card_played', {
          playerId: botId,
          card: { id: card.id, color: card.color, value: card.value },
          cards: result.cards || [{ id: card.id, color: card.color, value: card.value }],
          chosenColor: result.chosenColor,
          deckTheme: player.deckTheme || 'default'
        });

        // If bot reached 1 card, schedule delayed UNO shout so human players can challenge!
        if (player.cardCount === 1 && !player.hasCalledUno) {
          this.scheduleBotUnoShout(botId, difficulty);
        }
      } else {
        if (player.cardCount > 1) {
          player.hasCalledUno = false;
        }
        this.setMessage(`${player.name} comprou carta e passou a vez.`, 'info');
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

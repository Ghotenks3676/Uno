import colyseus from 'colyseus';
const { Room } = colyseus;
import { GameStateSchema, PlayerSchema, CardSchema } from '../schema/GameState.js';
import { UnoGame } from '../game/UnoGame.js';
import { BotAI } from '../game/BotAI.js';
import { userDatabase } from '../database/UserDatabase.js';
import { isValidDeckId } from '../game/DeckCatalog.js';
import { verifySessionToken, sanitizePlayerName, sanitizeAvatarUrl } from '../auth/SessionAuth.js';

const ALLOWED_EMOTES = new Set(['😭', '😈', '🤡', '🔥', '👏', '💤', '🎉', '😱', '❤️', '😂']);
const ALLOWED_BOT_DIFFICULTIES = new Set(['easy', 'medium', 'hard']);

export class UnoRoom extends Room {
  onCreate(options) {
    this.maxClients = 8;
    this.db = options?.db || userDatabase;
    this.setState(new GameStateSchema());

    const rawCode = options?.instanceId;
    this.state.roomCode =
      typeof rawCode === 'string' && rawCode.length >= 3 && rawCode.length <= 8 && rawCode !== 'uno-main-room'
        ? rawCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 6) || this.generateRoomCode()
        : this.generateRoomCode();

    this.game = null;
    this.timerInterval = null;
    this.botUnoTimers = new Map();
    this.humanChallengeTimers = new Map();
    this.botTurnTimers = new Map();
    this.turnDrawnCard = null;
    this.pendingDraw4Challenge = null;
    this.missedTurns = new Map();
    this.playerStatsMap = new Map();
    this.playerBaseNames = new Map();
    this.actionTimestamps = new Map();
    this.chatCooldowns = new Map();
    this.emoteCooldowns = new Map();
    this._actionLock = false;

    this.onMessage('play_card', (client, message) => this.handlePlayCard(client, message));
    this.onMessage('draw_card', (client) => this.handleDrawCard(client));
    this.onMessage('pass_turn', (client) => this.handlePassTurn(client));
    this.onMessage('call_uno', (client) => this.handleCallUno(client));
    this.onMessage('challenge_uno', (client, message) => this.handleChallengeUno(client, message));
    this.onMessage('challenge_draw4', (client, message) => this.handleChallengeDraw4(client, message));
    this.onMessage('toggle_ready', (client) => this.handleToggleReady(client));
    this.onMessage('set_deck_theme', (client, message) => this.handleSetDeckTheme(client, message));
    this.onMessage('add_bot', (client, message) => this.handleAddBot(client, message));
    this.onMessage('remove_bot', (client, message) => this.handleRemoveBot(client, message));
    this.onMessage('start_game', (client) => this.handleStartGame(client));
    this.onMessage('restart_game', (client) => this.handleRestartGame(client));
    this.onMessage('return_to_lobby', (client) => this.handleReturnToLobby(client));
    this.onMessage('update_house_rules', (client, message) => this.handleUpdateHouseRules(client, message));
    this.onMessage('jump_in', (client, message) => this.handleJumpIn(client, message));
    this.onMessage('swap_hand_seven', (client, message) => this.handleSwapHandSeven(client, message));
    this.onMessage('send_emote', (client, message) => this.handleSendEmote(client, message));
    this.onMessage('suggest_card', (client, message) => this.handleSuggestCard(client, message));
    this.onMessage('suggest_color', (client, message) => this.handleSuggestColor(client, message));
    this.onMessage('chat_message', (client, message) => this.handleChatMessage(client, message));
  }

  onAuth(client, options) {
    const token = options?.sessionToken;
    const verified = verifySessionToken(token);
    if (!verified) {
      throw new Error('Sessão inválida ou expirada. Recarregue a página para entrar.');
    }
    return {
      userId: verified.userId,
      isDiscord: verified.isDiscord,
    };
  }

  onJoin(client, options) {
    const playerId = client.auth?.userId;
    if (!playerId) {
      client.leave(4001);
      return;
    }

    const safeName = sanitizePlayerName(options?.name, 'Jogador');
    const safeAvatar = sanitizeAvatarUrl(options?.avatar) || '';

    const dbUser = this.db.getOrCreateUser(playerId, {
      name: safeName,
      avatar: safeAvatar || null,
    });

    const requestedDeck = options?.deckTheme;
    const validOwnedDeck =
      requestedDeck && isValidDeckId(requestedDeck) && this.db.ownsDeck(playerId, requestedDeck)
        ? requestedDeck
        : dbUser?.equippedDeck || 'default';

    // Handle rejoining player (same authenticated userId)
    const existingPlayer = this.state.players.get(playerId);
    if (existingPlayer) {
      // Disconnect stale socket if another tab was open for the same user
      if (existingPlayer.sessionId && existingPlayer.sessionId !== client.sessionId) {
        const oldClient = this.clients.find((c) => c.sessionId === existingPlayer.sessionId);
        if (oldClient) {
          try {
            oldClient.leave(4000);
          } catch (_) {}
        }
      }

      this._clearBotTurnTimer(playerId);
      existingPlayer.sessionId = client.sessionId;
      existingPlayer.isConnected = true;
      existingPlayer.isBot = false;
      existingPlayer.isAfk = false;
      const baseName = this.playerBaseNames.get(playerId) || dbUser?.name || safeName;
      this.playerBaseNames.set(playerId, baseName);
      existingPlayer.name = baseName;
      existingPlayer.deckTheme = validOwnedDeck;
      if (safeAvatar) existingPlayer.avatar = safeAvatar;

      if (!this.state.hostId || this.state.players.get(this.state.hostId)?.isBot) {
        this.state.hostId = playerId;
      }

      this.broadcastAction(`👋 ${existingPlayer.name} reconectou à sala!`, 'success');
      return;
    }

    const player = new PlayerSchema();
    player.id = playerId;
    player.sessionId = client.sessionId;
    player.name = dbUser?.name || safeName;
    player.avatar = dbUser?.avatar || safeAvatar;
    player.deckTheme = validOwnedDeck;
    player.isConnected = true;
    player.isBot = false;

    this.playerBaseNames.set(playerId, player.name);
    this.state.players.set(playerId, player);
    this.state.playerOrder.push(playerId);

    if (!this.state.hostId || this.state.players.get(this.state.hostId)?.isBot) {
      this.state.hostId = playerId;
    }

    this.setMessage(`${player.name} entrou na sala!`, 'info');
  }

  async onLeave(client, consented) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;

    const player = this.state.players.get(playerId);
    if (!player) return;

    if (this.state.phase === 'lobby') {
      this.state.players.delete(playerId);
      this.playerBaseNames.delete(playerId);
      const idx = this.state.playerOrder.indexOf(playerId);
      if (idx !== -1) this.state.playerOrder.splice(idx, 1);

      if (playerId === this.state.hostId) {
        this._reassignHost();
      }
      this.setMessage(`${player.name} saiu da sala.`, 'info');
      return;
    }

    if (this.state.phase === 'finished') {
      player.isConnected = false;
      if (playerId === this.state.hostId) {
        this._reassignHost();
      }
      return;
    }

    // Phase === 'playing'
    const baseName = this.playerBaseNames.get(playerId) || player.name.replace(/\s*\(Bot\)$/, '');
    this.playerBaseNames.set(playerId, baseName);

    if (!consented) {
      player.isConnected = false;
      this.setMessage(`${baseName} perdeu a conexão. Aguardando reconexão...`, 'warning');

      try {
        const reconnection = this.allowReconnection(client, 45);
        // If it's currently their turn (or becomes their turn), schedule temporary bot fallback after 6s
        const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
        if (currentPlayerId === playerId && this.state.pendingActionType === 'seven_swap') {
          this._autoResolveSevenSwap(playerId);
        } else if (currentPlayerId === playerId) {
          this.scheduleBotTurn(playerId, 6000);
        }

        const reconnectedClient = await reconnection;
        // Restored!
        this._clearBotTurnTimer(playerId);
        player.sessionId = reconnectedClient.sessionId;
        player.isConnected = true;
        player.isBot = false;
        player.isAfk = false;
        player.name = baseName;
        this.broadcastAction(`🔄 ${baseName} reconectou!`, 'success');
        return;
      } catch (_) {
        // Reconnection timed out or rejected -> fall through to permanent bot takeover
      }
    }

    // Permanent disconnect during active match -> bot takeover
    player.isConnected = false;
    player.isBot = true;
    player.name = `${baseName} (Bot)`;

    if (playerId === this.state.hostId) {
      this._reassignHost();
    }

    // Check if any connected human remains in the room
    if (this._countConnectedHumans() === 0) {
      this.stopTurnTimer();
      this.clearAllTimers();
      this.setMessage('Todos os jogadores desconectaram.', 'info');
      return;
    }

    this.broadcastAction(`🤖 ${baseName} saiu da partida. Um bot assumiu!`, 'warning');

    if (this.state.pendingActionType === 'seven_swap' && this.state.pendingActionPlayerId === playerId) {
      this._autoResolveSevenSwap(playerId);
      return;
    }

    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (currentPlayerId === playerId) {
      this.scheduleBotTurn(playerId);
    }
  }

  onDispose() {
    this.stopTurnTimer();
    this.clearAllTimers();
  }

  _reassignHost() {
    let nextHost = '';
    for (let i = 0; i < this.state.playerOrder.length; i++) {
      const pid = this.state.playerOrder[i];
      const p = this.state.players.get(pid);
      if (p && !p.isBot && p.isConnected) {
        nextHost = pid;
        break;
      }
    }
    if (!nextHost) {
      this.state.players.forEach((p, pid) => {
        if (!nextHost && !p.isBot) nextHost = pid;
      });
    }
    this.state.hostId = nextHost;
  }

  _countConnectedHumans() {
    let count = 0;
    this.state.players.forEach((p) => {
      if (!p.isBot && p.isConnected) count++;
    });
    return count;
  }

  _allowAction(sessionId, cooldownMs = 150) {
    const now = Date.now();
    const last = this.actionTimestamps.get(sessionId) || 0;
    if (now - last < cooldownMs) return false;
    this.actionTimestamps.set(sessionId, now);
    return true;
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
      timestamp: Date.now(),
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
    const player = this.state.players.get(playerId);

    if (type === 'cardsPlayed') {
      stats.cardsPlayed += val;
      if (player) player.cardsPlayed = stats.cardsPlayed;
    }
    if (type === 'biggestStack' && val > stats.biggestStack) {
      stats.biggestStack = val;
      if (player) player.biggestStack = stats.biggestStack;
    }
    if (type === 'unoCalls') {
      stats.unoCalls += val;
      if (player) player.unoCalls = stats.unoCalls;
    }
  }

  getPlayerIdBySession(sessionId) {
    let foundId = null;
    this.state.players.forEach((player, key) => {
      if (player.sessionId === sessionId) foundId = key;
    });
    return foundId;
  }

  handleUpdateHouseRules(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId || playerId !== this.state.hostId) return;
    if (this.state.phase !== 'lobby') return;

    if (message?.rules && typeof message.rules === 'object') {
      const r = message.rules;
      if (typeof r.jumpIn === 'boolean') this.state.houseRules.jumpIn = r.jumpIn;
      if (typeof r.sevenZero === 'boolean') this.state.houseRules.sevenZero = r.sevenZero;
      if (typeof r.draw4Challenge === 'boolean') this.state.houseRules.draw4Challenge = r.draw4Challenge;
      if (typeof r.blitzTimer === 'boolean') this.state.houseRules.blitzTimer = r.blitzTimer;
      if (typeof r.teamMode === 'boolean') this.state.houseRules.teamMode = r.teamMode;

      this.broadcastAction('⚙️ Regras da sala atualizadas pelo anfitrião!', 'info');
    }
  }

  handleToggleReady(client) {
    if (this.state.phase !== 'lobby') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;
    const player = this.state.players.get(playerId);
    if (!player || player.isBot) return;
    player.isReady = !player.isReady;
  }

  handleSetDeckTheme(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId) return;
    const player = this.state.players.get(playerId);
    const requestedTheme = message?.deckTheme;
    if (!player || !requestedTheme || !isValidDeckId(requestedTheme)) return;

    // Enforce ownership server-side!
    if (!this.db.ownsDeck(playerId, requestedTheme)) {
      client.send('game_action_log', {
        text: 'Você precisa desbloquear este baralho na loja primeiro!',
        type: 'warning',
        timestamp: Date.now(),
      });
      return;
    }

    player.deckTheme = requestedTheme;
    this.db.equipDeck(playerId, requestedTheme);
  }

  handleAddBot(client, message) {
    if (this.state.phase !== 'lobby') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (playerId !== this.state.hostId) return;
    if (this.state.players.size >= this.state.maxPlayers) return;

    const difficulty = ALLOWED_BOT_DIFFICULTIES.has(message?.difficulty) ? message.difficulty : 'medium';
    const existingNames = new Set();
    this.state.players.forEach((p) => existingNames.add(p.name));

    const botId = `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const bot = new PlayerSchema();
    bot.id = botId;
    bot.sessionId = botId;
    bot.name = BotAI.getBotName(existingNames);
    bot.isBot = true;
    bot.isReady = true;
    bot.isConnected = true;
    bot.botDifficulty = difficulty;
    bot.deckTheme = 'default';

    this.state.players.set(botId, bot);
    this.state.playerOrder.push(botId);

    this.setMessage(`${bot.name} entrou na sala!`, 'info');
  }

  handleRemoveBot(client, message) {
    if (this.state.phase !== 'lobby') return;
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
    if (this.state.phase !== 'lobby') return;
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (playerId !== this.state.hostId) return;

    if (this.state.playerOrder.length < 2) {
      this.setMessage('É necessário pelo menos 2 jogadores!', 'error');
      return;
    }

    let allReady = true;
    this.state.players.forEach((player) => {
      if (!player.isBot && !player.isReady) allReady = false;
    });
    if (!allReady) {
      this.setMessage('Nem todos os jogadores estão prontos!', 'error');
      return;
    }

    this._startMatchInternal('O jogo começou! Boa sorte! 🎴');
  }

  handleRestartGame(client) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId || playerId !== this.state.hostId) return;
    if (this.state.phase !== 'finished') return;

    this._startMatchInternal('Nova partida! Boa sorte! 🎴');
  }

  handleReturnToLobby(client) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    if (!playerId || playerId !== this.state.hostId) return;
    if (this.state.phase !== 'finished') return;

    this.stopTurnTimer();
    this.clearAllTimers();
    this.turnDrawnCard = null;
    this.pendingDraw4Challenge = null;
    this.missedTurns.clear();
    this.playerStatsMap.clear();

    // Remove disconnected bot-converted ex-humans if they left permanently, keep original bots & connected humans
    const toRemove = [];
    this.state.players.forEach((player, pid) => {
      if (!player.isConnected && player.isBot) {
        toRemove.push(pid);
      } else {
        player.cards.clear();
        player.cardCount = 0;
        player.hasCalledUno = false;
        player.score = 0;
        player.cardsPlayed = 0;
        player.unoCalls = 0;
        player.biggestStack = 0;
        player.teamId = '';
        player.isAfk = false;
        player.isReady = player.isBot || pid === this.state.hostId;
      }
    });

    for (const pid of toRemove) {
      this.state.players.delete(pid);
      const idx = this.state.playerOrder.indexOf(pid);
      if (idx !== -1) this.state.playerOrder.splice(idx, 1);
    }

    this.state.discardPile.clear();
    this.state.drawPileCount = 0;
    this.state.currentColor = '';
    this.state.winnerId = '';
    this.state.winningTeam = '';
    this.state.stackCount = 0;
    this.state.stackActive = false;
    this.state.pendingActionType = '';
    this.state.pendingActionPlayerId = '';
    this.state.phase = 'lobby';
    this.setMessage('Sala retornou ao lobby.', 'info');
  }

  _startMatchInternal(startMessage) {
    this.stopTurnTimer();
    this.clearAllTimers();
    this.turnDrawnCard = null;
    this.pendingDraw4Challenge = null;
    this.missedTurns.clear();
    this.playerStatsMap.clear();

    this.state.players.forEach((player) => {
      player.cards.clear();
      player.cardCount = 0;
      player.hasCalledUno = false;
      player.score = 0;
      player.cardsPlayed = 0;
      player.unoCalls = 0;
      player.biggestStack = 0;
      player.isAfk = false;
    });

    this.state.phase = 'playing';
    this.game = new UnoGame(this.state, CardSchema);
    this.game.startGame();
    this.startTurnTimer();
    this.setMessage(startMessage, 'success');

    this.checkBotTurn();
  }

  handlePlayCard(client, message) {
    if (this.state.phase !== 'playing' || this._actionLock) return;
    if (!this._allowAction(client.sessionId, 120)) return;

    const playerId = this.getPlayerIdBySession(client.sessionId);
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (!playerId || playerId !== currentPlayerId) return;
    if (this.state.pendingActionType === 'seven_swap') return;

    this._actionLock = true;
    try {
      const cardIds = Array.isArray(message?.cardIds)
        ? message.cardIds
        : message?.cardId
          ? [message.cardId]
          : [];

      // Clear pending +4 challenge if recipient chose to stack another +4
      const prevDraw4Source = this.pendingDraw4Challenge?.sourcePlayerId || null;

      const result = this.game.playCards(playerId, cardIds, message?.chosenColor);
      if (!result.success) {
        if (result.error) {
          client.send('game_action_log', { text: result.error, type: 'warning', timestamp: Date.now() });
        }
        return;
      }

      this.pendingDraw4Challenge = null;
      const player = this.state.players.get(playerId);
      const card = result.card;

      this.resetAfk(playerId);
      if (player.cardCount > 1) {
        player.hasCalledUno = false;
      }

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
        count,
      });

      this.broadcast('card_played', {
        playerId,
        card: { id: card.id, color: card.color, value: card.value },
        cards: result.cards,
        chosenColor: this.state.currentColor,
        deckTheme: player.deckTheme || 'default',
      });

      if (result.didRotateZero) {
        this.broadcastAction('🌀 O 0 fez todas as mãos da mesa rodarem!', 'warning');
        this.broadcast('hands_rotated', {});
      }

      // If human player reached 1 card without calling UNO, schedule bot challenge
      if (!player.isBot && player.cardCount === 1 && !player.hasCalledUno) {
        this.scheduleBotChallengeHuman(playerId);
      }

      this.turnDrawnCard = null;

      // Handle Rule 7 swap pause BEFORE starting next player's turn
      if (result.requiresSevenSwap) {
        if (player.isBot) {
          this._autoResolveSevenSwap(playerId, player.botDifficulty);
          return;
        }
        this._promptHumanSevenSwap(client, playerId);
        this.startTurnTimer();
        return;
      }

      // Handle +4 challenge tracking
      if (card.value === 'wild_draw4' && this.state.houseRules?.draw4Challenge && this.state.phase === 'playing') {
        const nextPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
        const wasBluff = this.game.checkDraw4Bluff(playerId);
        this.pendingDraw4Challenge = {
          sourcePlayerId: playerId,
          targetVictimId: nextPlayerId,
          wasBluff,
          prevSource: prevDraw4Source,
        };
        const nextPlayer = this.state.players.get(nextPlayerId);
        if (nextPlayer && !nextPlayer.isBot) {
          const nextClient = this.clients.find((c) => this.getPlayerIdBySession(c.sessionId) === nextPlayerId);
          if (nextClient) {
            nextClient.send('prompt_challenge_draw4', {
              targetId: playerId,
              targetName: player.name,
              stackCount: this.state.stackCount,
            });
          }
        }
      }

      this.afterTurn();
    } finally {
      this._actionLock = false;
    }
  }

  _promptHumanSevenSwap(client, playerId) {
    const swapTargets = [];
    this.state.playerOrder.forEach((id) => {
      if (id !== playerId) {
        const p = this.state.players.get(id);
        if (p) {
          swapTargets.push({
            id: p.id,
            name: p.name,
            cardCount: p.cardCount,
            isBot: p.isBot,
          });
        }
      }
    });
    client.send('choose_swap_target', {
      validTargets: swapTargets,
      targets: swapTargets,
    });
  }

  _autoResolveSevenSwap(playerId, difficulty = 'medium') {
    const target = BotAI.chooseSevenTarget(this.state, playerId, difficulty);
    if (target) {
      const p1 = this.state.players.get(playerId);
      this.game.completeSevenSwap(playerId, target.id);
      this.broadcastAction(`🔄 ${p1?.name || 'Jogador'} trocou de mão com ${target.name}!`, 'warning');
      this.broadcast('hand_swapped', { player1Id: playerId, player2Id: target.id });
    } else {
      this.state.pendingActionType = '';
      this.state.pendingActionPlayerId = '';
      this.game.nextTurn();
    }
    this.afterTurn();
  }

  handleSwapHandSeven(client, message) {
    if (this.state.phase !== 'playing' || this._actionLock) return;
    if (!this.state.houseRules?.sevenZero) return;

    const playerId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!playerId || !targetId || targetId === playerId) return;

    // Strictly validate that THIS player has a pending Rule 7 swap!
    if (this.state.pendingActionType !== 'seven_swap' || this.state.pendingActionPlayerId !== playerId) {
      return;
    }

    this._actionLock = true;
    try {
      const p1 = this.state.players.get(playerId);
      const p2 = this.state.players.get(targetId);
      if (!p1 || !p2) return;

      const res = this.game.completeSevenSwap(playerId, targetId);
      if (res.success) {
        this.resetAfk(playerId);
        this.broadcastAction(`🔄 ${p1.name} trocou de mão com ${p2.name}!`, 'warning');
        this.broadcast('hand_swapped', { player1Id: playerId, player2Id: targetId });
        this.afterTurn();
      }
    } finally {
      this._actionLock = false;
    }
  }

  handleJumpIn(client, message) {
    if (this.state.phase !== 'playing' || this._actionLock) return;
    if (!this._allowAction(client.sessionId, 150)) return;

    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    if (!player) return;

    const cardId = message?.cardId;
    if (!cardId || typeof cardId !== 'string') return;

    this._actionLock = true;
    try {
      const result = this.game.jumpIn(playerId, cardId);
      if (!result.success) return;

      this.pendingDraw4Challenge = null;
      this.turnDrawnCard = null;
      this.resetAfk(playerId);
      this.trackPlayerStat(playerId, 'cardsPlayed', 1);
      if (player.cardCount > 1) player.hasCalledUno = false;

      const card = result.card;
      this.broadcastAction(
        `⚡ ${player.name} CORTOU a jogada com ${card.value === 'wild' ? 'Coringa' : card.value}!`,
        'warning',
        { type: 'jump_in', playerId, card }
      );

      this.broadcast('card_played', {
        playerId,
        card: { id: card.id, color: card.color, value: card.value },
        cards: [card],
        deckTheme: player.deckTheme || 'default',
      });
      this.broadcast('jump_in_alert', { playerId, playerName: player.name });

      if (result.didRotateZero) {
        this.broadcastAction('🌀 O 0 fez todas as mãos da mesa rodarem!', 'warning');
        this.broadcast('hands_rotated', {});
      }

      if (!player.isBot && player.cardCount === 1 && !player.hasCalledUno) {
        this.scheduleBotChallengeHuman(playerId);
      }

      if (result.requiresSevenSwap) {
        this._promptHumanSevenSwap(client, playerId);
        this.startTurnTimer();
        return;
      }

      this.afterTurn();
    } finally {
      this._actionLock = false;
    }
  }

  handleDrawCard(client) {
    if (this.state.phase !== 'playing' || this._actionLock) return;
    if (!this._allowAction(client.sessionId, 150)) return;

    const playerId = this.getPlayerIdBySession(client.sessionId);
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (!playerId || playerId !== currentPlayerId) return;
    if (this.state.pendingActionType === 'seven_swap') return;

    if (this.turnDrawnCard && this.turnDrawnCard.playerId === playerId) {
      return;
    }

    this._actionLock = true;
    try {
      this.pendingDraw4Challenge = null;
      this.resetAfk(playerId);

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

      if (drawResult.count === 0) {
        this.turnDrawnCard = null;
        this.broadcastAction(`Baralho vazio! ${player.name} passou a vez.`, 'info');
        this.afterTurn();
        return;
      }

      const drawnCard = drawResult.cards[0];
      const canPlayDrawn = drawResult.canPlayDrawn;

      this.turnDrawnCard = {
        playerId,
        cardId: drawnCard?.id,
        canPlay: canPlayDrawn,
      };

      this.broadcastAction(`${player.name} comprou uma carta.`, 'info');

      if (drawnCard) {
        client.send('card_drawn', {
          card: { id: drawnCard.id, color: drawnCard.color, value: drawnCard.value },
          canPlay: canPlayDrawn,
        });
      }
    } finally {
      this._actionLock = false;
    }
  }

  handlePassTurn(client) {
    if (this.state.phase !== 'playing' || this._actionLock) return;
    if (!this._allowAction(client.sessionId, 120)) return;

    const playerId = this.getPlayerIdBySession(client.sessionId);
    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (!playerId || playerId !== currentPlayerId) return;

    if (!this.turnDrawnCard || this.turnDrawnCard.playerId !== playerId) return;

    this._actionLock = true;
    try {
      this.resetAfk(playerId);
      const player = this.state.players.get(playerId);
      this.turnDrawnCard = null;
      this.game.nextTurn();
      this.broadcastAction(`${player.name} passou a vez.`, 'info');
      this.afterTurn();
    } finally {
      this._actionLock = false;
    }
  }

  handleCallUno(client) {
    if (this.state.phase !== 'playing') return;
    if (!this._allowAction(client.sessionId, 200)) return;

    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    if (!player) return;

    this.resetAfk(playerId);

    // 1. Catch any opponent with 1 card who hasn't called UNO
    let vulnerableOpponent = null;
    this.state.players.forEach((p) => {
      if (p.id !== playerId && p.cardCount === 1 && !p.hasCalledUno) {
        vulnerableOpponent = p;
      }
    });

    if (vulnerableOpponent) {
      this._clearUnoTimersFor(vulnerableOpponent.id);
      this.game.forceDrawCards(vulnerableOpponent.id, 2);
      vulnerableOpponent.hasCalledUno = false;

      this.broadcastAction(
        `🚨 ${player.name} pegou ${vulnerableOpponent.name} sem gritar UNO! (+2 cartas)`,
        'warning'
      );
      this.broadcast('uno_penalized', {
        challengerId: playerId,
        targetId: vulnerableOpponent.id,
        challengerName: player.name,
        targetName: vulnerableOpponent.name,
        penaltyCards: 2,
      });
      return;
    }

    // 2. Call UNO for self when holding 1 or 2 cards
    if (player.cardCount <= 2 && !player.hasCalledUno) {
      player.hasCalledUno = true;
      this.trackPlayerStat(playerId, 'unoCalls', 1);
      this._clearUnoTimersFor(playerId);

      this.broadcastAction(`🎉 ${player.name} gritou UNO!`, 'success');
      this.broadcast('uno_called', { playerId });
      return;
    }

    // 3. False UNO penalty
    this.game.forceDrawCards(playerId, 2);
    this.broadcastAction(
      `⚠️ ${player.name} gritou UNO indevidamente e recebeu +2 cartas de penalidade!`,
      'warning'
    );
    this.broadcast('uno_penalized', {
      challengerId: 'system',
      targetId: playerId,
      challengerName: 'Regras do UNO',
      targetName: player.name,
      penaltyCards: 2,
    });
  }

  handleChallengeUno(client, message) {
    if (this.state.phase !== 'playing') return;
    if (!this._allowAction(client.sessionId, 200)) return;

    const challengerId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!challengerId || !targetId || targetId === challengerId) return;

    const target = this.state.players.get(targetId);
    const challenger = this.state.players.get(challengerId);
    if (!target || !challenger) return;

    this.resetAfk(challengerId);

    if (target.cardCount === 1 && !target.hasCalledUno) {
      this._clearUnoTimersFor(targetId);
      this.game.forceDrawCards(targetId, 2);
      target.hasCalledUno = false;

      this.broadcastAction(
        `🚨 ${challenger.name} desafiou ${target.name}! Penalidade: +2 cartas! 😤`,
        'warning'
      );
      this.broadcast('uno_penalized', {
        challengerId,
        targetId,
        targetName: target.name,
        challengerName: challenger.name,
        penaltyCards: 2,
      });
    } else {
      client.send('game_action_log', {
        text: `${target.name} já gritou UNO!`,
        type: 'info',
        timestamp: Date.now(),
      });
    }
  }

  handleChallengeDraw4(client, message) {
    if (this.state.phase !== 'playing' || this._actionLock) return;
    if (!this.state.houseRules?.draw4Challenge) return;

    const challengerId = this.getPlayerIdBySession(client.sessionId);
    const pending = this.pendingDraw4Challenge;
    if (!challengerId || !pending || pending.targetVictimId !== challengerId) return;

    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    if (challengerId !== currentPlayerId) return;

    this._actionLock = true;
    try {
      this.pendingDraw4Challenge = null;
      this.resetAfk(challengerId);

      // Explicit decline to challenge -> draw stacked cards
      if (message?.challenge === false) {
        const drawRes = this.game.drawCards(challengerId, true);
        const challenger = this.state.players.get(challengerId);
        this.broadcastAction(
          `😔 ${challenger?.name || 'Jogador'} aceitou e comprou ${drawRes.count} cartas!`,
          'warning'
        );
        this.afterTurn();
        return;
      }

      this._resolveDraw4Challenge(challengerId, pending);
    } finally {
      this._actionLock = false;
    }
  }

  _resolveDraw4Challenge(challengerId, pending) {
    const challenger = this.state.players.get(challengerId);
    const target = this.state.players.get(pending.sourcePlayerId);
    if (!challenger || !target) return;

    const wasBluff = Boolean(pending.wasBluff);

    if (wasBluff) {
      // Bluff caught! +4 player draws 4 (or stackCount) and challenger keeps their turn
      const penalty = Math.max(4, this.state.stackCount || 4);
      this.game.forceDrawCards(pending.sourcePlayerId, penalty);
      this.state.stackCount = 0;
      this.state.stackActive = false;
      this.broadcastAction(
        `🎭 ${challenger.name} desafiou o +4 de ${target.name} e estava certo! ${target.name} compra ${penalty} cartas!`,
        'warning'
      );
    } else {
      // Legitimate +4! Challenger draws stack + 2 penalty and loses turn
      const penalty = Math.max(4, this.state.stackCount || 4) + 2;
      this.game.forceDrawCards(challengerId, penalty);
      this.state.stackCount = 0;
      this.state.stackActive = false;
      this.game.nextTurn();
      this.broadcastAction(
        `✅ ${challenger.name} desafiou o +4 mas era legítimo! ${challenger.name} compra ${penalty} cartas de penalidade!`,
        'warning'
      );
    }

    this.broadcast('draw4_challenged', {
      challengerId,
      targetId: pending.sourcePlayerId,
      challengerName: challenger.name,
      targetName: target.name,
      wasBluff,
    });

    this.afterTurn();
  }

  handleSendEmote(client, message) {
    const playerId = this.getPlayerIdBySession(client.sessionId);
    const player = this.state.players.get(playerId);
    const emote = message?.emote;
    if (!player || !emote || !ALLOWED_EMOTES.has(emote)) return;

    const now = Date.now();
    const lastEmote = this.emoteCooldowns.get(client.sessionId) || 0;
    if (now - lastEmote < 1200) return;
    this.emoteCooldowns.set(client.sessionId, now);

    this.resetAfk(playerId);
    this.broadcast('player_emote', {
      playerId,
      playerName: player.name,
      emote,
    });
  }

  sendTeamAction(teamId, text, type = 'info', meta = {}) {
    this.clients.forEach((c) => {
      const pId = this.getPlayerIdBySession(c.sessionId);
      const player = pId ? this.state.players.get(pId) : null;
      if (player && player.teamId === teamId) {
        c.send('game_action_log', {
          text,
          type,
          meta: { ...meta, private: true, teamOnly: true },
          timestamp: Date.now(),
        });
      }
    });
  }

  handleSuggestCard(client, message) {
    if (this.state.phase !== 'playing') return;
    if (!this._allowAction(client.sessionId, 500)) return;

    const senderId = this.getPlayerIdBySession(client.sessionId);
    const targetId = message?.targetId;
    if (!senderId || !targetId || senderId === targetId) return;

    const sender = this.state.players.get(senderId);
    const target = this.state.players.get(targetId);
    if (!sender || !target) return;
    if (!this.state.houseRules?.teamMode || !sender.teamId || sender.teamId !== target.teamId) return;

    // Verify card actually belongs to target partner
    const card = target.cards.find((c) => c.id === message?.cardId);
    if (!card) return;

    this.resetAfk(senderId);
    const cardName = sanitizePlayerName(message?.cardName || `${card.color} ${card.value}`, 40);

    this.sendTeamAction(
      sender.teamId,
      `💡 ${sender.name} sugeriu que ${target.name} jogue ${cardName}!`,
      'info'
    );

    const targetClient = this.clients.find((c) => this.getPlayerIdBySession(c.sessionId) === targetId);
    if (targetClient) {
      targetClient.send('partner_card_suggested', {
        senderId,
        senderName: sender.name,
        targetId,
        targetName: target.name,
        cardId: card.id,
        cardName,
      });
    }

    client.send('partner_card_suggested_confirm', {
      targetName: target.name,
      cardName,
    });
  }

  handleSuggestColor(client, message) {
    if (this.state.phase !== 'playing') return;
    if (!this.state.houseRules?.teamMode) return;
    if (!this._allowAction(client.sessionId, 500)) return;

    const { targetId, suggestedColor } = message || {};
    if (!['red', 'blue', 'green', 'yellow'].includes(suggestedColor)) return;

    const senderId = this.getPlayerIdBySession(client.sessionId);
    const sender = senderId ? this.state.players.get(senderId) : null;
    const target = targetId ? this.state.players.get(targetId) : null;
    if (!sender || !target || senderId === targetId) return;
    if (!sender.teamId || sender.teamId !== target.teamId) return;

    const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo' };
    const colorName = colorNames[suggestedColor];

    const targetClient = this.clients.find((c) => this.getPlayerIdBySession(c.sessionId) === targetId);
    if (targetClient) {
      targetClient.send('partner_color_suggested', {
        senderId,
        senderName: sender.name,
        suggestedColor,
        colorName,
      });
    }

    client.send('game_action_log', {
      text: `🎨 Sugeriste ${colorName} para ${target.name}!`,
      type: 'info',
      meta: { private: true, teamOnly: true },
      timestamp: Date.now(),
    });
  }

  handleChatMessage(client, message) {
    const senderId = this.getPlayerIdBySession(client.sessionId);
    const sender = senderId ? this.state.players.get(senderId) : null;
    if (!sender || sender.isBot) return;

    const cleanText = typeof message?.text === 'string' ? message.text.trim().slice(0, 150) : '';
    if (!cleanText) return;

    const now = Date.now();
    const lastMsg = this.chatCooldowns.get(client.sessionId) || 0;
    if (now - lastMsg < 900) return;
    this.chatCooldowns.set(client.sessionId, now);

    const channel = message?.channel === 'team' ? 'team' : 'all';
    const msgData = {
      senderId,
      senderName: sender.name,
      senderAvatar: sender.avatar,
      text: cleanText,
      channel,
      timestamp: Date.now(),
    };

    if (channel === 'team' && this.state.houseRules?.teamMode && sender.teamId) {
      this.clients.forEach((c) => {
        const pId = this.getPlayerIdBySession(c.sessionId);
        const player = pId ? this.state.players.get(pId) : null;
        if (player && player.teamId === sender.teamId) {
          c.send('chat_message', msgData);
        }
      });
    } else {
      msgData.channel = 'all';
      this.broadcast('chat_message', msgData);
    }
  }

  afterTurn() {
    this.turnDrawnCard = null;
    if (this.state.phase === 'finished') {
      this.pendingDraw4Challenge = null;
      this.stopTurnTimer();
      this.clearAllTimers();

      const winner = this.state.players.get(this.state.winnerId);
      const isTeam = Boolean(this.state.houseRules?.teamMode);
      const winningTeam = this.state.winningTeam;

      if (isTeam && winningTeam) {
        this.broadcastAction(`🏆 A Dupla da Equipe ${winningTeam} Venceu o Jogo! Parabéns! 🎉`, 'success');
      } else if (winner) {
        this.broadcastAction(`🏆 ${winner.name} venceu a partida! Parabéns! 🎉`, 'success');
      }

      const sortedPlayers = [];
      this.state.players.forEach((p) => sortedPlayers.push(p));
      sortedPlayers.sort((a, b) => a.cardCount - b.cardCount);

      try {
        this.db.recordMatchHistory({
          roomCode: this.state.roomCode,
          mode: isTeam ? 'team_2v2' : 'solo',
          winnerId: this.state.winnerId,
          winningTeam: winningTeam || '',
          playerCount: sortedPlayers.length,
        });
      } catch (err) {
        console.error('[UnoRoom] Erro ao registrar match_history:', err);
      }

      sortedPlayers.forEach((p, idx) => {
        if (!p.isBot) {
          const isWinner = isTeam ? p.teamId === winningTeam : p.id === this.state.winnerId;
          const baseCoins = isWinner ? 150 : isTeam ? 40 : idx === 1 ? 60 : 30;
          const stats = this.playerStatsMap.get(p.id) || { cardsPlayed: 0, biggestStack: 0, unoCalls: 0 };

          const cardBonus = Math.min(25, (stats.cardsPlayed || 0) * 2);
          const stackBonus = (stats.biggestStack || 0) >= 2 ? stats.biggestStack * 5 : 0;
          const unoBonus = (stats.unoCalls || 0) > 0 ? 15 : 0;
          const individualBonus = cardBonus + stackBonus + unoBonus;
          const totalCoins = baseCoins + individualBonus;

          const updatedUser = this.db.recordGameStats(p.id, isWinner, totalCoins, stats);

          const targetClient = this.clients.find((c) => this.getPlayerIdBySession(c.sessionId) === p.id);
          if (targetClient) {
            targetClient.send('game_rewards', {
              isWinner,
              baseCoins,
              individualBonus,
              totalCoins,
              newBalance: updatedUser?.coins ?? null,
              stats,
            });
          }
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
    if (this.state.phase !== 'playing') return;

    // If waiting on Rule 7 swap target selection, auto-resolve so game never stalls
    if (this.state.pendingActionType === 'seven_swap' && this.state.pendingActionPlayerId) {
      this._autoResolveSevenSwap(this.state.pendingActionPlayerId);
      return;
    }

    const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
    const player = this.state.players.get(currentPlayerId);
    if (!player) return;

    this.pendingDraw4Challenge = null;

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

    if (player && (player.isBot || !player.isConnected)) {
      this.scheduleBotTurn(currentPlayerId);
    }
  }

  _clearBotTurnTimer(playerId) {
    if (this.botTurnTimers.has(playerId)) {
      this.botTurnTimers.get(playerId).clear();
      this.botTurnTimers.delete(playerId);
    }
  }

  scheduleBotTurn(botId, overrideDelay = null) {
    this._clearBotTurnTimer(botId);

    const player = this.state.players.get(botId);
    const difficulty = player?.botDifficulty || 'medium';
    const isBlitz = Boolean(this.state.houseRules?.blitzTimer);
    const delay = overrideDelay !== null ? overrideDelay : BotAI.getDelay(isBlitz);

    const timer = this.clock.setTimeout(() => {
      this.botTurnTimers.delete(botId);
      if (this.state.phase !== 'playing') return;
      if (this.state.pendingActionType === 'seven_swap') return;

      const currentPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
      if (currentPlayerId !== botId) return;

      const botPlayer = this.state.players.get(botId);
      if (!botPlayer) return;

      // If bot was just hit with a +4 and Draw 4 Challenge is active, consider challenging
      if (
        this.pendingDraw4Challenge &&
        this.pendingDraw4Challenge.targetVictimId === botId &&
        this.state.houseRules?.draw4Challenge
      ) {
        const pending = this.pendingDraw4Challenge;
        const willChallenge = BotAI.shouldChallengeDraw4(this.state, pending.sourcePlayerId, difficulty);
        if (willChallenge) {
          this.pendingDraw4Challenge = null;
          this._resolveDraw4Challenge(botId, pending);
          return;
        }
      }

      this.pendingDraw4Challenge = null;
      const result = BotAI.playTurn(this.game, this.state, botId, difficulty);

      if (result.action === 'play') {
        const card = result.card;
        const count = result.cards ? result.cards.length : 1;
        this.trackPlayerStat(botId, 'cardsPlayed', count);
        this.trackPlayerStat(botId, 'biggestStack', count);

        let msg =
          count > 1
            ? `${botPlayer.name} jogou ${count} cartas empilhadas!`
            : result.playedDrawnCard
              ? `${botPlayer.name} comprou e jogou ${card.value === 'wild' ? 'Coringa' : card.value}!`
              : `${botPlayer.name} jogou uma carta.`;
        if (card.value === 'skip') msg = `${botPlayer.name} pulou! ⊘`;
        else if (card.value === 'reverse') msg = `${botPlayer.name} inverteu! ⟲`;
        else if (card.value === 'draw2') msg = `${botPlayer.name} jogou +2! (${this.state.stackCount} acumulados) 😈`;
        else if (card.value === 'wild_draw4')
          msg = `${botPlayer.name} jogou +4! (${this.state.stackCount} acumulados) 🔥`;

        if (botPlayer.cardCount > 1) {
          botPlayer.hasCalledUno = false;
        }

        this.broadcastAction(msg, 'info', {
          type: 'card_played',
          playerId: botId,
          card: { id: card.id, color: card.color, value: card.value },
          count,
        });
        this.broadcast('card_played', {
          playerId: botId,
          card: { id: card.id, color: card.color, value: card.value },
          cards: result.cards,
          chosenColor: result.chosenColor || this.state.currentColor,
          deckTheme: botPlayer.deckTheme || 'default',
        });

        if (result.didRotateZero) {
          this.broadcastAction('🌀 O 0 fez todas as mãos da mesa rodarem!', 'warning');
          this.broadcast('hands_rotated', {});
        }

        if (result.requiresSevenSwap) {
          this._autoResolveSevenSwap(botId, difficulty);
          return;
        }

        // If bot played +4 on a human next, notify for challenge
        if (
          card.value === 'wild_draw4' &&
          this.state.houseRules?.draw4Challenge &&
          this.state.phase === 'playing'
        ) {
          const nextPlayerId = this.state.playerOrder[this.state.currentPlayerIndex];
          const wasBluff = this.game.checkDraw4Bluff(botId);
          this.pendingDraw4Challenge = {
            sourcePlayerId: botId,
            targetVictimId: nextPlayerId,
            wasBluff,
          };
          const nextPlayer = this.state.players.get(nextPlayerId);
          if (nextPlayer && !nextPlayer.isBot) {
            const nextClient = this.clients.find((c) => this.getPlayerIdBySession(c.sessionId) === nextPlayerId);
            if (nextClient) {
              nextClient.send('prompt_challenge_draw4', {
                targetId: botId,
                targetName: botPlayer.name,
                stackCount: this.state.stackCount,
              });
            }
          }
        }

        if (botPlayer.cardCount === 1 && !botPlayer.hasCalledUno) {
          this.scheduleBotUnoShout(botId, difficulty);
        }
      } else {
        if (botPlayer.cardCount > 1) {
          botPlayer.hasCalledUno = false;
        }
        this.broadcastAction(`${botPlayer.name} comprou carta e passou a vez.`, 'info');
      }

      this.afterTurn();
    }, delay);

    this.botTurnTimers.set(botId, timer);
  }

  scheduleBotUnoShout(botId, difficulty = 'medium') {
    if (this.botUnoTimers.has(botId)) {
      this.botUnoTimers.get(botId).clear();
      this.botUnoTimers.delete(botId);
    }

    const delay = Math.floor(Math.random() * 1700) + 2500;
    const forgetChance = difficulty === 'easy' ? 0.45 : difficulty === 'medium' ? 0.25 : 0.1;

    const timer = this.clock.setTimeout(() => {
      this.botUnoTimers.delete(botId);
      if (this.state.phase !== 'playing') return;
      const bot = this.state.players.get(botId);
      if (!bot || bot.cardCount !== 1 || bot.hasCalledUno) return;

      if (Math.random() > forgetChance) {
        bot.hasCalledUno = true;
        this.trackPlayerStat(botId, 'unoCalls', 1);
        this.setMessage(`${bot.name} gritou UNO! 🤖`, 'success');
        this.broadcast('uno_called', { playerId: botId });
      } else {
        this.setMessage(`👀 ${bot.name} esqueceu de gritar UNO! Desafie-o agora!`, 'warning');
      }
    }, delay);

    this.botUnoTimers.set(botId, timer);
  }

  scheduleBotChallengeHuman(humanPlayerId) {
    if (this.humanChallengeTimers.has(humanPlayerId)) {
      this.humanChallengeTimers.get(humanPlayerId).clear();
      this.humanChallengeTimers.delete(humanPlayerId);
    }

    const delay = Math.floor(Math.random() * 1500) + 3500;
    const timer = this.clock.setTimeout(() => {
      this.humanChallengeTimers.delete(humanPlayerId);
      if (this.state.phase !== 'playing') return;
      const human = this.state.players.get(humanPlayerId);
      if (!human || human.cardCount !== 1 || human.hasCalledUno) return;

      const bots = [];
      this.state.players.forEach((p) => {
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
        penaltyCards: 2,
      });
    }, delay);

    this.humanChallengeTimers.set(humanPlayerId, timer);
  }

  _clearUnoTimersFor(playerId) {
    if (this.botUnoTimers.has(playerId)) {
      this.botUnoTimers.get(playerId).clear();
      this.botUnoTimers.delete(playerId);
    }
    if (this.humanChallengeTimers.has(playerId)) {
      this.humanChallengeTimers.get(playerId).clear();
      this.humanChallengeTimers.delete(playerId);
    }
  }

  clearAllTimers() {
    this.botUnoTimers.forEach((t) => t.clear());
    this.botUnoTimers.clear();
    this.humanChallengeTimers.forEach((t) => t.clear());
    this.humanChallengeTimers.clear();
    this.botTurnTimers.forEach((t) => t.clear());
    this.botTurnTimers.clear();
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

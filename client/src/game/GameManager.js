import { createCardElement } from './CardRenderer.js';
import {
  animateCardPlay,
  animateUnoCall,
  animateSkip,
  animateReverse,
  animateDrawPenalty,
  animateChallengePenalty,
  flyCardToCenter,
  flyCardFromDeck,
  showCardPlayedBanner,
  animateLawRoom,
  animateGalaxyImpact,
  animateFirebirdStar,
  animateGyojinKarate,
  animateSogekingWild
} from './AnimationManager.js';
import { SoundManager } from '../audio/SoundManager.js';
import CoinManager from './CoinManager.js';
import Shop from '../ui/Shop.js';

export class GameManager {
  constructor(container, room, localPlayerId) {
    this.container = container;
    this.room = room;
    this.localPlayerId = localPlayerId;
    this.soundManager = SoundManager.getInstance();
    this.coinManager = CoinManager.getInstance();
    this.pendingWildCardIds = null;
    this.lastMessage = '';
    this.lastTopCardId = null;
    this.selectedCardOrder = [];
    this.drawnCardInfo = null;

    // Apply equipped deck theme sounds
    this.soundManager.setDeckTheme(this.coinManager.getEquippedDeck());

    this.buildDOM();
    this.attachListeners();
    this.updateGameView(this.room.state);
  }

  buildDOM() {
    const equippedDeck = this.coinManager.getEquippedDeck();
    const drawLogoHtml = equippedDeck === 'onepiece'
      ? `<img src="/themes/onepiece/logo.png" class="draw-pile-op-logo" alt="One Piece" style="max-width: 65px; max-height: 40px; object-fit: contain; filter: drop-shadow(0 2px 5px rgba(0,0,0,0.8));" />`
      : `<span class="draw-pile-text">UNO</span>`;

    this.container.innerHTML = `
      <div class="game-table" id="game-table">
        <!-- Corner Felt Cards (Matching Lobby) -->
        <div class="felt-corner-card top-left"></div>
        <div class="felt-corner-card top-right"></div>
        <div class="felt-corner-card bottom-left"></div>
        <div class="felt-corner-card bottom-right"></div>

        <button id="btn-game-shop" class="game-shop-btn" title="Loja de Baralhos">
          <span class="coin-icon">🪙</span>
          <span id="game-coin-display">${this.coinManager.getBalance()}</span>
          <span class="game-shop-tag">Loja</span>
        </button>

        <div class="table-3d-wrapper">
          <div class="table-surface">
            <div class="table-rail"></div>
            <div class="table-felt">
              <div class="table-spotlight"></div>
              <div class="center-area">
                <div id="direction-indicator"></div>
                <div class="discard-pile-wrap">
                  <div id="color-ring" class="color-ring"></div>
                  <div id="discard-pile" class="discard-pile"></div>
                </div>
                <div id="draw-pile" class="draw-pile ${equippedDeck === 'onepiece' ? 'theme-onepiece' : ''}" title="Comprar Carta (Clique para comprar)">
                  <div class="draw-pile-label">
                    ${drawLogoHtml}
                    <span id="draw-count" class="draw-count">0</span>
                  </div>
                </div>
                <div id="stack-count" class="hidden"></div>
              </div>
            </div>
          </div>
        </div>

        <div id="opponents-area" class="opponents-area"></div>

        <!-- Multi-card stack play bar -->
        <div id="stack-play-bar" class="stack-play-bar hidden">
          <button id="btn-play-stacked" class="btn-play-stacked">
            ⚡ Jogar <span id="stack-card-count">2</span> Cartas Empilhadas
          </button>
          <button id="btn-cancel-stacked" class="btn-cancel-stacked" title="Cancelar seleção">✕</button>
        </div>

        <!-- Sleek compact Drawn Card HUD (does not block the table or hand) -->
        <div id="drawn-card-hud" class="drawn-card-hud hidden">
          <div class="drawn-hud-preview">
            <span class="drawn-hud-label">Comprada:</span>
            <div id="drawn-hud-card-mini" class="drawn-hud-card-mini"></div>
            <span id="drawn-hud-card-name" class="drawn-hud-card-name"></span>
          </div>
          <div class="drawn-hud-actions">
            <button id="btn-hud-play" class="btn-hud-play hidden">⚡ Jogar</button>
            <button id="btn-hud-pass" class="btn-hud-pass">⏭️ Passar a Vez</button>
            <button id="btn-hud-dismiss" class="btn-hud-dismiss" title="Fechar aviso e manter na mão">✕</button>
          </div>
        </div>

        <div id="local-player-area" class="local-player-area">
          <div id="local-info" class="local-info"></div>
          <div id="local-hand" class="hand"></div>
        </div>

        <!-- Dedicated UNO Action HUD -->
        <div id="uno-action-hud" class="uno-action-hud">
          <button id="btn-uno" class="uno-btn disabled" title="Gritar UNO!">
            <span class="uno-btn-text">UNO!</span>
          </button>
          <button id="btn-challenge-uno" class="challenge-uno-btn hidden" title="Contestar quem esqueceu de gritar UNO!">
            <span class="challenge-icon">🚨</span>
            <span class="challenge-text">CONTESTAR UNO! (+2)</span>
          </button>
        </div>

        <div id="turn-timer" class="turn-timer-display"></div>

        <!-- Enhanced Color Picker Overlay -->
        <div id="color-picker" class="color-picker-overlay hidden">
          <div class="color-picker-content">
            <div class="uno-pill-badge">UNO</div>
            <h2 id="color-picker-title">Escolha uma cor</h2>
            <div class="color-wheel" id="color-wheel">
              <div class="color-option red" data-color="red" title="Vermelho"></div>
              <div class="color-option blue" data-color="blue" title="Azul"></div>
              <div class="color-option green" data-color="green" title="Verde"></div>
              <div class="color-option yellow" data-color="yellow" title="Amarelo"></div>
            </div>
            <button id="btn-cancel-color" class="btn-cancel-color" title="Cancelar troca de cor">✕ Cancelar Jogada</button>
          </div>
        </div>
      </div>
    `;

    // Draw pile click
    this.container.querySelector('#draw-pile').addEventListener('click', () => {
      const state = this.room.state;
      const currentPlayerId = state.playerOrder[state.currentPlayerIndex];
      if (currentPlayerId === this.localPlayerId) {
        if (this.drawnCardInfo) {
          this.showToast('Você já comprou uma carta nesta rodada! Jogue da sua mão ou passe a vez.', 'warning');
          return;
        }
        const handEl = this.container.querySelector('#local-hand');
        if (handEl) {
          flyCardFromDeck({ targetRect: handEl.getBoundingClientRect(), container: this.container });
        }
        this.room.send('draw_card');
        this.soundManager.playDrawSound();
        this.selectedCardOrder = [];
        this.updateStackPlayBar();
      }
    });

    // Drawn card HUD buttons
    const btnHudPlay = this.container.querySelector('#btn-hud-play');
    if (btnHudPlay) {
      btnHudPlay.addEventListener('click', () => {
        if (this.drawnCardInfo && this.drawnCardInfo.canPlay) {
          const cardToPlay = this.drawnCardInfo.card;
          this.hideDrawnCardHud();
          this.playCard(cardToPlay);
        }
      });
    }

    const btnHudPass = this.container.querySelector('#btn-hud-pass');
    if (btnHudPass) {
      btnHudPass.addEventListener('click', () => {
        this.hideDrawnCardHud();
        this.room.send('pass_turn');
        this.soundManager.playTurnSound();
      });
    }

    const btnHudDismiss = this.container.querySelector('#btn-hud-dismiss');
    if (btnHudDismiss) {
      btnHudDismiss.addEventListener('click', () => {
        // Just hide the HUD bar, player can still play or stack from hand
        const hud = this.container.querySelector('#drawn-card-hud');
        if (hud) hud.classList.add('hidden');
      });
    }

    // UNO button
    this.container.querySelector('#btn-uno').addEventListener('click', () => {
      const localPlayer = this.room.state.players.get(this.localPlayerId);
      if (localPlayer && localPlayer.cardCount <= 2 && !localPlayer.hasCalledUno) {
        this.room.send('call_uno');
        this.soundManager.playUnoSound();
      }
    });

    // Challenge UNO button
    this.container.querySelector('#btn-challenge-uno').addEventListener('click', (e) => {
      const targetId = e.currentTarget.dataset.targetId;
      if (targetId) {
        this.room.send('challenge_uno', { targetId });
        this.soundManager.playTurnSound();
      }
    });

    // Stacked Play button
    this.container.querySelector('#btn-play-stacked').addEventListener('click', () => {
      if (this.selectedCardOrder.length > 0) {
        const count = this.selectedCardOrder.length;
        if (count === 1) {
          const state = this.room.state;
          const localPlayer = state.players.get(this.localPlayerId);
          const topCard = state.discardPile.length > 0
            ? state.discardPile[state.discardPile.length - 1]
            : null;
          const singleCard = localPlayer?.cards.find(c => c.id === this.selectedCardOrder[0]);
          if (singleCard && !this.canPlayLocally(singleCard, topCard, state.currentColor, state.stackActive)) {
            this.showToast('Selecione outra carta de mesmo símbolo que combine com a mesa!', 'warning');
            return;
          }
        }
        this.playSelectedCards([...this.selectedCardOrder]);
      }
    });

    // Cancel Stacked button
    this.container.querySelector('#btn-cancel-stacked').addEventListener('click', () => {
      this.selectedCardOrder = [];
      this.updateStackPlayBar();
      this.updateGameView(this.room.state);
    });

    // Color picker options with smooth flood transition
    this.container.querySelectorAll('.color-option').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const color = e.target.dataset.color;
        this.handleColorOptionClick(color);
      });
    });

    // Cancel Color Picker button
    const cancelColorBtn = this.container.querySelector('#btn-cancel-color');
    if (cancelColorBtn) {
      cancelColorBtn.addEventListener('click', () => {
        this.container.querySelector('#color-picker').classList.add('hidden');
        this.pendingWildCardIds = null;
        this.selectedCardOrder = [];
        this.updateStackPlayBar();
        this.updateGameView(this.room.state);
      });
    }

    // Shop button
    const shopBtn = this.container.querySelector('#btn-game-shop');
    if (shopBtn) {
      shopBtn.addEventListener('click', () => {
        const shop = new Shop(this.container, this.coinManager, () => {
          this.updateCoinDisplay();
          this.soundManager.setDeckTheme(this.coinManager.getEquippedDeck());
          this.updateGameView(this.room.state);
        });
        shop.show();
      });
    }
  }

  handleColorOptionClick(chosenColor) {
    const wheel = this.container.querySelector('#color-wheel');
    const title = this.container.querySelector('#color-picker-title');
    const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo' };

    if (wheel) {
      wheel.classList.add(`flood-${chosenColor}`);
    }
    if (title) {
      title.textContent = `Cor Selecionada: ${colorNames[chosenColor] || chosenColor}!`;
    }

    this.soundManager.playCardSound();

    setTimeout(() => {
      if (wheel) {
        wheel.classList.remove('flood-red', 'flood-blue', 'flood-green', 'flood-yellow');
      }
      if (title) {
        title.textContent = 'Escolha uma cor';
      }
      this.submitPlayWildCard(chosenColor);
    }, 360);
  }

  updateCoinDisplay() {
    const coinEl = this.container.querySelector('#game-coin-display');
    if (coinEl) {
      coinEl.textContent = this.coinManager.getBalance();
    }
  }

  attachListeners() {
    this.room.onMessage('card_played', (data) => {
      this.soundManager.playCardSound();

      const player = this.room.state.players.get(data.playerId);
      const playerName = player ? player.name : (data.playerId === this.localPlayerId ? 'Você' : 'Jogador');
      const avatarUrl = player ? player.avatar : null;
      const count = data.cards ? data.cards.length : 1;

      // Show readable Card Played Announcement Banner
      if (data.card) {
        showCardPlayedBanner(this.container, playerName, avatarUrl, data.card, count);
      }

      // Trigger 3D flight animation if card was played by opponent
      if (data.playerId !== this.localPlayerId) {
        const oppSlot = this.container.querySelector(`.opponent-slot[data-player-id="${data.playerId}"]`);
        const startRect = oppSlot ? oppSlot.getBoundingClientRect() : null;
        if (startRect && data.card) {
          const cardTheme = data.deckTheme || 'default';
          const flyingCards = (data.cards || [data.card]).map(c => ({
            ...c,
            deckTheme: cardTheme
          }));
          flyCardToCenter({
            startRect,
            card: { ...data.card, deckTheme: cardTheme },
            cards: flyingCards,
            container: this.container
          });
        }
      }

      if (data.card) {
        const player = this.room.state.players.get(data.playerId);
        const playerName = player ? player.name : (data.playerId === this.localPlayerId ? 'Você' : 'Jogador');
        const themeId = data.deckTheme || (player ? player.deckTheme : 'default') || this.coinManager.getEquippedDeck();

        if (themeId === 'onepiece') {
          if (data.card.value === 'reverse') {
            this.soundManager.playLawRoomSound();
            animateLawRoom(this.container, playerName);
          } else if (data.card.value === 'draw2') {
            this.soundManager.playGalaxyImpactSound();
            animateGalaxyImpact(this.container, playerName, data.cards ? data.cards.length * 2 : 2);
          } else if (data.card.value === 'wild_draw4') {
            this.soundManager.playFirebirdStarSound();
            animateFirebirdStar(this.container, playerName, data.cards ? data.cards.length * 4 : 4);
          } else if (data.card.value === 'skip') {
            this.soundManager.playWaterSplashSound();
            animateGyojinKarate(this.container, playerName);
          } else if (data.card.value === 'wild') {
            this.soundManager.playSniperLockSound();
            animateSogekingWild(this.container, playerName, data.chosenColor);
          }
        } else {
          if (data.card.value === 'skip') {
            this.soundManager.playSkipSound();
            animateSkip(this.container);
          } else if (data.card.value === 'reverse') {
            this.soundManager.playReverseSound();
            animateReverse(this.container);
          } else if (data.card.value === 'draw2') {
            this.soundManager.playDrawPenaltySound();
            animateDrawPenalty(this.container, data.cards ? data.cards.length * 2 : 2);
          } else if (data.card.value === 'wild_draw4') {
            this.soundManager.playDrawPenaltySound();
            animateDrawPenalty(this.container, data.cards ? data.cards.length * 4 : 4);
          }
        }
      }
    });

    this.room.onMessage('uno_called', (data) => {
      this.soundManager.playUnoSound();
      const player = this.room.state.players.get(data.playerId);
      animateUnoCall(this.container, player ? player.name : 'Alguém');
    });

    this.room.onMessage('uno_penalized', (data) => {
      this.soundManager.playDrawPenaltySound();
      animateChallengePenalty(this.container, data.challengerName, data.targetName);
    });

    this.room.onMessage('card_drawn', (data) => {
      this.handleCardDrawn(data);
    });
  }

  handleCardDrawn(data) {
    this.drawnCardInfo = data;
    this.selectedCardOrder = [];
    this.updateStackPlayBar();

    const hud = this.container.querySelector('#drawn-card-hud');
    const mini = this.container.querySelector('#drawn-hud-card-mini');
    const nameEl = this.container.querySelector('#drawn-hud-card-name');
    const btnPlay = this.container.querySelector('#btn-hud-play');

    if (hud && data.card) {
      if (mini) {
        mini.className = `drawn-hud-card-mini ${data.card.color}`;
        mini.textContent = this.getCardSymbol(data.card.value);
      }

      const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo', wild: 'Coringa' };
      const colorName = colorNames[data.card.color] || data.card.color;
      if (nameEl) {
        nameEl.textContent = `${this.getCardName(data.card)} (${colorName})`;
      }

      if (btnPlay) {
        if (data.canPlay) {
          btnPlay.disabled = false;
          btnPlay.classList.remove('hidden');
          btnPlay.innerHTML = `⚡ Jogar ${this.getCardName(data.card)}`;
        } else {
          btnPlay.disabled = true;
          btnPlay.classList.add('hidden');
        }
      }

      hud.classList.remove('hidden');
      this.soundManager.playTurnSound();

      if (data.canPlay) {
        this.showToast('Carta comprada! Jogue-a, jogue outra da mão ou passe a vez.', 'success');
      } else {
        this.showToast('Carta comprada guardada na mão.', 'info');
      }
    }

    const state = this.room.state;
    const localPlayer = state.players.get(this.localPlayerId);
    const topCard = state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null;
    this.renderHand(localPlayer, true, state, topCard);
  }

  hideDrawnCardHud() {
    this.drawnCardInfo = null;
    const hud = this.container.querySelector('#drawn-card-hud');
    if (hud) hud.classList.add('hidden');
  }

  getCardSymbol(value) {
    switch (value) {
      case 'skip': return '⊘';
      case 'reverse': return '⟲';
      case 'draw2': return '+2';
      case 'wild': return '★';
      case 'wild_draw4': return '+4';
      default: return value;
    }
  }

  getCardName(card) {
    if (!card) return '';
    switch (card.value) {
      case 'skip': return 'Bloqueio';
      case 'reverse': return 'Inverter';
      case 'draw2': return '+2';
      case 'wild': return 'Coringa';
      case 'wild_draw4': return '+4';
      default: return `Número ${card.value}`;
    }
  }

  updateGameView(state) {
    if (!state || state.phase !== 'playing') return;

    this.updateCoinDisplay();

    const currentPlayerId = state.playerOrder[state.currentPlayerIndex];
    const isMyTurn = currentPlayerId === this.localPlayerId;
    const localPlayer = state.players.get(this.localPlayerId);

    // Auto-dismiss color picker, drawn card HUD, and reset stack selection if turn passes or times out
    if (!isMyTurn) {
      this.hideDrawnCardHud();
      const picker = this.container.querySelector('#color-picker');
      if (picker && !picker.classList.contains('hidden')) {
        picker.classList.add('hidden');
        this.pendingWildCardIds = null;
      }
      if (this.selectedCardOrder.length > 0) {
        this.selectedCardOrder = [];
        this.updateStackPlayBar();
      }
    }

    // Render stacked discard pile (only if discard changed)
    const topCard = state.discardPile.length > 0
      ? state.discardPile[state.discardPile.length - 1]
      : null;
    const discardKey = `${state.discardPile.length}_${topCard?.id || ''}_${topCard?.color || ''}_${topCard?.value || ''}`;
    if (this._lastDiscardKey !== discardKey) {
      this._lastDiscardKey = discardKey;
      this.renderDiscardPile(state.discardPile);
    }

    // Update draw pile count
    const drawCountEl = this.container.querySelector('#draw-count');
    if (drawCountEl && drawCountEl.textContent !== String(state.drawPileCount)) {
      drawCountEl.textContent = state.drawPileCount;
    }

    // Update direction
    const dirEl = this.container.querySelector('#direction-indicator');
    if (dirEl) {
      const dirText = state.direction === 1 ? '⟳' : '⟲';
      if (dirEl.textContent !== dirText) dirEl.textContent = dirText;
    }

    // Update color ring
    const ring = this.container.querySelector('#color-ring');
    if (ring) {
      const ringClass = 'color-ring ' + (state.currentColor || '');
      if (ring.className !== ringClass) ring.className = ringClass;
    }

    // Update stack count
    const stackEl = this.container.querySelector('#stack-count');
    if (stackEl) {
      if (state.stackActive && state.stackCount > 0) {
        stackEl.textContent = `+${state.stackCount}`;
        stackEl.classList.remove('hidden');
      } else {
        stackEl.classList.add('hidden');
      }
    }

    // Render opponents (only when players, card counts, or turn changes)
    let opponentsKey = `${currentPlayerId}_`;
    state.players.forEach(p => {
      if (p.id !== this.localPlayerId) {
        opponentsKey += `${p.id}:${p.cardCount}:${p.hasCalledUno}:${p.isConnected};`;
      }
    });
    if (this._lastOpponentsKey !== opponentsKey) {
      this._lastOpponentsKey = opponentsKey;
      this.renderOpponents(state, currentPlayerId);
    }

    // Render local player hand & info
    if (localPlayer) {
      const infoKey = `${localPlayer.name}_${localPlayer.cardCount}_${localPlayer.hasCalledUno}_${isMyTurn}_${localPlayer.avatar || ''}`;
      if (this._lastInfoKey !== infoKey) {
        this._lastInfoKey = infoKey;
        this.renderLocalInfo(localPlayer, isMyTurn);
      }

      let handKey = `${isMyTurn}_${state.currentColor || ''}_${state.stackActive ? state.stackCount : 0}_${topCard?.id || ''}_`;
      for (let i = 0; i < localPlayer.cards.length; i++) {
        const c = localPlayer.cards[i];
        handKey += `${c.id}:${c.color}:${c.value};`;
      }
      handKey += `_sel:${this.selectedCardOrder.join(',')}_drawn:${this.drawnCardInfo?.card?.id || ''}`;

      if (this._lastHandKey !== handKey) {
        this._lastHandKey = handKey;
        this.renderHand(localPlayer, isMyTurn, state, topCard);
      }
    }

    // Update UNO Action HUD
    this.updateUnoHud(state, localPlayer);

    // Turn timer
    const timerEl = this.container.querySelector('#turn-timer');
    if (state.turnTimer > 0 && isMyTurn) {
      timerEl.textContent = `⏱ ${state.turnTimer}s`;
      timerEl.classList.remove('hidden');
      if (state.turnTimer <= 10) {
        timerEl.classList.add('warning');
      } else {
        timerEl.classList.remove('warning');
      }
    } else {
      timerEl.classList.add('hidden');
    }

    // Message toast
    if (state.message && state.message !== this.lastMessage) {
      this.lastMessage = state.message;
      this.showToast(state.message, state.messageType);
    }
  }

  updateUnoHud(state, localPlayer) {
    const unoBtn = this.container.querySelector('#btn-uno');
    const challengeBtn = this.container.querySelector('#btn-challenge-uno');
    if (!unoBtn || !challengeBtn) return;

    // 1. Local player UNO button state
    if (localPlayer) {
      if (localPlayer.cardCount <= 2 && !localPlayer.hasCalledUno) {
        unoBtn.className = 'uno-btn active-pulse';
        unoBtn.querySelector('.uno-btn-text').textContent = 'GRITAR UNO!';
      } else if (localPlayer.hasCalledUno && localPlayer.cardCount <= 2) {
        unoBtn.className = 'uno-btn claimed';
        unoBtn.querySelector('.uno-btn-text').textContent = '✓ UNO!';
      } else {
        unoBtn.className = 'uno-btn disabled';
        unoBtn.querySelector('.uno-btn-text').textContent = 'UNO!';
      }
    }

    // 2. Challenge UNO button: Show if ANY opponent has 1 card without having called UNO!
    let vulnerableOpponent = null;
    state.players.forEach(p => {
      if (p.id !== this.localPlayerId && p.cardCount === 1 && !p.hasCalledUno) {
        vulnerableOpponent = p;
      }
    });

    if (vulnerableOpponent) {
      challengeBtn.classList.remove('hidden');
      challengeBtn.querySelector('.challenge-text').textContent = `🚨 CONTESTAR ${vulnerableOpponent.name}! (+2)`;
      challengeBtn.dataset.targetId = vulnerableOpponent.id;
    } else {
      challengeBtn.classList.add('hidden');
      delete challengeBtn.dataset.targetId;
    }
  }

  renderDiscardPile(discardPile) {
    const discardEl = this.container.querySelector('#discard-pile');
    if (!discardPile || discardPile.length === 0) {
      discardEl.innerHTML = '';
      return;
    }

    // Show up to the last 10 cards stacked in the center
    const maxVisible = 10;
    const startIndex = Math.max(0, discardPile.length - maxVisible);
    const visibleCards = [];
    for (let i = startIndex; i < discardPile.length; i++) {
      visibleCards.push({ card: discardPile[i], originalIndex: i });
    }

    const currentTop = visibleCards[visibleCards.length - 1]?.card;
    const isNewTop = currentTop && currentTop.id !== this.lastTopCardId;

    discardEl.innerHTML = '';

    visibleCards.forEach(({ card, originalIndex }, idx) => {
      const isTop = idx === visibleCards.length - 1;
      const cardTheme = card.deckTheme || 'default';
      const cardEl = createCardElement(card, true, false, cardTheme);
      cardEl.classList.add('stacked');
      cardEl.style.pointerEvents = 'none';

      // Deterministic offset & rotation based on card hash
      const transform = this.getCardStackTransform(card.id || String(originalIndex), originalIndex);
      cardEl.style.transform = `translate(${transform.x}px, ${transform.y}px) rotate(${transform.rot}deg)`;
      cardEl.style.zIndex = idx + 1;

      if (isTop) {
        cardEl.style.boxShadow = '0 12px 28px rgba(0, 0, 0, 0.5), 0 0 20px rgba(255, 255, 255, 0.25)';
        if (isNewTop) {
          animateCardPlay(cardEl, this.container);
        }
      } else {
        cardEl.style.opacity = Math.max(0.65, 0.65 + (idx / visibleCards.length) * 0.35);
      }

      discardEl.appendChild(cardEl);
    });

    if (currentTop) {
      this.lastTopCardId = currentTop.id;
    }
  }

  getCardStackTransform(seedStr, index) {
    let hash = 0;
    for (let i = 0; i < seedStr.length; i++) {
      hash = ((hash << 5) - hash) + seedStr.charCodeAt(i) | 0;
    }
    const rot = ((Math.abs(hash) % 24) - 12); // -12deg to +12deg
    const x = ((Math.abs(hash >> 3) % 12) - 6); // -6px to +6px
    const y = ((Math.abs(hash >> 6) % 12) - 6); // -6px to +6px
    return { rot, x, y };
  }

  renderLocalInfo(player, isMyTurn) {
    const infoEl = this.container.querySelector('#local-info');
    const avatarHtml = player.avatar
      ? `<img src="${player.avatar}" class="local-avatar" alt="${player.name}">`
      : `<div class="local-avatar placeholder">${(player.name || 'J').charAt(0).toUpperCase()}</div>`;

    infoEl.innerHTML = `
      <div class="local-player-badge ${isMyTurn ? 'my-turn' : ''}">
        ${avatarHtml}
        <div class="local-player-text">
          <span class="local-name">${player.name}</span>
          <span class="local-card-count">${player.cardCount} cartas</span>
        </div>
        ${player.hasCalledUno && player.cardCount <= 2 ? '<span class="badge-uno-called">UNO!</span>' : ''}
        ${isMyTurn ? '<span class="turn-badge">SUA VEZ!</span>' : ''}
      </div>
    `;
  }

  renderOpponents(state, currentPlayerId) {
    const area = this.container.querySelector('#opponents-area');
    area.innerHTML = '';

    const order = [];
    for (let i = 0; i < state.playerOrder.length; i++) {
      order.push(state.playerOrder[i]);
    }

    const myIndex = order.indexOf(this.localPlayerId);
    const positions = this.getOpponentPositions(order.length - 1);

    let posIdx = 0;
    for (let i = 1; i < order.length; i++) {
      const oppIdx = (myIndex + i) % order.length;
      const oppId = order[oppIdx];
      const opp = state.players.get(oppId);
      if (!opp) continue;

      const isTurn = oppId === currentPlayerId;
      const pos = positions[posIdx] || 'top';
      posIdx++;

      const isVulnerable = opp.cardCount === 1 && !opp.hasCalledUno;

      const el = document.createElement('div');
      el.className = `opponent-slot ${pos} ${isTurn ? 'active' : ''} ${isVulnerable ? 'unprotected-uno' : ''}`;
      el.dataset.playerId = oppId;

      const avatarUrl = opp.avatar || '';
      const avatarHtml = avatarUrl
        ? `<img src="${avatarUrl}" class="opponent-avatar" alt="${opp.name}">`
        : `<div class="opponent-avatar placeholder">${opp.name.charAt(0).toUpperCase()}</div>`;

      // Create small card backs for opponent
      let cardsHtml = '<div class="opponent-cards">';
      const showCards = Math.min(opp.cardCount, 7);
      const oppDeckTheme = opp.deckTheme || 'default';
      const oppThemeClass = oppDeckTheme === 'onepiece' ? 'theme-onepiece' : '';
      for (let c = 0; c < showCards; c++) {
        cardsHtml += `<div class="card-mini card-back-mini ${oppThemeClass}"></div>`;
      }
      if (opp.cardCount > 7) {
        cardsHtml += `<span class="more-cards">+${opp.cardCount - 7}</span>`;
      }
      cardsHtml += '</div>';

      const unoBadge = opp.hasCalledUno && opp.cardCount <= 2
        ? '<span class="opponent-uno-badge">UNO!</span>'
        : (isVulnerable ? '<span class="opponent-uno-alert" title="Clique para contestar!">🚨 SEM UNO!</span>' : '');

      el.innerHTML = `
        <div class="opponent-avatar-wrap">
          ${avatarHtml}
          ${unoBadge}
        </div>
        <div class="opponent-info">
          <span class="opponent-name">${opp.name} ${opp.isBot ? '🤖' : ''}</span>
          <span class="opponent-count">${opp.cardCount} cartas</span>
        </div>
        ${cardsHtml}
      `;

      // If vulnerable, clicking on opponent slot directly challenges them!
      if (isVulnerable) {
        el.style.cursor = 'pointer';
        el.addEventListener('click', () => {
          this.room.send('challenge_uno', { targetId: oppId });
        });
      }

      area.appendChild(el);
    }
  }

  getOpponentPositions(count) {
    switch (count) {
      case 1: return ['top'];
      case 2: return ['top-left', 'top-right'];
      case 3: return ['left', 'top', 'right'];
      case 4: return ['left', 'top-left', 'top-right', 'right'];
      case 5: return ['left', 'top-left', 'top', 'top-right', 'right'];
      case 6: return ['bottom-left', 'left', 'top-left', 'top-right', 'right', 'bottom-right'];
      case 7: return ['bottom-left', 'left', 'top-left', 'top', 'top-right', 'right', 'bottom-right'];
      default: return Array(count).fill('top');
    }
  }

  renderHand(localPlayer, isMyTurn, state, topCard) {
    const handEl = this.container.querySelector('#local-hand');
    handEl.innerHTML = '';

    const cards = [];
    for (let i = 0; i < localPlayer.cards.length; i++) {
      cards.push(localPlayer.cards[i]);
    }

    const count = cards.length;
    if (count === 0) return;

    // Prune any selected IDs that are no longer in player's hand
    this.selectedCardOrder = this.selectedCardOrder.filter(id => cards.some(c => c.id === id));

    const isStackInProgress = this.selectedCardOrder.length > 0;
    const selectedCards = this.selectedCardOrder.map(id => cards.find(c => c.id === id)).filter(Boolean);
    const currentStackValue = selectedCards.length > 0 ? selectedCards[0].value : null;

    const isMobile = window.innerWidth <= 650;
    const maxFanSpread = isMobile ? 16 : 38;
    const angleStep = count > 1 ? Math.min(isMobile ? 2.5 : 5, maxFanSpread / (count - 1)) : 0;
    const startAngle = -(angleStep * (count - 1)) / 2;
    const myTheme = localPlayer.deckTheme || this.coinManager.getEquippedDeck();

    // Dynamically calculate negative margin so all cards fit without clipping or overflow
    const cardWidth = isMobile ? (window.innerWidth <= 420 ? 68 : 72) : 85;
    const maxHandWidth = Math.min(window.innerWidth - (isMobile ? 16 : 60), isMobile ? 520 : 860);
    let cardMargin = isMobile ? -30 : -22;
    if (count > 1) {
      const naturalWidth = cardWidth + (count - 1) * (cardWidth + cardMargin);
      if (naturalWidth > maxHandWidth) {
        const step = (maxHandWidth - cardWidth) / (count - 1);
        cardMargin = Math.min(-14, Math.floor(step - cardWidth));
      }
    }

    cards.forEach((card, index) => {
      const cardEl = createCardElement(card, true, false, myTheme);
      cardEl.dataset.id = card.id;

      if (index > 0) {
        cardEl.style.marginLeft = `${cardMargin}px`;
      } else {
        cardEl.style.marginLeft = '0px';
      }

      const directPlayable = isMyTurn && this.canPlayLocally(card, topCard, state.currentColor, state.stackActive);
      const sameValueCards = cards.filter(c => c.value === card.value && c.color !== 'wild');
      const hasDuplicates = sameValueCards.length > 1;
      const valueGroupCanStartStack = hasDuplicates && sameValueCards.some(c => this.canPlayLocally(c, topCard, state.currentColor, state.stackActive));
      const matchesActiveStack = isStackInProgress && (card.value === currentStackValue);

      const isInteractive = isMyTurn && (directPlayable || matchesActiveStack || valueGroupCanStartStack);

      const orderIndex = this.selectedCardOrder.indexOf(card.id);
      const isSelected = orderIndex !== -1;

      if (isSelected) {
        cardEl.classList.add('selected-stack');
        const isLastSelected = orderIndex === this.selectedCardOrder.length - 1 && this.selectedCardOrder.length >= 2;
        const badge = document.createElement('div');
        badge.className = 'stack-order-badge' + (isLastSelected ? ' top-card-badge' : '');
        badge.textContent = isLastSelected ? `${orderIndex + 1}º (Topo)` : `${orderIndex + 1}º`;
        cardEl.appendChild(badge);
      }

      // Highlight newly drawn card if active
      if (this.drawnCardInfo && card.id === this.drawnCardInfo.card?.id) {
        cardEl.classList.add('newly-drawn-card');
        const newBadge = document.createElement('span');
        newBadge.className = 'new-card-badge';
        newBadge.textContent = 'Nova 🎴';
        cardEl.appendChild(newBadge);
        if (this.drawnCardInfo.canPlay) {
          cardEl.classList.add('drawn-card-highlight');
        }
      }

      if (isInteractive) {
        cardEl.classList.add('playable');

        if (!directPlayable && (matchesActiveStack || valueGroupCanStartStack)) {
          cardEl.classList.add('stack-bridge-unlocked');
        }

        if (hasDuplicates) {
          cardEl.classList.add('has-duplicates');

          // Duplicate counter badge (top-right)
          const dupTag = document.createElement('span');
          dupTag.className = 'duplicate-tag';
          dupTag.title = 'Toque para selecionar e empilhar';
          dupTag.textContent = `${sameValueCards.length}x ⚡`;

          let lastDupTap = 0;
          const onDupAction = (e) => {
            e.stopPropagation();
            e.preventDefault();
            const now = Date.now();
            if (now - lastDupTap < 260) return;
            lastDupTap = now;
            this.handleToggleCardInStack(card, cards, isMyTurn);
          };

          dupTag.addEventListener('click', onDupAction);
          dupTag.addEventListener('touchend', onDupAction);
          cardEl.appendChild(dupTag);

          // Dedicated bottom selector pill ("⚡ Empilhar")
          const bottomPill = document.createElement('span');
          bottomPill.className = 'stack-bottom-pill';
          bottomPill.textContent = '⚡ Empilhar';
          bottomPill.title = 'Toque na parte inferior para empilhar';

          let lastPillTap = 0;
          const onPillAction = (e) => {
            e.stopPropagation();
            e.preventDefault();
            const now = Date.now();
            if (now - lastPillTap < 260) return;
            lastPillTap = now;
            this.handleToggleCardInStack(card, cards, isMyTurn);
          };

          bottomPill.addEventListener('click', onPillAction);
          bottomPill.addEventListener('touchend', onPillAction);
          cardEl.appendChild(bottomPill);
        }

        // --- Press & Hold (Long-Press) for Mobile Stacking ---
        let longPressTimer = null;
        let isLongPressTriggered = false;
        let startX = 0;
        let startY = 0;
        let lastCardAction = 0;

        const cancelLongPress = () => {
          if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
          }
        };

        const onPointerDown = (e) => {
          isLongPressTriggered = false;
          startX = e.clientX;
          startY = e.clientY;
          cancelLongPress();

          // Only listen for long-press if it's the player's turn and can be stacked/played
          if (isMyTurn && (hasDuplicates || matchesActiveStack)) {
            longPressTimer = setTimeout(() => {
              isLongPressTriggered = true;
              if (navigator.vibrate) {
                try { navigator.vibrate(40); } catch (_) {}
              }
              this.handleToggleCardInStack(card, cards, isMyTurn);
            }, 360);
          }
        };

        const onPointerMove = (e) => {
          if (!longPressTimer) return;
          const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
          if (dist > 12) {
            cancelLongPress();
          }
        };

        cardEl.addEventListener('pointerdown', onPointerDown);
        cardEl.addEventListener('pointermove', onPointerMove);
        cardEl.addEventListener('pointerup', cancelLongPress);
        cardEl.addEventListener('pointercancel', cancelLongPress);

        // --- Click / Tap Handler ---
        const onCardAction = (e) => {
          if (isLongPressTriggered) {
            // Already handled by long press
            isLongPressTriggered = false;
            if (e) { e.preventDefault(); e.stopPropagation(); }
            return;
          }
          cancelLongPress();

          const now = Date.now();
          if (now - lastCardAction < 260) {
            if (e) { e.preventDefault(); e.stopPropagation(); }
            return;
          }
          lastCardAction = now;

          // Check if user tapped the bottom area of the card (user requested: "clicar na parte inferior da carta pra selecionar ela pra empilhar")
          if (e && e.clientY && hasDuplicates && this.selectedCardOrder.length === 0) {
            const rect = cardEl.getBoundingClientRect();
            const isBottomZone = (e.clientY - rect.top) >= (rect.height * 0.58);
            if (isBottomZone) {
              if (e) { e.preventDefault(); e.stopPropagation(); }
              this.handleToggleCardInStack(card, cards, isMyTurn);
              return;
            }
          }

          this.handleCardLeftClick(card, cards, isMyTurn);
        };

        cardEl.addEventListener('click', onCardAction);

        // --- Right-Click on PC to toggle in stack order ---
        cardEl.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          cancelLongPress();
          this.handleToggleCardInStack(card, cards, isMyTurn);
        });
      } else {
        cardEl.classList.add('not-playable');
      }

      const angle = startAngle + (angleStep * index);
      const yOffset = isMobile ? Math.abs(angle) * 0.35 : Math.abs(angle) * 1.5;
      cardEl.style.transform = isSelected
        ? `rotate(${angle}deg) translateY(${yOffset - (isMobile ? 26 : 36)}px) scale(1.12)`
        : `rotate(${angle}deg) translateY(${yOffset}px)`;
      cardEl.style.zIndex = isSelected ? 100 + index : index + 1;

      handEl.appendChild(cardEl);
    });
  }

  handleToggleCardInStack(card, allCards, isMyTurn) {
    if (!isMyTurn) return;

    const existingIdx = this.selectedCardOrder.indexOf(card.id);
    if (existingIdx !== -1) {
      this.selectedCardOrder.splice(existingIdx, 1);
    } else {
      if (this.selectedCardOrder.length > 0) {
        const firstCard = allCards.find(c => c.id === this.selectedCardOrder[0]);
        if (firstCard && firstCard.value !== card.value) {
          this.selectedCardOrder = [];
        }
      }
      this.selectedCardOrder.push(card.id);
    }

    this.soundManager.playTurnSound();
    this.updateStackPlayBar();
    this._lastHandKey = null;
    const localPlayer = this.room.state.players.get(this.localPlayerId);
    const topCard = this.room.state.discardPile.length > 0
      ? this.room.state.discardPile[this.room.state.discardPile.length - 1]
      : null;
    this.renderHand(localPlayer, isMyTurn, this.room.state, topCard);
  }

  handleCardLeftClick(card, allCards, isMyTurn) {
    if (!isMyTurn) return;

    const state = this.room.state;
    const topCard = state.discardPile.length > 0
      ? state.discardPile[state.discardPile.length - 1]
      : null;
    const directPlayable = this.canPlayLocally(card, topCard, state.currentColor, state.stackActive);

    // If cards are already selected in stack mode:
    if (this.selectedCardOrder.length > 0) {
      const firstCard = allCards.find(c => c.id === this.selectedCardOrder[0]);

      if (firstCard && firstCard.value === card.value) {
        // Same value: toggle in/out of the stack!
        const existingIdx = this.selectedCardOrder.indexOf(card.id);
        if (existingIdx !== -1) {
          this.selectedCardOrder.splice(existingIdx, 1);
        } else {
          this.selectedCardOrder.push(card.id);
        }
        this.soundManager.playTurnSound();
        this.updateStackPlayBar();
        const localPlayer = state.players.get(this.localPlayerId);
        this.renderHand(localPlayer, isMyTurn, state, topCard);
        return;
      } else {
        // Clicked a card with a different value -> cancel active stack
        this.selectedCardOrder = [];
        this.updateStackPlayBar();
        // If this new card is playable, play it immediately as a single card!
        if (directPlayable) {
          this.playCard(card);
          return;
        }
        const localPlayer = state.players.get(this.localPlayerId);
        this.renderHand(localPlayer, isMyTurn, state, topCard);
        return;
      }
    }

    // --- Single Card Play (Stack mode is NOT active) ---
    // If the card is directly playable, play it immediately as a single card!
    // Even if duplicates exist, single tap plays ONE card without forcing stack mode!
    if (directPlayable) {
      this.playCard(card);
      return;
    }

    // If it's not directly playable, but belongs to a same-value duplicate group that can be stacked:
    const sameValueCards = allCards.filter(c => c.value === card.value && c.color !== 'wild');
    const canBridge = sameValueCards.some(c => this.canPlayLocally(c, topCard, state.currentColor, state.stackActive));
    if (canBridge) {
      // Enter stack mode on this card so user can pick the bridging card
      this.selectedCardOrder = [card.id];
      this.soundManager.playTurnSound();
      this.updateStackPlayBar();
      const localPlayer = state.players.get(this.localPlayerId);
      this.renderHand(localPlayer, isMyTurn, state, topCard);
      return;
    }
  }

  updateStackPlayBar() {
    const bar = this.container.querySelector('#stack-play-bar');
    const btnPlay = this.container.querySelector('#btn-play-stacked');
    if (!bar || !btnPlay) return;

    const count = this.selectedCardOrder.length;
    if (count > 0) {
      bar.classList.remove('hidden');

      const state = this.room.state;
      const localPlayer = state.players.get(this.localPlayerId);
      const topCard = state.discardPile.length > 0
        ? state.discardPile[state.discardPile.length - 1]
        : null;

      const selectedCards = this.selectedCardOrder
        .map(id => localPlayer?.cards.find(c => c.id === id))
        .filter(Boolean);

      if (count === 1) {
        const singleCard = selectedCards[0];
        const isSinglePlayable = singleCard && this.canPlayLocally(singleCard, topCard, state.currentColor, state.stackActive);
        if (isSinglePlayable) {
          btnPlay.disabled = false;
          btnPlay.classList.remove('btn-disabled');
          btnPlay.innerHTML = `⚡ Jogar 1 Carta <span class="stack-btn-hint">(+ toque em outra para somar)</span>`;
        } else {
          btnPlay.disabled = true;
          btnPlay.classList.add('btn-disabled');
          btnPlay.innerHTML = `⚡ Selecione outra carta de mesmo símbolo`;
        }
      } else {
        btnPlay.disabled = false;
        btnPlay.classList.remove('btn-disabled');
        // Determine which card will end up on top according to server placement rules
        const temp = [...selectedCards];
        const validIdx = temp.findIndex(c => this.canPlayLocally(c, topCard, state.currentColor, state.stackActive));
        if (validIdx > 0) {
          const [validCard] = temp.splice(validIdx, 1);
          temp.unshift(validCard);
        }
        const topResultCard = temp[temp.length - 1];
        const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo', wild: 'Coringa' };
        const colorName = colorNames[topResultCard?.color] || topResultCard?.color || '';

        btnPlay.innerHTML = `⚡ Jogar <strong>${count} Cartas</strong> <span class="stack-color-tag">${colorName}</span>`;
      }
    } else {
      bar.classList.add('hidden');
    }
  }

  canPlayLocally(card, topCard, currentColor, stackActive) {
    if (!topCard) return true;

    if (stackActive) {
      if (topCard.value === 'draw2') {
        return card.value === 'draw2' || card.value === 'wild_draw4';
      }
      if (topCard.value === 'wild_draw4') {
        return card.value === 'wild_draw4';
      }
      return false;
    }

    if (card.color === 'wild') return true;
    if (card.color === currentColor) return true;
    if (card.value === topCard.value) return true;
    return false;
  }

  playCard(card) {
    this.playSelectedCards([card.id]);
  }

  playSelectedCards(cardIds) {
    if (!cardIds || cardIds.length === 0) return;

    const player = this.room.state.players.get(this.localPlayerId);
    const cardsToPlay = [];
    for (const id of cardIds) {
      const c = player?.cards.find(item => item.id === id);
      if (c) cardsToPlay.push(c);
    }
    if (cardsToPlay.length === 0) return;

    const firstCard = cardsToPlay[0];

    if (firstCard && firstCard.color === 'wild') {
      this.pendingWildCardIds = cardIds;
      this.container.querySelector('#color-picker').classList.remove('hidden');
      return;
    }

    // Trigger smooth 3D flight animation for local player card(s)
    const cardEl = this.container.querySelector(`.hand .card[data-id="${cardIds[0]}"]`);
    const startRect = cardEl ? cardEl.getBoundingClientRect() : null;
    if (startRect && firstCard) {
      flyCardToCenter({
        startRect,
        card: firstCard,
        cards: cardsToPlay,
        container: this.container
      });
    }

    this.room.send('play_card', { cardIds });
    this.soundManager.playCardSound();
    this.selectedCardOrder = [];
    this.hideDrawnCardHud();
    this.updateStackPlayBar();
  }

  submitPlayWildCard(chosenColor) {
    this.container.querySelector('#color-picker').classList.add('hidden');
    if (this.pendingWildCardIds && this.pendingWildCardIds.length > 0) {
      const cardIds = this.pendingWildCardIds;
      const player = this.room.state.players.get(this.localPlayerId);
      const cardsToPlay = [];
      for (const id of cardIds) {
        const c = player?.cards.find(item => item.id === id);
        if (c) cardsToPlay.push(c);
      }

      const firstCard = cardsToPlay[0];
      const cardEl = this.container.querySelector(`.hand .card[data-id="${cardIds[0]}"]`);
      const startRect = cardEl ? cardEl.getBoundingClientRect() : null;
      if (startRect && firstCard) {
        flyCardToCenter({
          startRect,
          card: firstCard,
          cards: cardsToPlay,
          container: this.container
        });
      }

      this.room.send('play_card', {
        cardIds,
        chosenColor
      });
      this.soundManager.playCardSound();
      this.pendingWildCardIds = null;
      this.selectedCardOrder = [];
      this.hideDrawnCardHud();
      this.updateStackPlayBar();
    }
  }

  showToast(message, type = 'info') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 500);
    }, 3000);
  }
}

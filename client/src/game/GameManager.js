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
  animateSogekingWild,
  animateHandSwap,
  animateHandsRotated,
  animateDraw4Challenge
} from './AnimationManager.js';
import { SoundManager } from '../audio/SoundManager.js';
import { AudioSettingsModal } from '../ui/AudioSettingsModal.js';
import CoinManager from './CoinManager.js';
import Shop from '../ui/Shop.js';
import {
  t,
  getColorLabel,
  getCardDisplayName,
  isReducedMotion,
  toggleReducedMotion,
} from '../i18n/translations.js';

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
    this.suggestedCardId = null;

    // Social, House Rules & Polish state
    this.handSortMode = 'default'; // 'default' | 'color' | 'value'
    this.isEmoteDrawerOpen = false;
    this.jumpInCardId = null;
    this.bgmPlaying = false;

    // Chat state
    this.activeChatChannel = 'all';
    this.unreadCount = 0;
    this.suggestedColor = null;
    this.consecutivePlays = new Map(); // playerId -> count for streak tracking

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
        <!-- Action Log Ticker (Feed de Ações) -->
        <div id="action-log-ticker" class="action-log-ticker"></div>

        <!-- Corner Felt Cards (Matching Lobby) -->
        <div class="felt-corner-card top-left"></div>
        <div class="felt-corner-card top-right"></div>
        <div class="felt-corner-card bottom-left"></div>
        <div class="felt-corner-card bottom-right"></div>

        <!-- Header Actions: Motion, BGM Toggle & Shop -->
        <div class="game-top-actions">
          <button id="btn-game-motion" class="bgm-toggle-btn" title="${t('motion_tooltip')}">
            ${isReducedMotion() ? '♿' : '✨'}
          </button>
          <button id="btn-bgm-toggle" class="bgm-toggle-btn" title="${t('bgm_off')}">
            ${this.soundManager.bgmPlaying ? t('bgm_on') : t('bgm_off')}
          </button>
          <button id="btn-game-audio-settings" class="bgm-toggle-btn" title="Configurações de Áudio">
            🎚️
          </button>
          <button id="btn-game-shop" class="game-shop-btn" title="${t('shop_title')}" style="position: static;">
            <span class="coin-icon">🪙</span>
            <span id="game-coin-display">${this.coinManager.getBalance()}</span>
            <span class="game-shop-tag">${t('shop_tag')}</span>
          </button>
        </div>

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
                  <div id="active-color-pill" class="active-color-pill" aria-live="polite">
                    <span class="active-color-dot"></span>
                    <span class="active-color-text"></span>
                  </div>
                </div>
                <div id="draw-pile" class="draw-pile ${equippedDeck === 'onepiece' ? 'theme-onepiece' : ''}" title="${t('draw_pile_title')}">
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

        <!-- Jump-In Instant Button (House Rule: Jump-In) -->
        <button id="btn-jump-in" class="btn-jump-in hidden">⚡ CORTAR VEZ (JUMP-IN)!</button>

        <!-- Multi-card stack play bar -->
        <div id="stack-play-bar" class="stack-play-bar hidden">
          <button id="btn-play-stacked" class="btn-play-stacked">
            ⚡ Jogar <span id="stack-card-count">2</span> Cartas Empilhadas
          </button>
          <button id="btn-cancel-stacked" class="btn-cancel-stacked" title="Cancelar seleção">✕</button>
        </div>

        <!-- Quick Emote Drawer -->
        <div id="emote-picker-drawer" class="emote-picker-drawer hidden">
          <button class="emote-option-btn" data-emote="😭">😭</button>
          <button class="emote-option-btn" data-emote="😈">😈</button>
          <button class="emote-option-btn" data-emote="🤡">🤡</button>
          <button class="emote-option-btn" data-emote="🔥">🔥</button>
          <button class="emote-option-btn" data-emote="👏">👏</button>
          <button class="emote-option-btn" data-emote="💤">💤</button>
        </div>

        <!-- Sleek compact Drawn Card HUD -->
        <div id="drawn-card-hud" class="drawn-card-hud hidden">
          <div class="drawn-hud-preview">
            <span class="drawn-hud-label">Comprada:</span>
            <div id="drawn-hud-card-mini" class="drawn-hud-card-mini"></div>
            <span id="drawn-hud-card-name" class="drawn-hud-card-name"></span>
          </div>
          <div class="drawn-hud-actions">
            <button id="btn-hud-play" class="btn-hud-play hidden">⚡ Jogar</button>
            <button id="btn-hud-pass" class="btn-hud-pass">⏭️ Passar</button>
            <button id="btn-hud-dismiss" class="btn-hud-dismiss" title="Fechar">✕</button>
          </div>
        </div>

        <!-- Local Player Area -->
        <div id="local-player-area" class="local-player-area">
          <!-- Player info row: badge + toolbar buttons side by side -->
          <div class="player-info-row">
            <div id="local-info" class="local-info"></div>
          </div>
          <!-- Hand toolbar: Organizar + Reações + Chat - full-width, clearly tappable -->
          <div class="hand-toolbar" id="hand-toolbar">
            <button id="btn-sort-hand" class="btn-hand-sort" title="Mudar ordenação da mão">
              🗂️ Organizar: <span id="sort-mode-label">Padrão</span>
            </button>
            <button id="btn-open-emotes" class="btn-open-emotes" title="Enviar Emote / Reação">
              😀 Reações
            </button>
            <button id="btn-open-chat" class="btn-open-chat" title="Abrir Chat de Texto">
              💬 Chat
              <span id="toolbar-chat-badge" class="chat-unread-badge hidden">0</span>
            </button>
          </div>
          <div class="hand-scroll-wrapper">
            <div id="local-hand" class="hand"></div>
          </div>
        </div>

        <!-- UNO Button HUD (always visible, always clickable) -->
        <div id="uno-action-hud" class="uno-action-hud">
          <button id="btn-uno" class="uno-btn active-ready" title="UNO! / Contestar">
            <span class="uno-btn-text">UNO!</span>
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

        <!-- 7-0 Swap Overlay Container -->
        <div id="seven-swap-container"></div>

        <!-- Chat Backdrop for mobile/tablet dismiss -->
        <div id="chat-backdrop" class="chat-backdrop hidden"></div>

        <!-- Chat Drawer -->
        <div id="chat-drawer" class="chat-drawer collapsed">
          <button id="chat-toggle" class="chat-toggle-btn" title="Abrir/Fechar Chat">
            💬
            <span id="chat-unread-badge" class="chat-unread-badge hidden">0</span>
          </button>
          <div class="chat-panel">
            <div class="chat-header">
              <div class="chat-header-main">
                <span class="chat-title">Chat</span>
                <div class="chat-tabs" id="chat-tabs"></div>
              </div>
              <button id="chat-close" class="chat-close-btn" title="Fechar Chat">✕</button>
            </div>
            <div id="chat-messages" class="chat-messages"></div>
            <div class="chat-input-row">
              <input id="chat-input" type="text" placeholder="Escrever..."
                     maxlength="150" autocomplete="off" />
              <button id="chat-send" class="chat-send-btn" title="Enviar">➤</button>
            </div>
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
      } else {
        this.showToast('Aguarde a sua vez para comprar cartas!', 'info');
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
        const hud = this.container.querySelector('#drawn-card-hud');
        if (hud) hud.classList.add('hidden');
      });
    }

    // UNO button — always active, server handles all scenarios
    this.container.querySelector('#btn-uno').addEventListener('click', () => {
      this.room.send('call_uno');
      this.soundManager.playUnoSound();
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

    // BGM Audio Toggle button
    const bgmBtn = this.container.querySelector('#btn-bgm-toggle');
    if (bgmBtn) {
      bgmBtn.addEventListener('click', () => {
        this.bgmPlaying = this.soundManager.toggleBgm();
        bgmBtn.innerHTML = this.bgmPlaying ? t('bgm_on') : t('bgm_off');
        bgmBtn.style.color = this.bgmPlaying ? '#16A34A' : '#7A6952';
      });
    }

    const audioSettingsBtn = this.container.querySelector('#btn-game-audio-settings');
    if (audioSettingsBtn) {
      audioSettingsBtn.addEventListener('click', () => {
        AudioSettingsModal.open();
      });
    }

    this.soundManager.setMusicScene('match');

    // Reduced Motion Toggle button
    const motionBtn = this.container.querySelector('#btn-game-motion');
    if (motionBtn) {
      motionBtn.addEventListener('click', () => {
        const reduced = toggleReducedMotion();
        motionBtn.textContent = reduced ? '♿' : '✨';
        this.soundManager.playCardSound();
      });
    }

    // Hand Sort button
    const sortBtn = this.container.querySelector('#btn-sort-hand');
    const sortLabel = this.container.querySelector('#sort-mode-label');
    if (sortBtn) {
      sortBtn.addEventListener('click', () => {
        if (this.handSortMode === 'default') {
          this.handSortMode = 'color';
          if (sortLabel) sortLabel.textContent = 'Cor 🎨';
        } else if (this.handSortMode === 'color') {
          this.handSortMode = 'value';
          if (sortLabel) sortLabel.textContent = 'Valor 🔢';
        } else {
          this.handSortMode = 'default';
          if (sortLabel) sortLabel.textContent = 'Padrão';
        }
        this.soundManager.playCardSound();
        this._lastHandKey = null;
        const state = this.room.state;
        const localPlayer = state.players.get(this.localPlayerId);
        const topCard = state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null;
        this.renderHand(localPlayer, state.playerOrder[state.currentPlayerIndex] === this.localPlayerId, state, topCard);
      });
    }

    // Emotes toggle & drawer
    const emotesBtn = this.container.querySelector('#btn-open-emotes');
    const emotesDrawer = this.container.querySelector('#emote-picker-drawer');
    if (emotesBtn && emotesDrawer) {
      emotesBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.isEmoteDrawerOpen = !this.isEmoteDrawerOpen;
        if (this.isEmoteDrawerOpen) {
          emotesDrawer.classList.remove('hidden');
        } else {
          emotesDrawer.classList.add('hidden');
        }
      });

      this._docClickHandler = (e) => {
        if (this.isEmoteDrawerOpen && !emotesDrawer.contains(e.target) && e.target !== emotesBtn) {
          this.isEmoteDrawerOpen = false;
          emotesDrawer.classList.add('hidden');
        }
      };
      document.addEventListener('click', this._docClickHandler);

      emotesDrawer.querySelectorAll('.emote-option-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const emote = btn.getAttribute('data-emote');
          if (emote) {
            this.room.send('send_emote', { emote });
            this.soundManager.playEmotePopSound();
            this.isEmoteDrawerOpen = false;
            emotesDrawer.classList.add('hidden');
          }
        });
      });
    }

    // Jump-In button
    const jumpInBtn = this.container.querySelector('#btn-jump-in');
    if (jumpInBtn) {
      jumpInBtn.addEventListener('click', () => {
        if (this.jumpInCardId) {
          this.room.send('jump_in', { cardId: this.jumpInCardId });
          this.soundManager.playJumpInSound();
          this.triggerScreenShake();
          jumpInBtn.classList.add('hidden');
        }
      });
    }

    // Chat Drawer setup
    this.setupChatDrawer();

    // High-performance event delegation for local player hand
    this.setupHandDelegation();
  }

  setupHandDelegation() {
    const handEl = this.container.querySelector('#local-hand');
    if (!handEl) return;

    let longPressTimer = null;
    let isLongPressTriggered = false;
    let startX = 0;
    let startY = 0;
    let lastTapTime = 0;

    const cancelLongPress = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    handEl.addEventListener('pointerdown', (e) => {
      const cardEl = e.target.closest('.card');
      if (!cardEl) return;
      isLongPressTriggered = false;
      startX = e.clientX;
      startY = e.clientY;
      cancelLongPress();

      const state = this.room?.state;
      const isMyTurn = state?.playerOrder?.[state.currentPlayerIndex] === this.localPlayerId;
      if (isMyTurn && (cardEl.classList.contains('has-duplicates') || cardEl.classList.contains('stack-bridge-unlocked') || this.selectedCardOrder.length > 0)) {
        longPressTimer = setTimeout(() => {
          isLongPressTriggered = true;
          if (navigator.vibrate) {
            try { navigator.vibrate(40); } catch (_) {}
          }
          const cardId = cardEl.dataset.id;
          const localPlayer = this.room.state.players.get(this.localPlayerId);
          const card = localPlayer?.cards.find(c => c.id === cardId);
          if (card) {
            this.handleToggleCardInStack(card, localPlayer.cards, isMyTurn);
          }
        }, 340);
      }
    });

    handEl.addEventListener('pointermove', (e) => {
      if (!longPressTimer) return;
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (dist > 12) {
        cancelLongPress();
      }
    });

    handEl.addEventListener('pointerup', cancelLongPress);
    handEl.addEventListener('pointercancel', cancelLongPress);

    handEl.addEventListener('click', (e) => {
      if (isLongPressTriggered) {
        isLongPressTriggered = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      cancelLongPress();

      const cardEl = e.target.closest('.card');
      if (!cardEl) return;

      const now = Date.now();
      if (now - lastTapTime < 200) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      lastTapTime = now;

      const cardId = cardEl.dataset.id;
      const state = this.room?.state;
      if (!state) return;
      const localPlayer = state.players.get(this.localPlayerId);
      if (!localPlayer) return;
      const card = localPlayer.cards.find(c => c.id === cardId);
      if (!card) return;

      const isMyTurn = state.playerOrder[state.currentPlayerIndex] === this.localPlayerId;

      // Out-of-turn Jump-In click
      if (!isMyTurn && cardEl.classList.contains('playable') && state.houseRules?.jumpIn) {
        const topCard = state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null;
        if (topCard && topCard.color !== 'wild' && card.color === topCard.color && card.value === topCard.value) {
          this.room.send('jump_in', { cardId: card.id });
          this.soundManager.playJumpInSound();
          this.triggerScreenShake();
          return;
        }
      }

      // Did user tap duplicate tag or bottom pill?
      if (e.target.closest('.duplicate-tag') || e.target.closest('.stack-bottom-pill')) {
        e.preventDefault();
        e.stopPropagation();
        this.handleToggleCardInStack(card, localPlayer.cards, isMyTurn);
        return;
      }

      // Did user tap bottom 40% of a card that has duplicates and no active stack?
      if (e.clientY && cardEl.classList.contains('has-duplicates') && this.selectedCardOrder.length === 0) {
        const rect = cardEl.getBoundingClientRect();
        const isBottomZone = (e.clientY - rect.top) >= (rect.height * 0.58);
        if (isBottomZone) {
          e.preventDefault();
          e.stopPropagation();
          this.handleToggleCardInStack(card, localPlayer.cards, isMyTurn);
          return;
        }
      }

      this.handleCardLeftClick(card, localPlayer.cards, isMyTurn);
    });

    handEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cancelLongPress();
      const cardEl = e.target.closest('.card');
      if (!cardEl) return;
      const cardId = cardEl.dataset.id;
      const state = this.room?.state;
      if (!state) return;
      const localPlayer = state.players.get(this.localPlayerId);
      const card = localPlayer?.cards.find(c => c.id === cardId);
      const isMyTurn = state.playerOrder[state.currentPlayerIndex] === this.localPlayerId;
      if (card) {
        this.handleToggleCardInStack(card, localPlayer.cards, isMyTurn);
      }
    });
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

  destroy() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._draw4AutoTimer) {
      clearTimeout(this._draw4AutoTimer);
      this._draw4AutoTimer = null;
    }
    if (this._docClickHandler) {
      document.removeEventListener('click', this._docClickHandler);
      this._docClickHandler = null;
    }
    if (this.room && this.room._gameManagerUnsubscribers) {
      this.room._gameManagerUnsubscribers.forEach(unsub => {
        try { if (typeof unsub === 'function') unsub(); } catch (_) {}
      });
      this.room._gameManagerUnsubscribers = [];
    }
  }

  requestUpdateGameView(state) {
    if (!state || state.phase !== 'playing') return;
    this._pendingState = state;
    if (!this._rafId) {
      this._rafId = requestAnimationFrame(() => {
        this._rafId = null;
        if (this._pendingState) {
          this.updateGameView(this._pendingState);
        }
      });
    }
  }

  attachListeners() {
    // Clean up any stale listeners on the room from previous game sessions
    if (this.room._gameManagerUnsubscribers) {
      this.room._gameManagerUnsubscribers.forEach(unsub => {
        try { if (typeof unsub === 'function') unsub(); } catch (_) {}
      });
    }
    this.room._gameManagerUnsubscribers = [];

    const reg = (event, handler) => {
      const unsub = this.room.onMessage(event, handler);
      if (typeof unsub === 'function') {
        this.room._gameManagerUnsubscribers.push(unsub);
      }
    };

    // Action Log Ticker messages
    reg('game_action_log', (data) => {
      this.pushActionLog(data.text, data.type);
    });

    // Floating Emotes
    reg('player_emote', (data) => {
      this.displayFloatingEmote(data.playerId, data.emote);
    });

    // Jump-In Alert
    reg('jump_in_alert', (data) => {
      this.soundManager.playJumpInSound();
      this.triggerScreenShake();
      this.showComboBanner(`⚡ CORTE DE ${data.playerName || 'JOGADOR'}!`);
    });

    // 7-0 Hand Swap Target Selector
    reg('choose_swap_target', (data) => {
      this.openSevenSwapModal(data?.validTargets || data?.targets || []);
    });

    reg('hand_swapped', (data) => {
      this.soundManager.playSwapSound();
      const p1 = this.room.state.players.get(data.player1Id);
      const p2 = this.room.state.players.get(data.player2Id);
      const p1Name = p1 ? p1.name : 'Jogador';
      const p2Name = p2 ? p2.name : 'Jogador';
      animateHandSwap(this.container, p1Name, p2Name);
    });

    reg('hands_rotated', (data) => {
      this.soundManager.playSwapSound();
      animateHandsRotated(this.container);
    });

    // +4 Bluff Challenge prompt from server
    reg('prompt_challenge_draw4', (data) => {
      this.showDraw4ChallengePrompt(data);
    });

    // +4 Challenge result
    reg('draw4_challenged', (data) => {
      animateDraw4Challenge(this.container, data.challengerName, data.wasBluff);
    });

    // Teammate Card Suggestion (2v2 Mode)
    reg('partner_card_suggested', (data) => {
      if (data.targetId === this.localPlayerId) {
        this.soundManager.playHintSound();
        this.suggestedCardId = data.cardId;
        this.showToast(`💡 ${data.senderName} sugeriu que você jogue ${data.cardName}!`, 'info');
        // Force hand re-render so suggested card pulses prominently
        this._lastHandKey = null;
        if (this.room.state) {
          const localPlayer = this.room.state.players.get(this.localPlayerId);
          const topCard = this.room.state.discardPile.length > 0
            ? this.room.state.discardPile[this.room.state.discardPile.length - 1]
            : null;
          const isMyTurn = this.room.state.playerOrder[this.room.state.currentPlayerIndex] === this.localPlayerId;
          if (localPlayer) {
            this.renderHand(localPlayer, isMyTurn, this.room.state, topCard);
          }
        }
      }
    });

    // Suggestion confirmation (sender side)
    reg('partner_card_suggested_confirm', (data) => {
      this.showToast(`💡 Você sugeriu ${data.cardName} para ${data.targetName}!`, 'info');
    });

    // Partner Color Suggestion (2v2 Mode)
    reg('partner_color_suggested', (data) => {
      this.suggestedColor = data.suggestedColor;
      this.soundManager.playHintSound();
      this.showToast(`🎨 ${data.senderName} sugeriu a cor ${data.colorName}!`, 'info');
      // Highlight suggested color in color picker if it's open
      this.highlightSuggestedColor(data.suggestedColor);
    });

    // Chat messages
    reg('chat_message', (data) => {
      this.appendChatMessage(data);
    });

    reg('card_played', (data) => {
      this.soundManager.playCardSound();

      const player = this.room.state.players.get(data.playerId);
      const playerName = player ? player.name : (data.playerId === this.localPlayerId ? 'Você' : 'Jogador');
      const avatarUrl = player ? player.avatar : null;
      const count = data.cards ? data.cards.length : 1;

      // Streak tracking (Phase 4): count consecutive plays by same player
      if (!this._lastPlayerId || this._lastPlayerId !== data.playerId) {
        this._lastPlayerId = data.playerId;
        this._streakCount = 1;
      } else {
        this._streakCount = (this._streakCount || 0) + 1;
        if (this._streakCount >= 3) {
          this.showComboBanner(`🔥 ${playerName} está ON FIRE! (${this._streakCount}x seguidas)`);
        }
      }

      // Special visual feedback: Screen shake and combo banner for multi-card stacks or +4
      if (count >= 2) {
        this.triggerScreenShake();
        this.soundManager.playComboSound();
        if (count === 2) this.showComboBanner('DUPLO COMBO! ⚡⚡');
        else if (count === 3) this.showComboBanner('TRIPLO COMBO! 🔥🔥🔥');
        else this.showComboBanner(`MEGA STACK (${count}x)! 💥💥💥`);
      } else if (data.card?.value === 'wild_draw4') {
        this.triggerScreenShake();
      }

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

    reg('uno_called', (data) => {
      this.soundManager.playUnoSound();
      const player = this.room.state.players.get(data.playerId);
      animateUnoCall(this.container, player ? player.name : 'Alguém');
    });

    reg('uno_penalized', (data) => {
      this.soundManager.playDrawPenaltySound();
      animateChallengePenalty(this.container, data.challengerName, data.targetName);
    });

    reg('card_drawn', (data) => {
      this.handleCardDrawn(data);
    });
  }

  pushActionLog(text, type = 'info') {
    if (!text) return;

    // Deduplicate identical action logs arriving within 500ms
    const now = Date.now();
    if (this._lastActionLogText === text && (now - (this._lastActionLogTime || 0)) < 500) {
      return;
    }
    this._lastActionLogText = text;
    this._lastActionLogTime = now;

    const ticker = this.container.querySelector('#action-log-ticker');
    if (!ticker) return;

    const item = document.createElement('div');
    item.className = `action-log-item ${type}`;
    item.textContent = text;
    ticker.appendChild(item);

    // Keep max 4 visible items
    const items = ticker.querySelectorAll('.action-log-item');
    if (items.length > 4) {
      items[0].remove();
    }

    setTimeout(() => {
      item.style.opacity = '0';
      item.style.transform = 'translateY(-10px)';
      setTimeout(() => item.remove(), 400);
    }, 4500);
  }

  triggerScreenShake() {
    if (isReducedMotion()) return;
    const table = this.container.querySelector('#game-table');
    if (table) {
      table.classList.add('screen-shake');
      setTimeout(() => {
        table.classList.remove('screen-shake');
      }, 450);
    }
  }

  showComboBanner(text) {
    const existing = this.container.querySelector('.combo-popup-banner');
    if (existing) existing.remove();

    const banner = document.createElement('div');
    banner.className = 'combo-popup-banner';
    banner.textContent = text;
    this.container.appendChild(banner);

    setTimeout(() => {
      banner.remove();
    }, 1900);
  }

  displayFloatingEmote(playerId, emote) {
    let targetEl = null;
    if (playerId === this.localPlayerId) {
      targetEl = this.container.querySelector('#local-info .local-avatar');
    } else {
      targetEl = this.container.querySelector(`.opponent-slot[data-player-id="${playerId}"] .opponent-avatar`);
    }

    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();

    const bubble = document.createElement('div');
    bubble.className = 'floating-emote-bubble';
    bubble.textContent = emote;
    bubble.style.left = `${rect.left + rect.width / 2 - 18}px`;
    bubble.style.top = `${rect.top - 15}px`;

    document.body.appendChild(bubble);
    this.soundManager.playEmotePopSound();

    setTimeout(() => {
      bubble.remove();
    }, 2200);
  }

  openSevenSwapModal(validTargets) {
    const container = this.container.querySelector('#seven-swap-container');
    if (!container || !validTargets || validTargets.length === 0) return;

    container.innerHTML = `
      <div class="seven-swap-overlay">
        <div class="seven-swap-card" role="dialog" aria-modal="true">
          <div class="seven-swap-title">${t('seven_swap_title')}</div>
          <div class="seven-swap-desc">${t('seven_swap_desc')}</div>
          <div class="seven-swap-list">
            ${validTargets
              .map(
                (target) => `
              <button class="btn-swap-target" data-target-id="${this.escapeHtml(target.id)}">
                <span>${this.escapeHtml(target.name)} ${target.isBot ? '🤖' : ''}</span>
                <span style="font-size: 0.85rem; opacity: 0.85;">${t('cards_count', { count: target.cardCount })}</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    container.querySelectorAll('.btn-swap-target').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-target-id');
        if (targetId) {
          this.room.send('swap_hand_seven', { targetId });
          this.soundManager.playTurnSound();
          container.innerHTML = '';
        }
      });
    });
  }

  showDraw4ChallengePrompt(data) {
    const container = this.container.querySelector('#seven-swap-container');
    if (!container) return;

    if (this._draw4AutoTimer) {
      clearTimeout(this._draw4AutoTimer);
      this._draw4AutoTimer = null;
    }

    const stackCount = data.stackCount || 4;
    container.innerHTML = `
      <div class="seven-swap-overlay">
        <div class="seven-swap-card" style="border-color: #EF4444;" role="dialog" aria-modal="true">
          <div class="seven-swap-title" style="color: #EF4444;">${t('draw4_challenge_title')}</div>
          <div class="seven-swap-desc">
            ${t('draw4_challenge_desc', { name: this.escapeHtml(data.targetName || '') })}
          </div>
          <div class="seven-swap-desc" style="font-size: 0.75rem; opacity: 0.78; margin-top: 4px;">
            ${t('draw4_challenge_warn', { penalty: stackCount + 2, stack: stackCount })}
          </div>
          <div style="display: flex; gap: 0.6rem; justify-content: center; margin-top: 0.5rem;">
            <button class="btn-swap-target" id="btn-challenge-draw4" style="background: #EF4444; flex: 1;">
              ${t('draw4_challenge_btn')}
            </button>
            <button class="btn-swap-target" id="btn-accept-draw4" style="background: #6B7280; flex: 1;">
              ${t('draw4_accept_btn', { stack: stackCount })}
            </button>
          </div>
        </div>
      </div>
    `;

    const btnChallenge = container.querySelector('#btn-challenge-draw4');
    const btnAccept = container.querySelector('#btn-accept-draw4');

    const clearModal = () => {
      if (this._draw4AutoTimer) {
        clearTimeout(this._draw4AutoTimer);
        this._draw4AutoTimer = null;
      }
      container.innerHTML = '';
    };

    if (btnChallenge) {
      btnChallenge.addEventListener('click', () => {
        this.room.send('challenge_draw4', { challenge: true, targetId: data.targetId });
        this.soundManager.playTurnSound();
        clearModal();
      });
    }

    if (btnAccept) {
      btnAccept.addEventListener('click', () => {
        this.room.send('challenge_draw4', { challenge: false });
        this.soundManager.playDrawSound();
        clearModal();
      });
    }

    this._draw4AutoTimer = setTimeout(() => {
      if (container.querySelector('#btn-accept-draw4')) {
        this.room.send('challenge_draw4', { challenge: false });
        clearModal();
      }
    }, 10000);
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
      if (this.suggestedCardId && localPlayer && !localPlayer.cards.some(c => c.id === this.suggestedCardId)) {
        this.suggestedCardId = null;
      }
    }

    // Discard pile check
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

    // Update color ring & active color pill
    const ring = this.container.querySelector('#color-ring');
    if (ring) {
      const ringClass = 'color-ring ' + (state.currentColor || '');
      if (ring.className !== ringClass) ring.className = ringClass;
    }

    const colorPill = this.container.querySelector('#active-color-pill');
    if (colorPill) {
      const c = state.currentColor || '';
      colorPill.className = `active-color-pill ${c}`;
      const textEl = colorPill.querySelector('.active-color-text');
      const label = c ? getColorLabel(c) : '';
      if (textEl && textEl.textContent !== label) {
        textEl.textContent = label;
      }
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

    // Render opponents
    let opponentsKey = `${currentPlayerId}_`;
    state.players.forEach(p => {
      if (p.id !== this.localPlayerId) {
        opponentsKey += `${p.id}:${p.cardCount}:${p.hasCalledUno}:${p.isConnected}:${p.teamId || ''}:${p.isAfk || false}`;
        if (p.cards && p.cards.length > 0) {
          opponentsKey += `:${p.cards.map(c => c.id).join(',')}`;
        }
        opponentsKey += ';';
      }
    });
    // Include direction so "next player" indicator updates
    opponentsKey += `_dir:${state.direction}`;
    if (this._lastOpponentsKey !== opponentsKey) {
      this._lastOpponentsKey = opponentsKey;
      this.renderOpponents(state, currentPlayerId);
    }

    // Render local player hand & info
    if (localPlayer) {
      const infoKey = `${localPlayer.name}_${localPlayer.cardCount}_${localPlayer.hasCalledUno}_${isMyTurn}_${localPlayer.avatar || ''}_${localPlayer.teamId || ''}`;
      if (this._lastInfoKey !== infoKey) {
        this._lastInfoKey = infoKey;
        this.renderLocalInfo(localPlayer, isMyTurn);
      }

      let handKey = `${isMyTurn}_${state.currentColor || ''}_${state.stackActive ? state.stackCount : 0}_${topCard?.id || ''}_${this.handSortMode}_sugg:${this.suggestedCardId || ''}_`;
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

    // Jump-In Instant Button (House Rule: Jump-In)
    const jumpInBtn = this.container.querySelector('#btn-jump-in');
    if (jumpInBtn) {
      const jumpInRule = state.houseRules?.jumpIn;
      if (jumpInRule && !isMyTurn && topCard && topCard.color !== 'wild' && localPlayer) {
        const matchingCard = localPlayer.cards.find(c => c.color === topCard.color && c.value === topCard.value && c.color !== 'wild');
        if (matchingCard) {
          this.jumpInCardId = matchingCard.id;
          jumpInBtn.classList.remove('hidden');
          jumpInBtn.innerHTML = `⚡ CORTAR VEZ COM ${this.getCardName(matchingCard)}!`;
        } else {
          this.jumpInCardId = null;
          jumpInBtn.classList.add('hidden');
        }
      } else {
        this.jumpInCardId = null;
        jumpInBtn.classList.add('hidden');
      }
    }

    // Turn timer
    const timerEl = this.container.querySelector('#turn-timer');
    if (state.turnTimer > 0 && isMyTurn) {
      timerEl.textContent = `⏱ ${state.turnTimer}s`;
      timerEl.classList.remove('hidden');
      if (state.turnTimer <= (state.houseRules?.blitzTimer ? 5 : 10)) {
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
    if (!unoBtn) return;

    // Check for any vulnerable opponent (1 card, no UNO shout)
    let vulnerableOpponent = null;
    state.players.forEach(p => {
      if (p.id !== this.localPlayerId && p.cardCount === 1 && !p.hasCalledUno) {
        vulnerableOpponent = p;
      }
    });

    if (vulnerableOpponent) {
      // Priority: catching opponent without UNO — button pulses red
      unoBtn.className = 'uno-btn active-pulse';
      unoBtn.querySelector('.uno-btn-text').textContent = 'UNO!';
      unoBtn.title = `Pressione UNO! para pegar ${vulnerableOpponent.name} (${vulnerableOpponent.cardCount} carta sem gritar UNO!)`;
    } else if (localPlayer && localPlayer.cardCount <= 2 && !localPlayer.hasCalledUno) {
      // Player needs to shout UNO for themselves
      unoBtn.className = 'uno-btn active-pulse';
      unoBtn.querySelector('.uno-btn-text').textContent = 'UNO!';
      unoBtn.title = 'Você está com poucas cartas! Grite UNO!';
    } else if (localPlayer && localPlayer.hasCalledUno && localPlayer.cardCount <= 2) {
      // Already called, show green confirmation
      unoBtn.className = 'uno-btn claimed';
      unoBtn.querySelector('.uno-btn-text').textContent = '✓ UNO';
      unoBtn.title = 'UNO! já gritado';
    } else {
      // Idle state — still red and tappable for false-UNO penalty awareness
      unoBtn.className = 'uno-btn active-ready';
      unoBtn.querySelector('.uno-btn-text').textContent = 'UNO!';
      unoBtn.title = 'Pressione UNO! se alguém esquecer de gritar UNO';
    }
  }


  renderDiscardPile(discardPile) {
    const discardEl = this.container.querySelector('#discard-pile');
    if (!discardEl) return;

    if (!discardPile || discardPile.length === 0) {
      discardEl.innerHTML = '';
      this.lastTopCardId = null;
      return;
    }

    const currentTop = discardPile[discardPile.length - 1];
    const isNewTop = currentTop && currentTop.id !== this.lastTopCardId;

    // Fast-path: append new top card directly without tearing down previous cards
    if (isNewTop && discardEl.children.length > 0) {
      const prevTop = discardEl.lastElementChild;
      if (prevTop) {
        prevTop.style.boxShadow = '';
        prevTop.style.opacity = '0.85';
      }

      const cardTheme = currentTop.deckTheme || 'default';
      const cardEl = createCardElement(currentTop, true, false, cardTheme);
      cardEl.classList.add('stacked');
      cardEl.style.pointerEvents = 'none';

      const originalIndex = discardPile.length - 1;
      const transform = this.getCardStackTransform(currentTop.id || String(originalIndex), originalIndex);
      cardEl.style.transform = `translate(${transform.x}px, ${transform.y}px) rotate(${transform.rot}deg)`;
      cardEl.style.zIndex = discardEl.children.length + 1;
      cardEl.style.boxShadow = '0 12px 28px rgba(0, 0, 0, 0.5), 0 0 20px rgba(255, 255, 255, 0.25)';

      discardEl.appendChild(cardEl);
      animateCardPlay(cardEl, this.container);
      this.lastTopCardId = currentTop.id;

      // Keep max 8 visible cards to prevent memory & compositing strain
      while (discardEl.children.length > 8) {
        discardEl.firstElementChild.remove();
      }
      return;
    }

    // Initial render or complete reshuffle
    const maxVisible = 8;
    const startIndex = Math.max(0, discardPile.length - maxVisible);
    const visibleCards = [];
    for (let i = startIndex; i < discardPile.length; i++) {
      visibleCards.push({ card: discardPile[i], originalIndex: i });
    }

    discardEl.innerHTML = '';

    visibleCards.forEach(({ card, originalIndex }, idx) => {
      const isTop = idx === visibleCards.length - 1;
      const cardTheme = card.deckTheme || 'default';
      const cardEl = createCardElement(card, true, false, cardTheme);
      cardEl.classList.add('stacked');
      cardEl.style.pointerEvents = 'none';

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
    const rot = ((Math.abs(hash) % 24) - 12);
    const x = ((Math.abs(hash >> 3) % 12) - 6);
    const y = ((Math.abs(hash >> 6) % 12) - 6);
    return { rot, x, y };
  }

  renderLocalInfo(player, isMyTurn) {
    const infoEl = this.container.querySelector('#local-info');
    if (!infoEl) return;

    let badge = infoEl.querySelector('.local-player-badge');
    if (!badge) {
      const avatarHtml = player.avatar
        ? `<img src="${player.avatar}" class="local-avatar" alt="${player.name}">`
        : `<div class="local-avatar placeholder">${(player.name || 'J').charAt(0).toUpperCase()}</div>`;
      const teamTag = player.teamId ? `<span class="teammate-partner-badge" style="background:#2563EB;">TIME ${player.teamId}</span>` : '';

      infoEl.innerHTML = `
        <div class="local-player-badge ${isMyTurn ? 'my-turn' : ''}">
          ${avatarHtml}
          <div class="local-player-text">
            <span class="local-name">${player.name} ${teamTag}</span>
            <span class="local-card-count">${player.cardCount} cartas</span>
          </div>
          <span class="local-uno-badge-slot"></span>
          <span class="local-turn-badge-slot"></span>
        </div>
      `;
      badge = infoEl.querySelector('.local-player-badge');
    }

    if (!badge) return;
    badge.classList.toggle('my-turn', isMyTurn);

    const countEl = badge.querySelector('.local-card-count');
    if (countEl && countEl.textContent !== `${player.cardCount} cartas`) {
      countEl.textContent = `${player.cardCount} cartas`;
    }

    const unoSlot = badge.querySelector('.local-uno-badge-slot');
    if (unoSlot) {
      const expectedUno = player.hasCalledUno && player.cardCount <= 2 ? '<span class="badge-uno-called">UNO!</span>' : '';
      if (unoSlot.innerHTML !== expectedUno) unoSlot.innerHTML = expectedUno;
    }

    const turnSlot = badge.querySelector('.local-turn-badge-slot');
    if (turnSlot) {
      const expectedTurn = isMyTurn ? '<span class="turn-badge">SUA VEZ!</span>' : '';
      if (turnSlot.innerHTML !== expectedTurn) turnSlot.innerHTML = expectedTurn;
    }
  }

  renderOpponents(state, currentPlayerId) {
    const area = this.container.querySelector('#opponents-area');
    if (!area) return;

    const order = [];
    for (let i = 0; i < state.playerOrder.length; i++) {
      order.push(state.playerOrder[i]);
    }

    const myIndex = order.indexOf(this.localPlayerId);
    const positions = this.getOpponentPositions(order.length - 1);
    const localPlayer = state.players.get(this.localPlayerId);
    const isTeamMode = !!state.houseRules?.teamMode;

    const existingSlots = new Map();
    area.querySelectorAll('.opponent-slot').forEach(s => {
      if (s.dataset.playerId) existingSlots.set(s.dataset.playerId, s);
    });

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
      const isTeammate = isTeamMode && localPlayer?.teamId && opp.teamId && (localPlayer.teamId === opp.teamId);
      const isAfk = !!opp.isAfk;

      // Determine if this opponent is NEXT to play
      const nextIndex = (state.currentPlayerIndex + state.direction + state.playerOrder.length) % state.playerOrder.length;
      const nextPlayerId = state.playerOrder[nextIndex];
      const isNext = oppId === nextPlayerId && !isTurn;

      let el = existingSlots.get(oppId);
      const isNew = !el;

      if (isNew) {
        el = document.createElement('div');
        el.dataset.playerId = oppId;
        const avatarUrl = opp.avatar || '';
        const avatarHtml = avatarUrl
          ? `<img src="${avatarUrl}" class="opponent-avatar" alt="${opp.name}">`
          : `<div class="opponent-avatar placeholder">${opp.name.charAt(0).toUpperCase()}</div>`;

        el.innerHTML = `
          <div class="opponent-avatar-wrap">
            ${avatarHtml}
            <span class="opponent-uno-slot"></span>
          </div>
          <div class="opponent-info">
            <span class="opponent-teammate-slot"></span>
            <span class="opponent-name">${opp.name} ${opp.isBot ? '🤖' : ''}</span>
            <span class="opponent-count">${opp.cardCount} cartas</span>
          </div>
          <div class="opponent-cards-wrap"></div>
        `;
        area.appendChild(el);
      } else {
        existingSlots.delete(oppId);
      }

      el.className = `opponent-slot ${pos} ${isTurn ? 'active' : ''} ${isVulnerable ? 'unprotected-uno' : ''} ${isTeammate ? 'is-teammate' : ''} ${isAfk ? 'is-afk' : ''} ${isNext ? 'is-next' : ''}`;
      el.dataset.cardCount = opp.cardCount;

      // Update count text
      const countEl = el.querySelector('.opponent-count');
      if (countEl && countEl.textContent !== `${opp.cardCount} cartas`) {
        countEl.textContent = `${opp.cardCount} cartas`;
      }

      // Update UNO badge
      const unoSlot = el.querySelector('.opponent-uno-slot');
      if (unoSlot) {
        const expectedUnoHtml = opp.hasCalledUno && opp.cardCount <= 2
          ? '<span class="opponent-uno-badge">UNO!</span>'
          : (isVulnerable ? '<span class="opponent-uno-alert" title="Clique para contestar!">🚨 SEM UNO!</span>' : '');
        if (unoSlot.innerHTML !== expectedUnoHtml) {
          unoSlot.innerHTML = expectedUnoHtml;
        }
      }

      // Update teammate badge
      const teamSlot = el.querySelector('.opponent-teammate-slot');
      if (teamSlot) {
        const expectedTeamHtml = isTeammate
          ? `<span class="teammate-partner-badge">🤝 SEU PARCEIRO (TIME ${opp.teamId})</span>`
          : (opp.teamId ? `<span class="teammate-partner-badge" style="background: #DC2626;">TIME ${opp.teamId}</span>` : '');
        if (teamSlot.innerHTML !== expectedTeamHtml) {
          teamSlot.innerHTML = expectedTeamHtml;
        }
      }

      // Update cards display
      const cardsWrap = el.querySelector('.opponent-cards-wrap');
      if (cardsWrap) {
        if (!isTeammate) {
          const oppDeckTheme = opp.deckTheme || 'default';
          const oppThemeClass = oppDeckTheme === 'onepiece' ? 'theme-onepiece' : '';
          const showCards = Math.min(opp.cardCount, 7);
          const cardKey = `${showCards}_${opp.cardCount}_${oppThemeClass}`;
          if (cardsWrap.dataset.cardKey !== cardKey) {
            cardsWrap.dataset.cardKey = cardKey;
            let cardsHtml = '<div class="opponent-cards">';
            for (let c = 0; c < showCards; c++) {
              cardsHtml += `<div class="card-mini card-back-mini ${oppThemeClass}"></div>`;
            }
            if (opp.cardCount > 7) {
              cardsHtml += `<span class="more-cards">+${opp.cardCount - 7}</span>`;
            }
            cardsHtml += '</div>';
            cardsWrap.innerHTML = cardsHtml;
          }
        } else if (opp.cards) {
          const partnerCardsKey = opp.cards.map(c => `${c.id}:${c.color}:${c.value}`).join(';');
          if (cardsWrap.dataset.partnerCardsKey !== partnerCardsKey) {
            cardsWrap.dataset.partnerCardsKey = partnerCardsKey;
            cardsWrap.innerHTML = `
              <div class="teammate-hand-container">
                <span class="teammate-hint-instruction">💡 Toque numa carta para dar dica</span>
                <div class="teammate-hand-preview" title="Cartas do seu parceiro (Clique para dar dica)"></div>
              </div>
            `;
            const previewStrip = cardsWrap.querySelector('.teammate-hand-preview');
            opp.cards.forEach((card, idx) => {
              const miniEl = this.createTeammateMiniCard(card, oppId, idx);
              previewStrip.appendChild(miniEl);
            });
          }
        }
      }

      if (isVulnerable) {
        el.style.cursor = 'pointer';
        el.onclick = () => {
          this.room.send('challenge_uno', { targetId: oppId });
        };
      } else {
        el.style.cursor = '';
        el.onclick = null;
      }
    }

    // Remove slots of players who left
    existingSlots.forEach(s => s.remove());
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

  suggestCardToPartner(partnerId, card) {
    if (!this.room || !card) return;
    this.soundManager.playHintSound();
    const cardName = this.getCardName(card);
    this.room.send('suggest_card', {
      targetId: partnerId,
      cardId: card.id,
      cardColor: card.color,
      cardValue: card.value,
      cardName
    });
  }

  createTeammateMiniCard(card, oppId, idx) {
    const mini = document.createElement('div');
    mini.className = `teammate-mini-card color-${card.color}`;
    mini.dataset.cardId = card.id;
    const cardName = this.getCardName(card);
    mini.title = card.color === 'wild'
      ? `🎨 Sugerir cor para ${cardName}`
      : `💡 Sugerir jogar ${cardName}`;

    if (idx > 0) {
      mini.style.marginLeft = '-8px';
    }

    let displayVal = card.value;
    if (card.value === 'skip') displayVal = '⊘';
    else if (card.value === 'reverse') displayVal = '⇄';
    else if (card.value === 'draw2') displayVal = '+2';
    else if (card.value === 'wild') displayVal = '★';
    else if (card.value === 'wild_draw4') displayVal = '+4';

    mini.innerHTML = `
      <div class="teammate-mini-oval">
        <span class="teammate-mini-val">${displayVal}</span>
      </div>
    `;

    mini.addEventListener('click', (e) => {
      e.stopPropagation();
      if (card.color === 'wild') {
        // Show color suggestion popup for wild cards
        this.showColorSuggestionPopup(oppId, card, mini);
      } else {
        this.suggestCardToPartner(oppId, card);
      }
    });

    return mini;
  }

  renderHand(localPlayer, isMyTurn, state, topCard) {
    const handEl = this.container.querySelector('#local-hand');
    if (!handEl) return;

    const cards = [];
    for (let i = 0; i < localPlayer.cards.length; i++) {
      cards.push(localPlayer.cards[i]);
    }

    const count = cards.length;
    if (count === 0) {
      handEl.innerHTML = '';
      return;
    }

    // Hand Sorting according to user selection
    if (this.handSortMode === 'color') {
      const colorOrder = { red: 0, blue: 1, green: 2, yellow: 3, wild: 4 };
      cards.sort((a, b) => {
        const colDiff = (colorOrder[a.color] ?? 5) - (colorOrder[b.color] ?? 5);
        if (colDiff !== 0) return colDiff;
        return String(a.value).localeCompare(String(b.value));
      });
    } else if (this.handSortMode === 'value') {
      const valueOrder = {
        '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
        'skip': 10, 'reverse': 11, 'draw2': 12, 'wild': 13, 'wild_draw4': 14
      };
      cards.sort((a, b) => {
        const valA = valueOrder[a.value] ?? 20;
        const valB = valueOrder[b.value] ?? 20;
        if (valA !== valB) return valA - valB;
        return String(a.color).localeCompare(String(b.color));
      });
    }

    // Prune any selected IDs that are no longer in player's hand
    this.selectedCardOrder = this.selectedCardOrder.filter(id => cards.some(c => c.id === id));

    const isStackInProgress = this.selectedCardOrder.length > 0;
    const selectedCards = this.selectedCardOrder.map(id => cards.find(c => c.id === id)).filter(Boolean);
    const currentStackValue = selectedCards.length > 0 ? selectedCards[0].value : null;

    const isMobile = window.innerWidth <= 650;
    const isLandscapeMobile = window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
    const maxFanSpread = isMobile || isLandscapeMobile ? 14 : (count > 12 ? 26 : 36);
    const angleStep = count > 1 ? Math.min(isMobile ? 2.2 : 4.5, maxFanSpread / (count - 1)) : 0;
    const startAngle = -(angleStep * (count - 1)) / 2;
    const myTheme = localPlayer.deckTheme || this.coinManager.getEquippedDeck();

    // Dynamically calculate negative margin so even 15-24 cards fit cleanly without clipping
    const cardWidth = isMobile ? (window.innerWidth <= 420 ? 64 : 70) : 85;
    const maxHandWidth = Math.min(window.innerWidth - (isMobile ? 20 : 96), isMobile ? 540 : 1240);
    let cardMargin = isMobile ? -26 : (count > 10 ? -28 : -18);
    if (count > 1) {
      const naturalWidth = cardWidth + (count - 1) * (cardWidth + cardMargin);
      if (naturalWidth > maxHandWidth) {
        const step = (maxHandWidth - cardWidth) / (count - 1);
        const minStep = isMobile ? 24 : 30;
        const actualStep = Math.max(minStep, step);
        cardMargin = Math.min(-10, Math.floor(actualStep - cardWidth));
      }
    }

    // Map existing card DOM nodes by ID for surgical in-place reconciliation
    const existingCardEls = new Map();
    handEl.querySelectorAll('.card').forEach(el => {
      if (el.dataset.id) existingCardEls.set(el.dataset.id, el);
    });

    const colorNames = { red: 'Vermelho', blue: 'Azul', green: 'Verde', yellow: 'Amarelo', wild: 'Coringa' };

    cards.forEach((card, index) => {
      let cardEl = existingCardEls.get(card.id);
      const isNewElement = !cardEl;

      if (isNewElement) {
        cardEl = createCardElement(card, true, false, myTheme);
        cardEl.dataset.id = card.id;
      } else {
        existingCardEls.delete(card.id);
      }

      cardEl.title = `${this.getCardName(card)} (${colorNames[card.color] || card.color})`;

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

      // In Jump-In mode, identical cards are also interactive out of turn
      const isJumpInCard = !isMyTurn && state.houseRules?.jumpIn && topCard && topCard.color !== 'wild' && (card.color === topCard.color && card.value === topCard.value && card.color !== 'wild');

      const isInteractive = (isMyTurn && (directPlayable || matchesActiveStack || valueGroupCanStartStack)) || isJumpInCard;

      const orderIndex = this.selectedCardOrder.indexOf(card.id);
      const isSelected = orderIndex !== -1;

      cardEl.classList.toggle('playable', isInteractive);
      cardEl.classList.toggle('not-playable', !isInteractive);
      cardEl.classList.toggle('selected-stack', isSelected);
      cardEl.classList.toggle('stack-bridge-unlocked', isInteractive && !directPlayable && (matchesActiveStack || valueGroupCanStartStack));
      cardEl.classList.toggle('has-duplicates', isInteractive && hasDuplicates);

      // Selected stack order badge
      let orderBadge = cardEl.querySelector('.stack-order-badge');
      if (isSelected) {
        const isLastSelected = orderIndex === this.selectedCardOrder.length - 1 && this.selectedCardOrder.length >= 2;
        const badgeText = isLastSelected ? `${orderIndex + 1}º (Topo)` : `${orderIndex + 1}º`;
        if (!orderBadge) {
          orderBadge = document.createElement('div');
          cardEl.appendChild(orderBadge);
        }
        orderBadge.className = 'stack-order-badge' + (isLastSelected ? ' top-card-badge' : '');
        orderBadge.textContent = badgeText;
      } else if (orderBadge) {
        orderBadge.remove();
      }

      // Newly drawn card highlight badge
      const isNewlyDrawn = !!(this.drawnCardInfo && card.id === this.drawnCardInfo.card?.id);
      cardEl.classList.toggle('newly-drawn-card', isNewlyDrawn);
      cardEl.classList.toggle('drawn-card-highlight', isNewlyDrawn && !!this.drawnCardInfo?.canPlay);
      let newBadge = cardEl.querySelector('.new-card-badge');
      if (isNewlyDrawn) {
        if (!newBadge) {
          newBadge = document.createElement('span');
          newBadge.className = 'new-card-badge';
          newBadge.textContent = 'Nova 🎴';
          cardEl.appendChild(newBadge);
        }
      } else if (newBadge && !isJumpInCard) {
        newBadge.remove();
      }

      // Teammate suggestion hint badge (2v2 mode)
      const isSuggested = !!(this.suggestedCardId && card.id === this.suggestedCardId);
      cardEl.classList.toggle('partner-suggested-card', isSuggested);
      let hintBadge = cardEl.querySelector('.hint-card-badge');
      if (isSuggested) {
        if (!hintBadge) {
          hintBadge = document.createElement('span');
          hintBadge.className = 'hint-card-badge';
          hintBadge.innerHTML = '💡 Dica!';
          cardEl.appendChild(hintBadge);
        }
      } else if (hintBadge) {
        hintBadge.remove();
      }

      // Jump-in out of turn badge
      if (isJumpInCard) {
        if (!newBadge) {
          newBadge = document.createElement('span');
          newBadge.className = 'new-card-badge';
          cardEl.appendChild(newBadge);
        }
        newBadge.style.background = '#EF4444';
        newBadge.textContent = '⚡ CORTE';
        cardEl.style.boxShadow = '0 0 16px rgba(239, 68, 68, 0.85)';
      } else if (!isNewlyDrawn && cardEl.style.boxShadow && cardEl.style.boxShadow.includes('239, 68, 68')) {
        cardEl.style.boxShadow = '';
      }

      // Duplicate counter and bottom pill
      let dupTag = cardEl.querySelector('.duplicate-tag');
      let bottomPill = cardEl.querySelector('.stack-bottom-pill');
      if (isInteractive && hasDuplicates) {
        if (!dupTag) {
          dupTag = document.createElement('span');
          dupTag.className = 'duplicate-tag';
          dupTag.title = 'Toque para selecionar e empilhar';
          cardEl.appendChild(dupTag);
        }
        dupTag.textContent = `${sameValueCards.length}x ⚡`;

        if (!bottomPill) {
          bottomPill = document.createElement('span');
          bottomPill.className = 'stack-bottom-pill';
          bottomPill.textContent = '⚡ Empilhar';
          bottomPill.title = 'Toque na parte inferior para empilhar';
          cardEl.appendChild(bottomPill);
        }
      } else {
        if (dupTag) dupTag.remove();
        if (bottomPill) bottomPill.remove();
      }

      const angle = startAngle + (angleStep * index);
      const yOffset = isMobile ? Math.abs(angle) * 0.35 : Math.abs(angle) * 1.5;
      cardEl.style.transform = isSelected
        ? `rotate(${angle}deg) translateY(${yOffset - (isMobile ? 26 : 36)}px) scale(1.12)`
        : `rotate(${angle}deg) translateY(${yOffset}px)`;
      cardEl.style.zIndex = isSelected ? 100 + index : index + 1;

      // Ensure proper DOM position
      if (handEl.children[index] !== cardEl) {
        handEl.insertBefore(cardEl, handEl.children[index] || null);
      }
    });

    // Remove cards no longer in hand
    existingCardEls.forEach(el => el.remove());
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
        this.selectedCardOrder = [];
        this.updateStackPlayBar();
        if (directPlayable) {
          this.playCard(card);
          return;
        }
        const localPlayer = state.players.get(this.localPlayerId);
        this.renderHand(localPlayer, isMyTurn, state, topCard);
        return;
      }
    }

    // Single Card Play
    if (directPlayable) {
      this.playCard(card);
      return;
    }

    // Bridge stack mode
    const sameValueCards = allCards.filter(c => c.value === card.value && c.color !== 'wild');
    const canBridge = sameValueCards.some(c => this.canPlayLocally(c, topCard, state.currentColor, state.stackActive));
    if (canBridge) {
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
      // If a partner suggested a color, highlight it
      if (this.suggestedColor) {
        this.highlightSuggestedColor(this.suggestedColor);
      }
      return;
    }

    // 3D flight animation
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
    if (this.suggestedCardId && cardIds.includes(this.suggestedCardId)) {
      this.suggestedCardId = null;
    }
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
      if (this.suggestedCardId && cardIds.includes(this.suggestedCardId)) {
        this.suggestedCardId = null;
      }
      this.pendingWildCardIds = null;
      this.suggestedColor = null;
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

  // ===== CHAT SYSTEM =====

  setupChatDrawer() {
    const drawer = this.container.querySelector('#chat-drawer');
    const toggle = this.container.querySelector('#chat-toggle');
    const input = this.container.querySelector('#chat-input');
    const sendBtn = this.container.querySelector('#chat-send');
    const closeBtn = this.container.querySelector('#chat-close');
    const backdrop = this.container.querySelector('#chat-backdrop');
    const toolbarBtn = this.container.querySelector('#btn-open-chat');

    if (!drawer) return;

    const openChat = () => {
      drawer.classList.remove('collapsed');
      if (backdrop) backdrop.classList.remove('hidden');
      this.clearUnreadChat();
      setTimeout(() => input?.focus(), 150);
    };

    const closeChat = () => {
      drawer.classList.add('collapsed');
      if (backdrop) backdrop.classList.add('hidden');
    };

    const toggleChat = () => {
      if (drawer.classList.contains('collapsed')) {
        openChat();
      } else {
        closeChat();
      }
    };

    // Toggle button on table side
    if (toggle) {
      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleChat();
      });
    }

    // Hand toolbar chat button
    if (toolbarBtn) {
      toolbarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleChat();
      });
    }

    // Close button (X) inside header
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeChat();
      });
    }

    // Backdrop click outside to close
    if (backdrop) {
      backdrop.addEventListener('click', () => {
        closeChat();
      });
    }

    // Send on Enter key
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.sendChatMessage();
        }
      });
    }

    // Send on button click
    if (sendBtn) {
      sendBtn.addEventListener('click', () => this.sendChatMessage());
    }

    // Setup tabs (show team tab only in team mode)
    this.updateChatTabs();
  }

  clearUnreadChat() {
    this.unreadCount = 0;
    const badges = this.container.querySelectorAll('#chat-unread-badge, #toolbar-chat-badge');
    badges.forEach(badge => {
      badge.classList.add('hidden');
      badge.textContent = '0';
    });
  }

  updateChatTabs() {
    const tabsContainer = this.container.querySelector('#chat-tabs');
    if (!tabsContainer) return;

    const isTeamMode = !!this.room.state?.houseRules?.teamMode;
    if (isTeamMode) {
      tabsContainer.innerHTML = `
        <button class="chat-tab active" data-channel="all">Todos</button>
        <button class="chat-tab" data-channel="team">🔒 Equipa</button>
      `;
      tabsContainer.querySelectorAll('.chat-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          tabsContainer.querySelectorAll('.chat-tab').forEach(t => t.classList.remove('active'));
          tab.classList.add('active');
          this.activeChatChannel = tab.dataset.channel;
        });
      });
    } else {
      tabsContainer.innerHTML = '';
    }
  }

  sendChatMessage() {
    const input = this.container.querySelector('#chat-input');
    const text = input?.value?.trim();
    if (!text) return;

    this.room.send('chat_message', {
      text,
      channel: this.activeChatChannel || 'all'
    });
    input.value = '';
  }

  appendChatMessage({ senderName, text, channel, senderId, timestamp }) {
    if (!text) return;

    // Deduplicate identical chat messages within 500ms
    const now = Date.now();
    const msgKey = `${senderId}_${text}`;
    if (this._lastChatMsgKey === msgKey && (now - (this._lastChatMsgTime || 0)) < 500) {
      return;
    }
    this._lastChatMsgKey = msgKey;
    this._lastChatMsgTime = now;

    const messagesContainer = this.container.querySelector('#chat-messages');
    if (!messagesContainer) return;

    const isLocal = senderId === this.localPlayerId;
    const isTeam = channel === 'team';

    const msgEl = document.createElement('div');
    msgEl.className = `chat-msg ${isLocal ? 'chat-msg-self' : ''} ${isTeam ? 'chat-msg-team' : ''}`;
    msgEl.innerHTML = `
      ${isTeam ? '<span class="chat-team-tag">🔒 Equipa</span>' : ''}
      <span class="chat-sender">${isLocal ? 'Tu' : this.escapeHtml(senderName)}:</span>
      <span class="chat-text">${this.escapeHtml(text)}</span>
    `;
    messagesContainer.appendChild(msgEl);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;

    // Badges for unread messages when drawer is collapsed
    const drawer = this.container.querySelector('#chat-drawer');
    if (drawer && drawer.classList.contains('collapsed') && !isLocal) {
      this.unreadCount = (this.unreadCount || 0) + 1;
      const countText = this.unreadCount > 9 ? '9+' : this.unreadCount;
      const badges = this.container.querySelectorAll('#chat-unread-badge, #toolbar-chat-badge');
      badges.forEach(badge => {
        badge.textContent = countText;
        badge.classList.remove('hidden');
      });
    }

    // Keep max 100 messages in DOM
    const allMsgs = messagesContainer.querySelectorAll('.chat-msg');
    if (allMsgs.length > 100) {
      allMsgs[0].remove();
    }
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // ===== COLOR SUGGESTION SYSTEM (2v2) =====

  highlightSuggestedColor(color) {
    const colorPicker = this.container.querySelector('#color-picker');
    if (!colorPicker || colorPicker.classList.contains('hidden')) return;

    const options = colorPicker.querySelectorAll('.color-option');
    options.forEach(opt => {
      opt.classList.remove('partner-suggested-color');
      const existingBadge = opt.querySelector('.color-hint-badge');
      if (existingBadge) existingBadge.remove();

      if (opt.dataset.color === color) {
        opt.classList.add('partner-suggested-color');
        const badge = document.createElement('span');
        badge.className = 'color-hint-badge';
        badge.textContent = '💡';
        opt.appendChild(badge);
      }
    });
  }

  showColorSuggestionPopup(partnerId, card, anchorEl) {
    // Remove any existing popup
    const existing = document.querySelector('.color-suggest-popup');
    if (existing) existing.remove();

    const popup = document.createElement('div');
    popup.className = 'color-suggest-popup';
    popup.innerHTML = `
      <div class="color-suggest-title">Sugerir cor:</div>
      <div class="color-suggest-options">
        <button class="color-dot color-dot-red" data-color="red" title="Vermelho"></button>
        <button class="color-dot color-dot-blue" data-color="blue" title="Azul"></button>
        <button class="color-dot color-dot-green" data-color="green" title="Verde"></button>
        <button class="color-dot color-dot-yellow" data-color="yellow" title="Amarelo"></button>
      </div>
      <button class="color-suggest-card-btn">💡 Sugerir Carta</button>
    `;

    // Position above the mini-card
    const rect = anchorEl.getBoundingClientRect();
    popup.style.left = `${Math.max(4, Math.min(rect.left, window.innerWidth - 160))}px`;
    popup.style.top = `${Math.max(4, rect.top - 100)}px`;

    popup.querySelectorAll('.color-dot').forEach(dot => {
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        this.room.send('suggest_color', {
          targetId: partnerId,
          suggestedColor: dot.dataset.color
        });
        this.soundManager.playHintSound();
        popup.remove();
      });
    });

    popup.querySelector('.color-suggest-card-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.suggestCardToPartner(partnerId, card);
      popup.remove();
    });

    document.body.appendChild(popup);

    // Close on click outside
    setTimeout(() => {
      const closeHandler = (e) => {
        if (!popup.contains(e.target)) {
          popup.remove();
          document.removeEventListener('click', closeHandler);
        }
      };
      document.addEventListener('click', closeHandler);
    }, 10);
  }
}

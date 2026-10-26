import CoinManager from '../game/CoinManager.js';
import { getTheme, getAllThemes } from '../game/DeckThemes.js';
import Shop from './Shop.js';
import { SoundManager } from '../audio/SoundManager.js';

export class Lobby {
  constructor(container, room, playerInfo, onLeave) {
    this.container = container;
    this.room = room;
    this.playerInfo = typeof playerInfo === 'object' ? playerInfo : { id: playerInfo, name: 'Jogador', avatar: null };
    this.localPlayerId = this.playerInfo.id;
    this.onLeave = onLeave;
    this.coinManager = CoinManager.getInstance(this.localPlayerId);
    this.soundManager = SoundManager.getInstance();
    this.isRulesModalOpen = false;

    this._isCopying = false;
    this._lastActionType = null;

    // Sync local deck theme to server on lobby open
    const equippedDeckId = this.coinManager.getEquippedDeck();
    if (this.room && this.room.send) {
      this.room.send('set_deck_theme', { deckTheme: equippedDeckId });
    }
    this.soundManager.setDeckTheme(equippedDeckId);

    this.ensureDOMShell();
    this.render();
  }

  ensureDOMShell() {
    if (this.container.querySelector('.lobby-modal')) return;

    this.container.className = 'uno-menu-screen';
    this.container.innerHTML = `
      <!-- Corner Decorative Cards (Matching user screenshot) -->
      <div class="felt-corner-card top-left"></div>
      <div class="felt-corner-card top-right"></div>
      <div class="felt-corner-card bottom-left"></div>
      <div class="felt-corner-card bottom-right"></div>

      <!-- Top Coin & Shop Button -->
      <div class="menu-top-bar">
        <button id="btn-lobby-shop" class="menu-shop-btn" title="Loja de Baralhos">
          <span class="coin-icon">🪙</span>
          <span class="coin-count" id="lobby-coin-count">0</span>
          <span class="shop-tag">Loja</span>
        </button>
      </div>

      <!-- Central Modal -->
      <div class="uno-modal-card lobby-modal">
        <div class="uno-pill-badge">UNO</div>

        <!-- Game Code Section -->
        <div class="lobby-code-section">
          <div class="lobby-code-label">GAME CODE</div>
          <div class="lobby-code-value" id="btn-copy-code" title="Clique para copiar o código">
          </div>
          <div class="lobby-code-sub">Share it (2–8 players)</div>
        </div>

        <!-- Players List -->
        <div class="lobby-players-list" id="lobby-players-list">
        </div>

        <!-- House Rules Bar -->
        <div class="lobby-rules-section" style="display: flex; flex-direction: column; gap: 0.35rem; width: 100%;">
          <button id="btn-lobby-rules" class="lobby-rules-btn" title="Configurar regras da partida">
            ⚙️ Regras da Sala
          </button>
          <div class="lobby-active-rules-tags" id="lobby-active-rules-tags">
          </div>
        </div>

        <!-- Quick Deck Bar -->
        <div class="lobby-deck-bar">
          <span class="deck-bar-title">Seu Baralho:</span>
          <div class="deck-bar-pills" id="lobby-deck-pills">
          </div>
        </div>

        <!-- Host Bot Addition Controls Container -->
        <div id="lobby-bot-container">
        </div>

        <!-- Primary Action Button Container -->
        <div id="lobby-action-container">
        </div>

        <!-- Leave Button -->
        <button id="btn-leave-room" class="btn-uno-red">
          Leave
        </button>
      </div>
    `;

    this.attachStaticEvents();
  }

  attachStaticEvents() {
    // Copy code on click
    const codeEl = this.container.querySelector('#btn-copy-code');
    if (codeEl) {
      codeEl.addEventListener('click', () => {
        const state = this.room.state || {};
        const roomCode = state.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1';
        navigator.clipboard.writeText(roomCode);
        this.soundManager.playCoinSound();
        this._isCopying = true;
        const originalText = codeEl.innerHTML;
        codeEl.innerHTML = '<span style="font-size: 1.1rem; color: #16A34A; letter-spacing: 2px;">COPIADO! ✓</span>';
        setTimeout(() => {
          this._isCopying = false;
          const currentCode = (this.room.state?.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1').split('').join(' ');
          codeEl.textContent = currentCode;
        }, 1200);
      });
    }

    // Rules button
    const btnRules = this.container.querySelector('#btn-lobby-rules');
    if (btnRules) {
      btnRules.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        const state = this.room.state || {};
        const isHost = !state.hostId || state.hostId === this.localPlayerId;
        this.openRulesModal(isHost, false);
      });
    }

    // Leave button
    const btnLeave = this.container.querySelector('#btn-leave-room');
    if (btnLeave) {
      btnLeave.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        if (this.onLeave) {
          this.onLeave();
        } else if (this.room) {
          this.room.leave();
        }
      });
    }

    // Shop button
    const btnShop = this.container.querySelector('#btn-lobby-shop');
    if (btnShop) {
      btnShop.addEventListener('click', () => {
        const shop = new Shop(this.container, this.coinManager, () => {
          const eq = this.coinManager.getEquippedDeck();
          this.soundManager.setDeckTheme(eq);
          this.room.send('set_deck_theme', { deckTheme: eq });
          this.render();
        });
        shop.show();
      });
    }
  }

  render() {
    this.ensureDOMShell();

    const state = this.room.state || {};
    const isHost = !state.hostId || state.hostId === this.localPlayerId;
    const roomCode = state.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1';
    const houseRules = state.houseRules || {};

    const equippedDeckId = this.coinManager.getEquippedDeck();
    const coins = this.coinManager.getBalance();
    const ownedDeckIds = this.coinManager.getOwnedDecks();

    // 1. Update Coins
    const coinEl = this.container.querySelector('#lobby-coin-count');
    if (coinEl && coinEl.textContent !== String(coins)) {
      coinEl.textContent = coins;
    }

    // 2. Update Code
    const formattedCode = roomCode.split('').join(' ');
    const codeEl = this.container.querySelector('#btn-copy-code');
    if (codeEl && !this._isCopying && codeEl.textContent.trim() !== formattedCode) {
      codeEl.textContent = formattedCode;
    }

    // 3. Update Rules Button Text
    const btnRules = this.container.querySelector('#btn-lobby-rules');
    if (btnRules) {
      const expectedText = `⚙️ Regras da Sala ${isHost ? '(Configurar)' : ''}`;
      if (btnRules.textContent.trim() !== expectedText.trim()) {
        btnRules.textContent = expectedText;
      }
    }

    // 4. Update Active Rules Tags
    const activeRulesPills = [];
    if (houseRules.jumpIn) activeRulesPills.push('<span class="rule-tag">⚡ Corte (Jump-In)</span>');
    if (houseRules.sevenZero) activeRulesPills.push('<span class="rule-tag">🔄 Regra 7-0</span>');
    if (houseRules.blitzTimer) activeRulesPills.push('<span class="rule-tag">⏱️ Blitz (15s)</span>');
    if (houseRules.teamMode) activeRulesPills.push('<span class="rule-tag">👥 Duplas 2v2</span>');
    if (houseRules.draw4Challenge) activeRulesPills.push('<span class="rule-tag">🛡️ Desafio +4</span>');
    if (activeRulesPills.length === 0) activeRulesPills.push('<span class="rule-tag" style="opacity: 0.75;">Regras Clássicas</span>');

    const rulesTagsEl = this.container.querySelector('#lobby-active-rules-tags');
    const activeRulesHtml = activeRulesPills.join('');
    if (rulesTagsEl && rulesTagsEl.innerHTML !== activeRulesHtml) {
      rulesTagsEl.innerHTML = activeRulesHtml;
    }

    // 5. Update Deck Switcher Pills
    const deckSwitchersHtml = getAllThemes()
      .filter(t => ownedDeckIds.includes(t.id))
      .map(theme => {
        const isEquipped = theme.id === equippedDeckId;
        return `
          <button class="deck-toggle-pill ${isEquipped ? 'active' : ''}" data-deck-id="${theme.id}">
            ${theme.icon} ${theme.name}
          </button>
        `;
      }).join('');

    const deckPillsEl = this.container.querySelector('#lobby-deck-pills');
    if (deckPillsEl && deckPillsEl.innerHTML.trim() !== deckSwitchersHtml.trim()) {
      deckPillsEl.innerHTML = deckSwitchersHtml;
      deckPillsEl.querySelectorAll('.deck-toggle-pill').forEach(pill => {
        pill.addEventListener('click', (e) => {
          const deckId = e.currentTarget.getAttribute('data-deck-id');
          if (deckId && deckId !== this.coinManager.getEquippedDeck()) {
            this.coinManager.equipDeck(deckId);
            this.soundManager.setDeckTheme(deckId);
            this.soundManager.playCardSound();
            this.room.send('set_deck_theme', { deckTheme: deckId });
            this.render();
          }
        });
      });
    }

    // 6. Update Players List in-place
    const { playerCount, readyCount, isLocalReady } = this.updatePlayersList(state, isHost, equippedDeckId);

    // 7. Update Bot Controls
    this.updateBotControls(isHost);

    // 8. Update Primary Action Button
    const allReady = playerCount >= 2 && playerCount === readyCount;
    const canStart = isHost && allReady;
    this.updateActionButton(isHost, canStart, playerCount, isLocalReady);

    // 9. Update Rules Modal (if open)
    if (this.isRulesModalOpen) {
      this.openRulesModal(isHost, true);
    }
  }

  updatePlayersList(state, isHost, equippedDeckId) {
    const listEl = this.container.querySelector('#lobby-players-list');
    if (!listEl) return { playerCount: 0, readyCount: 0, isLocalReady: false };

    let playerCount = 0;
    let readyCount = 0;
    let hasLocalPlayer = false;
    let isLocalReady = false;

    const currentPlayers = [];

    if (state.players) {
      state.players.forEach((player) => {
        playerCount++;
        if (player.isReady) readyCount++;
        const isMe = player.id === this.localPlayerId;
        if (isMe) {
          hasLocalPlayer = true;
          isLocalReady = !!player.isReady;
        }
        currentPlayers.push(player);
      });
    }

    // Local placeholder if not yet synced by server
    if (!hasLocalPlayer) {
      playerCount++;
      readyCount++;
      isLocalReady = true;
      currentPlayers.unshift({
        id: this.localPlayerId,
        name: this.playerInfo?.name || 'Jogador',
        avatar: this.playerInfo?.avatar || null,
        isReady: true,
        isBot: false,
        deckTheme: equippedDeckId,
        _isPlaceholder: true,
      });
    }

    const activeIds = new Set(currentPlayers.map(p => p.id));

    // Remove players who left
    listEl.querySelectorAll('.lobby-player-card').forEach(card => {
      const pid = card.getAttribute('data-player-id');
      if (pid && !activeIds.has(pid)) {
        card.remove();
      }
    });

    // Update or append cards
    currentPlayers.forEach((player) => {
      const isMe = player.id === this.localPlayerId;
      const isPlayerHost = state.hostId === player.id || (player._isPlaceholder && !state.hostId);
      const initial = player.name ? player.name.charAt(0).toUpperCase() : 'J';

      const avatarHtml = player.avatar
        ? `<img src="${player.avatar}" alt="${player.name}" class="lobby-player-avatar">`
        : `<div class="lobby-player-avatar placeholder">${initial}</div>`;

      const playerThemeId = isMe ? equippedDeckId : (player.deckTheme || 'default');
      const themePill = playerThemeId === 'onepiece'
        ? `<span class="lobby-theme-badge onepiece" title="Baralho One Piece">🏴‍☠️ OP</span>`
        : '';

      let statusBadge = '';
      if (isPlayerHost) {
        statusBadge = '<span class="lobby-role-badge host">HOST</span>';
      } else if (player.isReady) {
        statusBadge = '<span class="lobby-role-badge ready">READY</span>';
      } else {
        statusBadge = '<span class="lobby-role-badge waiting">WAITING</span>';
      }

      const removeBotBtn = isHost && player.isBot
        ? `<button data-bot-id="${player.id}" class="btn-remove-bot-clean" title="Remover Bot">✕</button>`
        : '';

      const botBadge = player.isBot
        ? `<span class="bot-badge">🤖 ${player.botDifficulty === 'easy' ? 'Fácil' : (player.botDifficulty === 'hard' ? 'Difícil' : 'Médio')}</span>`
        : '';

      let cardEl = listEl.querySelector(`.lobby-player-card[data-player-id="${player.id}"]`);

      if (!cardEl) {
        cardEl = document.createElement('div');
        cardEl.className = `lobby-player-card ${isMe ? 'is-me' : ''} ${player.isReady ? 'is-ready' : ''}`;
        cardEl.setAttribute('data-player-id', player.id);
        cardEl.innerHTML = `
          ${avatarHtml}
          <div class="lobby-player-name-wrap">
            <span class="lobby-player-name">${player.name} ${isMe ? '<span class="you-text">(Você)</span>' : ''}</span>
            ${themePill}
            ${botBadge}
          </div>
          <div class="lobby-player-actions">
            ${statusBadge}
            ${removeBotBtn}
          </div>
        `;
        listEl.appendChild(cardEl);

        const removeBtn = cardEl.querySelector('.btn-remove-bot-clean');
        if (removeBtn) {
          removeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.soundManager.playCardSound();
            this.room.send('remove_bot', { botId: player.id });
          });
        }
      } else {
        // Fast in-place update without reloading avatar image
        cardEl.classList.toggle('is-ready', !!player.isReady);
        cardEl.classList.toggle('is-me', isMe);

        const actionsEl = cardEl.querySelector('.lobby-player-actions');
        const expectedActionsHtml = `${statusBadge}${removeBotBtn}`;
        if (actionsEl && actionsEl.innerHTML !== expectedActionsHtml) {
          actionsEl.innerHTML = expectedActionsHtml;
          const removeBtn = actionsEl.querySelector('.btn-remove-bot-clean');
          if (removeBtn) {
            removeBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              this.soundManager.playCardSound();
              this.room.send('remove_bot', { botId: player.id });
            });
          }
        }

        const nameWrap = cardEl.querySelector('.lobby-player-name-wrap');
        const expectedNameWrap = `
          <span class="lobby-player-name">${player.name} ${isMe ? '<span class="you-text">(Você)</span>' : ''}</span>
          ${themePill}
          ${botBadge}
        `;
        if (nameWrap && nameWrap.innerHTML.trim() !== expectedNameWrap.trim()) {
          nameWrap.innerHTML = expectedNameWrap;
        }
      }
    });

    return { playerCount, readyCount, isLocalReady };
  }

  updateBotControls(isHost) {
    const botContainer = this.container.querySelector('#lobby-bot-container');
    if (!botContainer) return;

    if (isHost) {
      if (!botContainer.querySelector('#select-bot-diff')) {
        botContainer.innerHTML = `
          <div class="lobby-bot-row">
            <select id="select-bot-diff" class="lobby-bot-select">
              <option value="easy">Bot: Fácil 🟢</option>
              <option value="medium" selected>Bot: Médio 🟡</option>
              <option value="hard">Bot: Difícil 🔴</option>
            </select>
            <button id="btn-add-bot" class="btn-add-bot-clean">+ Adicionar Bot</button>
          </div>
        `;
        const btnAddBot = botContainer.querySelector('#btn-add-bot');
        if (btnAddBot) {
          btnAddBot.addEventListener('click', () => {
            this.soundManager.playCardSound();
            const diff = botContainer.querySelector('#select-bot-diff')?.value || 'medium';
            this.room.send('add_bot', { difficulty: diff });
          });
        }
      }
    } else {
      botContainer.innerHTML = '';
    }
  }

  updateActionButton(isHost, canStart, playerCount, isLocalReady) {
    const actionContainer = this.container.querySelector('#lobby-action-container');
    if (!actionContainer) return;

    let actionHtml = '';
    let actionType = '';

    if (isHost) {
      if (canStart) {
        actionType = 'start';
        actionHtml = `
          <button id="btn-start" class="btn-uno-green btn-pulse">
            Start game! 🚀
          </button>
        `;
      } else if (playerCount === 1) {
        actionType = 'waiting';
        actionHtml = `
          <button id="btn-waiting-host" class="btn-uno-green is-waiting">
            Waiting for players...
          </button>
        `;
      } else {
        actionType = isLocalReady ? 'ready-waiting' : 'not-ready';
        actionHtml = `
          <button id="btn-ready" class="btn-uno-green ${isLocalReady ? 'is-ready-state' : ''}">
            ${isLocalReady ? 'Pronto ✓ (Aguardando outros)' : 'Ficar Pronto!'}
          </button>
        `;
      }
    } else {
      actionType = isLocalReady ? 'ready-guest' : 'not-ready-guest';
      actionHtml = `
        <button id="btn-ready" class="btn-uno-green ${isLocalReady ? 'is-ready-state' : ''}">
          ${isLocalReady ? '✓ Ready (Waiting host)' : 'Ready!'}
        </button>
      `;
    }

    if (this._lastActionType !== actionType) {
      this._lastActionType = actionType;
      actionContainer.innerHTML = actionHtml;

      const btnStart = actionContainer.querySelector('#btn-start');
      if (btnStart) {
        btnStart.addEventListener('click', () => {
          this.soundManager.playUnoSound();
          this.room.send('start_game');
        });
      }

      const btnWaiting = actionContainer.querySelector('#btn-waiting-host');
      if (btnWaiting) {
        btnWaiting.addEventListener('click', () => {
          this.soundManager.playCardSound();
          const diff = this.container.querySelector('#select-bot-diff')?.value || 'medium';
          this.room.send('add_bot', { difficulty: diff });
        });
      }

      const btnReady = actionContainer.querySelector('#btn-ready');
      if (btnReady) {
        btnReady.addEventListener('click', () => {
          this.soundManager.playTurnSound();
          this.room.send('toggle_ready');
        });
      }
    }
  }

  openRulesModal(isHost, isRefresh = false) {
    this.isRulesModalOpen = true;
    const existing = document.querySelector('.rules-modal-overlay');
    const rules = this.room.state?.houseRules || {};

    if (existing && isRefresh) {
      // In-place refresh without destroying modal or animation re-triggering
      const checkAndSet = (id, val) => {
        const input = existing.querySelector(id);
        if (input && input.checked !== !!val) {
          input.checked = !!val;
        }
      };
      checkAndSet('#rule-jumpIn', rules.jumpIn);
      checkAndSet('#rule-sevenZero', rules.sevenZero);
      checkAndSet('#rule-blitzTimer', rules.blitzTimer);
      checkAndSet('#rule-teamMode', rules.teamMode);
      checkAndSet('#rule-draw4Challenge', rules.draw4Challenge);
      return;
    }

    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.className = 'rules-modal-overlay';
    modal.innerHTML = `
      <div class="rules-modal-card">
        <div class="rules-modal-title">⚙️ Regras da Sala</div>
        <p style="text-align: center; font-size: 0.76rem; color: #8C7760; margin-top: -0.4rem;">
          ${isHost ? 'Ative ou desative regras especiais para a partida:' : 'Regras configuradas pelo anfitrião:'}
        </p>

        <div style="display: flex; flex-direction: column; gap: 0.6rem; max-height: 60vh; overflow-y: auto;">
          <!-- Jump-In -->
          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">⚡ Jump-In (Corte)</span>
              <span class="rule-desc">Jogue fora da sua vez se tiver carta idêntica (mesma cor e número).</span>
            </div>
            <input type="checkbox" id="rule-jumpIn" class="rule-checkbox" ${rules.jumpIn ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <!-- 7-0 Rule -->
          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">🔄 Regra 7 e 0</span>
              <span class="rule-desc">Carta 7 troca de mão com qualquer jogador; 0 roda as mãos de todos.</span>
            </div>
            <input type="checkbox" id="rule-sevenZero" class="rule-checkbox" ${rules.sevenZero ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <!-- Blitz Timer -->
          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">⏱️ Modo Blitz (15s)</span>
              <span class="rule-desc">Turnos ultra-rápidos de 15 segundos para partidas frenéticas.</span>
            </div>
            <input type="checkbox" id="rule-blitzTimer" class="rule-checkbox" ${rules.blitzTimer ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <!-- 2v2 Team Mode -->
          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">👥 Modo de Duplas (2v2)</span>
              <span class="rule-desc">Times de 2. Você pode ver as cartas do seu parceiro na mesa!</span>
            </div>
            <input type="checkbox" id="rule-teamMode" class="rule-checkbox" ${rules.teamMode ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <!-- Draw 4 Challenge -->
          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">🛡️ Desafio do +4</span>
              <span class="rule-desc">Conteste o +4 caso o jogador tenha cartas da cor anterior.</span>
            </div>
            <input type="checkbox" id="rule-draw4Challenge" class="rule-checkbox" ${rules.draw4Challenge ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>
        </div>

        <button id="btn-save-close-rules" class="btn-uno-green" style="margin-top: 0.6rem; padding: 0.75rem;">
          ${isHost ? 'Salvar Regras ✓' : 'Fechar'}
        </button>
      </div>
    `;

    document.body.appendChild(modal);

    const closeModal = () => {
      this.isRulesModalOpen = false;
      modal.remove();
      this.soundManager.playTurnSound();
    };

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    const btnSave = modal.querySelector('#btn-save-close-rules');
    if (btnSave) {
      btnSave.addEventListener('click', () => {
        if (isHost) {
          const jumpIn = modal.querySelector('#rule-jumpIn')?.checked ?? false;
          const sevenZero = modal.querySelector('#rule-sevenZero')?.checked ?? false;
          const blitzTimer = modal.querySelector('#rule-blitzTimer')?.checked ?? false;
          const teamMode = modal.querySelector('#rule-teamMode')?.checked ?? false;
          const draw4Challenge = modal.querySelector('#rule-draw4Challenge')?.checked ?? false;

          this.room.send('update_house_rules', {
            rules: { jumpIn, sevenZero, blitzTimer, teamMode, draw4Challenge }
          });
          this.soundManager.playCoinSound();
        }
        closeModal();
      });
    }

    // Auto-sync checkboxes on change if isHost
    if (isHost) {
      modal.querySelectorAll('.rule-checkbox').forEach(input => {
        input.addEventListener('change', () => {
          this.soundManager.playCardSound();
          const jumpIn = modal.querySelector('#rule-jumpIn')?.checked ?? false;
          const sevenZero = modal.querySelector('#rule-sevenZero')?.checked ?? false;
          const blitzTimer = modal.querySelector('#rule-blitzTimer')?.checked ?? false;
          const teamMode = modal.querySelector('#rule-teamMode')?.checked ?? false;
          const draw4Challenge = modal.querySelector('#rule-draw4Challenge')?.checked ?? false;

          this.room.send('update_house_rules', {
            rules: { jumpIn, sevenZero, blitzTimer, teamMode, draw4Challenge }
          });
        });
      });
    }
  }
}

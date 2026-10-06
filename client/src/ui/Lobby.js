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

    // Sync local deck theme to server on lobby open
    const equippedDeckId = this.coinManager.getEquippedDeck();
    if (this.room && this.room.send) {
      this.room.send('set_deck_theme', { deckTheme: equippedDeckId });
    }
    this.soundManager.setDeckTheme(equippedDeckId);

    this.render();
  }

  render() {
    const state = this.room.state || {};
    const isHost = !state.hostId || state.hostId === this.localPlayerId;
    const roomCode = state.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1';
    const houseRules = state.houseRules || {};

    let playerCount = 0;
    let readyCount = 0;
    const playersHtml = [];
    let hasLocalPlayer = false;

    const equippedDeckId = this.coinManager.getEquippedDeck();
    const coins = this.coinManager.getBalance();
    const ownedDeckIds = this.coinManager.getOwnedDecks();

    if (state.players) {
      state.players.forEach((player) => {
        playerCount++;
        if (player.isReady) readyCount++;

        const isMe = player.id === this.localPlayerId;
        if (isMe) hasLocalPlayer = true;
        const isPlayerHost = state.hostId === player.id;
        const initial = player.name ? player.name.charAt(0).toUpperCase() : 'J';

        const avatarHtml = player.avatar
          ? `<img src="${player.avatar}" alt="${player.name}" class="lobby-player-avatar">`
          : `<div class="lobby-player-avatar placeholder">${initial}</div>`;

        const playerThemeId = isMe ? equippedDeckId : (player.deckTheme || 'default');
        const playerTheme = getTheme(playerThemeId);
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

        playersHtml.push(`
          <div class="lobby-player-card ${isMe ? 'is-me' : ''} ${player.isReady ? 'is-ready' : ''}">
            ${avatarHtml}
            <div class="lobby-player-name-wrap">
              <span class="lobby-player-name">${player.name} ${isMe ? '<span class="you-text">(Você)</span>' : ''}</span>
              ${themePill}
              ${player.isBot ? `<span class="bot-badge">🤖 ${player.botDifficulty === 'easy' ? 'Fácil' : (player.botDifficulty === 'hard' ? 'Difícil' : 'Médio')}</span>` : ''}
            </div>
            <div class="lobby-player-actions">
              ${statusBadge}
              ${removeBotBtn}
            </div>
          </div>
        `);
      });
    }

    // Local placeholder if not yet synced
    if (!hasLocalPlayer) {
      playerCount++;
      const myName = this.playerInfo?.name || 'Jogador';
      const initial = myName.charAt(0).toUpperCase();
      const myAvatar = this.playerInfo?.avatar
        ? `<img src="${this.playerInfo.avatar}" alt="${myName}" class="lobby-player-avatar">`
        : `<div class="lobby-player-avatar placeholder">${initial}</div>`;
      playersHtml.unshift(`
        <div class="lobby-player-card is-me is-ready">
          ${myAvatar}
          <div class="lobby-player-name-wrap">
            <span class="lobby-player-name">${myName} <span class="you-text">(Você)</span></span>
            ${equippedDeckId === 'onepiece' ? '<span class="lobby-theme-badge onepiece">🏴‍☠️ OP</span>' : ''}
          </div>
          <div class="lobby-player-actions">
            <span class="lobby-role-badge host">HOST</span>
          </div>
        </div>
      `);
    }

    const allReady = playerCount >= 2 && playerCount === readyCount;
    const canStart = isHost && allReady;
    const localPlayer = state.players ? state.players.get(this.localPlayerId) : null;
    const isLocalReady = localPlayer ? localPlayer.isReady : false;

    // Spaced out code display: "B 9 J S"
    const formattedCode = roomCode.split('').join(' ');

    // Quick deck switcher options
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

    // Active rules summary tags
    const activeRulesPills = [];
    if (houseRules.jumpIn) activeRulesPills.push('<span class="rule-tag">⚡ Corte (Jump-In)</span>');
    if (houseRules.sevenZero) activeRulesPills.push('<span class="rule-tag">🔄 Regra 7-0</span>');
    if (houseRules.blitzTimer) activeRulesPills.push('<span class="rule-tag">⏱️ Blitz (15s)</span>');
    if (houseRules.teamMode) activeRulesPills.push('<span class="rule-tag">👥 Duplas 2v2</span>');
    if (houseRules.draw4Challenge) activeRulesPills.push('<span class="rule-tag">🛡️ Desafio +4</span>');
    if (activeRulesPills.length === 0) activeRulesPills.push('<span class="rule-tag" style="opacity: 0.75;">Regras Clássicas</span>');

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
          <span class="coin-count">${coins}</span>
          <span class="shop-tag">Loja</span>
        </button>
      </div>

      <!-- Central Modal (Image 1) -->
      <div class="uno-modal-card lobby-modal">
        <div class="uno-pill-badge">UNO</div>

        <!-- Game Code Section -->
        <div class="lobby-code-section">
          <div class="lobby-code-label">GAME CODE</div>
          <div class="lobby-code-value" id="btn-copy-code" title="Clique para copiar o código">
            ${formattedCode}
          </div>
          <div class="lobby-code-sub">Share it (2–8 players)</div>
        </div>

        <!-- Players List (Image 1) -->
        <div class="lobby-players-list">
          ${playersHtml.join('')}
        </div>

        <!-- House Rules Bar -->
        <div class="lobby-rules-section" style="display: flex; flex-direction: column; gap: 0.35rem; width: 100%;">
          <button id="btn-lobby-rules" class="lobby-rules-btn" title="Configurar regras da partida">
            ⚙️ Regras da Sala ${isHost ? '(Configurar)' : ''}
          </button>
          <div class="lobby-active-rules-tags">
            ${activeRulesPills.join('')}
          </div>
        </div>

        <!-- Quick Deck Bar -->
        <div class="lobby-deck-bar">
          <span class="deck-bar-title">Seu Baralho:</span>
          <div class="deck-bar-pills">
            ${deckSwitchersHtml}
          </div>
        </div>

        <!-- Host Bot Addition Controls -->
        ${isHost ? `
          <div class="lobby-bot-row">
            <select id="select-bot-diff" class="lobby-bot-select">
              <option value="easy">Bot: Fácil 🟢</option>
              <option value="medium" selected>Bot: Médio 🟡</option>
              <option value="hard">Bot: Difícil 🔴</option>
            </select>
            <button id="btn-add-bot" class="btn-add-bot-clean">+ Adicionar Bot</button>
          </div>
        ` : ''}

        <!-- Primary Action Button (Image 1) -->
        ${isHost ? (
          canStart ? `
            <button id="btn-start" class="btn-uno-green btn-pulse">
              Start game! 🚀
            </button>
          ` : (
            playerCount === 1 ? `
              <button id="btn-waiting-host" class="btn-uno-green is-waiting">
                Waiting for players...
              </button>
            ` : `
              <button id="btn-ready" class="btn-uno-green ${isLocalReady ? 'is-ready-state' : ''}">
                ${isLocalReady ? 'Pronto ✓ (Aguardando outros)' : 'Ficar Pronto!'}
              </button>
            `
          )
        ) : `
          <button id="btn-ready" class="btn-uno-green ${isLocalReady ? 'is-ready-state' : ''}">
            ${isLocalReady ? '✓ Ready (Waiting host)' : 'Ready!'}
          </button>
        `}

        <!-- Leave Button (Image 1) -->
        <button id="btn-leave-room" class="btn-uno-red">
          Leave
        </button>
      </div>
    `;

    this.attachEvents(roomCode, canStart, isHost);

    // If modal was open when state updated, keep it visible
    if (this.isRulesModalOpen) {
      this.openRulesModal(isHost, true);
    }
  }

  attachEvents(roomCode, canStart, isHost) {
    // Copy code on click
    const codeEl = this.container.querySelector('#btn-copy-code');
    if (codeEl) {
      codeEl.addEventListener('click', () => {
        navigator.clipboard.writeText(roomCode);
        this.soundManager.playCoinSound();
        const originalText = codeEl.innerHTML;
        codeEl.innerHTML = '<span style="font-size: 1.1rem; color: #16A34A; letter-spacing: 2px;">COPIADO! ✓</span>';
        setTimeout(() => {
          codeEl.innerHTML = originalText;
        }, 1200);
      });
    }

    // Rules button
    const btnRules = this.container.querySelector('#btn-lobby-rules');
    if (btnRules) {
      btnRules.addEventListener('click', () => {
        this.soundManager.playTurnSound();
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

    // Ready button
    const btnReady = this.container.querySelector('#btn-ready');
    if (btnReady) {
      btnReady.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        this.room.send('toggle_ready');
      });
    }

    // Start button
    const btnStart = this.container.querySelector('#btn-start');
    if (btnStart) {
      btnStart.addEventListener('click', () => {
        this.soundManager.playUnoSound();
        this.room.send('start_game');
      });
    }

    // Waiting button - click adds bot automatically for convenience
    const btnWaiting = this.container.querySelector('#btn-waiting-host');
    if (btnWaiting) {
      btnWaiting.addEventListener('click', () => {
        this.soundManager.playCardSound();
        const diff = this.container.querySelector('#select-bot-diff')?.value || 'medium';
        this.room.send('add_bot', { difficulty: diff });
      });
    }

    // Add bot button
    const btnAddBot = this.container.querySelector('#btn-add-bot');
    if (btnAddBot) {
      btnAddBot.addEventListener('click', () => {
        this.soundManager.playCardSound();
        const diff = this.container.querySelector('#select-bot-diff')?.value || 'medium';
        this.room.send('add_bot', { difficulty: diff });
      });
    }

    // Remove bot buttons
    const removeBtns = this.container.querySelectorAll('.btn-remove-bot-clean');
    removeBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        const botId = e.currentTarget.getAttribute('data-bot-id');
        if (botId) {
          this.soundManager.playCardSound();
          this.room.send('remove_bot', { botId });
        }
      });
    });

    // Deck toggle pills
    const deckPills = this.container.querySelectorAll('.deck-toggle-pill');
    deckPills.forEach(pill => {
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

  openRulesModal(isHost, isRefresh = false) {
    this.isRulesModalOpen = true;
    const existing = document.querySelector('.rules-modal-overlay');
    if (existing) existing.remove();

    const rules = this.room.state?.houseRules || {};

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

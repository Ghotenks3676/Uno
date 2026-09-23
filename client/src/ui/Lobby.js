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

    this.attachEvents(roomCode, canStart);
  }

  attachEvents(roomCode, canStart) {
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
}

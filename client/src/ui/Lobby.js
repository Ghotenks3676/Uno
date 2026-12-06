import CoinManager from '../game/CoinManager.js';
import { getTheme, getAllThemes } from '../game/DeckThemes.js';
import Shop from './Shop.js';
import { SoundManager } from '../audio/SoundManager.js';
import { t, getLanguage, toggleLanguage } from '../i18n/translations.js';

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

export class Lobby {
  constructor(container, room, playerInfo, onLeave) {
    this.container = container;
    this.room = room;
    this.playerInfo =
      typeof playerInfo === 'object' ? playerInfo : { id: playerInfo, name: t('player_default'), avatar: null };
    this.localPlayerId = this.playerInfo.id;
    this.onLeave = onLeave;
    this.coinManager = CoinManager.getInstance(this.localPlayerId);
    this.soundManager = SoundManager.getInstance();
    this.isRulesModalOpen = false;

    this._isCopying = false;
    this._lastActionType = null;

    const equippedDeckId = this.coinManager.getEquippedDeck();
    if (this.room && this.room.send) {
      this.room.send('set_deck_theme', { deckTheme: equippedDeckId });
    }
    this.soundManager.setDeckTheme(equippedDeckId);

    this.ensureDOMShell();
    this.render();
  }

  destroy() {
    const existingModal = document.querySelector('.rules-modal-overlay');
    if (existingModal) existingModal.remove();
    this.isRulesModalOpen = false;
  }

  ensureDOMShell() {
    if (this.container.querySelector('.lobby-modal')) return;

    this.container.className = 'uno-menu-screen';
    this.container.innerHTML = `
      <div class="felt-corner-card top-left"></div>
      <div class="felt-corner-card top-right"></div>
      <div class="felt-corner-card bottom-left"></div>
      <div class="felt-corner-card bottom-right"></div>

      <div class="menu-top-bar">
        <button id="btn-lobby-lang" class="menu-utility-btn" title="${t('lang_tooltip')}">
          🌐 ${getLanguage().toUpperCase()}
        </button>
        <button id="btn-lobby-shop" class="menu-shop-btn" title="${t('shop_title')}">
          <span class="coin-icon">🪙</span>
          <span class="coin-count" id="lobby-coin-count">0</span>
          <span class="shop-tag">${t('shop_tag')}</span>
        </button>
      </div>

      <div class="uno-modal-card lobby-modal">
        <div class="uno-pill-badge">UNO</div>

        <!-- Game Code Section -->
        <div class="lobby-code-section">
          <div class="lobby-code-label">${t('game_code')}</div>
          <div class="lobby-code-row">
            <div class="lobby-code-value" id="btn-copy-code" title="${t('copy_code_hint')}"></div>
            <button id="btn-copy-link" class="lobby-copy-link-btn" title="${t('copy_link_btn')}">
              ${t('copy_link_btn')}
            </button>
          </div>
          <div class="lobby-code-sub">${t('share_hint')}</div>
        </div>

        <!-- Players List -->
        <div class="lobby-players-list" id="lobby-players-list"></div>

        <!-- House Rules Bar -->
        <div class="lobby-rules-section" style="display: flex; flex-direction: column; gap: 0.35rem; width: 100%;">
          <button id="btn-lobby-rules" class="lobby-rules-btn" title="${t('room_rules')}">
            ${t('room_rules')}
          </button>
          <div class="lobby-active-rules-tags" id="lobby-active-rules-tags"></div>
        </div>

        <!-- Quick Deck Bar -->
        <div class="lobby-deck-bar">
          <span class="deck-bar-title">${t('your_deck')}</span>
          <div class="deck-bar-pills" id="lobby-deck-pills"></div>
        </div>

        <div id="lobby-bot-container"></div>
        <div id="lobby-action-container"></div>

        <button id="btn-leave-room" class="btn-uno-red">
          ${t('leave_room')}
        </button>
      </div>
    `;

    this.attachStaticEvents();
  }

  attachStaticEvents() {
    const codeEl = this.container.querySelector('#btn-copy-code');
    if (codeEl) {
      codeEl.addEventListener('click', () => {
        const state = this.room.state || {};
        const roomCode = state.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1';
        navigator.clipboard?.writeText(roomCode).catch(() => {});
        this.soundManager.playCoinSound();
        this._isCopying = true;
        codeEl.innerHTML = `<span style="font-size: 1.05rem; color: #16A34A; letter-spacing: 2px;">${t('code_copied')}</span>`;
        setTimeout(() => {
          this._isCopying = false;
          const currentCode = (this.room.state?.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1')
            .split('')
            .join(' ');
          codeEl.textContent = currentCode;
        }, 1200);
      });
    }

    const linkBtn = this.container.querySelector('#btn-copy-link');
    if (linkBtn) {
      linkBtn.addEventListener('click', () => {
        const state = this.room.state || {};
        const roomCode = state.roomCode || this.room.id?.substring(0, 4)?.toUpperCase() || 'UNO1';
        const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
        navigator.clipboard?.writeText(inviteUrl).catch(() => {});
        this.soundManager.playCoinSound();
        linkBtn.textContent = t('link_copied');
        setTimeout(() => {
          linkBtn.textContent = t('copy_link_btn');
        }, 1400);
      });
    }

    const langBtn = this.container.querySelector('#btn-lobby-lang');
    if (langBtn) {
      langBtn.addEventListener('click', () => {
        this.soundManager.playCardSound();
        toggleLanguage();
        // Rebuild shell cleanly on language change
        this.container.innerHTML = '';
        this._lastActionType = null;
        this.ensureDOMShell();
        this.render();
      });
    }

    const btnRules = this.container.querySelector('#btn-lobby-rules');
    if (btnRules) {
      btnRules.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        const state = this.room.state || {};
        const isHost = !state.hostId || state.hostId === this.localPlayerId;
        this.openRulesModal(isHost, false);
      });
    }

    const btnLeave = this.container.querySelector('#btn-leave-room');
    if (btnLeave) {
      btnLeave.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        if (this.onLeave) {
          this.onLeave();
        } else if (this.room) {
          this.room.leave(true);
        }
      });
    }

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

    const coinEl = this.container.querySelector('#lobby-coin-count');
    if (coinEl && coinEl.textContent !== String(coins)) {
      coinEl.textContent = coins;
    }

    const formattedCode = roomCode.split('').join(' ');
    const codeEl = this.container.querySelector('#btn-copy-code');
    if (codeEl && !this._isCopying && codeEl.textContent.trim() !== formattedCode) {
      codeEl.textContent = formattedCode;
    }

    const btnRules = this.container.querySelector('#btn-lobby-rules');
    if (btnRules) {
      const expectedText = `${t('room_rules')} ${isHost ? t('configure_tag') : ''}`.trim();
      if (btnRules.textContent.trim() !== expectedText) {
        btnRules.textContent = expectedText;
      }
    }

    const activeRulesPills = [];
    if (houseRules.jumpIn) activeRulesPills.push(`<span class="rule-tag">${t('rule_jumpin_name')}</span>`);
    if (houseRules.sevenZero) activeRulesPills.push(`<span class="rule-tag">${t('rule_70_name')}</span>`);
    if (houseRules.blitzTimer) activeRulesPills.push(`<span class="rule-tag">${t('rule_blitz_name')}</span>`);
    if (houseRules.teamMode) activeRulesPills.push(`<span class="rule-tag">${t('rule_team_name')}</span>`);
    if (houseRules.draw4Challenge) activeRulesPills.push(`<span class="rule-tag">${t('rule_draw4_name')}</span>`);
    if (activeRulesPills.length === 0) {
      activeRulesPills.push(`<span class="rule-tag" style="opacity: 0.75;">${t('rule_classic')}</span>`);
    }

    const rulesTagsEl = this.container.querySelector('#lobby-active-rules-tags');
    const activeRulesHtml = activeRulesPills.join('');
    if (rulesTagsEl && rulesTagsEl.innerHTML !== activeRulesHtml) {
      rulesTagsEl.innerHTML = activeRulesHtml;
    }

    const deckSwitchersHtml = getAllThemes()
      .filter((theme) => ownedDeckIds.includes(theme.id))
      .map((theme) => {
        const isEquipped = theme.id === equippedDeckId;
        return `
          <button class="deck-toggle-pill ${isEquipped ? 'active' : ''}" data-deck-id="${theme.id}">
            ${theme.icon} ${escapeHtml(theme.name)}
          </button>
        `;
      })
      .join('');

    const deckPillsEl = this.container.querySelector('#lobby-deck-pills');
    if (deckPillsEl && deckPillsEl.innerHTML.trim() !== deckSwitchersHtml.trim()) {
      deckPillsEl.innerHTML = deckSwitchersHtml;
      deckPillsEl.querySelectorAll('.deck-toggle-pill').forEach((pill) => {
        pill.addEventListener('click', async (e) => {
          const deckId = e.currentTarget.getAttribute('data-deck-id');
          if (deckId && deckId !== this.coinManager.getEquippedDeck()) {
            await this.coinManager.equipDeck(deckId);
            this.soundManager.setDeckTheme(deckId);
            this.soundManager.playCardSound();
            this.room.send('set_deck_theme', { deckTheme: deckId });
            this.render();
          }
        });
      });
    }

    const { playerCount, readyCount, isLocalReady } = this.updatePlayersList(state, isHost, equippedDeckId);
    this.updateBotControls(isHost);

    const allReady = playerCount >= 2 && playerCount === readyCount;
    const canStart = isHost && allReady;
    this.updateActionButton(isHost, canStart, playerCount, isLocalReady);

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

    if (!hasLocalPlayer) {
      playerCount++;
      readyCount++;
      isLocalReady = true;
      currentPlayers.unshift({
        id: this.localPlayerId,
        name: this.playerInfo?.name || t('player_default'),
        avatar: this.playerInfo?.avatar || null,
        isReady: true,
        isBot: false,
        deckTheme: equippedDeckId,
        _isPlaceholder: true,
      });
    }

    const activeIds = new Set(currentPlayers.map((p) => p.id));

    listEl.querySelectorAll('.lobby-player-card').forEach((card) => {
      const pid = card.getAttribute('data-player-id');
      if (pid && !activeIds.has(pid)) {
        card.remove();
      }
    });

    currentPlayers.forEach((player) => {
      const isMe = player.id === this.localPlayerId;
      const isPlayerHost = state.hostId === player.id || (player._isPlaceholder && !state.hostId);
      const safeName = escapeHtml(player.name || t('player_default'));
      const initial = escapeHtml((player.name || 'J').charAt(0).toUpperCase());

      const avatarHtml = player.avatar
        ? `<img src="${escapeHtml(player.avatar)}" alt="${safeName}" class="lobby-player-avatar">`
        : `<div class="lobby-player-avatar placeholder">${initial}</div>`;

      const playerThemeId = isMe ? equippedDeckId : player.deckTheme || 'default';
      const themeInfo = getTheme(playerThemeId);
      const themePill =
        playerThemeId !== 'default'
          ? `<span class="lobby-theme-badge ${playerThemeId}" title="${escapeHtml(themeInfo.name)}">${themeInfo.shortBadge}</span>`
          : '';

      let statusBadge = '';
      if (isPlayerHost) {
        statusBadge = `<span class="lobby-role-badge host">${t('role_host')}</span>`;
      } else if (player.isReady) {
        statusBadge = `<span class="lobby-role-badge ready">${t('role_ready')}</span>`;
      } else {
        statusBadge = `<span class="lobby-role-badge waiting">${t('role_waiting')}</span>`;
      }

      const removeBotBtn =
        isHost && player.isBot
          ? `<button data-bot-id="${escapeHtml(player.id)}" class="btn-remove-bot-clean" title="${t('remove_bot')}">✕</button>`
          : '';

      const diffLabel =
        player.botDifficulty === 'easy'
          ? t('diff_easy')
          : player.botDifficulty === 'hard'
            ? t('diff_hard')
            : t('diff_medium');
      const botBadge = player.isBot ? `<span class="bot-badge">🤖 ${diffLabel}</span>` : '';

      let cardEl = listEl.querySelector(`.lobby-player-card[data-player-id="${player.id}"]`);

      if (!cardEl) {
        cardEl = document.createElement('div');
        cardEl.className = `lobby-player-card ${isMe ? 'is-me' : ''} ${player.isReady ? 'is-ready' : ''}`;
        cardEl.setAttribute('data-player-id', player.id);
        cardEl.innerHTML = `
          ${avatarHtml}
          <div class="lobby-player-name-wrap">
            <span class="lobby-player-name">${safeName} ${isMe ? `<span class="you-text">(${t('you')})</span>` : ''}</span>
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
          <span class="lobby-player-name">${safeName} ${isMe ? `<span class="you-text">(${t('you')})</span>` : ''}</span>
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
              <option value="easy">${t('bot_easy')}</option>
              <option value="medium" selected>${t('bot_medium')}</option>
              <option value="hard">${t('bot_hard')}</option>
            </select>
            <button id="btn-add-bot" class="btn-add-bot-clean">${t('add_bot')}</button>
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
            ${t('start_game')}
          </button>
        `;
      } else if (playerCount === 1) {
        actionType = 'waiting';
        actionHtml = `
          <button id="btn-waiting-host" class="btn-uno-green is-waiting">
            ${t('waiting_players')}
          </button>
        `;
      } else {
        actionType = isLocalReady ? 'ready-waiting' : 'not-ready';
        actionHtml = `
          <button id="btn-ready" class="btn-uno-green ${isLocalReady ? 'is-ready-state' : ''}">
            ${isLocalReady ? t('ready_waiting') : t('get_ready')}
          </button>
        `;
      }
    } else {
      actionType = isLocalReady ? 'ready-guest' : 'not-ready-guest';
      actionHtml = `
        <button id="btn-ready" class="btn-uno-green ${isLocalReady ? 'is-ready-state' : ''}">
          ${isLocalReady ? t('ready_guest') : t('ready_btn')}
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
      <div class="rules-modal-card" role="dialog" aria-modal="true">
        <div class="rules-modal-title">${t('room_rules')}</div>
        <p style="text-align: center; font-size: 0.76rem; color: #8C7760; margin-top: -0.4rem;">
          ${isHost ? t('rules_host_desc') : t('rules_guest_desc')}
        </p>

        <div style="display: flex; flex-direction: column; gap: 0.6rem; max-height: 60vh; overflow-y: auto;">
          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">${t('rule_jumpin_name')}</span>
              <span class="rule-desc">${t('rule_jumpin_desc')}</span>
            </div>
            <input type="checkbox" id="rule-jumpIn" class="rule-checkbox" ${rules.jumpIn ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">${t('rule_70_name')}</span>
              <span class="rule-desc">${t('rule_70_desc')}</span>
            </div>
            <input type="checkbox" id="rule-sevenZero" class="rule-checkbox" ${rules.sevenZero ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">${t('rule_blitz_name')}</span>
              <span class="rule-desc">${t('rule_blitz_desc')}</span>
            </div>
            <input type="checkbox" id="rule-blitzTimer" class="rule-checkbox" ${rules.blitzTimer ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">${t('rule_team_name')}</span>
              <span class="rule-desc">${t('rule_team_desc')}</span>
            </div>
            <input type="checkbox" id="rule-teamMode" class="rule-checkbox" ${rules.teamMode ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>

          <label class="rule-toggle-row">
            <div class="rule-toggle-info">
              <span class="rule-name">${t('rule_draw4_name')}</span>
              <span class="rule-desc">${t('rule_draw4_desc')}</span>
            </div>
            <input type="checkbox" id="rule-draw4Challenge" class="rule-checkbox" ${rules.draw4Challenge ? 'checked' : ''} ${!isHost ? 'disabled' : ''}>
          </label>
        </div>

        <button id="btn-save-close-rules" class="btn-uno-green" style="margin-top: 0.6rem; padding: 0.75rem;">
          ${isHost ? t('save_rules') : t('close')}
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
            rules: { jumpIn, sevenZero, blitzTimer, teamMode, draw4Challenge },
          });
          this.soundManager.playCoinSound();
        }
        closeModal();
      });
    }

    if (isHost) {
      modal.querySelectorAll('.rule-checkbox').forEach((input) => {
        input.addEventListener('change', () => {
          this.soundManager.playCardSound();
          const jumpIn = modal.querySelector('#rule-jumpIn')?.checked ?? false;
          const sevenZero = modal.querySelector('#rule-sevenZero')?.checked ?? false;
          const blitzTimer = modal.querySelector('#rule-blitzTimer')?.checked ?? false;
          const teamMode = modal.querySelector('#rule-teamMode')?.checked ?? false;
          const draw4Challenge = modal.querySelector('#rule-draw4Challenge')?.checked ?? false;

          this.room.send('update_house_rules', {
            rules: { jumpIn, sevenZero, blitzTimer, teamMode, draw4Challenge },
          });
        });
      });
    }
  }
}

import CoinManager from '../game/CoinManager.js';
import Shop from './Shop.js';
import { SoundManager } from '../audio/SoundManager.js';
import { AudioSettingsModal } from './AudioSettingsModal.js';
import { getTheme } from '../game/DeckThemes.js';
import { CustomModal } from './CustomModal.js';
import {
  t,
  getLanguage,
  toggleLanguage,
  isReducedMotion,
  toggleReducedMotion,
} from '../i18n/translations.js';

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

export class MainMenu {
  constructor(container, playerInfo, onJoinRoom) {
    this.container = container;
    this.playerInfo = playerInfo;
    this.onJoinRoom = onJoinRoom;
    this.coinManager = CoinManager.getInstance(this.playerInfo?.id);
    this.soundManager = SoundManager.getInstance();
    this.render();
  }

  generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  render() {
    const coins = this.coinManager.getBalance();
    const equippedDeckId = this.coinManager.getEquippedDeck();
    const theme = getTheme(equippedDeckId);
    const lang = getLanguage();
    const reduced = isReducedMotion();

    const avatarHtml = this.playerInfo.avatar
      ? `<img src="${escapeHtml(this.playerInfo.avatar)}" alt="Avatar" class="menu-user-avatar">`
      : `<div class="menu-user-avatar placeholder">${escapeHtml((this.playerInfo.name || 'J').charAt(0).toUpperCase())}</div>`;

    this.container.className = 'uno-menu-screen';
    this.container.innerHTML = `
      <div class="felt-corner-card top-left"></div>
      <div class="felt-corner-card top-right"></div>
      <div class="felt-corner-card bottom-left"></div>
      <div class="felt-corner-card bottom-right"></div>

      <!-- Top Bar: Language, Accessibility, Leaderboard, Shop -->
      <div class="menu-top-bar">
        <button id="btn-toggle-lang" class="menu-utility-btn" title="${t('lang_tooltip')}">
          🌐 ${lang.toUpperCase()}
        </button>
        <button id="btn-toggle-motion" class="menu-utility-btn ${reduced ? 'active' : ''}" title="${t('motion_tooltip')}">
          ${reduced ? '♿' : '✨'}
        </button>
        <button id="btn-audio-settings" class="menu-utility-btn" title="Configurações de Áudio">
          🔊
        </button>
        <button id="btn-menu-leaderboard" class="menu-utility-btn" title="${t('leaderboard_btn')}">
          🏆 ${t('leaderboard_btn')}
        </button>
        <button id="btn-menu-shop" class="menu-shop-btn" title="${t('shop_title')}">
          <span class="coin-icon">🪙</span>
          <span class="coin-count">${coins}</span>
          <span class="shop-tag">${t('shop_tag')}</span>
        </button>
      </div>

      <!-- Central Modal -->
      <div class="uno-modal-card">
        <div class="uno-pill-badge">UNO</div>

        <!-- User Profile Bar -->
        <div class="menu-user-strip" id="menu-user-strip" title="${t('edit_name_hint')}" role="button" tabindex="0">
          ${avatarHtml}
          <div class="menu-user-details">
            <span class="menu-user-name">${escapeHtml(this.playerInfo.name || t('player_default'))}</span>
            <span class="menu-user-deck">${theme.icon} ${escapeHtml(theme.name)}</span>
          </div>
          <span class="menu-user-edit-icon">✏️</span>
        </div>

        <!-- Action: Create game -->
        <button id="btn-create-game" class="btn-uno-green">
          ${t('create_game')}
        </button>

        <!-- Divider -->
        <div class="uno-modal-divider">
          <span class="divider-line"></span>
          <span class="divider-text">${t('or_divider')}</span>
          <span class="divider-line"></span>
        </div>

        <!-- Action: Join with code -->
        <div class="uno-code-join-row">
          <input
            type="text"
            id="input-room-code"
            class="uno-code-input"
            placeholder="${t('code_placeholder')}"
            maxlength="6"
            autocomplete="off"
            spellcheck="false"
            aria-label="${t('game_code')}"
          />
          <button id="btn-join-code" class="btn-uno-blue">
            ${t('join_game')}
          </button>
        </div>
      </div>
    `;

    this.attachEvents();
    this.soundManager.setMusicScene('lobby');
  }

  attachEvents() {
    const btnCreate = this.container.querySelector('#btn-create-game');
    if (btnCreate) {
      btnCreate.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        const newCode = this.generateRoomCode();
        this.onJoinRoom(newCode, true);
      });
    }

    const btnJoin = this.container.querySelector('#btn-join-code');
    const inputCode = this.container.querySelector('#input-room-code');

    const handleJoin = () => {
      const code = (inputCode?.value || '').trim().toUpperCase();
      if (!code) {
        inputCode?.focus();
        return;
      }
      this.soundManager.playCardSound();
      this.onJoinRoom(code, false);
    };

    if (btnJoin) {
      btnJoin.addEventListener('click', handleJoin);
    }

    if (inputCode) {
      inputCode.addEventListener('keyup', (e) => {
        if (e.key === 'Enter') handleJoin();
      });
      inputCode.addEventListener('input', (e) => {
        e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      });
    }

    const btnShop = this.container.querySelector('#btn-menu-shop');
    if (btnShop) {
      btnShop.addEventListener('click', () => {
        const shop = new Shop(this.container, this.coinManager, () => {
          this.soundManager.setDeckTheme(this.coinManager.getEquippedDeck());
          this.render();
        });
        shop.show();
      });
    }

    const btnLang = this.container.querySelector('#btn-toggle-lang');
    if (btnLang) {
      btnLang.addEventListener('click', () => {
        this.soundManager.playCardSound();
        toggleLanguage();
        this.render();
      });
    }

    const btnMotion = this.container.querySelector('#btn-toggle-motion');
    if (btnMotion) {
      btnMotion.addEventListener('click', () => {
        this.soundManager.playButtonClickSound();
        toggleReducedMotion();
        this.render();
      });
    }

    const btnAudioSettings = this.container.querySelector('#btn-audio-settings');
    if (btnAudioSettings) {
      btnAudioSettings.addEventListener('click', () => {
        AudioSettingsModal.open();
      });
    }

    const btnLeaderboard = this.container.querySelector('#btn-menu-leaderboard');
    if (btnLeaderboard) {
      btnLeaderboard.addEventListener('click', () => {
        this.soundManager.playTurnSound();
        this.openLeaderboardModal();
      });
    }

    const userStrip = this.container.querySelector('#menu-user-strip');
    if (userStrip) {
      userStrip.addEventListener('click', () => this.openProfileModal());
      userStrip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.openProfileModal();
        }
      });
    }
  }

  async openLeaderboardModal() {
    let entries = [];
    try {
      const res = await this.coinManager.apiFetch(`/api/leaderboard`);
      if (res && res.ok) {
        const data = await res.json();
        entries = data.leaderboard || [];
      }
    } catch (_) {}

    const modal = document.createElement('div');
    modal.className = 'profile-stats-modal';
    modal.innerHTML = `
      <div class="profile-stats-card" role="dialog" aria-modal="true">
        <div class="uno-pill-badge">UNO</div>
        <h3 class="custom-modal-title" style="margin-top:0.3rem;">${t('leaderboard_title')}</h3>
        <div class="leaderboard-list">
          ${
            entries.length === 0
              ? `<p class="custom-modal-subtitle">${t('leaderboard_empty')}</p>`
              : entries
                  .map((u, idx) => {
                    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                    return `
                      <div class="leaderboard-row ${u.id === this.playerInfo.id ? 'is-me' : ''}">
                        <span class="lb-rank">${medal}</span>
                        <span class="lb-name">${escapeHtml(u.name)}</span>
                        <span class="lb-wins">${t('leaderboard_wins', { wins: u.gamesWon || 0 })}</span>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
        <button id="btn-close-leaderboard" class="btn-uno-green" style="padding:0.65rem 1.2rem; font-size:0.95rem;">
          ${t('close')}
        </button>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector('#btn-close-leaderboard').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.remove();
    });
  }

  async openProfileModal() {
    let profile = null;
    try {
      const res = await this.coinManager.apiFetch(`/api/user/${encodeURIComponent(this.playerInfo.id)}/profile`);
      if (res && res.ok) {
        const data = await res.json();
        profile = data.profile;
      }
    } catch (_) {}

    if (!profile) {
      profile = {
        name: this.playerInfo.name || t('player_default'),
        avatar: this.playerInfo.avatar,
        coins: this.coinManager.getBalance(),
        gamesPlayed: 0,
        gamesWon: 0,
        gamesLost: 0,
        winRate: 0,
        biggestStack: 1,
        bestWinStreak: 0,
        decksOwned: this.coinManager.getOwnedDecks(),
        title: 'Iniciante no UNO',
      };
    }

    const modal = document.createElement('div');
    modal.className = 'profile-stats-modal';
    const initial = (profile.name || 'J').charAt(0).toUpperCase();
    modal.innerHTML = `
      <div class="profile-stats-card" role="dialog" aria-modal="true">
        ${
          profile.avatar
            ? `<img src="${escapeHtml(profile.avatar)}" class="profile-avatar-lg" alt="Avatar">`
            : `<div class="profile-avatar-lg placeholder flex-center" style="background:#3B82F6; color:white; font-size:1.8rem; font-weight:900; display:flex; align-items:center; justify-content:center;">${escapeHtml(initial)}</div>`
        }
        <span class="profile-title-tag">${escapeHtml(profile.title || 'Iniciante no UNO')}</span>
        <div class="profile-name-lg">${escapeHtml(profile.name)}</div>

        <div class="stats-grid">
          <div class="stat-box">
            <span class="stat-box-val">🏆 ${profile.gamesWon || 0}</span>
            <span class="stat-box-lbl">${t('stats_wins')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">💀 ${profile.gamesLost || 0}</span>
            <span class="stat-box-lbl">${t('stats_losses')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">🎮 ${profile.gamesPlayed || 0}</span>
            <span class="stat-box-lbl">${t('stats_played')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">📈 ${profile.winRate || 0}%</span>
            <span class="stat-box-lbl">${t('stats_winrate')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">🔥 ${profile.bestWinStreak || 0}</span>
            <span class="stat-box-lbl">${t('stats_streak')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">🪙 ${profile.coins || 0}</span>
            <span class="stat-box-lbl">${t('stats_coins')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">🎴 ${(profile.decksOwned || ['default']).length}</span>
            <span class="stat-box-lbl">${t('stats_decks')}</span>
          </div>
          <div class="stat-box">
            <span class="stat-box-val">⚡ ${profile.biggestStack || 1}x</span>
            <span class="stat-box-lbl">${t('stats_combo')}</span>
          </div>
        </div>

        <div style="display:flex; gap:0.6rem; width:100%; margin-top:0.4rem;">
          <button id="btn-edit-profile-name" class="btn-uno-blue" style="flex:1; padding:0.65rem 0.5rem; font-size:0.9rem;">${t('edit_name_btn')}</button>
          <button id="btn-close-profile" class="btn-uno-green" style="flex:1; padding:0.65rem 0.5rem; font-size:0.9rem;">${t('close')}</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#btn-close-profile').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.remove();
    });

    modal.querySelector('#btn-edit-profile-name').addEventListener('click', () => {
      modal.remove();
      CustomModal.prompt({
        title: t('player_name_title'),
        subtitle: t('player_name_subtitle'),
        defaultValue: this.playerInfo.name,
        placeholder: t('player_name_placeholder'),
        confirmText: t('save'),
        cancelText: t('cancel'),
        maxLength: 20,
        onConfirm: async (newName) => {
          if (!newName || !newName.trim()) return;
          this.playerInfo.name = newName.trim();
          sessionStorage.setItem('uno_user_name', this.playerInfo.name);
          await this.coinManager.syncWithServer(this.playerInfo);
          this.render();
        },
      });
    });
  }
}

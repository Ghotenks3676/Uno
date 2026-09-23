import CoinManager from '../game/CoinManager.js';
import Shop from './Shop.js';
import { SoundManager } from '../audio/SoundManager.js';
import { getTheme } from '../game/DeckThemes.js';
import { CustomModal } from './CustomModal.js';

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

    const avatarHtml = this.playerInfo.avatar
      ? `<img src="${this.playerInfo.avatar}" alt="Avatar" class="menu-user-avatar">`
      : `<div class="menu-user-avatar placeholder">${(this.playerInfo.name || 'J').charAt(0).toUpperCase()}</div>`;

    this.container.className = 'uno-menu-screen';
    this.container.innerHTML = `
      <!-- Corner Decorative Cards (Matching user screenshot) -->
      <div class="felt-corner-card top-left"></div>
      <div class="felt-corner-card top-right"></div>
      <div class="felt-corner-card bottom-left"></div>
      <div class="felt-corner-card bottom-right"></div>

      <!-- Top Shop & Coin Bar -->
      <div class="menu-top-bar">
        <button id="btn-menu-shop" class="menu-shop-btn" title="Loja de Baralhos">
          <span class="coin-icon">🪙</span>
          <span class="coin-count">${coins}</span>
          <span class="shop-tag">Loja</span>
        </button>
      </div>

      <!-- Central Modal (Image 2) -->
      <div class="uno-modal-card">
        <div class="uno-pill-badge">UNO</div>

        <!-- User Profile Bar -->
        <div class="menu-user-strip" id="menu-user-strip" title="Clique para alterar seu nome">
          ${avatarHtml}
          <div class="menu-user-details">
            <span class="menu-user-name">${this.playerInfo.name || 'Jogador'}</span>
            <span class="menu-user-deck">${theme.icon} ${theme.name}</span>
          </div>
          <span class="menu-user-edit-icon">✏️</span>
        </div>

        <!-- Action: Create game -->
        <button id="btn-create-game" class="btn-uno-green">
          Create game
        </button>

        <!-- Divider -->
        <div class="uno-modal-divider">
          <span class="divider-line"></span>
          <span class="divider-text">ou</span>
          <span class="divider-line"></span>
        </div>

        <!-- Action: Join with code -->
        <div class="uno-code-join-row">
          <input 
            type="text" 
            id="input-room-code" 
            class="uno-code-input" 
            placeholder="C O D E" 
            maxlength="6"
            autocomplete="off"
            spellcheck="false"
          />
          <button id="btn-join-code" class="btn-uno-blue">
            Join
          </button>
        </div>
      </div>
    `;

    this.attachEvents();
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
      // Format code as uppercase with spacing
      inputCode.addEventListener('input', (e) => {
        e.target.value = e.target.value.toUpperCase();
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

    // Allow editing username when running outside Discord with smooth 3D modal
    const userStrip = this.container.querySelector('#menu-user-strip');
    if (userStrip) {
      userStrip.addEventListener('click', () => {
        const currentName = this.playerInfo.name || 'Jogador';
        CustomModal.prompt({
          title: 'Nome de Jogador',
          subtitle: 'Escolha como outros jogadores verão você na partida:',
          defaultValue: currentName,
          placeholder: 'Digite seu nome...',
          confirmText: 'Salvar',
          cancelText: 'Cancelar',
          maxLength: 20,
          onConfirm: (newName) => {
            if (!newName || !newName.trim()) return;
            this.playerInfo.name = newName.trim();
            sessionStorage.setItem('uno_user_name', this.playerInfo.name);
            this.coinManager.syncWithServer(this.playerInfo);
            this.render();
          }
        });
      });
    }
  }
}

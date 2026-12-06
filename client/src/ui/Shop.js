import { getAllThemes } from '../game/DeckThemes.js';
import { SoundManager } from '../audio/SoundManager.js';
import { t } from '../i18n/translations.js';

export default class Shop {
  constructor(container, coinManager, onClose) {
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    this.coinManager = coinManager;
    this.onClose = onClose;
    this.element = null;
    this.soundManager = SoundManager.getInstance();
    this._isPurchasing = false;
  }

  render() {
    if (!this.element) {
      this.element = document.createElement('div');
      this.element.className = 'shop-overlay';
      this.container.appendChild(this.element);
    }

    const themes = getAllThemes();
    const coins = this.coinManager.getBalance();
    const equipped = this.coinManager.getEquippedDeck();

    this.element.innerHTML = `
      <div class="shop-container" role="dialog" aria-modal="true" aria-label="${t('shop_title')}">
        <div class="shop-header">
          <button class="shop-back-btn" id="shop-back-btn" title="${t('back')}">←</button>
          <h2 class="shop-title">${t('shop_title')}</h2>
          <div class="coin-display">
            <span class="coin-emoji">🪙</span>
            <span class="coin-amount">${coins}</span>
          </div>
        </div>
        <div class="shop-grid">
          ${themes
            .map((theme) => {
              const isOwned = this.coinManager.isDeckOwned(theme.id);
              const isEquipped = equipped === theme.id;
              const canAfford = coins >= theme.price;

              let actionButtonHtml = '';
              if (!isOwned) {
                actionButtonHtml = `<button class="btn-buy" data-id="${theme.id}" ${!canAfford ? 'title="' + t('insufficient_coins') + '"' : ''}>${t('buy_for', { price: theme.price })}</button>`;
              } else if (!isEquipped) {
                actionButtonHtml = `<button class="btn-equip" data-id="${theme.id}">${t('equip')}</button>`;
              } else {
                actionButtonHtml = `<button class="btn-equipped" disabled>${t('equipped')}</button>`;
              }

              const priceHtml =
                theme.price === 0
                  ? `<span class="price-free">${t('free')}</span>`
                  : isOwned
                    ? `<span class="price-owned">${t('owned')}</span>`
                    : `<span class="price-coins">${theme.price} 🪙</span>`;

              return `
                <div class="deck-card ${isOwned ? 'owned' : ''} ${isEquipped ? 'equipped' : ''} ${theme.cardStyle}">
                  <div class="deck-icon">${theme.icon}</div>
                  <div class="deck-name">${theme.name}</div>
                  <div class="deck-desc">${theme.description}</div>
                  <div class="deck-preview ${theme.cardStyle}">
                    <div class="preview-card">7</div>
                    <div class="preview-card">★</div>
                    <div class="preview-card">⟲</div>
                    <div class="preview-card">+4</div>
                  </div>
                  <div class="deck-price">${priceHtml}</div>
                  <div class="deck-actions">
                    ${actionButtonHtml}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    this.attachEvents();
  }

  attachEvents() {
    const backBtn = this.element.querySelector('#shop-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        this.hide();
        if (this.onClose) this.onClose();
      });
    }

    this.element.addEventListener('click', (e) => {
      if (e.target === this.element) {
        this.hide();
        if (this.onClose) this.onClose();
      }
    });

    const buyBtns = this.element.querySelectorAll('.btn-buy');
    buyBtns.forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        if (this._isPurchasing) return;
        const id = e.currentTarget.getAttribute('data-id');
        this._isPurchasing = true;
        e.currentTarget.disabled = true;

        try {
          const result = await this.coinManager.purchaseDeck(id);
          if (result.success) {
            await this.coinManager.equipDeck(id);
            this.soundManager.setDeckTheme(id);
            this.soundManager.playPurchaseSound();
            this.showToast(t('deck_unlocked'), 'success');
            this.render();
          } else {
            this.showToast(result.error || t('insufficient_coins'), 'error');
            this.render();
          }
        } finally {
          this._isPurchasing = false;
        }
      });
    });

    const equipBtns = this.element.querySelectorAll('.btn-equip');
    equipBtns.forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        const id = e.currentTarget.getAttribute('data-id');
        await this.coinManager.equipDeck(id);
        this.soundManager.setDeckTheme(id);
        this.soundManager.playCardSound();
        this.render();
      });
    });
  }

  showToast(message, type = 'success') {
    const existing = this.element?.querySelector('.shop-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `shop-toast ${type}`;
    toast.textContent = message;
    this.element.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 3000);
  }

  show() {
    this.render();
    this.element.classList.remove('hidden');
    this.element.style.display = 'flex';
  }

  hide() {
    if (this.element) {
      this.element.style.display = 'none';
    }
  }
}

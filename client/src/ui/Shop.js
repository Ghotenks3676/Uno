import { getAllThemes } from '../game/DeckThemes.js';
import { SoundManager } from '../audio/SoundManager.js';

export default class Shop {
    constructor(container, coinManager, onClose) {
        this.container = typeof container === 'string' ? document.querySelector(container) : container;
        this.coinManager = coinManager;
        this.onClose = onClose;
        this.element = null;
        this.soundManager = SoundManager.getInstance();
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
            <div class="shop-container">
                <div class="shop-header">
                    <button class="shop-back-btn" id="shop-back-btn" title="Voltar">←</button>
                    <h2 class="shop-title">Loja de Baralhos Temáticos</h2>
                    <div class="coin-display">
                        <span class="coin-emoji">🪙</span>
                        <span class="coin-amount">${coins}</span>
                    </div>
                </div>
                <div class="shop-grid">
                    ${themes.map(theme => {
                        const isOwned = this.coinManager.isDeckOwned(theme.id);
                        const isEquipped = equipped === theme.id;
                        
                        let actionButtonHtml = '';
                        if (!isOwned) {
                            actionButtonHtml = `<button class="btn-buy" data-id="${theme.id}" data-price="${theme.price}">Comprar (${theme.price} 🪙)</button>`;
                        } else if (!isEquipped) {
                            actionButtonHtml = `<button class="btn-equip" data-id="${theme.id}">Equipar</button>`;
                        } else {
                            actionButtonHtml = `<button class="btn-equipped" disabled>Equipado ✓</button>`;
                        }

                        const priceHtml = theme.price === 0 
                            ? '<span class="price-free">Grátis</span>'
                            : (isOwned ? 'Adquirido' : `<span class="price-coins">${theme.price} 🪙</span>`);

                        return `
                            <div class="deck-card ${isOwned ? 'owned' : ''} ${isEquipped ? 'equipped' : ''}">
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
                    }).join('')}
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

        const buyBtns = this.element.querySelectorAll('.btn-buy');
        buyBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.getAttribute('data-id');
                const price = parseInt(e.target.getAttribute('data-price'), 10);
                
                const result = this.coinManager.purchaseDeck(id, price);
                if (result.success) {
                    this.coinManager.equipDeck(id);
                    this.soundManager.setDeckTheme(id);
                    this.soundManager.playPurchaseSound();
                    this.showToast('Baralho desbloqueado e equipado com sucesso!', 'success');
                    this.render();
                } else {
                    this.showToast(result.error || 'Moedas insuficientes! Ganhe mais vencendo partidas.', 'error');
                }
            });
        });

        const equipBtns = this.element.querySelectorAll('.btn-equip');
        equipBtns.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.getAttribute('data-id');
                this.coinManager.equipDeck(id);
                this.soundManager.setDeckTheme(id);
                this.soundManager.playCardSound();
                this.render();
            });
        });
    }

    showToast(message, type = 'success') {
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
        if (!this.element) {
            this.render();
        } else {
            this.render();
        }
        this.element.classList.remove('hidden');
        this.element.style.display = 'flex';
    }

    hide() {
        if (this.element) {
            this.element.style.display = 'none';
        }
    }
}

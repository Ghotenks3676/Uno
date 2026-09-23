/**
 * CoinManager: gerencia saldo de moedas e baralhos adquiridos SEPARADAMENTE para cada jogador
 * Sincronizado com o banco de dados do servidor (UserDatabase)
 */
export default class CoinManager {
    static instance = null;

    static getInstance(userId = null) {
        if (!CoinManager.instance) {
            CoinManager.instance = new CoinManager(userId || 'default_user');
        } else if (userId && CoinManager.instance.userId !== userId) {
            CoinManager.instance.setUserId(userId);
        }
        return CoinManager.instance;
    }

    constructor(userId = 'default_user') {
        this.userId = userId;
        this.init();
    }

    setUserId(newUserId) {
        if (!newUserId || this.userId === newUserId) return;
        this.userId = newUserId;
        this.init();
    }

    getPrefix() {
        return `uno_u_${this.userId}_`;
    }

    init() {
        const prefix = this.getPrefix();

        // 1. Carrega saldo específico do jogador (iniciando em 0 para novos jogadores)
        const storedCoins = localStorage.getItem(prefix + 'coins');
        if (storedCoins !== null) {
            this.coins = parseInt(storedCoins, 10) || 0;
        } else {
            this.coins = 0;
        }

        // 2. Baralhos adquiridos do jogador
        try {
            this.decksOwned = JSON.parse(localStorage.getItem(prefix + 'decks_owned'));
            if (!Array.isArray(this.decksOwned) || this.decksOwned.length === 0) {
                this.decksOwned = ['default'];
            }
        } catch (_) {
            this.decksOwned = ['default'];
        }

        if (!this.decksOwned.includes('default')) this.decksOwned.push('default');

        // 3. Baralho equipado do jogador
        this.equippedDeck = localStorage.getItem(prefix + 'equipped_deck') || 'default';

        this._saveLocal();
    }

    /**
     * Auxiliar para chamadas ao servidor que funciona em túnel, localhost e no proxy do Discord (.proxy)
     */
    async apiFetch(endpoint, options = {}) {
        const isDiscordDomain = window.location.hostname.includes('discordsays.com') || window.location.hostname.includes('discordsez.com');

        if (isDiscordDomain) {
            try {
                const res = await fetch(`/.proxy${endpoint}`, options);
                if (res && res.ok) return res;
            } catch (_) {}
        }

        return await fetch(endpoint, options);
    }

    /**
     * Sincroniza dados com o banco de dados do servidor
     */
    async syncWithServer(playerProfile = {}) {
        try {
            const res = await this.apiFetch('/api/user/sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: this.userId,
                    name: playerProfile.name || 'Jogador',
                    avatar: playerProfile.avatar || null
                })
            });

            if (res && res.ok) {
                const data = await res.json();
                if (data.success && data.user) {
                    this.coins = data.user.coins;
                    if (Array.isArray(data.user.decksOwned)) {
                        this.decksOwned = data.user.decksOwned;
                    }
                    if (data.user.equippedDeck) {
                        this.equippedDeck = data.user.equippedDeck;
                    }
                    this._saveLocal();
                }
            }
        } catch (err) {
            console.warn('Sync com servidor offline, usando dados locais:', err);
        }
    }

    getBalance() {
        return this.coins;
    }

    addCoins(amount) {
        if (amount > 0) {
            this.coins += amount;
            this._saveLocal();
        }
        return this.coins;
    }

    spendCoins(amount) {
        if (amount <= 0) return true;
        if (this.coins >= amount) {
            this.coins -= amount;
            this._saveLocal();
            return true;
        }
        return false;
    }

    purchaseDeck(deckId, price) {
        if (this.isDeckOwned(deckId)) {
            return { success: false, balance: this.coins, error: 'Baralho já adquirido.' };
        }

        if (this.spendCoins(price)) {
            this.decksOwned.push(deckId);
            this.equippedDeck = deckId;
            this._saveLocal();

            // Envia ao servidor em segundo plano
            this._postServer('/api/user/purchase', { userId: this.userId, deckId, price });

            return { success: true, balance: this.coins };
        }
        
        return { success: false, balance: this.coins, error: 'Moedas insuficientes!' };
    }

    isDeckOwned(deckId) {
        return this.decksOwned.includes(deckId);
    }

    getOwnedDecks() {
        return [...this.decksOwned];
    }

    getEquippedDeck() {
        return this.equippedDeck;
    }

    equipDeck(deckId) {
        if (this.isDeckOwned(deckId)) {
            this.equippedDeck = deckId;
            this._saveLocal();

            // Envia ao servidor em segundo plano
            this._postServer('/api/user/equip', { userId: this.userId, deckId });

            return true;
        }
        return false;
    }

    async _postServer(endpoint, body) {
        try {
            await this.apiFetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
        } catch (_) {}
    }

    _saveLocal() {
        const prefix = this.getPrefix();
        localStorage.setItem(prefix + 'coins', this.coins.toString());
        localStorage.setItem(prefix + 'decks_owned', JSON.stringify(this.decksOwned));
        localStorage.setItem(prefix + 'equipped_deck', this.equippedDeck);
    }
}

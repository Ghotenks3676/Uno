/**
 * CoinManager: manages user coins, owned decks, and session token synced with the authoritative server DB.
 */
import { t } from '../i18n/translations.js';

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
    this.sessionToken = sessionStorage.getItem('uno_session_token') || null;
    this.init();
  }

  setUserId(newUserId) {
    if (!newUserId || this.userId === newUserId) return;
    this.userId = newUserId;
    this.init();
  }

  setSessionToken(token) {
    this.sessionToken = token || null;
    if (this.sessionToken) {
      sessionStorage.setItem('uno_session_token', this.sessionToken);
    } else {
      sessionStorage.removeItem('uno_session_token');
    }
  }

  getSessionToken() {
    return this.sessionToken || sessionStorage.getItem('uno_session_token') || null;
  }

  getPrefix() {
    return `uno_u_${this.userId}_`;
  }

  init() {
    const prefix = this.getPrefix();

    const storedCoins = localStorage.getItem(prefix + 'coins');
    this.coins = storedCoins !== null ? parseInt(storedCoins, 10) || 0 : 0;

    try {
      this.decksOwned = JSON.parse(localStorage.getItem(prefix + 'decks_owned'));
      if (!Array.isArray(this.decksOwned) || this.decksOwned.length === 0) {
        this.decksOwned = ['default'];
      }
    } catch (_) {
      this.decksOwned = ['default'];
    }

    if (!this.decksOwned.includes('default')) this.decksOwned.push('default');
    this.equippedDeck = localStorage.getItem(prefix + 'equipped_deck') || 'default';
    this._saveLocal();
  }

  async apiFetch(endpoint, options = {}) {
    const headers = { ...(options.headers || {}) };
    const token = this.getSessionToken();
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const finalOptions = { ...options, headers };
    const isDiscordDomain =
      window.location.hostname.includes('discordsays.com') ||
      window.location.hostname.includes('discordsez.com');

    if (isDiscordDomain) {
      try {
        const res = await fetch(`/.proxy${endpoint}`, finalOptions);
        if (res && res.status !== 404) return res;
      } catch (_) {}
    }

    return await fetch(endpoint, finalOptions);
  }

  /**
   * Ensure standalone guest user has a valid server-signed session token.
   */
  async ensureGuestSession(name = 'Jogador') {
    try {
      const res = await this.apiFetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionToken: this.getSessionToken(),
          name,
        }),
      });
      if (res && res.ok) {
        const data = await res.json();
        if (data.success && data.sessionToken && data.user) {
          this.setSessionToken(data.sessionToken);
          this.setUserId(data.user.id);
          this._applyServerUser(data.user);
          return data.user;
        }
      }
    } catch (err) {
      console.warn('Sessão offline, usando modo local:', err);
    }
    return null;
  }

  async syncWithServer(playerProfile = {}) {
    try {
      const res = await this.apiFetch('/api/user/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: playerProfile.name || 'Jogador',
          avatar: playerProfile.avatar || null,
        }),
      });

      if (res && res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          this._applyServerUser(data.user);
        }
      }
    } catch (err) {
      console.warn('Sync com servidor offline:', err);
    }
  }

  _applyServerUser(user) {
    if (!user) return;
    this.coins = Number(user.coins) || 0;
    if (Array.isArray(user.decksOwned)) {
      this.decksOwned = user.decksOwned;
    }
    if (user.equippedDeck) {
      this.equippedDeck = user.equippedDeck;
    }
    this._saveLocal();
  }

  getBalance() {
    return this.coins;
  }

  applyServerRewards(newBalance, fallbackCoinsAdded = 0) {
    if (typeof newBalance === 'number' && Number.isFinite(newBalance)) {
      this.coins = Math.max(0, newBalance);
    } else if (fallbackCoinsAdded > 0) {
      this.coins += fallbackCoinsAdded;
    }
    this._saveLocal();
    return this.coins;
  }

  /**
   * Authoritative purchase against the server (server enforces price & balance).
   */
  async purchaseDeck(deckId) {
    if (this.isDeckOwned(deckId)) {
      return { success: false, balance: this.coins, error: t('owned') };
    }

    try {
      const res = await this.apiFetch('/api/user/purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deckId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.user) {
          this._applyServerUser(data.user);
        } else {
          if (!this.decksOwned.includes(deckId)) this.decksOwned.push(deckId);
          this.equippedDeck = deckId;
          if (typeof data.balance === 'number') this.coins = data.balance;
          this._saveLocal();
        }
        return { success: true, balance: this.coins };
      }
      return {
        success: false,
        balance: typeof data.balance === 'number' ? data.balance : this.coins,
        error: data.error || t('insufficient_coins'),
      };
    } catch (err) {
      return {
        success: false,
        balance: this.coins,
        error: 'Erro de conexão com o servidor.',
      };
    }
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

  async equipDeck(deckId) {
    if (!this.isDeckOwned(deckId)) return false;
    this.equippedDeck = deckId;
    this._saveLocal();

    try {
      const res = await this.apiFetch('/api/user/equip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deckId }),
      });
      if (res && res.ok) {
        const data = await res.json();
        if (data.user) this._applyServerUser(data.user);
      }
    } catch (_) {}

    return true;
  }

  _saveLocal() {
    const prefix = this.getPrefix();
    localStorage.setItem(prefix + 'coins', this.coins.toString());
    localStorage.setItem(prefix + 'decks_owned', JSON.stringify(this.decksOwned));
    localStorage.setItem(prefix + 'equipped_deck', this.equippedDeck);
  }
}

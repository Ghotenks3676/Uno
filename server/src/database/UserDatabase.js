import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.resolve(__dirname, '../../data/users.json');

class UserDatabase {
  constructor() {
    this.users = new Map();
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const data = JSON.parse(raw);
        for (const [id, user] of Object.entries(data)) {
          this.users.set(id, user);
        }
      }
    } catch (err) {
      console.error('Erro ao carregar banco de dados de usuários:', err);
    }
  }

  save() {
    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const data = {};
      for (const [id, user] of this.users.entries()) {
        data[id] = user;
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Erro ao salvar banco de dados de usuários:', err);
    }
  }

  /**
   * Obtém ou cria o perfil individual do jogador
   */
  getOrCreateUser(userId, profile = {}) {
    if (!userId) return null;

    let user = this.users.get(userId);
    const now = new Date().toISOString();

    if (!user) {
      // Novo jogador começa com 0 moedas e apenas o baralho clássico
      user = {
        id: userId,
        discordId: userId,
        name: profile.name || 'Jogador',
        avatar: profile.avatar || null,
        discriminator: profile.discriminator || null,
        coins: 0,
        decksOwned: ['default'],
        equippedDeck: 'default',
        gamesPlayed: 0,
        gamesWon: 0,
        gamesLost: 0,
        cardsPlayed: 0,
        biggestStack: 0,
        unoCalls: 0,
        totalCoinsEarned: 0,
        currentWinStreak: 0,
        bestWinStreak: 0,
        lastPlayedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      this.users.set(userId, user);
      this.save();
    } else {
      // Atualiza nome ou avatar caso o jogador tenha alterado no Discord
      let changed = false;
      if (profile.name && profile.name !== user.name) {
        user.name = profile.name;
        changed = true;
      }
      if (profile.avatar !== undefined && profile.avatar !== user.avatar) {
        user.avatar = profile.avatar;
        changed = true;
      }
      if (profile.discriminator && profile.discriminator !== user.discriminator) {
        user.discriminator = profile.discriminator;
        changed = true;
      }
      if (changed) {
        user.updatedAt = now;
        this.save();
      }
    }

    return user;
  }

  getUser(userId) {
    return this.users.get(userId) || null;
  }

  addCoins(userId, amount) {
    const user = this.getOrCreateUser(userId);
    if (!user || amount <= 0) return user?.coins || 0;
    user.coins += amount;
    user.updatedAt = new Date().toISOString();
    this.save();
    return user.coins;
  }

  spendCoins(userId, amount) {
    const user = this.getOrCreateUser(userId);
    if (!user || user.coins < amount) return false;
    user.coins -= amount;
    user.updatedAt = new Date().toISOString();
    this.save();
    return true;
  }

  purchaseDeck(userId, deckId, price) {
    const user = this.getOrCreateUser(userId);
    if (!user) return { success: false, error: 'Usuário não encontrado' };
    if (user.decksOwned.includes(deckId)) {
      return { success: true, balance: user.coins, user };
    }
    if (user.coins < price) {
      return { success: false, error: 'Moedas insuficientes!', balance: user.coins };
    }
    user.coins -= price;
    user.decksOwned.push(deckId);
    user.equippedDeck = deckId;
    user.updatedAt = new Date().toISOString();
    this.save();
    return { success: true, balance: user.coins, user };
  }

  equipDeck(userId, deckId) {
    const user = this.getOrCreateUser(userId);
    if (!user) return false;
    if (user.decksOwned.includes(deckId)) {
      user.equippedDeck = deckId;
      user.updatedAt = new Date().toISOString();
      this.save();
      return true;
    }
    return false;
  }

  recordGameStats(userId, isWinner, coinsEarned, { cardsPlayed = 0, biggestStack = 0, unoCalls = 0 } = {}) {
    const user = this.getOrCreateUser(userId);
    if (!user) return;
    user.gamesPlayed = (user.gamesPlayed || 0) + 1;
    if (isWinner) {
      user.gamesWon = (user.gamesWon || 0) + 1;
      user.currentWinStreak = (user.currentWinStreak || 0) + 1;
      if (user.currentWinStreak > (user.bestWinStreak || 0)) {
        user.bestWinStreak = user.currentWinStreak;
      }
    } else {
      user.gamesLost = (user.gamesLost || 0) + 1;
      user.currentWinStreak = 0;
    }
    if (coinsEarned > 0) {
      user.coins += coinsEarned;
      user.totalCoinsEarned = (user.totalCoinsEarned || 0) + coinsEarned;
    }
    user.cardsPlayed = (user.cardsPlayed || 0) + cardsPlayed;
    if (biggestStack > (user.biggestStack || 0)) {
      user.biggestStack = biggestStack;
    }
    user.unoCalls = (user.unoCalls || 0) + unoCalls;
    user.lastPlayedAt = new Date().toISOString();
    user.updatedAt = new Date().toISOString();
    this.save();
    return user;
  }

  getUserProfile(userId) {
    const user = this.getUser(userId) || this.getOrCreateUser(userId);
    if (!user) return null;

    const wins = user.gamesWon || 0;
    const losses = user.gamesLost || 0;
    const played = user.gamesPlayed || 0;
    const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
    const biggest = user.biggestStack || 1;

    let title = 'Iniciante no UNO';
    if (biggest >= 4) {
      title = '🔥 Mestre do Empilhamento';
    } else if (wins >= 50) {
      title = '💎 Lenda Suprema';
    } else if (wins >= 30) {
      title = '👑 Lenda do +4';
    } else if (wins >= 15) {
      title = '⚡ Campeão de Cartas';
    } else if (wins >= 5) {
      title = '🃏 Estrategista Ás';
    } else if (wins >= 1) {
      title = '🎯 Jogador Promissor';
    }

    return {
      ...user,
      gamesLost: losses,
      winRate,
      title,
      totalCoinsEarned: user.totalCoinsEarned || 0,
      currentWinStreak: user.currentWinStreak || 0,
      bestWinStreak: user.bestWinStreak || 0,
      lastPlayedAt: user.lastPlayedAt || null,
    };
  }
}

export const userDatabase = new UserDatabase();

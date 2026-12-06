import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import { getDeckCatalogItem, isValidDeckId } from '../game/DeckCatalog.js';
import { computePlayerTitle, sanitizeAvatarUrl, sanitizePlayerName } from '../auth/SessionAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_FILE = path.resolve(__dirname, '../../data/uno.db');
const DEFAULT_LEGACY_JSON = path.resolve(__dirname, '../../data/users.json');

const MIGRATIONS = [
  {
    version: 1,
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          discord_id TEXT,
          name TEXT NOT NULL DEFAULT 'Jogador',
          avatar TEXT,
          discriminator TEXT,
          coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
          equipped_deck TEXT NOT NULL DEFAULT 'default',
          games_played INTEGER NOT NULL DEFAULT 0,
          games_won INTEGER NOT NULL DEFAULT 0,
          games_lost INTEGER NOT NULL DEFAULT 0,
          cards_played INTEGER NOT NULL DEFAULT 0,
          biggest_stack INTEGER NOT NULL DEFAULT 0,
          uno_calls INTEGER NOT NULL DEFAULT 0,
          total_coins_earned INTEGER NOT NULL DEFAULT 0,
          current_win_streak INTEGER NOT NULL DEFAULT 0,
          best_win_streak INTEGER NOT NULL DEFAULT 0,
          last_played_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_decks (
          user_id TEXT NOT NULL,
          deck_id TEXT NOT NULL,
          purchased_at TEXT NOT NULL,
          PRIMARY KEY (user_id, deck_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS match_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          room_code TEXT,
          mode TEXT NOT NULL,
          winner_id TEXT,
          winning_team TEXT,
          player_count INTEGER NOT NULL,
          finished_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_users_wins ON users(games_won DESC, best_win_streak DESC);
        CREATE INDEX IF NOT EXISTS idx_match_history_finished ON match_history(finished_at DESC);
      `);
    },
  },
];

export class UserDatabase {
  constructor({ dbPath = DEFAULT_DB_FILE, legacyJsonPath = DEFAULT_LEGACY_JSON } = {}) {
    this.dbPath = dbPath;
    this.legacyJsonPath = legacyJsonPath;

    if (this.dbPath !== ':memory:') {
      const dir = path.dirname(this.dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(this.dbPath);
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this._runMigrations();
    this._migrateLegacyJsonIfNeeded();
  }

  _runMigrations() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db.prepare('SELECT version FROM schema_migrations').all();
    const applied = new Set(appliedRows.map((r) => r.version));

    for (const migration of MIGRATIONS) {
      if (!applied.has(migration.version)) {
        this._withTransaction(() => {
          migration.up(this.db);
          this.db
            .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
            .run(migration.version, new Date().toISOString());
        });
      }
    }
  }

  _migrateLegacyJsonIfNeeded() {
    if (!this.legacyJsonPath || !fs.existsSync(this.legacyJsonPath)) return;

    const existingCount = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get()?.cnt || 0;
    if (existingCount > 0) return;

    try {
      const raw = fs.readFileSync(this.legacyJsonPath, 'utf-8');
      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;

      const now = new Date().toISOString();
      this._withTransaction(() => {
        const insertUser = this.db.prepare(`
          INSERT OR IGNORE INTO users (
            id, discord_id, name, avatar, discriminator, coins, equipped_deck,
            games_played, games_won, games_lost, cards_played, biggest_stack,
            uno_calls, total_coins_earned, current_win_streak, best_win_streak,
            last_played_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        const insertDeck = this.db.prepare(
          'INSERT OR IGNORE INTO user_decks (user_id, deck_id, purchased_at) VALUES (?, ?, ?)'
        );

        for (const [id, legacyUser] of Object.entries(data)) {
          if (!id || !legacyUser || typeof legacyUser !== 'object') continue;
          const safeCoins = Math.max(0, Math.floor(Number(legacyUser.coins) || 0));
          const safeEquipped = isValidDeckId(legacyUser.equippedDeck) ? legacyUser.equippedDeck : 'default';
          const safeName = sanitizePlayerName(legacyUser.name, 'Jogador');
          const safeAvatar = sanitizeAvatarUrl(legacyUser.avatar);

          insertUser.run(
            id,
            legacyUser.discordId || id,
            safeName,
            safeAvatar,
            legacyUser.discriminator ? String(legacyUser.discriminator).slice(0, 10) : null,
            safeCoins,
            safeEquipped,
            Math.max(0, Math.floor(Number(legacyUser.gamesPlayed) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.gamesWon) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.gamesLost) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.cardsPlayed) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.biggestStack) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.unoCalls) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.totalCoinsEarned) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.currentWinStreak) || 0)),
            Math.max(0, Math.floor(Number(legacyUser.bestWinStreak) || 0)),
            legacyUser.lastPlayedAt || null,
            legacyUser.createdAt || now,
            legacyUser.updatedAt || now
          );

          const decks = Array.isArray(legacyUser.decksOwned) ? legacyUser.decksOwned : ['default'];
          if (!decks.includes('default')) decks.unshift('default');
          for (const deckId of decks) {
            if (isValidDeckId(deckId)) {
              insertDeck.run(id, deckId, legacyUser.createdAt || now);
            }
          }
        }
      });
      console.log('[UserDatabase] Legacy users.json data migrated to SQLite safely.');
    } catch (err) {
      console.error('[UserDatabase] Failed to migrate legacy users.json:', err);
    }
  }

  _withTransaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch (_) {}
      throw err;
    }
  }

  _rowToUser(row) {
    if (!row) return null;
    const deckRows = this.db
      .prepare('SELECT deck_id FROM user_decks WHERE user_id = ? ORDER BY purchased_at ASC')
      .all(row.id);
    const decksOwned = deckRows.map((d) => d.deck_id);
    if (!decksOwned.includes('default')) {
      decksOwned.unshift('default');
    }

    const equippedDeck = decksOwned.includes(row.equipped_deck) ? row.equipped_deck : 'default';

    return {
      id: row.id,
      discordId: row.discord_id || row.id,
      name: row.name,
      avatar: row.avatar || null,
      discriminator: row.discriminator || null,
      coins: row.coins,
      decksOwned,
      equippedDeck,
      gamesPlayed: row.games_played,
      gamesWon: row.games_won,
      gamesLost: row.games_lost,
      cardsPlayed: row.cards_played,
      biggestStack: row.biggest_stack,
      unoCalls: row.uno_calls,
      totalCoinsEarned: row.total_coins_earned,
      currentWinStreak: row.current_win_streak,
      bestWinStreak: row.best_win_streak,
      lastPlayedAt: row.last_played_at || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  getUser(userId) {
    if (!userId || typeof userId !== 'string') return null;
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    return this._rowToUser(row);
  }

  getOrCreateUser(userId, profile = {}) {
    if (!userId || typeof userId !== 'string') return null;

    const cleanId = userId.trim().slice(0, 64);
    if (!cleanId) return null;

    const now = new Date().toISOString();
    const existing = this.db.prepare('SELECT * FROM users WHERE id = ?').get(cleanId);

    if (!existing) {
      const safeName = sanitizePlayerName(profile.name, 'Jogador');
      const safeAvatar = sanitizeAvatarUrl(profile.avatar);
      const safeDisc = profile.discriminator ? String(profile.discriminator).slice(0, 10) : null;

      this._withTransaction(() => {
        this.db
          .prepare(`
            INSERT INTO users (
              id, discord_id, name, avatar, discriminator, coins, equipped_deck,
              last_played_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 0, 'default', ?, ?, ?)
          `)
          .run(cleanId, cleanId, safeName, safeAvatar, safeDisc, now, now, now);

        this.db
          .prepare('INSERT OR IGNORE INTO user_decks (user_id, deck_id, purchased_at) VALUES (?, ?, ?)')
          .run(cleanId, 'default', now);
      });
    } else {
      const updates = [];
      const params = [];

      if (profile.name !== undefined) {
        const nextName = sanitizePlayerName(profile.name, existing.name);
        if (nextName && nextName !== existing.name) {
          updates.push('name = ?');
          params.push(nextName);
        }
      }
      if (profile.avatar !== undefined) {
        const nextAvatar = sanitizeAvatarUrl(profile.avatar);
        if (nextAvatar !== existing.avatar) {
          updates.push('avatar = ?');
          params.push(nextAvatar);
        }
      }
      if (profile.discriminator !== undefined) {
        const nextDisc = profile.discriminator ? String(profile.discriminator).slice(0, 10) : null;
        if (nextDisc !== existing.discriminator) {
          updates.push('discriminator = ?');
          params.push(nextDisc);
        }
      }

      if (updates.length > 0) {
        updates.push('updated_at = ?');
        params.push(now, cleanId);
        this.db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
      }
    }

    return this.getUser(cleanId);
  }

  ownsDeck(userId, deckId) {
    if (!userId || !isValidDeckId(deckId)) return false;
    if (deckId === 'default') return true;
    const row = this.db
      .prepare('SELECT 1 FROM user_decks WHERE user_id = ? AND deck_id = ?')
      .get(userId, deckId);
    return Boolean(row);
  }

  addCoins(userId, amount) {
    const safeAmount = Math.floor(Number(amount));
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      return this.getUser(userId)?.coins || 0;
    }

    this.getOrCreateUser(userId);
    const now = new Date().toISOString();
    return this._withTransaction(() => {
      this.db
        .prepare('UPDATE users SET coins = coins + ?, updated_at = ? WHERE id = ?')
        .run(safeAmount, now, userId);
      const row = this.db.prepare('SELECT coins FROM users WHERE id = ?').get(userId);
      return row?.coins || 0;
    });
  }

  spendCoins(userId, amount) {
    const safeAmount = Math.floor(Number(amount));
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) return false;

    this.getOrCreateUser(userId);
    const now = new Date().toISOString();
    return this._withTransaction(() => {
      const result = this.db
        .prepare('UPDATE users SET coins = coins - ?, updated_at = ? WHERE id = ? AND coins >= ?')
        .run(safeAmount, now, userId, safeAmount);
      return result.changes > 0;
    });
  }

  /**
   * Authoritative, atomic deck purchase.
   * Price is ALWAYS resolved from DeckCatalog on the server — never from client input.
   */
  purchaseDeck(userId, deckId) {
    const item = getDeckCatalogItem(deckId);
    if (!item) {
      return { success: false, error: 'Baralho inválido ou inexistente.' };
    }

    const ensured = this.getOrCreateUser(userId);
    if (!ensured) {
      return { success: false, error: 'Usuário não encontrado.' };
    }

    const now = new Date().toISOString();
    return this._withTransaction(() => {
      const userRow = this.db.prepare('SELECT coins FROM users WHERE id = ?').get(userId);
      const ownedRow = this.db
        .prepare('SELECT 1 FROM user_decks WHERE user_id = ? AND deck_id = ?')
        .get(userId, deckId);

      if (ownedRow || item.isDefault) {
        const user = this.getUser(userId);
        return { success: true, alreadyOwned: true, balance: user.coins, user };
      }

      if (!userRow || userRow.coins < item.price) {
        return {
          success: false,
          error: 'Moedas insuficientes!',
          balance: userRow?.coins || 0,
        };
      }

      const debit = this.db
        .prepare('UPDATE users SET coins = coins - ?, equipped_deck = ?, updated_at = ? WHERE id = ? AND coins >= ?')
        .run(item.price, deckId, now, userId, item.price);

      if (debit.changes === 0) {
        return {
          success: false,
          error: 'Moedas insuficientes!',
          balance: userRow.coins,
        };
      }

      this.db
        .prepare('INSERT OR IGNORE INTO user_decks (user_id, deck_id, purchased_at) VALUES (?, ?, ?)')
        .run(userId, deckId, now);

      const updatedUser = this.getUser(userId);
      return {
        success: true,
        alreadyOwned: false,
        balance: updatedUser.coins,
        user: updatedUser,
      };
    });
  }

  equipDeck(userId, deckId) {
    if (!isValidDeckId(deckId)) return false;
    const ensured = this.getOrCreateUser(userId);
    if (!ensured) return false;

    const now = new Date().toISOString();
    return this._withTransaction(() => {
      if (deckId !== 'default') {
        const owned = this.db
          .prepare('SELECT 1 FROM user_decks WHERE user_id = ? AND deck_id = ?')
          .get(userId, deckId);
        if (!owned) return false;
      }

      this.db
        .prepare('UPDATE users SET equipped_deck = ?, updated_at = ? WHERE id = ?')
        .run(deckId, now, userId);
      return true;
    });
  }

  recordGameStats(
    userId,
    isWinner,
    coinsEarned,
    { cardsPlayed = 0, biggestStack = 0, unoCalls = 0 } = {}
  ) {
    const ensured = this.getOrCreateUser(userId);
    if (!ensured) return null;

    const safeCoins = Math.max(0, Math.floor(Number(coinsEarned) || 0));
    const safeCards = Math.max(0, Math.floor(Number(cardsPlayed) || 0));
    const safeStack = Math.max(0, Math.floor(Number(biggestStack) || 0));
    const safeUnoCalls = Math.max(0, Math.floor(Number(unoCalls) || 0));
    const now = new Date().toISOString();

    return this._withTransaction(() => {
      const current = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      const nextStreak = isWinner ? (current.current_win_streak || 0) + 1 : 0;
      const nextBestStreak = Math.max(current.best_win_streak || 0, nextStreak);
      const nextBiggestStack = Math.max(current.biggest_stack || 0, safeStack);

      this.db
        .prepare(`
          UPDATE users SET
            games_played = games_played + 1,
            games_won = games_won + ?,
            games_lost = games_lost + ?,
            coins = coins + ?,
            total_coins_earned = total_coins_earned + ?,
            cards_played = cards_played + ?,
            biggest_stack = ?,
            uno_calls = uno_calls + ?,
            current_win_streak = ?,
            best_win_streak = ?,
            last_played_at = ?,
            updated_at = ?
          WHERE id = ?
        `)
        .run(
          isWinner ? 1 : 0,
          isWinner ? 0 : 1,
          safeCoins,
          safeCoins,
          safeCards,
          nextBiggestStack,
          safeUnoCalls,
          nextStreak,
          nextBestStreak,
          now,
          now,
          userId
        );

      return this.getUser(userId);
    });
  }

  recordMatchHistory({ roomCode = '', mode = 'solo', winnerId = '', winningTeam = '', playerCount = 0 }) {
    this.db
      .prepare(`
        INSERT INTO match_history (room_code, mode, winner_id, winning_team, player_count, finished_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        String(roomCode || '').slice(0, 12),
        mode,
        winnerId || null,
        winningTeam || null,
        Math.max(0, Math.floor(Number(playerCount) || 0)),
        new Date().toISOString()
      );
  }

  getUserProfile(userId) {
    const user = this.getUser(userId) || this.getOrCreateUser(userId);
    if (!user) return null;

    const played = user.gamesPlayed || 0;
    const wins = user.gamesWon || 0;
    const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;

    return {
      ...user,
      winRate,
      title: computePlayerTitle(user),
    };
  }

  getLeaderboard(limit = 20) {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 20)));
    const rows = this.db
      .prepare(`
        SELECT id, name, avatar, games_won, games_played, coins, best_win_streak
        FROM users
        WHERE games_played > 0
        ORDER BY games_won DESC, best_win_streak DESC, games_played ASC
        LIMIT ?
      `)
      .all(safeLimit);

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      avatar: row.avatar || null,
      gamesWon: row.games_won || 0,
      gamesPlayed: row.games_played || 0,
      coins: row.coins || 0,
      bestWinStreak: row.best_win_streak || 0,
    }));
  }

  close() {
    if (this.db) {
      this.db.close();
    }
  }
}

export const userDatabase = new UserDatabase();

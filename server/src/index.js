import express from 'express';
import colyseus from 'colyseus';
const { Server } = colyseus;
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

import { UnoRoom } from './rooms/UnoRoom.js';
import { userDatabase } from './database/UserDatabase.js';
import { listDeckCatalog } from './game/DeckCatalog.js';
import {
  createSessionToken,
  verifySessionToken,
  extractSessionToken,
  sanitizePlayerName,
  sanitizeAvatarUrl,
} from './auth/SessionAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure .env is loaded from project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

function createRateLimiter({ windowMs = 60_000, maxRequests = 60 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const record = hits.get(key);
    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count += 1;
    if (record.count > maxRequests) {
      return res.status(429).json({
        success: false,
        error: 'Muitas requisições. Tente novamente em instantes.',
      });
    }
    return next();
  };
}

function requireSession(req, res, next) {
  const token = extractSessionToken(req);
  const verified = verifySessionToken(token);
  if (!verified) {
    return res.status(401).json({
      success: false,
      error: 'Sessão inválida ou expirada. Recarregue a página.',
    });
  }
  req.authUser = verified;
  next();
}

export function createApp({ db = userDatabase } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '32kb' }));

  // Normalize Discord activity proxy URLs
  app.use((req, res, next) => {
    if (req.url.startsWith('/.proxy')) {
      req.url = req.url.replace('/.proxy', '');
    }
    next();
  });

  const apiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120 });
  const economyLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 });
  const debugLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40 });

  // Healthcheck
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, status: 'healthy' });
  });

  // Authoritative Shop Catalog
  app.get('/api/shop/catalog', (req, res) => {
    res.json({ success: true, decks: listDeckCatalog() });
  });

  // Guest / Standalone Session Initialization
  app.post('/api/auth/guest', apiLimiter, (req, res) => {
    try {
      const existingToken = extractSessionToken(req) || req.body?.sessionToken;
      const verified = verifySessionToken(existingToken);
      const requestedName = sanitizePlayerName(req.body?.name, 'Jogador');

      if (verified && !verified.isDiscord) {
        const user = db.getOrCreateUser(verified.userId, { name: requestedName });
        const refreshedToken = createSessionToken(verified.userId, { isDiscord: false });
        return res.json({ success: true, sessionToken: refreshedToken, user });
      }

      const guestId = `guest_${crypto.randomBytes(6).toString('hex')}`;
      const user = db.getOrCreateUser(guestId, { name: requestedName });
      const sessionToken = createSessionToken(guestId, { isDiscord: false });
      res.json({ success: true, sessionToken, user });
    } catch (err) {
      console.error('[Server] Erro ao criar sessão guest:', err);
      res.status(500).json({ success: false, error: 'Falha ao iniciar sessão' });
    }
  });

  // Discord OAuth2 token exchange + server-side user verification
  app.post('/api/token', apiLimiter, async (req, res) => {
    try {
      const { code } = req.body;
      if (!code || typeof code !== 'string') {
        return res.status(400).json({ error: 'Código de autorização não fornecido' });
      }

      const clientId = process.env.VITE_DISCORD_CLIENT_ID;
      const clientSecret = process.env.DISCORD_CLIENT_SECRET;

      if (!clientSecret || !clientId || clientId === 'YOUR_CLIENT_ID_HERE') {
        console.warn('[Server] Discord credentials not configured in .env, issuing local dev token');
        const devId = `guest_${crypto.randomBytes(6).toString('hex')}`;
        const sessionToken = createSessionToken(devId, { isDiscord: false });
        return res.json({ access_token: 'mock_token', sessionToken, userId: devId });
      }

      let response = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'authorization_code',
          code,
        }),
      });

      let data = await response.json();
      if (!response.ok && data?.error_description && data.error_description.includes('redirect_uri')) {
        const fallbackUris = [
          'https://127.0.0.1',
          'http://127.0.0.1/callback',
          `https://${clientId}.discordsays.com`,
        ];
        for (const uri of fallbackUris) {
          try {
            const retryRes = await fetch('https://discord.com/api/oauth2/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                client_id: clientId,
                client_secret: clientSecret,
                grant_type: 'authorization_code',
                code,
                redirect_uri: uri,
              }),
            });
            const retryData = await retryRes.json();
            if (retryRes.ok) {
              response = retryRes;
              data = retryData;
              break;
            }
          } catch (_) {}
        }
      }

      if (!response.ok) {
        console.error('[Server] Discord token exchange falhou:', data);
        return res.status(response.status).json(data);
      }

      // Fetch verified Discord identity server-side using the freshly exchanged token
      let sessionToken = null;
      let verifiedUser = null;
      try {
        const meRes = await fetch('https://discord.com/api/users/@me', {
          headers: { Authorization: `Bearer ${data.access_token}` },
        });
        if (meRes.ok) {
          const discordUser = await meRes.json();
          if (discordUser?.id) {
            const uid = String(discordUser.id);
            let avatarUrl = null;
            if (discordUser.avatar) {
              const ext = String(discordUser.avatar).startsWith('a_') ? 'gif' : 'png';
              avatarUrl = `https://cdn.discordapp.com/avatars/${uid}/${discordUser.avatar}.${ext}?size=128`;
            }
            verifiedUser = db.getOrCreateUser(uid, {
              name: discordUser.global_name || discordUser.username || 'Jogador',
              avatar: avatarUrl,
              discriminator: discordUser.discriminator || null,
            });
            sessionToken = createSessionToken(uid, { isDiscord: true });
          }
        }
      } catch (meErr) {
        console.warn('[Server] Não foi possível consultar /users/@me:', meErr.message);
      }

      res.json({
        access_token: data.access_token,
        sessionToken,
        user: verifiedUser,
      });
    } catch (error) {
      console.error('[Server] Erro interno no token exchange:', error);
      res.status(500).json({ error: 'Falha na autenticação' });
    }
  });

  // Client diagnostic logger (bounded size)
  const DEBUG_LOG_FILE = path.resolve(__dirname, '../data/client-debug.log');
  app.post('/api/debug-log', debugLimiter, (req, res) => {
    try {
      const dir = path.dirname(DEBUG_LOG_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(DEBUG_LOG_FILE) && fs.statSync(DEBUG_LOG_FILE).size > 1_000_000) {
        fs.writeFileSync(DEBUG_LOG_FILE, '', 'utf-8');
      }
      const entry = `[${new Date().toISOString()}] ${JSON.stringify(req.body).slice(0, 2000)}\n`;
      fs.appendFileSync(DEBUG_LOG_FILE, entry);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Erro ao gravar log' });
    }
  });

  // Authenticated User Profile & Economy Endpoints
  app.post('/api/user/sync', apiLimiter, requireSession, (req, res) => {
    try {
      const authenticatedId = req.authUser.userId;
      const profileUpdate = {};
      if (req.body?.name !== undefined) {
        profileUpdate.name = sanitizePlayerName(req.body.name);
      }
      if (!req.authUser.isDiscord && req.body?.avatar !== undefined) {
        profileUpdate.avatar = sanitizeAvatarUrl(req.body.avatar);
      }
      const user = db.getOrCreateUser(authenticatedId, profileUpdate);
      res.json({ success: true, user });
    } catch (err) {
      console.error('Erro no sync de usuário:', err);
      res.status(500).json({ error: 'Erro no servidor' });
    }
  });

  app.get('/api/user/:userId/profile', apiLimiter, (req, res) => {
    try {
      const profile = db.getUserProfile(req.params.userId);
      if (!profile) return res.status(404).json({ error: 'Usuário não encontrado' });
      // Return safe public profile fields
      res.json({
        success: true,
        profile: {
          id: profile.id,
          name: profile.name,
          avatar: profile.avatar,
          coins: profile.coins,
          decksOwned: profile.decksOwned,
          equippedDeck: profile.equippedDeck,
          gamesPlayed: profile.gamesPlayed,
          gamesWon: profile.gamesWon,
          gamesLost: profile.gamesLost,
          cardsPlayed: profile.cardsPlayed,
          biggestStack: profile.biggestStack,
          unoCalls: profile.unoCalls,
          bestWinStreak: profile.bestWinStreak,
          winRate: profile.winRate,
          title: profile.title,
        },
      });
    } catch (err) {
      res.status(500).json({ error: 'Erro no servidor' });
    }
  });

  app.get('/api/leaderboard', apiLimiter, (req, res) => {
    try {
      const leaderboard = db.getLeaderboard(20);
      res.json({ success: true, leaderboard });
    } catch (err) {
      res.status(500).json({ error: 'Erro no servidor' });
    }
  });

  // Authoritative purchase endpoint: ignores client price & derives userId from verified session
  app.post('/api/user/purchase', economyLimiter, requireSession, (req, res) => {
    try {
      const authenticatedId = req.authUser.userId;
      const { deckId } = req.body || {};
      if (!deckId || typeof deckId !== 'string') {
        return res.status(400).json({ success: false, error: 'Baralho inválido.' });
      }
      const result = db.purchaseDeck(authenticatedId, deckId);
      if (!result.success) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: 'Erro ao processar compra' });
    }
  });

  app.post('/api/user/equip', economyLimiter, requireSession, (req, res) => {
    try {
      const authenticatedId = req.authUser.userId;
      const { deckId } = req.body || {};
      if (!deckId || typeof deckId !== 'string') {
        return res.status(400).json({ success: false, error: 'Baralho inválido.' });
      }
      const success = db.equipDeck(authenticatedId, deckId);
      if (!success) {
        return res.status(403).json({ success: false, error: 'Você não possui este baralho.' });
      }
      const user = db.getUser(authenticatedId);
      res.json({ success: true, equippedDeck: user?.equippedDeck || deckId, user });
    } catch (err) {
      res.status(500).json({ success: false, error: 'Erro ao equipar' });
    }
  });

  // Serve client dist files whenever dist exists (enables tunneling port 3001)
  const distPath = path.join(__dirname, '../../client/dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/matchmake')) {
        return next();
      }
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

export function createGameServer({ port = process.env.PORT || 3001, db = userDatabase } = {}) {
  const app = createApp({ db });
  const server = createServer(app);
  const gameServer = new Server({
    transport: new WebSocketTransport({ server }),
  });

  gameServer.define('uno_room', UnoRoom).filterBy(['instanceId']);

  return { app, server, gameServer, port };
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
  const { server, port } = createGameServer();
  server.listen(port, () => {
    console.log(`🎴 UNO Discord Activity server running on http://localhost:${port}`);
  });
}

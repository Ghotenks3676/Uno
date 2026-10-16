import express from 'express';
import colyseus from 'colyseus';
const { Server } = colyseus;
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { UnoRoom } from './rooms/UnoRoom.js';
import { userDatabase } from './database/UserDatabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure .env is loaded from project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Normalize Discord activity proxy URLs
app.use((req, res, next) => {
  if (req.url.startsWith('/.proxy')) {
    req.url = req.url.replace('/.proxy', '');
  }
  next();
});

const port = process.env.PORT || 3001;
const server = createServer(app);

const gameServer = new Server({
  transport: new WebSocketTransport({ server })
});

gameServer.define('uno_room', UnoRoom).filterBy(['instanceId']);

// Discord OAuth2 token exchange
app.post('/api/token', async (req, res) => {
  try {
    const { code } = req.body;
    if (!code) {
      console.warn('[Server] /api/token chamado sem authorization code');
      return res.status(400).json({ error: 'Código de autorização não fornecido' });
    }

    const clientId = process.env.VITE_DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;

    if (!clientSecret || !clientId || clientId === 'YOUR_CLIENT_ID_HERE') {
      console.warn('[Server] Discord credentials not configured in .env, returning mock token');
      return res.json({ access_token: 'mock_token' });
    }

    console.log(`[Server] Realizando troca de código OAuth2 com o Discord (Client ID: ${clientId})...`);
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
      console.warn('[Server] Tentando token exchange com redirect_uris fallback...', data);
      const fallbackUris = ['https://127.0.0.1', 'http://127.0.0.1/callback', 'https://1551606305960108082.discordsays.com'];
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
            console.log(`[Server] Token exchange bem-sucedido com redirect_uri: ${uri}`);
            break;
          }
        } catch (_) {}
      }
    }

    if (!response.ok) {
      console.error('[Server] Discord token exchange falhou:', data);
      return res.status(response.status).json(data);
    }

    console.log('[Server] Discord OAuth2 token obtido com sucesso!');
    res.json({ access_token: data.access_token });
  } catch (error) {
    console.error('[Server] Erro interno no token exchange:', error);
    res.status(500).json({ error: 'Falha na autenticação' });
  }
});

// Client diagnostic logger
const DEBUG_LOG_FILE = path.resolve(__dirname, '../data/client-debug.log');
app.post('/api/debug-log', (req, res) => {
  try {
    const dir = path.dirname(DEBUG_LOG_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const entry = `[${new Date().toISOString()}] ${JSON.stringify(req.body)}\n`;
    fs.appendFileSync(DEBUG_LOG_FILE, entry);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// User Profile & Coin Database Endpoints
app.post('/api/user/sync', (req, res) => {
  try {
    const { userId, name, avatar, discriminator } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId obrigatório' });
    const user = userDatabase.getOrCreateUser(userId, { name, avatar, discriminator });
    res.json({ success: true, user });
  } catch (err) {
    console.error('Erro no sync de usuário:', err);
    res.status(500).json({ error: 'Erro no servidor' });
  }
});

app.get('/api/user/:userId', (req, res) => {
  try {
    const user = userDatabase.getUser(req.params.userId);
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado' });
    res.json({ success: true, user });
  } catch (err) {
    res.status(500).json({ error: 'Erro no servidor' });
  }
});

app.get('/api/user/:userId/profile', (req, res) => {
  try {
    const profile = userDatabase.getUserProfile(req.params.userId);
    if (!profile) return res.status(404).json({ error: 'Usuário não encontrado' });
    res.json({ success: true, profile });
  } catch (err) {
    res.status(500).json({ error: 'Erro no servidor' });
  }
});

app.get('/api/leaderboard', (req, res) => {
  try {
    const allUsers = [];
    userDatabase.users.forEach((user, id) => {
      if (user.gamesPlayed > 0) {
        allUsers.push({
          id: user.id,
          name: user.name,
          avatar: user.avatar,
          gamesWon: user.gamesWon || 0,
          gamesPlayed: user.gamesPlayed || 0,
          coins: user.coins || 0,
          bestWinStreak: user.bestWinStreak || 0,
        });
      }
    });
    allUsers.sort((a, b) => b.gamesWon - a.gamesWon);
    res.json({ success: true, leaderboard: allUsers.slice(0, 20) });
  } catch (err) {
    res.status(500).json({ error: 'Erro no servidor' });
  }
});

app.post('/api/user/purchase', (req, res) => {
  try {
    const { userId, deckId, price } = req.body;
    const result = userDatabase.purchaseDeck(userId, deckId, price);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: 'Erro ao processar compra' });
  }
});

app.post('/api/user/equip', (req, res) => {
  try {
    const { userId, deckId } = req.body;
    const success = userDatabase.equipDeck(userId, deckId);
    res.json({ success });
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

server.listen(port, () => {
  console.log(`🎴 UNO Discord Activity server running on http://localhost:${port}`);
});

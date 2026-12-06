import { DiscordSDK } from '@discord/embedded-app-sdk';
import { createClient, joinRoom, reconnectRoom } from './network/NetworkManager.js';
import { MainMenu } from './ui/MainMenu.js';
import { Lobby } from './ui/Lobby.js';
import { GameManager } from './game/GameManager.js';
import { GameOverScreen } from './ui/GameOverScreen.js';
import CoinManager from './game/CoinManager.js';
import { SoundManager } from './audio/SoundManager.js';
import { CustomModal } from './ui/CustomModal.js';
import { t, applyAccessibilityClasses } from './i18n/translations.js';

let discordSdk = null;
let currentScreen = null;
let currentRoom = null;
let client = null;
let playerInfo = null;
let discordAuthError = null;
let lastGameRewards = null;
const debugLogs = [];

function sendDebugLog(step, data = {}) {
  const entry = { step, data, time: new Date().toISOString() };
  debugLogs.push(entry);
  window.__unoDebugLogs = debugLogs;
  console.log(`[UNO DEBUG] ${step}:`, data);
  try {
    const payload = JSON.stringify({
      step,
      data,
      url: window.location.href,
      inIframe: window.self !== window.top,
      time: new Date().toISOString(),
    });
    const endpoint =
      window.location.hostname.includes('discordsays.com') ||
      window.location.hostname.includes('discordsez.com')
        ? '/.proxy/api/debug-log'
        : '/api/debug-log';
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }).catch(() => {});
  } catch (_) {}
}

async function init() {
  applyAccessibilityClasses();
  const appContainer = document.getElementById('app');

  appContainer.innerHTML = `
    <div class="loading-screen">
      <div class="spinner"></div>
      <p>${t('loading')}</p>
    </div>
  `;

  try {
    const url = new URL(window.location.href);
    const isInsideIframe = window.self !== window.top;
    const isDiscordDomain =
      window.location.hostname.includes('discordsays.com') ||
      window.location.hostname.includes('discordsez.com');
    const hasDiscordParams = url.searchParams.has('frame_id') || url.searchParams.has('instance_id');
    const isInsideDiscord = isInsideIframe || isDiscordDomain || hasDiscordParams;
    const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID || '1551606305960108082';

    const coinManager = CoinManager.getInstance();

    // Discord Embedded App SDK initialization
    if (isInsideDiscord && clientId) {
      sendDebugLog('START_DISCORD_AUTH', {
        hostname: window.location.hostname,
        isInsideIframe,
        isDiscordDomain,
        hasDiscordParams,
      });

      try {
        let urlParamChanged = false;
        if (!url.searchParams.has('frame_id')) {
          url.searchParams.set('frame_id', 'discord_frame_' + Math.random().toString(36).substring(2, 9));
          urlParamChanged = true;
        }
        if (!url.searchParams.has('instance_id')) {
          url.searchParams.set('instance_id', 'uno_instance_' + Math.random().toString(36).substring(2, 9));
          urlParamChanged = true;
        }
        const platform = url.searchParams.get('platform');
        if (!platform || (platform !== 'desktop' && platform !== 'mobile')) {
          url.searchParams.set('platform', 'desktop');
          urlParamChanged = true;
        }
        if (urlParamChanged) {
          window.history.replaceState({}, '', url.toString());
        }

        try {
          let cleanOrigin = '*';
          if (document.referrer) {
            try {
              cleanOrigin = new URL(document.referrer).origin;
            } catch (_) {
              cleanOrigin = '*';
            }
          }
          if (cleanOrigin !== '*') {
            Object.defineProperty(Document.prototype, 'referrer', {
              get: () => cleanOrigin,
              configurable: true,
            });
          }
        } catch (_) {}

        discordSdk = new DiscordSDK(clientId, { disableConsoleLogOverride: true });

        await Promise.race([
          discordSdk.ready(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout Discord SDK READY (15s)')), 15000)),
        ]);

        const authRes = await discordSdk.commands.authorize({
          client_id: clientId,
          response_type: 'code',
          state: '',
          scope: ['identify'],
        });
        const code = authRes.code;
        if (!code) throw new Error('Nenhum código de autorização retornado pelo Discord.');

        let tokenResponse = null;
        const tokenPayload = JSON.stringify({ code });
        const isDiscordProxy =
          window.location.hostname.includes('discordsays.com') ||
          window.location.hostname.includes('discordsez.com');

        if (isDiscordProxy) {
          try {
            tokenResponse = await fetch('/.proxy/api/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: tokenPayload,
            });
          } catch (_) {}
        }

        if (!tokenResponse || !tokenResponse.ok) {
          tokenResponse = await fetch('/api/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: tokenPayload,
          });
        }

        if (!tokenResponse || !tokenResponse.ok) {
          const status = tokenResponse ? tokenResponse.status : 'SEM_RESPOSTA';
          const errText = tokenResponse ? await tokenResponse.text() : 'Sem corpo de resposta';
          throw new Error(`Falha no exchange de token HTTP ${status}: ${errText}`);
        }

        const { access_token, sessionToken } = await tokenResponse.json();
        if (sessionToken) {
          coinManager.setSessionToken(sessionToken);
        }

        const auth = await discordSdk.commands.authenticate({ access_token });
        const user = auth.user;

        let avatarUrl = null;
        if (user.avatar) {
          const isAnimated = typeof user.avatar === 'string' && user.avatar.startsWith('a_');
          const ext = isAnimated ? 'gif' : 'png';
          avatarUrl = `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
        } else {
          try {
            const defaultIndex = Number((BigInt(user.id) >> 22n) % 6n);
            avatarUrl = `https://cdn.discordapp.com/embed/avatars/${defaultIndex}.png`;
          } catch (_) {
            avatarUrl = 'https://cdn.discordapp.com/embed/avatars/0.png';
          }
        }

        playerInfo = {
          id: String(user.id),
          name: user.global_name || user.username || t('player_default'),
          avatar: avatarUrl,
        };
      } catch (err) {
        discordAuthError = err.message || String(err);
        sendDebugLog('DISCORD_FLOW_ERROR', { error: err.message });
      }
    }

    // Standalone / Fallback session via server-signed guest token
    if (!playerInfo) {
      let localName = sessionStorage.getItem('uno_user_name');
      if (!localName || localName.startsWith('Jogador_') || localName === 'Ghotenks3676') {
        localName = t('player_default');
        sessionStorage.setItem('uno_user_name', localName);
      }

      const guestUser = await coinManager.ensureGuestSession(localName);
      let localId = guestUser?.id || sessionStorage.getItem('uno_user_id');
      if (!localId) {
        localId = 'guest_' + Math.random().toString(36).substring(2, 9);
      }
      sessionStorage.setItem('uno_user_id', localId);

      playerInfo = {
        id: localId,
        name: guestUser?.name || localName,
        avatar: guestUser?.avatar || sessionStorage.getItem('uno_user_avatar') || null,
      };
    }

    coinManager.setUserId(playerInfo.id);

    Promise.race([
      coinManager.syncWithServer(playerInfo),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ])
      .catch(() => {})
      .finally(() => {
        if (currentScreen instanceof MainMenu) {
          currentScreen.render();
        }
      });

    client = createClient();

    const soundManager = SoundManager.getInstance();
    soundManager.setDeckTheme(coinManager.getEquippedDeck());

    function destroyCurrentScreen() {
      if (currentScreen && typeof currentScreen.destroy === 'function') {
        currentScreen.destroy();
      }
      currentScreen = null;
    }

    function showMainMenu() {
      if (currentRoom) {
        try {
          currentRoom.leave(true);
        } catch (_) {}
        currentRoom = null;
      }
      sessionStorage.removeItem('uno_reconnection_token');
      lastGameRewards = null;
      destroyCurrentScreen();
      appContainer.innerHTML = '';
      appContainer.className = '';
      currentScreen = new MainMenu(appContainer, playerInfo, handleJoinRoom);
    }

    function wireRoomEvents(room) {
      currentRoom = room;
      if (room.reconnectionToken) {
        sessionStorage.setItem('uno_reconnection_token', room.reconnectionToken);
      }

      room.onMessage('game_rewards', (rewards) => {
        lastGameRewards = rewards;
        coinManager.applyServerRewards(rewards.newBalance, rewards.totalCoins);
        if (currentScreen instanceof GameOverScreen) {
          currentScreen.updateRewards(rewards);
        }
      });

      room.onLeave(async (code) => {
        // Code 1000 or 4000+ consented/kick -> return to menu; unexpected drop -> try reconnect
        const savedToken = sessionStorage.getItem('uno_reconnection_token');
        if (code !== 1000 && code < 4000 && savedToken) {
          try {
            appContainer.innerHTML = `
              <div class="loading-screen">
                <div class="spinner"></div>
                <p>${t('reconnecting')}</p>
              </div>
            `;
            const reconnected = await reconnectRoom(client, savedToken);
            wireRoomEvents(reconnected);
            updateScreen(reconnected.state);
            return;
          } catch (_) {
            sessionStorage.removeItem('uno_reconnection_token');
          }
        }
        showMainMenu();
      });

      room.onError((code, message) => {
        console.error('Erro na sala:', code, message);
        CustomModal.alert({
          title: t('room_error_title'),
          message: t('room_error_msg', { msg: message || code }),
          type: 'error',
          confirmText: t('back_to_menu'),
          onConfirm: () => showMainMenu(),
        });
      });

      room.onStateChange((state) => {
        updateScreen(state);
      });

      updateScreen(room.state);
    }

    async function handleJoinRoom(roomCode, isCreate = false) {
      appContainer.innerHTML = `
        <div class="loading-screen">
          <div class="spinner"></div>
          <p>${isCreate ? t('creating_room') : t('joining_room', { code: roomCode })}</p>
        </div>
      `;

      try {
        const equippedDeck = coinManager.getEquippedDeck();
        const sessionToken = coinManager.getSessionToken();

        const room = await joinRoom(
          client,
          roomCode,
          {
            name: playerInfo.name,
            avatar: playerInfo.avatar,
            deckTheme: equippedDeck,
          },
          sessionToken
        );

        wireRoomEvents(room);
      } catch (err) {
        console.error('Falha ao conectar à sala:', err);
        CustomModal.alert({
          title: t('room_not_found_title'),
          message: t('room_not_found_msg', { code: roomCode }),
          type: 'error',
          confirmText: t('back_to_menu'),
          onConfirm: () => showMainMenu(),
        });
      }
    }

    function updateScreen(state) {
      if (!state || !currentRoom) return;
      const phase = state.phase || 'lobby';

      if (phase === 'lobby') {
        lastGameRewards = null;
        if (!(currentScreen instanceof Lobby)) {
          destroyCurrentScreen();
          appContainer.className = '';
          appContainer.innerHTML = '';
          currentScreen = new Lobby(appContainer, currentRoom, playerInfo, () => {
            sessionStorage.removeItem('uno_reconnection_token');
            currentRoom.leave(true);
            showMainMenu();
          });
        } else {
          currentScreen.render();
        }
      } else if (phase === 'playing') {
        lastGameRewards = null;
        if (!(currentScreen instanceof GameManager)) {
          destroyCurrentScreen();
          appContainer.className = '';
          appContainer.innerHTML = '';
          currentScreen = new GameManager(appContainer, currentRoom, playerInfo.id);
        } else if (typeof currentScreen.requestUpdateGameView === 'function') {
          currentScreen.requestUpdateGameView(state);
        } else {
          currentScreen.updateGameView(state);
        }
      } else if (phase === 'finished') {
        if (!(currentScreen instanceof GameOverScreen)) {
          destroyCurrentScreen();
          appContainer.className = '';
          appContainer.innerHTML = '';
          currentScreen = new GameOverScreen();
          currentScreen.show(appContainer, state, currentRoom, playerInfo.id, lastGameRewards);
        }
      }
    }

    // Attempt seamless reconnect if a recent session token exists
    const pendingReconnectToken = sessionStorage.getItem('uno_reconnection_token');
    const urlParams = new URLSearchParams(window.location.search);
    const urlRoom = urlParams.get('room');

    if (pendingReconnectToken && !urlRoom) {
      try {
        const reconnected = await reconnectRoom(client, pendingReconnectToken);
        wireRoomEvents(reconnected);
        return;
      } catch (_) {
        sessionStorage.removeItem('uno_reconnection_token');
      }
    }

    if (urlRoom && urlRoom.trim().length >= 3) {
      handleJoinRoom(urlRoom.trim().toUpperCase(), false);
    } else {
      showMainMenu();
    }
  } catch (error) {
    console.error('Erro na inicialização:', error);
    appContainer.innerHTML = `
      <div class="loading-screen">
        <h2 style="color: var(--uno-red); margin-bottom: 0.5rem;">${t('error_loading')}</h2>
        <p>${error.message}</p>
        <button onclick="location.reload()" class="btn-uno-blue" style="margin-top: 1rem;">${t('try_again')}</button>
      </div>
    `;
  }
}

init();

export { discordSdk };

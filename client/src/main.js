import { DiscordSDK } from '@discord/embedded-app-sdk';
import { createClient, joinRoom } from './network/NetworkManager.js';
import { MainMenu } from './ui/MainMenu.js';
import { Lobby } from './ui/Lobby.js';
import { GameManager } from './game/GameManager.js';
import { GameOverScreen } from './ui/GameOverScreen.js';
import CoinManager from './game/CoinManager.js';
import { SoundManager } from './audio/SoundManager.js';
import { CustomModal } from './ui/CustomModal.js';

let discordSdk = null;
let currentScreen = null;
let currentRoom = null;
let client = null;
let playerInfo = null;
let discordAuthError = null;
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
      referrer: document.referrer,
      inIframe: window.self !== window.top,
      time: new Date().toISOString()
    });
    const endpoint = (window.location.hostname.includes('discordsays.com') || window.location.hostname.includes('discordsez.com'))
      ? '/.proxy/api/debug-log'
      : '/api/debug-log';
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload
    }).catch(() => {});
  } catch (_) {}
}

async function init() {
  const appContainer = document.getElementById('app');

  // Initial loading indicator while resolving Discord auth
  appContainer.innerHTML = `
    <div class="loading-screen">
      <div class="spinner"></div>
      <p>Carregando UNO...</p>
    </div>
  `;

  try {
    const url = new URL(window.location.href);
    const isInsideIframe = window.self !== window.top;
    const isDiscordDomain = window.location.hostname.includes('discordsays.com') || window.location.hostname.includes('discordsez.com');
    const hasDiscordParams = url.searchParams.has('frame_id') || url.searchParams.has('instance_id');
    const isInsideDiscord = isInsideIframe || isDiscordDomain || hasDiscordParams;
    const clientId = import.meta.env.VITE_DISCORD_CLIENT_ID || '1551606305960108082';

    // Discord Embedded App SDK initialization
    if (isInsideDiscord && clientId) {
      sendDebugLog('START_DISCORD_AUTH', {
        href: window.location.href,
        hostname: window.location.hostname,
        search: window.location.search,
        referrer: document.referrer,
        isInsideIframe,
        isDiscordDomain,
        hasDiscordParams,
        clientId
      });

      try {
        // Ensure mandatory query parameters so DiscordSDK constructor never throws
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
          sendDebugLog('URL_PARAMS_PATCHED', { newSearch: url.search });
        }

        // Sanitize document.referrer so postMessage targetOrigin does not contain path or trailing slash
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
            sendDebugLog('REFERRER_SANITIZED', { cleanOrigin });
          }
        } catch (refErr) {
          sendDebugLog('REFERRER_SANITIZE_ERROR', { error: refErr.message });
        }

        sendDebugLog('INSTANTIATING_SDK', { clientId });
        // disableConsoleLogOverride prevents infinite postMessage loops sending CAPTURE_LOG
        discordSdk = new DiscordSDK(clientId, { disableConsoleLogOverride: true });

        sendDebugLog('WAITING_SDK_READY', {});
        await Promise.race([
          discordSdk.ready(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout aguardando Discord SDK READY (15s)')), 15000))
        ]);
        sendDebugLog('SDK_READY_RESOLVED', {});

        // Solicita autorização OAuth2 do usuário (apenas escopo identify)
        sendDebugLog('AUTHORIZING', {});
        const authRes = await discordSdk.commands.authorize({
          client_id: clientId,
          response_type: 'code',
          state: '',
          scope: ['identify'],
        });
        const code = authRes.code;
        sendDebugLog('AUTHORIZED_SUCCESS', { hasCode: !!code });

        if (!code) {
          throw new Error('Nenhum código de autorização retornado pelo Discord.');
        }

        // Exchange code for access_token with server
        let tokenResponse = null;
        const tokenPayload = JSON.stringify({ code });
        const isDiscordProxy = window.location.hostname.includes('discordsays.com') || window.location.hostname.includes('discordsez.com');

        if (isDiscordProxy) {
          try {
            tokenResponse = await fetch('/.proxy/api/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: tokenPayload,
            });
            sendDebugLog('TOKEN_PROXY_FETCH', { ok: tokenResponse.ok, status: tokenResponse.status });
          } catch (e) {
            sendDebugLog('TOKEN_PROXY_FETCH_ERROR', { error: e.message });
          }
        }

        if (!tokenResponse || !tokenResponse.ok) {
          tokenResponse = await fetch('/api/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: tokenPayload,
          });
          sendDebugLog('TOKEN_DIRECT_FETCH', { ok: tokenResponse ? tokenResponse.ok : false, status: tokenResponse ? tokenResponse.status : 0 });
        }

        if (!tokenResponse || !tokenResponse.ok) {
          const status = tokenResponse ? tokenResponse.status : 'SEM_RESPOSTA';
          const errText = tokenResponse ? await tokenResponse.text() : 'Sem corpo de resposta';
          throw new Error(`Falha no exchange de token HTTP ${status}: ${errText}`);
        }

        const { access_token } = await tokenResponse.json();
        sendDebugLog('TOKEN_EXCHANGED', { hasToken: !!access_token });

        const auth = await discordSdk.commands.authenticate({ access_token });
        const user = auth.user;
        sendDebugLog('AUTHENTICATED_USER', { id: user.id, username: user.username, global_name: user.global_name });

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
          name: user.global_name || user.username || 'Jogador',
          avatar: avatarUrl,
        };
        sendDebugLog('PLAYER_INFO_READY', playerInfo);
      } catch (err) {
        discordAuthError = err.message || String(err);
        sendDebugLog('DISCORD_FLOW_ERROR', { error: err.message, stack: err.stack });
      }
    }

    // Modo Standalone / Fallback isolado por sessão (quando fora do Discord ou se SDK falhar)
    if (!playerInfo) {
      sendDebugLog('FALLBACK_ACTIVATED', { discordAuthError, isInsideDiscord });
      let localId = sessionStorage.getItem('uno_user_id');
      if (!localId) {
        localId = 'user_' + Math.random().toString(36).substring(2, 7);
        sessionStorage.setItem('uno_user_id', localId);
      }

      let localName = sessionStorage.getItem('uno_user_name');
      if (!localName || localName.startsWith('Jogador_') || localName === 'Ghotenks3676') {
        localName = 'Jogador';
        sessionStorage.setItem('uno_user_name', localName);
      }

      let localAvatar = sessionStorage.getItem('uno_user_avatar') || null;

      playerInfo = {
        id: localId,
        name: localName,
        avatar: localAvatar,
      };
      sendDebugLog('LOCAL_PLAYER_INFO', playerInfo);

      // Se estivermos dentro do Discord e caiu em fallback, exibir aviso com botão de diagnóstico
      if (isInsideDiscord && discordAuthError) {
        const isRedirectErr = discordAuthError.includes('redirect_uri');
        const banner = document.createElement('div');
        banner.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#d32f2f;color:#fff;font-size:11px;padding:5px 12px;text-align:center;z-index:99999;font-family:sans-serif;box-shadow:0 2px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:6px;';
        
        const redirectUrlsText = 'http://127.0.0.1/callback\\nhttps://127.0.0.1\\nhttps://1551606305960108082.discordsays.com\\ndiscord-1551606305960108082://authorize/callback\\ndiscord-1551606305960108082:/authorize/callback';
        
        if (isRedirectErr) {
          banner.innerHTML = `<span>⚠️ <b>Discord OAuth:</b> Adicione as <b>Redirect URIs</b> no Discord Developer Portal (OAuth2 &gt; Redirects)!</span>
            <button style="padding:2px 8px;background:#fff;color:#d32f2f;border:none;border-radius:3px;font-size:10px;font-weight:bold;cursor:pointer;" onclick="navigator.clipboard.writeText('${redirectUrlsText}');alert('URLs copiadas para a área de transferência! Cole em Developer Portal &gt; OAuth2 &gt; Redirects e clique em Save Changes.');">Copiar URLs de Redirect</button>
            <button style="padding:2px 8px;background:rgba(255,255,255,0.2);color:#fff;border:1px solid #fff;border-radius:3px;font-size:10px;cursor:pointer;" onclick="navigator.clipboard.writeText(JSON.stringify(window.__unoDebugLogs||[]));alert('Diagnóstico copiado!');">Copiar Logs</button>
            <button style="background:none;border:none;color:#fff;font-weight:bold;font-size:13px;cursor:pointer;margin-left:4px;" onclick="this.parentElement.remove();">✕</button>`;
        } else {
          banner.innerHTML = `<span>⚠️ Discord SDK: ${discordAuthError} (Usando perfil local)</span>
            <button style="margin-left:8px;padding:2px 8px;background:#fff;color:#d32f2f;border:none;border-radius:3px;font-size:10px;font-weight:bold;cursor:pointer;" onclick="navigator.clipboard.writeText(JSON.stringify(window.__unoDebugLogs||[]));alert('Diagnóstico copiado!');">Copiar Logs</button>
            <button style="background:none;border:none;color:#fff;font-weight:bold;font-size:13px;cursor:pointer;margin-left:4px;" onclick="this.parentElement.remove();">✕</button>`;
        }
        document.body.appendChild(banner);
      }
    }

    // Initialize Colyseus client
    client = createClient();

    // Initialize user-specific CoinManager and sync with persistent server database
    const coinManager = CoinManager.getInstance(playerInfo.id);
    Promise.race([
      coinManager.syncWithServer(playerInfo),
      new Promise(resolve => setTimeout(resolve, 2000))
    ]).catch(() => {}).finally(() => {
      if (currentScreen instanceof MainMenu) {
        currentScreen.render();
      }
    });

    // Sound manager setup
    const soundManager = SoundManager.getInstance();
    soundManager.setDeckTheme(coinManager.getEquippedDeck());

    function showMainMenu() {
      if (currentRoom) {
        try {
          currentRoom.leave();
        } catch (_) {}
        currentRoom = null;
      }
      currentScreen = null;
      appContainer.innerHTML = '';
      appContainer.className = '';
      currentScreen = new MainMenu(appContainer, playerInfo, handleJoinRoom);
    }

    async function handleJoinRoom(roomCode, isCreate = false) {
      appContainer.innerHTML = `
        <div class="loading-screen">
          <div class="spinner"></div>
          <p>${isCreate ? 'Criando sala...' : 'Entrando na sala ' + roomCode + '...'}</p>
        </div>
      `;

      try {
        const equippedDeck = coinManager.getEquippedDeck();

        const room = await joinRoom(client, roomCode, {
          userId: playerInfo.id,
          name: playerInfo.name,
          avatar: playerInfo.avatar,
          deckTheme: equippedDeck,
        });

        currentRoom = room;

        room.onLeave(() => {
          showMainMenu();
        });

        room.onError((code, message) => {
          console.error('Erro na sala:', code, message);
          CustomModal.alert({
            title: 'Ops! Algo deu errado',
            message: `Erro na sala: ${message || code}`,
            type: 'error',
            confirmText: 'Voltar ao Menu',
            onConfirm: () => showMainMenu()
          });
        });

        room.onStateChange((state) => {
          updateScreen(state);
        });

        // Initial screen update once joined
        updateScreen(room.state);
      } catch (err) {
        console.error('Falha ao conectar à sala:', err);
        CustomModal.alert({
          title: 'Sala não encontrada',
          message: `Não foi possível conectar à sala "${roomCode}". Verifique o código e tente novamente.`,
          type: 'error',
          confirmText: 'Voltar ao Menu',
          onConfirm: () => showMainMenu()
        });
      }
    }

    function updateScreen(state) {
      if (!state || !currentRoom) return;
      const phase = state.phase || 'lobby';

      if (phase === 'lobby') {
        if (!(currentScreen instanceof Lobby)) {
          if (currentScreen && typeof currentScreen.destroy === 'function') {
            currentScreen.destroy();
          }
          appContainer.className = '';
          appContainer.innerHTML = '';
          currentScreen = new Lobby(appContainer, currentRoom, playerInfo, () => {
            currentRoom.leave();
            showMainMenu();
          });
        } else {
          currentScreen.render();
        }
      } else if (phase === 'playing') {
        if (!(currentScreen instanceof GameManager)) {
          if (currentScreen && typeof currentScreen.destroy === 'function') {
            currentScreen.destroy();
          }
          appContainer.className = '';
          appContainer.innerHTML = '';
          currentScreen = new GameManager(appContainer, currentRoom, playerInfo.id);
        } else {
          if (typeof currentScreen.requestUpdateGameView === 'function') {
            currentScreen.requestUpdateGameView(state);
          } else {
            currentScreen.updateGameView(state);
          }
        }
      } else if (phase === 'finished') {
        if (!(currentScreen instanceof GameOverScreen)) {
          if (currentScreen && typeof currentScreen.destroy === 'function') {
            currentScreen.destroy();
          }
          appContainer.className = '';
          appContainer.innerHTML = '';
          currentScreen = new GameOverScreen();
          currentScreen.show(appContainer, state, currentRoom, playerInfo.id);
        }
      }
    }

    // Auto-join if URL parameter "room" is present
    const urlParams = new URLSearchParams(window.location.search);
    const urlRoom = urlParams.get('room');
    if (urlRoom && urlRoom.trim().length >= 3) {
      handleJoinRoom(urlRoom.trim().toUpperCase(), false);
    } else {
      showMainMenu();
    }

  } catch (error) {
    console.error('Erro na inicialização:', error);
    appContainer.innerHTML = `
      <div class="loading-screen">
        <h2 style="color: var(--uno-red); margin-bottom: 0.5rem;">Erro ao carregar</h2>
        <p>${error.message}</p>
        <button onclick="location.reload()" style="margin-top: 1rem; padding: 0.6rem 1.5rem; background: var(--uno-blue); color: white; border: none; border-radius: 20px; font-weight: bold; cursor: pointer;">Tentar Novamente</button>
      </div>
    `;
  }
}

init();

export { discordSdk };

import { Client } from 'colyseus.js';

export function createClient() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;

  // When running locally under Vite dev server (port 5173), route WebSocket directly to backend port 3001
  let targetPort = window.location.port;
  if (targetPort === '5173') {
    targetPort = '3001';
  }

  const serverUrl = import.meta.env.VITE_SERVER_URL;
  if (serverUrl) {
    return new Client(serverUrl);
  }

  if (host.includes('discordsays.com') || host.includes('discordsez.com')) {
    return new Client(`${protocol}//${host}/.proxy`);
  }

  const endpoint = `${protocol}//${host}${targetPort ? ':' + targetPort : ''}`;
  return new Client(endpoint);
}

export async function joinRoom(client, instanceId, playerInfo, sessionToken) {
  try {
    return await client.joinOrCreate('uno_room', {
      instanceId,
      sessionToken,
      name: playerInfo?.name,
      avatar: playerInfo?.avatar,
      deckTheme: playerInfo?.deckTheme,
    });
  } catch (error) {
    console.error('Erro de conexão Colyseus:', error);
    throw new Error(error?.message || 'Falha ao conectar ao servidor de jogo.');
  }
}

export async function reconnectRoom(client, reconnectionToken) {
  return await client.reconnect(reconnectionToken);
}

import { Client } from 'colyseus.js';

export function createClient() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;

  // When running locally under Vite dev server (port 5173), route WebSocket directly to backend port 3001
  let targetPort = window.location.port;
  if (targetPort === '5173') {
    targetPort = '3001';
  }

  // Support explicit override via environment variable
  const serverUrl = import.meta.env.VITE_SERVER_URL;
  if (serverUrl) {
    return new Client(serverUrl);
  }

  // When inside Discord Activity iframe (*.discordsays.com), route through Discord's Activity proxy
  if (host.includes('discordsays.com')) {
    return new Client(`${protocol}//${host}/.proxy`);
  }

  const endpoint = `${protocol}//${host}${targetPort ? ':' + targetPort : ''}`;
  return new Client(endpoint);
}

export async function joinRoom(client, instanceId, playerInfo) {
  try {
    return await client.joinOrCreate('uno_room', {
      instanceId,
      userId: playerInfo?.id,
      id: playerInfo?.id,
      ...playerInfo
    });
  } catch (error) {
    console.error('Erro de conexão Colyseus:', error);
    throw new Error('Falha ao conectar ao servidor de jogo.');
  }
}

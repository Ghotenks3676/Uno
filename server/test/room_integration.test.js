import test from 'node:test';
import assert from 'node:assert/strict';
import { Client as ColyseusClient } from 'colyseus.js';
import { createGameServer } from '../src/index.js';
import { UserDatabase } from '../src/database/UserDatabase.js';
import { createSessionToken } from '../src/auth/SessionAuth.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await wait(25);
  }
  return false;
}

test('UnoRoom enforces auth, private card filtering, host permissions, and reconnection', async () => {
  const db = new UserDatabase({ dbPath: ':memory:', legacyJsonPath: null });
  const { server, gameServer } = createGameServer({ port: 0, db });

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}`;

  const c1 = new ColyseusClient(wsUrl);
  const c2 = new ColyseusClient(wsUrl);
  const token1 = createSessionToken('player_1');
  const token2 = createSessionToken('player_2');

  let room1 = null;
  let room2 = null;

  try {
    // 1. Unauthenticated join rejected
    await assert.rejects(
      () => c1.joinOrCreate('uno_room', { instanceId: 'TEST1', name: 'Hacker' }),
      /Sessão inválida/
    );

    // 2. Host joins & Guest joins
    room1 = await c1.joinOrCreate('uno_room', {
      instanceId: 'TEST1',
      sessionToken: token1,
      name: 'Alice',
    });
    room2 = await c2.joinOrCreate('uno_room', {
      instanceId: 'TEST1',
      sessionToken: token2,
      name: 'Bob',
    });

    await waitFor(() => room1.state.players.size === 2 && room2.state.players.size === 2);
    assert.equal(room1.state.hostId, 'player_1');

    // 3. Non-host cannot update rules, add bots, or start game
    room2.send('update_house_rules', { rules: { sevenZero: true } });
    room2.send('add_bot', { difficulty: 'hard' });
    await wait(100);
    assert.equal(room1.state.houseRules.sevenZero, false);
    assert.equal(room1.state.players.size, 2);

    // 4. Ready up & Host starts game
    room1.send('toggle_ready');
    room2.send('toggle_ready');
    await waitFor(() => room1.state.players.get('player_1').isReady && room1.state.players.get('player_2').isReady);

    room2.send('start_game'); // non-host attempt
    await wait(80);
    assert.equal(room1.state.phase, 'lobby');

    room1.send('start_game'); // host starts
    await waitFor(() => room1.state.phase === 'playing' && room2.state.phase === 'playing');

    // 5. Private card filtering: Alice sees ONLY Alice's 7 cards, Bob sees ONLY Bob's 7 cards!
    await waitFor(() => room1.state.players.get('player_1').cards?.length === 7);
    assert.equal(room1.state.players.get('player_1').cards.length, 7);
    assert.equal(room1.state.players.get('player_2').cards?.length || 0, 0, 'Alice must NOT receive Bob cards');
    assert.equal(room1.state.players.get('player_2').cardCount, 7);

    assert.equal(room2.state.players.get('player_2').cards.length, 7);
    assert.equal(room2.state.players.get('player_1').cards?.length || 0, 0, 'Bob must NOT receive Alice cards');
    assert.equal(room2.state.players.get('player_1').cardCount, 7);

    // 6. Unauthorized swap_hand_seven & restart_game mid-match are ignored
    room2.send('swap_hand_seven', { targetId: 'player_1' });
    room2.send('restart_game');
    await wait(100);
    assert.equal(room1.state.phase, 'playing');

    // 7. Reconnection test: Bob drops connection unconsented, then reconnects with reconnectionToken
    const reconnectToken = room2.reconnectionToken;
    assert.ok(reconnectToken);
    room2.connection.close();
    await waitFor(() => room1.state.players.get('player_2').isConnected === false);

    room2 = await c2.reconnect(reconnectToken);
    await waitFor(() => room1.state.players.get('player_2').isConnected === true);
    await waitFor(() => room2.state.players.get('player_2').cards?.length === 7);
    assert.equal(room2.state.players.get('player_2').cards.length, 7);
    assert.equal(room2.state.players.get('player_1').cards?.length || 0, 0);
  } finally {
    try {
      await room1?.leave(true);
    } catch (_) {}
    try {
      await room2?.leave(true);
    } catch (_) {}
    await gameServer.gracefullyShutdown(false);
    db.close();
  }
});

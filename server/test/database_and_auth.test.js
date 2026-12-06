import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UserDatabase } from '../src/database/UserDatabase.js';
import { createSessionToken, verifySessionToken } from '../src/auth/SessionAuth.js';
import { createApp } from '../src/index.js';

function createTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'uno-test-'));
}

test('SQLite UserDatabase migrates legacy users.json non-destructively', () => {
  const tmp = createTempDir();
  const legacyPath = path.join(tmp, 'users.json');
  const dbPath = path.join(tmp, 'uno.db');

  fs.writeFileSync(
    legacyPath,
    JSON.stringify({
      legacy_1: {
        id: 'legacy_1',
        name: 'Carlos',
        coins: 950,
        decksOwned: ['default', 'onepiece'],
        equippedDeck: 'onepiece',
        gamesPlayed: 5,
        gamesWon: 3,
      },
    })
  );

  const db = new UserDatabase({ dbPath, legacyJsonPath: legacyPath });
  const user = db.getUser('legacy_1');
  assert.ok(user);
  assert.equal(user.name, 'Carlos');
  assert.equal(user.coins, 950);
  assert.deepEqual(user.decksOwned, ['default', 'onepiece']);
  assert.equal(user.equippedDeck, 'onepiece');
  assert.equal(user.gamesWon, 3);
  assert.ok(fs.existsSync(legacyPath), 'legacy users.json must remain intact');

  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('UserDatabase enforces authoritative catalog prices and atomic transactions', () => {
  const db = new UserDatabase({ dbPath: ':memory:', legacyJsonPath: null });
  db.getOrCreateUser('u1', { name: 'Ana' });
  db.addCoins('u1', 900);

  // Insufficient for naruto (1000)
  const failNaruto = db.purchaseDeck('u1', 'naruto');
  assert.equal(failNaruto.success, false);
  assert.equal(db.getUser('u1').coins, 900);

  // Cannot equip unowned deck
  assert.equal(db.equipDeck('u1', 'naruto'), false);

  // Purchase onepiece (800) succeeds and leaves 100 coins
  const okOp = db.purchaseDeck('u1', 'onepiece');
  assert.equal(okOp.success, true);
  assert.equal(okOp.balance, 100);
  assert.equal(db.ownsDeck('u1', 'onepiece'), true);
  assert.equal(db.getUser('u1').equippedDeck, 'onepiece');

  // Re-purchasing owned deck does not double charge
  const idempotent = db.purchaseDeck('u1', 'onepiece');
  assert.equal(idempotent.success, true);
  assert.equal(idempotent.alreadyOwned, true);
  assert.equal(db.getUser('u1').coins, 100);

  // Invalid deck rejected
  assert.equal(db.purchaseDeck('u1', 'hacked_deck').success, false);

  db.close();
});

test('SessionAuth tokens verify validly and reject tampering', () => {
  const token = createSessionToken('discord_123', { isDiscord: true });
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.userId, 'discord_123');
  assert.equal(verified.isDiscord, true);

  // Tamper payload
  const [payload, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'admin', exp: Date.now() + 99999 })).toString('base64url');
  assert.equal(verifySessionToken(`${forged}.${sig}`), null);
  assert.equal(verifySessionToken('invalid.token'), null);
});

test('HTTP API enforces authentication and ignores forged client prices', async () => {
  const db = new UserDatabase({ dbPath: ':memory:', legacyJsonPath: null });
  const app = createApp({ db });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    // Unauthenticated purchase rejected
    const unauth = await fetch(`${base}/api/user/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'victim', deckId: 'onepiece', price: 0 }),
    });
    assert.equal(unauth.status, 401);

    // Obtain guest session
    const guestRes = await fetch(`${base}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Tester' }),
    });
    assert.equal(guestRes.status, 200);
    const guestData = await guestRes.json();
    assert.ok(guestData.sessionToken);
    const userId = guestData.user.id;

    // Attempt to buy onepiece with forged price: 0 or -9999 -> server still rejects because balance is 0!
    const forgedPurchase = await fetch(`${base}/api/user/purchase`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestData.sessionToken}`,
      },
      body: JSON.stringify({ deckId: 'onepiece', price: -9999 }),
    });
    assert.equal(forgedPurchase.status, 400);
    assert.equal(db.getUser(userId).coins, 0);

    // Grant 1000 coins on server and buy onepiece (800)
    db.addCoins(userId, 1000);
    const validPurchase = await fetch(`${base}/api/user/purchase`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestData.sessionToken}`,
      },
      body: JSON.stringify({ deckId: 'onepiece', price: 1 }),
    });
    assert.equal(validPurchase.status, 200);
    const purchaseBody = await validPurchase.json();
    assert.equal(purchaseBody.balance, 200, 'Server must deduct 800, not client price 1');

    // Attempt to equip unowned naruto -> 403
    const equipUnowned = await fetch(`${base}/api/user/equip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${guestData.sessionToken}`,
      },
      body: JSON.stringify({ deckId: 'naruto' }),
    });
    assert.equal(equipUnowned.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { GameStateSchema, PlayerSchema, CardSchema } from '../src/schema/GameState.js';
import { UnoGame } from '../src/game/UnoGame.js';
import { BotAI } from '../src/game/BotAI.js';
import { Card } from '../src/game/Card.js';

function createTestState(playerIds = ['p1', 'p2', 'p3'], rules = {}) {
  const state = new GameStateSchema();
  Object.assign(state.houseRules, rules);
  for (const id of playerIds) {
    const p = new PlayerSchema();
    p.id = id;
    p.sessionId = `sess_${id}`;
    p.name = `Player ${id}`;
    p.isReady = true;
    p.isConnected = true;
    state.players.set(id, p);
    state.playerOrder.push(id);
  }
  return state;
}

function setHand(state, playerId, cards) {
  const p = state.players.get(playerId);
  p.cards.clear();
  for (const [id, color, value] of cards) {
    p.cards.push(new CardSchema(id, color, value, 'default'));
  }
  p.cardCount = p.cards.length;
}

test('startGame deals 7 cards to each player and flips a number start card', () => {
  const state = createTestState(['p1', 'p2', 'p3', 'p4']);
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  assert.equal(state.phase, 'playing');
  assert.equal(state.discardPile.length, 1);
  const top = game.getTopCard();
  assert.ok(['red', 'blue', 'green', 'yellow'].includes(top.color));
  assert.ok(/^[0-9]$/.test(top.value));

  for (const id of ['p1', 'p2', 'p3', 'p4']) {
    const p = state.players.get(id);
    assert.equal(p.cards.length, 7);
    assert.equal(p.cardCount, 7);
  }
  assert.equal(state.drawPileCount, 108 - 28 - 1);
});

test('playCards rejects cards not in hand, duplicate IDs, and invalid colors', () => {
  const state = createTestState(['p1', 'p2']);
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'red', '5'));
  state.currentColor = 'red';
  setHand(state, 'p1', [
    ['c1', 'red', '7'],
    ['c2', 'blue', '3'],
    ['w1', 'wild', 'wild'],
  ]);

  // Not in hand
  assert.equal(game.playCards('p1', ['nonexistent']).success, false);
  // Mismatched color & value
  assert.equal(game.playCards('p1', ['c2']).success, false);
  // Duplicate card IDs in stack
  assert.equal(game.playCards('p1', ['c1', 'c1']).success, false);
  // Invalid wild color
  assert.equal(game.playCards('p1', ['w1'], 'purple').success, false);
  // Valid wild color
  const ok = game.playCards('p1', ['w1'], 'green');
  assert.equal(ok.success, true);
  assert.equal(state.currentColor, 'green');
});

test('2-player reverse acts as skip, and skip skips next player', () => {
  const state = createTestState(['p1', 'p2']);
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'blue', '4'));
  state.currentColor = 'blue';
  state.currentPlayerIndex = 0;

  setHand(state, 'p1', [
    ['r1', 'blue', 'reverse'],
    ['s1', 'blue', 'skip'],
    ['n1', 'blue', '1'],
  ]);

  game.playCard('p1', 'r1');
  assert.equal(state.currentPlayerIndex, 0, '2p reverse should keep turn on p1');

  game.playCard('p1', 's1');
  assert.equal(state.currentPlayerIndex, 0, '2p skip should keep turn on p1');
});

test('draw2 and wild_draw4 stacking + bluff detection', () => {
  const state = createTestState(['p1', 'p2', 'p3']);
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'red', '2'));
  state.currentColor = 'red';
  state.currentPlayerIndex = 0;

  setHand(state, 'p1', [
    ['d2_1', 'red', 'draw2'],
    ['n1', 'green', '9'],
  ]);
  setHand(state, 'p2', [
    ['d2_2', 'blue', 'draw2'],
    ['n2', 'blue', '5'],
  ]);
  setHand(state, 'p3', [
    ['w4_1', 'wild', 'wild_draw4'],
    ['r_extra', 'red', '8'],
  ]);

  assert.equal(game.playCard('p1', 'd2_1').success, true);
  assert.equal(state.stackActive, true);
  assert.equal(state.stackCount, 2);
  assert.equal(state.currentPlayerIndex, 1);

  // p2 cannot play regular blue 5 while stack is active
  assert.equal(game.playCard('p2', 'n2').success, false);
  // p2 stacks draw2
  assert.equal(game.playCard('p2', 'd2_2').success, true);
  assert.equal(state.stackCount, 4);
  assert.equal(state.currentColor, 'blue');
  assert.equal(state.currentPlayerIndex, 2);

  // p3 stacks wild_draw4; p3 has no blue card -> NOT a bluff
  assert.equal(game.playCard('p3', 'w4_1', 'yellow').success, true);
  assert.equal(state.stackCount, 8);
  assert.equal(game.checkDraw4Bluff('p3'), false);

  // If p1 draws accumulated stack, receives 8 cards
  const before = state.players.get('p1').cards.length;
  const drawRes = game.drawCards('p1');
  assert.equal(drawRes.wasPenalty, true);
  assert.equal(drawRes.count, 8);
  assert.equal(state.players.get('p1').cards.length, before + 8);
  assert.equal(state.stackActive, false);
  assert.equal(state.stackCount, 0);
});

test('deck recycles discard pile automatically when draw pile empties', () => {
  const state = createTestState(['p1', 'p2']);
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  // Empty the draw pile manually and populate discard pile with 10 cards
  game.deck.cards = [];
  state.discardPile.clear();
  for (let i = 0; i < 10; i++) {
    state.discardPile.push(new CardSchema(`disc_${i}`, 'red', String(i)));
  }
  state.drawPileCount = 0;

  const res = game.drawCards('p1', true);
  assert.equal(res.count, 1);
  assert.equal(state.discardPile.length, 1, 'discard pile keeps only top card after recycle');
  assert.equal(state.discardPile[0].id, 'disc_9');
  assert.equal(state.drawPileCount, 8, '9 recycled minus 1 drawn');
});

test('jumpIn works out of turn for exact colored match and rejects wilds', () => {
  const state = createTestState(['p1', 'p2', 'p3'], { jumpIn: true });
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'green', '6'));
  state.currentColor = 'green';
  state.currentPlayerIndex = 0; // p1's turn

  setHand(state, 'p3', [
    ['j1', 'green', '6'],
    ['j2', 'blue', '6'],
    ['w1', 'wild', 'wild'],
  ]);

  // Wrong color
  assert.equal(game.jumpIn('p3', 'j2').success, false);
  // Wild cannot jump in
  assert.equal(game.jumpIn('p3', 'w1').success, false);
  // Exact match succeeds and turn advances after p3 (index 2 -> index 0)
  const ok = game.jumpIn('p3', 'j1');
  assert.equal(ok.success, true);
  assert.equal(state.currentPlayerIndex, 0);
});

test('Rule 7-0 swaps hands (pausing turn until completed) and rotates hands on 0', () => {
  const state = createTestState(['p1', 'p2', 'p3'], { sevenZero: true });
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'yellow', '3'));
  state.currentColor = 'yellow';
  state.currentPlayerIndex = 0;

  setHand(state, 'p1', [
    ['c7', 'yellow', '7'],
    ['c0', 'yellow', '0'],
  ]);
  setHand(state, 'p2', [['b1', 'blue', '1']]);
  setHand(state, 'p3', [
    ['g1', 'green', '1'],
    ['g2', 'green', '2'],
  ]);

  const res7 = game.playCard('p1', 'c7');
  assert.equal(res7.success, true);
  assert.equal(res7.requiresSevenSwap, true);
  assert.equal(state.pendingActionType, 'seven_swap');
  assert.equal(state.currentPlayerIndex, 0, 'turn must wait until swap target chosen');

  const swapRes = game.completeSevenSwap('p1', 'p3');
  assert.equal(swapRes.success, true);
  assert.equal(state.pendingActionType, '');
  assert.equal(state.currentPlayerIndex, 1);
  assert.equal(state.players.get('p1').cardCount, 2);
  assert.equal(state.players.get('p3').cardCount, 1);

  // Rotate on 0 (direction = 1: p1 -> p2 -> p3 -> p1)
  state.players.get('p2').cards[0].color = 'yellow';
  state.currentPlayerIndex = 0;
  setHand(state, 'p1', [['p1a', 'yellow', '0'], ['p1b', 'red', '9']]);
  setHand(state, 'p2', [['p2a', 'blue', '4']]);
  setHand(state, 'p3', [['p3a', 'green', '8'], ['p3b', 'green', '5'], ['p3c', 'green', '2']]);

  const res0 = game.playCard('p1', 'p1a');
  assert.equal(res0.didRotateZero, true);
  assert.equal(state.players.get('p2').cardCount, 1); // p1's remaining 1 card
  assert.equal(state.players.get('p3').cardCount, 1); // p2's 1 card
  assert.equal(state.players.get('p1').cardCount, 3); // p3's 3 cards
});

test('Team Mode 2v2 assigns alternating teams and awards team win & score', () => {
  const state = createTestState(['p1', 'p2', 'p3', 'p4'], { teamMode: true });
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  assert.equal(state.players.get('p1').teamId, 'A');
  assert.equal(state.players.get('p2').teamId, 'B');
  assert.equal(state.players.get('p3').teamId, 'A');
  assert.equal(state.players.get('p4').teamId, 'B');

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'red', '1'));
  state.currentColor = 'red';
  state.currentPlayerIndex = 0;

  setHand(state, 'p1', [['win', 'red', '9']]);
  setHand(state, 'p2', [['opp1', 'red', 'skip']]); // 20 pts
  setHand(state, 'p3', [['mate', 'blue', '5']]); // teammate, excluded from score
  setHand(state, 'p4', [['opp2', 'wild', 'wild_draw4']]); // 50 pts

  const res = game.playCard('p1', 'win');
  assert.equal(res.success, true);
  assert.equal(state.phase, 'finished');
  assert.equal(state.winningTeam, 'A');
  assert.equal(state.players.get('p1').score, 70);
  assert.equal(state.players.get('p3').score, 70);
  assert.equal(state.players.get('p2').score, 0);
});

test('BotAI respects rules and team synergy without peeking private cards', () => {
  const state = createTestState(['b1', 'p2', 'b2', 'p4'], { teamMode: true });
  const game = new UnoGame(state, CardSchema);
  game.startGame();

  state.discardPile.clear();
  state.discardPile.push(new CardSchema('top', 'red', '5'));
  state.currentColor = 'red';
  state.currentPlayerIndex = 0;

  // b1 (Team A) has next player p2 (Team B) with 1 card -> Hard bot should prioritize attack (+2/skip)
  setHand(state, 'p2', [['x1', 'blue', '1']]);
  setHand(state, 'b1', [
    ['c_num', 'red', '2'],
    ['c_draw2', 'red', 'draw2'],
  ]);

  const picked = BotAI.pickHard(game.getValidCards('b1'), state, 'b1');
  assert.equal(picked.id, 'c_draw2');

  // Rule 7 target selection in team mode avoids teammate b2
  setHand(state, 'b2', [['t1', 'green', '1']]); // teammate has 1 card
  setHand(state, 'p4', [['e1', 'green', '2'], ['e2', 'green', '3']]); // opponent has 2 cards
  const target = BotAI.chooseSevenTarget(state, 'b1', 'hard');
  assert.notEqual(target.id, 'b2', 'Hard bot should not steal from teammate');
});

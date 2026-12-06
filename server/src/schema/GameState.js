import { Schema, MapSchema, ArraySchema, type, filter } from '@colyseus/schema';

export class CardSchema extends Schema {
  constructor(id = '', color = '', value = '', deckTheme = 'default') {
    super();
    this.id = id;
    this.color = color;
    this.value = value;
    this.deckTheme = deckTheme;
  }
}
type('string')(CardSchema.prototype, 'id');
type('string')(CardSchema.prototype, 'color');
type('string')(CardSchema.prototype, 'value');
type('string')(CardSchema.prototype, 'deckTheme');

export class PlayerSchema extends Schema {
  constructor() {
    super();
    this.id = '';
    this.sessionId = '';
    this.name = 'Jogador';
    this.avatar = '';
    this.cards = new ArraySchema();
    this.cardCount = 0;
    this.isBot = false;
    this.hasCalledUno = false;
    this.isReady = false;
    this.isConnected = true;
    this.score = 0;
    this.botDifficulty = 'medium';
    this.deckTheme = 'default';
    this.teamId = '';
    this.isAfk = false;
    this.cardsPlayed = 0;
    this.unoCalls = 0;
    this.biggestStack = 0;
  }
}
type('string')(PlayerSchema.prototype, 'id');
type('string')(PlayerSchema.prototype, 'sessionId');
type('string')(PlayerSchema.prototype, 'name');
type('string')(PlayerSchema.prototype, 'avatar');
type([CardSchema])(PlayerSchema.prototype, 'cards');
// Filter private cards: only the owning client (or their 2v2 teammate) receives card objects over the network.
filter(function (client, value, root) {
  if (!client || !client.sessionId) return false;
  if (client.sessionId === this.sessionId) return true;

  if (root?.houseRules?.teamMode && this.teamId) {
    let viewerTeamId = '';
    root.players.forEach((p) => {
      if (p.sessionId === client.sessionId) {
        viewerTeamId = p.teamId;
      }
    });
    return Boolean(viewerTeamId && viewerTeamId === this.teamId);
  }
  return false;
})(PlayerSchema.prototype, 'cards');

type('number')(PlayerSchema.prototype, 'cardCount');
type('boolean')(PlayerSchema.prototype, 'isBot');
type('boolean')(PlayerSchema.prototype, 'hasCalledUno');
type('boolean')(PlayerSchema.prototype, 'isReady');
type('boolean')(PlayerSchema.prototype, 'isConnected');
type('number')(PlayerSchema.prototype, 'score');
type('string')(PlayerSchema.prototype, 'botDifficulty');
type('string')(PlayerSchema.prototype, 'deckTheme');
type('string')(PlayerSchema.prototype, 'teamId');
type('boolean')(PlayerSchema.prototype, 'isAfk');
type('number')(PlayerSchema.prototype, 'cardsPlayed');
type('number')(PlayerSchema.prototype, 'unoCalls');
type('number')(PlayerSchema.prototype, 'biggestStack');

export class HouseRulesSchema extends Schema {
  constructor() {
    super();
    this.jumpIn = true;
    this.sevenZero = false;
    this.draw4Challenge = true;
    this.blitzTimer = false;
    this.teamMode = false;
  }
}
type('boolean')(HouseRulesSchema.prototype, 'jumpIn');
type('boolean')(HouseRulesSchema.prototype, 'sevenZero');
type('boolean')(HouseRulesSchema.prototype, 'draw4Challenge');
type('boolean')(HouseRulesSchema.prototype, 'blitzTimer');
type('boolean')(HouseRulesSchema.prototype, 'teamMode');

export class GameStateSchema extends Schema {
  constructor() {
    super();
    this.phase = 'lobby';
    this.players = new MapSchema();
    this.playerOrder = new ArraySchema();
    this.currentPlayerIndex = 0;
    this.direction = 1;
    this.discardPile = new ArraySchema();
    this.drawPileCount = 0;
    this.currentColor = '';
    this.turnTimer = 30;
    this.winnerId = '';
    this.winningTeam = '';
    this.stackCount = 0;
    this.stackActive = false;
    this.hostId = '';
    this.roomCode = '';
    this.maxPlayers = 8;
    this.message = '';
    this.messageType = 'info';
    this.pendingActionType = '';
    this.pendingActionPlayerId = '';
    this.houseRules = new HouseRulesSchema();
  }
}
type('string')(GameStateSchema.prototype, 'phase');
type({ map: PlayerSchema })(GameStateSchema.prototype, 'players');
type(['string'])(GameStateSchema.prototype, 'playerOrder');
type('number')(GameStateSchema.prototype, 'currentPlayerIndex');
type('number')(GameStateSchema.prototype, 'direction');
type([CardSchema])(GameStateSchema.prototype, 'discardPile');
type('number')(GameStateSchema.prototype, 'drawPileCount');
type('string')(GameStateSchema.prototype, 'currentColor');
type('number')(GameStateSchema.prototype, 'turnTimer');
type('string')(GameStateSchema.prototype, 'winnerId');
type('string')(GameStateSchema.prototype, 'winningTeam');
type('number')(GameStateSchema.prototype, 'stackCount');
type('boolean')(GameStateSchema.prototype, 'stackActive');
type('string')(GameStateSchema.prototype, 'hostId');
type('string')(GameStateSchema.prototype, 'roomCode');
type('number')(GameStateSchema.prototype, 'maxPlayers');
type('string')(GameStateSchema.prototype, 'message');
type('string')(GameStateSchema.prototype, 'messageType');
type('string')(GameStateSchema.prototype, 'pendingActionType');
type('string')(GameStateSchema.prototype, 'pendingActionPlayerId');
type(HouseRulesSchema)(GameStateSchema.prototype, 'houseRules');

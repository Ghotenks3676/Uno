class PlayerRenderer {
  constructor(parent, localPlayerId) {
    this.parent = parent;
    this.localPlayerId = localPlayerId;
    this.playersContainer = null;
    this.playerElements = new Map();
  }

  setupContainer() {
    this.playersContainer = document.createElement('div');
    this.playersContainer.id = 'players-container';
    this.parent.appendChild(this.playersContainer);
  }

  updatePlayers(playersMap, currentPlayerIndex, direction) {
    this.playersContainer.innerHTML = '';
    this.playerElements.clear();

    const players = Array.from(playersMap.values());
    // Sort players so that the local player is at index 0
    let localIndex = players.findIndex(p => p.id === this.localPlayerId);
    if (localIndex === -1) localIndex = 0; // fallback

    const orderedPlayers = [
      ...players.slice(localIndex),
      ...players.slice(0, localIndex)
    ];

    const positions = this.getPlayerPositions(orderedPlayers.length);

    orderedPlayers.forEach((player, i) => {
      const posClass = positions[i];
      const el = document.createElement('div');
      el.className = `player-info ${posClass}`;
      el.dataset.id = player.id;
      
      if (player.index === currentPlayerIndex) {
        el.classList.add('active');
      }

      const avatarUrl = player.avatar || 'https://cdn.discordapp.com/embed/avatars/0.png';
      
      el.innerHTML = `
        <div class="player-avatar">
          <img src="${avatarUrl}" alt="${player.name}">
        </div>
        <div class="player-details">
          <div class="player-name">${player.name}</div>
          <div class="player-card-count">Cartas: ${player.hand.length}</div>
        </div>
      `;
      
      this.playersContainer.appendChild(el);
      this.playerElements.set(player.id, el);
    });
  }

  getPlayerPositions(count) {
    switch (count) {
      case 2: return ['bottom', 'top'];
      case 3: return ['bottom', 'top-left', 'top-right'];
      case 4: return ['bottom', 'left', 'top', 'right'];
      case 5: return ['bottom', 'left', 'top-left', 'top-right', 'right'];
      case 6: return ['bottom', 'bottom-left', 'top-left', 'top', 'top-right', 'bottom-right'];
      case 7: return ['bottom', 'bottom-left', 'left', 'top-left', 'top-right', 'right', 'bottom-right'];
      case 8: return ['bottom', 'bottom-left', 'left', 'top-left', 'top', 'top-right', 'right', 'bottom-right'];
      default: return Array(count).fill('top');
    }
  }

  getPlayerElement(playerId) {
    return this.playerElements.get(playerId);
  }
}

export default PlayerRenderer;

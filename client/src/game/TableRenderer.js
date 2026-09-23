class TableRenderer {
  constructor(parent) {
    this.parent = parent;
    this.tableEl = null;
    this.discardPileEl = null;
    this.drawPileEl = null;
    this.directionIndicator = null;
    this.stackCountEl = null;
    this.currentColorEl = null;
  }

  renderTable() {
    this.tableEl = document.createElement('div');
    this.tableEl.id = 'game-table';
    
    const centerArea = document.createElement('div');
    centerArea.className = 'center-area';

    this.discardPileEl = document.createElement('div');
    this.discardPileEl.id = 'discard-pile';
    
    this.drawPileEl = document.createElement('div');
    this.drawPileEl.id = 'draw-pile';
    this.drawPileEl.className = 'card card-back';
    this.drawPileEl.innerHTML = '<div class="uno-logo-back">UNO</div>';
    
    this.directionIndicator = document.createElement('div');
    this.directionIndicator.id = 'direction-indicator';
    
    this.stackCountEl = document.createElement('div');
    this.stackCountEl.id = 'stack-count';
    this.stackCountEl.style.display = 'none';
    
    this.currentColorEl = document.createElement('div');
    this.currentColorEl.id = 'current-color-ring';
    
    centerArea.appendChild(this.currentColorEl);
    centerArea.appendChild(this.directionIndicator);
    centerArea.appendChild(this.discardPileEl);
    centerArea.appendChild(this.drawPileEl);
    centerArea.appendChild(this.stackCountEl);
    
    this.tableEl.appendChild(centerArea);
    this.parent.appendChild(this.tableEl);
    
    // The GameManager listens to draw events via a handler it adds to this element or via its own flow.
    // We can dispatch a custom event or let GameManager handle it.
    this.drawPileEl.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('request_draw_card'));
    });
  }

  updateDiscardPile(topCard) {
    if (!topCard) return;
    
    this.discardPileEl.innerHTML = '';
    
    // We will use the CardRenderer logic basically, or construct a simple DOM.
    // For simplicity, we construct it here or assume a global helper.
    const el = document.createElement('div');
    el.className = `card ${topCard.color || 'black'}`;
    if (topCard.type === 'wild' || topCard.type === 'wild_draw4') el.classList.add('wild-card');
    
    let symbol = topCard.value;
    if (topCard.type === 'skip') symbol = '⊘';
    if (topCard.type === 'reverse') symbol = '⟲';
    if (topCard.type === 'draw2') symbol = '+2';
    if (topCard.type === 'wild') symbol = '★';
    if (topCard.type === 'wild_draw4') symbol = '+4';
    
    el.innerHTML = `
      <div class="card-corner top-left">${symbol}</div>
      <div class="card-inner">
        <div class="card-value">${symbol}</div>
      </div>
      <div class="card-corner bottom-right">${symbol}</div>
    `;
    
    const randomRotation = (Math.random() - 0.5) * 20;
    el.style.transform = `rotate(${randomRotation}deg)`;
    
    this.discardPileEl.appendChild(el);
  }

  updateDrawPile(count) {
    if (count === 0) {
      this.drawPileEl.style.opacity = '0.5';
    } else {
      this.drawPileEl.style.opacity = '1';
    }
  }

  updateDirection(direction) {
    // direction: 1 for clockwise, -1 for counter-clockwise
    if (direction === 1) {
      this.directionIndicator.className = 'clockwise';
      this.directionIndicator.innerHTML = '⟳';
    } else {
      this.directionIndicator.className = 'counter-clockwise';
      this.directionIndicator.innerHTML = '⟲';
    }
  }

  updateCurrentColor(color) {
    this.currentColorEl.className = color ? `color-ring ${color}` : 'color-ring hidden';
  }

  showStackCount(count) {
    if (count > 0) {
      this.stackCountEl.style.display = 'flex';
      this.stackCountEl.textContent = `+${count}`;
    } else {
      this.stackCountEl.style.display = 'none';
    }
  }
}

export default TableRenderer;

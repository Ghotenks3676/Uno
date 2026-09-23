/**
 * UNO Card model
 */
export class Card {
  constructor(id, color, value) {
    this.id = id;
    this.color = color;   // 'red', 'blue', 'green', 'yellow', 'wild'
    this.value = value;    // '0'-'9', 'skip', 'reverse', 'draw2', 'wild', 'wild_draw4'
  }

  getPoints() {
    if (['skip', 'reverse', 'draw2'].includes(this.value)) return 20;
    if (['wild', 'wild_draw4'].includes(this.value)) return 50;
    return parseInt(this.value, 10) || 0;
  }
}

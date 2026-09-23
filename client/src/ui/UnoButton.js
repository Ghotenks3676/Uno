class UnoButton {
  constructor() {
    this.element = document.createElement('button');
    this.element.id = 'uno-button';
    this.element.className = 'hidden';
    this.element.textContent = 'UNO!';
    
    this.clickCallback = null;
    
    this.element.addEventListener('click', () => {
      if (this.clickCallback) {
        this.clickCallback();
      }
      this.hide();
    });
  }

  show() {
    this.element.classList.remove('hidden');
    this.element.classList.add('visible');
  }

  hide() {
    this.element.classList.remove('visible');
    this.element.classList.add('hidden');
  }

  onClick(callback) {
    this.clickCallback = callback;
  }

  getElement() {
    return this.element;
  }
}

export default UnoButton;

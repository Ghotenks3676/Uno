class ColorPicker {
  constructor() {
    this.element = document.createElement('div');
    this.element.id = 'color-picker';
    this.element.className = 'hidden';
    this.callback = null;

    this.render();
  }

  render() {
    this.element.innerHTML = `
      <div class="color-picker-overlay">
        <div class="color-picker-content">
          <h2>Escolha uma cor</h2>
          <div class="color-wheel">
            <div class="color-option red" data-color="red"></div>
            <div class="color-option blue" data-color="blue"></div>
            <div class="color-option green" data-color="green"></div>
            <div class="color-option yellow" data-color="yellow"></div>
          </div>
        </div>
      </div>
    `;

    const options = this.element.querySelectorAll('.color-option');
    options.forEach(opt => {
      opt.addEventListener('click', (e) => {
        const color = e.target.dataset.color;
        if (this.callback) {
          this.callback(color);
        }
        this.hide();
      });
    });
  }

  show(callback) {
    this.callback = callback;
    this.element.classList.remove('hidden');
    this.element.classList.add('visible');
  }

  hide() {
    this.element.classList.remove('visible');
    this.element.classList.add('hidden');
    this.callback = null;
  }

  getElement() {
    return this.element;
  }
}

export default ColorPicker;

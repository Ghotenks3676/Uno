import { SoundManager } from '../audio/SoundManager.js';

/**
 * Custom Modal & Alert System (replaces native alert/prompt with smooth ivory 3D modals)
 */
export class CustomModal {
  /**
   * Shows a prompt modal for text input (e.g. changing username)
   */
  static prompt({
    title = 'Digite seu nome',
    subtitle = '',
    defaultValue = '',
    placeholder = 'Seu nome...',
    confirmText = 'Salvar',
    cancelText = 'Cancelar',
    maxLength = 20,
    onConfirm = () => {},
    onCancel = () => {}
  }) {
    const soundManager = SoundManager.getInstance();
    soundManager.playCardSound();

    const backdrop = document.createElement('div');
    backdrop.className = 'custom-modal-backdrop';

    backdrop.innerHTML = `
      <div class="custom-modal-card">
        <div class="uno-pill-badge">UNO</div>
        <h3 class="custom-modal-title">${title}</h3>
        ${subtitle ? `<p class="custom-modal-subtitle">${subtitle}</p>` : ''}
        
        <input 
          type="text" 
          class="custom-modal-input" 
          value="${defaultValue}" 
          placeholder="${placeholder}"
          maxlength="${maxLength}"
          autocomplete="off"
          spellcheck="false"
        />

        <div class="custom-modal-actions">
          <button class="btn-uno-red btn-modal-cancel">${cancelText}</button>
          <button class="btn-uno-green btn-modal-confirm">${confirmText}</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    const input = backdrop.querySelector('.custom-modal-input');
    const btnConfirm = backdrop.querySelector('.btn-modal-confirm');
    const btnCancel = backdrop.querySelector('.btn-modal-cancel');

    // Auto-focus and select
    setTimeout(() => {
      input.focus();
      input.select();
    }, 50);

    const close = () => {
      backdrop.classList.add('custom-modal-closing');
      setTimeout(() => backdrop.remove(), 220);
    };

    const handleConfirm = () => {
      const value = (input.value || '').trim();
      if (!value) {
        input.focus();
        return;
      }
      soundManager.playCoinSound();
      close();
      onConfirm(value);
    };

    const handleCancel = () => {
      soundManager.playTurnSound();
      close();
      onCancel();
    };

    btnConfirm.addEventListener('click', handleConfirm);
    btnCancel.addEventListener('click', handleCancel);

    // Close on backdrop click (outside the modal card)
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) handleCancel();
    });

    // Keyboard handlers
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleConfirm();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      }
    });
  }

  /**
   * Shows an alert modal (e.g. error, warning, notice)
   */
  static alert({
    title = 'Atenção',
    message = '',
    confirmText = 'Entendido',
    type = 'info',
    onConfirm = () => {}
  }) {
    const soundManager = SoundManager.getInstance();
    soundManager.playTurnSound();

    const backdrop = document.createElement('div');
    backdrop.className = 'custom-modal-backdrop';

    const icon = type === 'error' ? '⚠️' : (type === 'success' ? '🎉' : 'ℹ️');
    const btnClass = type === 'error' ? 'btn-uno-red' : 'btn-uno-green';

    backdrop.innerHTML = `
      <div class="custom-modal-card">
        <div class="uno-pill-badge">UNO</div>
        <div class="custom-modal-icon">${icon}</div>
        <h3 class="custom-modal-title">${title}</h3>
        <p class="custom-modal-subtitle">${message}</p>

        <div class="custom-modal-actions single">
          <button class="${btnClass} btn-modal-confirm">${confirmText}</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    const btnConfirm = backdrop.querySelector('.btn-modal-confirm');

    const close = () => {
      backdrop.classList.add('custom-modal-closing');
      setTimeout(() => backdrop.remove(), 220);
    };

    const handleConfirm = () => {
      soundManager.playCardSound();
      close();
      onConfirm();
    };

    btnConfirm.addEventListener('click', handleConfirm);
    btnConfirm.focus();

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) handleConfirm();
    });

    backdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        handleConfirm();
      }
    });
  }
}

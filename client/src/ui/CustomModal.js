import { SoundManager } from '../audio/SoundManager.js';
import { t } from '../i18n/translations.js';

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}

/**
 * Custom Modal & Alert System (smooth ivory 3D modals matching the game's identity)
 */
export class CustomModal {
  static prompt({
    title = t('player_name_title'),
    subtitle = '',
    defaultValue = '',
    placeholder = t('player_name_placeholder'),
    confirmText = t('save'),
    cancelText = t('cancel'),
    maxLength = 20,
    onConfirm = () => {},
    onCancel = () => {},
  }) {
    const soundManager = SoundManager.getInstance();
    soundManager.playCardSound();

    const backdrop = document.createElement('div');
    backdrop.className = 'custom-modal-backdrop';

    backdrop.innerHTML = `
      <div class="custom-modal-card" role="dialog" aria-modal="true">
        <div class="uno-pill-badge">UNO</div>
        <h3 class="custom-modal-title">${escapeHtml(title)}</h3>
        ${subtitle ? `<p class="custom-modal-subtitle">${escapeHtml(subtitle)}</p>` : ''}
        <input
          type="text"
          class="custom-modal-input"
          value="${escapeHtml(defaultValue)}"
          placeholder="${escapeHtml(placeholder)}"
          maxlength="${maxLength}"
          autocomplete="off"
          spellcheck="false"
        />
        <div class="custom-modal-actions">
          <button class="btn-uno-red btn-modal-cancel">${escapeHtml(cancelText)}</button>
          <button class="btn-uno-green btn-modal-confirm">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    const input = backdrop.querySelector('.custom-modal-input');
    const btnConfirm = backdrop.querySelector('.btn-modal-confirm');
    const btnCancel = backdrop.querySelector('.btn-modal-cancel');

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

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) handleCancel();
    });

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

  static alert({
    title = t('attention'),
    message = '',
    confirmText = t('understood'),
    type = 'info',
    onConfirm = () => {},
  }) {
    const soundManager = SoundManager.getInstance();
    soundManager.playTurnSound();

    const backdrop = document.createElement('div');
    backdrop.className = 'custom-modal-backdrop';

    const icon = type === 'error' ? '⚠️' : type === 'success' ? '🎉' : 'ℹ️';
    const btnClass = type === 'error' ? 'btn-uno-red' : 'btn-uno-green';

    backdrop.innerHTML = `
      <div class="custom-modal-card" role="alertdialog" aria-modal="true">
        <div class="uno-pill-badge">UNO</div>
        <div class="custom-modal-icon">${icon}</div>
        <h3 class="custom-modal-title">${escapeHtml(title)}</h3>
        <p class="custom-modal-subtitle">${escapeHtml(message)}</p>
        <div class="custom-modal-actions single">
          <button class="${btnClass} btn-modal-confirm">${escapeHtml(confirmText)}</button>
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

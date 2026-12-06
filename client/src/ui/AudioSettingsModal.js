import { AudioManager } from '../audio/AudioManager.js';

/**
 * Reusable Audio Settings Modal:
 * - Master, Music, SFX (cards/gameplay), and UI volume sliders
 * - Mute/Unmute all toggle
 * - Live sound preview when adjusting sliders
 * - Persists preferences via AudioManager (localStorage)
 */
export class AudioSettingsModal {
  static open() {
    const existing = document.getElementById('uno-audio-settings-modal');
    if (existing) {
      existing.remove();
    }

    const audio = AudioManager.getInstance();
    audio.playMenuOpenSound();
    const settings = audio.getSettings();

    const overlay = document.createElement('div');
    overlay.id = 'uno-audio-settings-modal';
    overlay.className = 'uno-modal-overlay';
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9999;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(15, 23, 42, 0.72);
      backdrop-filter: blur(6px);
      padding: 16px;
    `;

    const pct = (v) => Math.round((v ?? 0) * 100);

    overlay.innerHTML = `
      <div class="uno-modal-card" style="max-width: 420px; width: 100%; position: relative; padding: 24px; border-radius: 20px;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px;">
          <h2 style="margin: 0; font-size: 1.25rem; font-weight: 800; display: flex; align-items: center; gap: 8px;">
            🔊 Configurações de Áudio
          </h2>
          <button id="audio-modal-close" type="button" aria-label="Fechar" style="
            background: rgba(255,255,255,0.1);
            border: 1px solid rgba(255,255,255,0.18);
            color: inherit;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 1rem;
            font-weight: 700;
            display: flex;
            align-items: center;
            justify-content: center;
          ">✕</button>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-radius: 12px; background: rgba(255,255,255,0.06); margin-bottom: 16px;">
          <span style="font-weight: 700; font-size: 0.95rem;">Silenciar todo o áudio</span>
          <button id="audio-mute-toggle" type="button" style="
            padding: 6px 14px;
            border-radius: 999px;
            border: none;
            font-weight: 700;
            cursor: pointer;
            background: ${settings.muted ? '#EF4444' : '#16A34A'};
            color: #fff;
            transition: background 0.15s ease;
          ">${settings.muted ? '🔇 Silenciado' : '🔊 Ativo'}</button>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px;">
          ${this._sliderRow('master', '🎚️ Volume Geral', pct(settings.masterVolume))}
          ${this._sliderRow('music', '🎵 Música de Fundo', pct(settings.musicVolume))}
          ${this._sliderRow('sfx', '🃏 Efeitos das Cartas', pct(settings.sfxVolume))}
          ${this._sliderRow('ui', '🖱️ Sons da Interface', pct(settings.uiVolume))}
        </div>

        <div style="margin-top: 20px; display: flex; justify-content: flex-end;">
          <button id="audio-modal-done" type="button" class="btn-uno-green" style="padding: 10px 22px; font-size: 0.95rem;">
            Concluir
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const close = () => {
      audio.playMenuCloseSound();
      overlay.remove();
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector('#audio-modal-close')?.addEventListener('click', close);
    overlay.querySelector('#audio-modal-done')?.addEventListener('click', close);

    const muteBtn = overlay.querySelector('#audio-mute-toggle');
    muteBtn?.addEventListener('click', () => {
      const muted = audio.toggleMute();
      muteBtn.textContent = muted ? '🔇 Silenciado' : '🔊 Ativo';
      muteBtn.style.background = muted ? '#EF4444' : '#16A34A';
      if (!muted) {
        audio.playButtonClickSound();
      }
    });

    const bindSlider = (key, settingKey, previewFn) => {
      const input = overlay.querySelector(`#audio-slider-${key}`);
      const label = overlay.querySelector(`#audio-val-${key}`);
      if (!input || !label) return;

      input.addEventListener('input', () => {
        const val = Number(input.value);
        label.textContent = `${val}%`;
        audio.updateSettings({ [settingKey]: val / 100 });
      });

      input.addEventListener('change', () => {
        previewFn();
      });
    };

    bindSlider('master', 'masterVolume', () => audio.playButtonClickSound());
    bindSlider('music', 'musicVolume', () => {
      if (audio.currentScene === 'none') {
        audio.setMusicScene('lobby');
      }
    });
    bindSlider('sfx', 'sfxVolume', () => audio.playCardSound());
    bindSlider('ui', 'uiVolume', () => audio.playButtonClickSound());
  }

  static _sliderRow(key, title, value) {
    return `
      <div style="display: flex; flex-direction: column; gap: 6px;">
        <div style="display: flex; justify-content: space-between; font-size: 0.9rem; font-weight: 600;">
          <label for="audio-slider-${key}">${title}</label>
          <span id="audio-val-${key}" style="opacity: 0.85; font-variant-numeric: tabular-nums;">${value}%</span>
        </div>
        <input
          id="audio-slider-${key}"
          type="range"
          min="0"
          max="100"
          step="1"
          value="${value}"
          style="width: 100%; accent-color: #22C55E; cursor: pointer;"
        />
      </div>
    `;
  }
}

const AUDIO_SETTINGS_KEY = 'uno_audio_settings';
const MAX_CONCURRENT_SFX = 8;

const DEFAULT_SETTINGS = {
  masterVolume: 0.7,
  musicVolume: 0.45,
  sfxVolume: 0.8,
  uiVolume: 0.65,
  muted: false,
};

/**
 * Centralized AudioManager for UNO:
 * - Separate channels: master, music, sfx (cards/gameplay), ui (menus/buttons)
 * - Preloaded HTML5 Audio pool + Web Audio API procedural foley & ambient music
 * - Deduplication, concurrency limiting, smooth scene crossfades, and autoplay unlock
 */
export class AudioManager {
  static instance = null;

  static getInstance() {
    if (!AudioManager.instance) {
      AudioManager.instance = new AudioManager();
    }
    return AudioManager.instance;
  }

  constructor() {
    if (AudioManager.instance) {
      return AudioManager.instance;
    }

    this.settings = this._loadSettings();
    this.themeId = 'default';
    this.currentScene = 'none';
    this.bgmPlaying = false;
    this.bgmInterval = null;
    this._musicStep = 0;

    this._audioPool = new Map();
    this._lastPlayedAt = new Map();
    this._activeVoices = 0;
    this._unlocked = false;

    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (AudioCtx) {
      this.ctx = new AudioCtx();
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(this._effectiveMusicGain(), this.ctx.currentTime);
      this.musicGain.connect(this.ctx.destination);
    } else {
      this.ctx = null;
      this.musicGain = null;
    }

    this._preloadCommonSounds();
    this._setupAutoplayUnlock();

    AudioManager.instance = this;
  }

  _loadSettings() {
    try {
      const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          masterVolume: this._clamp01(parsed.masterVolume ?? DEFAULT_SETTINGS.masterVolume),
          musicVolume: this._clamp01(parsed.musicVolume ?? DEFAULT_SETTINGS.musicVolume),
          sfxVolume: this._clamp01(parsed.sfxVolume ?? DEFAULT_SETTINGS.sfxVolume),
          uiVolume: this._clamp01(parsed.uiVolume ?? DEFAULT_SETTINGS.uiVolume),
          muted: Boolean(parsed.muted),
        };
      }
    } catch (_) {}
    return { ...DEFAULT_SETTINGS };
  }

  _saveSettings() {
    try {
      localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(this.settings));
    } catch (_) {}
  }

  _clamp01(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 0.5;
    return Math.max(0, Math.min(1, num));
  }

  getSettings() {
    return { ...this.settings };
  }

  updateSettings(partial = {}) {
    if (partial.masterVolume !== undefined) this.settings.masterVolume = this._clamp01(partial.masterVolume);
    if (partial.musicVolume !== undefined) this.settings.musicVolume = this._clamp01(partial.musicVolume);
    if (partial.sfxVolume !== undefined) this.settings.sfxVolume = this._clamp01(partial.sfxVolume);
    if (partial.uiVolume !== undefined) this.settings.uiVolume = this._clamp01(partial.uiVolume);
    if (partial.muted !== undefined) this.settings.muted = Boolean(partial.muted);

    this._saveSettings();
    this._syncMusicGain();

    if (this.settings.muted || this.settings.masterVolume === 0 || this.settings.musicVolume === 0) {
      this.stopBgm();
    } else if (this.currentScene !== 'none' && !this.bgmPlaying) {
      this.startBgm();
    }
  }

  toggleMute() {
    this.updateSettings({ muted: !this.settings.muted });
    return this.settings.muted;
  }

  _effectiveGain(channel = 'sfx') {
    if (this.settings.muted) return 0;
    const ch =
      channel === 'music'
        ? this.settings.musicVolume
        : channel === 'ui'
          ? this.settings.uiVolume
          : this.settings.sfxVolume;
    return this.settings.masterVolume * ch;
  }

  _effectiveMusicGain() {
    return this._effectiveGain('music') * 0.25;
  }

  _syncMusicGain() {
    if (this.ctx && this.musicGain) {
      const target = this._effectiveMusicGain();
      this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  _setupAutoplayUnlock() {
    if (typeof document === 'undefined') return;
    const unlock = () => {
      if (this._unlocked) return;
      this._unlocked = true;
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.currentScene !== 'none' && !this.bgmPlaying && this._effectiveMusicGain() > 0) {
        this.startBgm();
      }
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      document.removeEventListener('touchstart', unlock);
    };
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock, { passive: true });
    document.addEventListener('touchstart', unlock, { passive: true });
  }

  _preloadCommonSounds() {
    if (typeof Audio === 'undefined') return;
    const common = [
      '/sounds/card_play.mp3',
      '/sounds/card_draw.mp3',
      '/sounds/turn.mp3',
      '/sounds/select.mp3',
      '/sounds/penalty.mp3',
      '/sounds/uno.mp3',
      '/sounds/coin.mp3',
      '/sounds/notification.mp3',
      '/sounds/timer.mp3',
      '/sounds/game_start.mp3',
      '/sounds/win.mp3',
      '/sounds/lose.mp3',
      '/sounds/ui_click.wav',
      '/sounds/menu_open.wav',
      '/sounds/menu_close.wav',
      '/sounds/wild_color.wav',
      '/sounds/invalid_move.wav',
      '/sounds/purchase.wav',
    ];
    common.forEach((url) => this._getPool(url));
  }

  _getPool(url) {
    let entry = this._audioPool.get(url);
    if (!entry) {
      const poolSize = 3;
      const pool = [];
      for (let i = 0; i < poolSize; i++) {
        const a = new Audio(url);
        a.preload = 'auto';
        pool.push(a);
      }
      entry = { pool, index: 0 };
      this._audioPool.set(url, entry);
    }
    return entry;
  }

  setDeckTheme(themeId) {
    this.themeId = themeId || 'default';
  }

  _ensureContext() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _canPlay(key, dedupMs = 80) {
    if (this.settings.muted || this._activeVoices >= MAX_CONCURRENT_SFX) return false;
    const now = Date.now();
    const last = this._lastPlayedAt.get(key) || 0;
    if (now - last < dedupMs) return false;
    this._lastPlayedAt.set(key, now);
    return true;
  }

  _playUrl(url, baseVolume = 0.6, channel = 'sfx', dedupKey = url, dedupMs = 80) {
    const gain = this._effectiveGain(channel);
    if (gain <= 0.001) return null;
    if (!this._canPlay(dedupKey, dedupMs)) return null;

    try {
      const entry = this._getPool(url);
      const audio = entry.pool[entry.index];
      entry.index = (entry.index + 1) % entry.pool.length;
      audio.volume = Math.min(1, baseVolume * gain);
      audio.currentTime = 0;
      this._activeVoices++;
      const cleanup = () => {
        this._activeVoices = Math.max(0, this._activeVoices - 1);
      };
      audio.onended = cleanup;
      const p = audio.play();
      if (p !== undefined) {
        p.catch(cleanup);
      } else {
        setTimeout(cleanup, 400);
      }
      return audio;
    } catch (_) {
      return null;
    }
  }

  _createGain(vol, channel = 'sfx') {
    const gain = this.ctx.createGain();
    const effective = vol * this._effectiveGain(channel);
    gain.gain.setValueAtTime(Math.max(0.0001, effective), this.ctx.currentTime);
    return gain;
  }

  _createNoise(duration) {
    const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    return source;
  }

  _createFilter(type, freq, q) {
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (q !== undefined) filter.Q.setValueAtTime(q, this.ctx.currentTime);
    return filter;
  }

  // ==================== CARD SFX ====================

  playCardHoverSound() {
    this._playUrl('/sounds/select.mp3', 0.12, 'ui', 'card_hover', 90);
  }

  playCardSelectSound() {
    this._playUrl('/sounds/select.mp3', 0.45, 'sfx', 'card_select', 70);
  }

  playCardSound() {
    this._playUrl('/sounds/card_play.mp3', 0.7, 'sfx', 'card_play', 60);
    this._playThemeAccent('card');
  }

  playDrawSound() {
    this._playUrl('/sounds/card_draw.mp3', 0.6, 'sfx', 'card_draw', 70);
  }

  playMultiDrawSound(count = 2) {
    const ticks = Math.min(4, Math.max(2, count));
    for (let i = 0; i < ticks; i++) {
      setTimeout(() => {
        this._playUrl('/sounds/card_draw.mp3', 0.5, 'sfx', `multi_draw_${i}`, 40);
      }, i * 95);
    }
  }

  playDealSound() {
    this.playMultiDrawSound(4);
  }

  playShuffleSound() {
    if (!this._canPlay('shuffle', 300)) return;
    for (let i = 0; i < 4; i++) {
      setTimeout(() => {
        this._playUrl('/sounds/card_draw.mp3', 0.42, 'sfx', `shuffle_${i}`, 40);
      }, i * 65);
    }
  }

  playWildColorSound() {
    this._playUrl('/sounds/wild_color.wav', 0.65, 'sfx', 'wild_color', 120);
  }

  playInvalidMoveSound() {
    this._playUrl('/sounds/invalid_move.wav', 0.55, 'sfx', 'invalid', 180);
  }

  playSkipSound() {
    this._playUrl('/sounds/select.mp3', 0.65, 'sfx', 'skip', 100);
    this._playThemeAccent('skip');
  }

  playReverseSound() {
    this._playUrl('/sounds/card_draw.mp3', 0.6, 'sfx', 'reverse', 100);
    this._playThemeAccent('reverse');
  }

  playDrawPenaltySound() {
    this._playUrl('/sounds/penalty.mp3', 0.75, 'sfx', 'penalty', 120);
    this._playThemeAccent('penalty');
  }

  playUnoSound() {
    this._playUrl('/sounds/uno.mp3', 0.85, 'sfx', 'uno', 200);
    this._playThemeAccent('uno');
  }

  playComboSound() {
    this._playUrl('/sounds/penalty.mp3', 0.7, 'sfx', 'combo', 150);
  }

  playJumpInSound() {
    this._playUrl('/sounds/select.mp3', 0.7, 'sfx', 'jump_in', 150);
  }

  playSwapSound() {
    this._playUrl('/sounds/card_draw.mp3', 0.65, 'sfx', 'swap', 150);
  }

  // ==================== UI SFX ====================

  playButtonClickSound() {
    this._playUrl('/sounds/ui_click.wav', 0.45, 'ui', 'ui_click', 60);
  }

  playMenuOpenSound() {
    this._playUrl('/sounds/menu_open.wav', 0.5, 'ui', 'menu_open', 100);
  }

  playMenuCloseSound() {
    this._playUrl('/sounds/menu_close.wav', 0.5, 'ui', 'menu_close', 100);
  }

  playPlayerJoinSound() {
    this._playUrl('/sounds/notification.mp3', 0.45, 'ui', 'player_join', 300);
  }

  playPlayerLeaveSound() {
    this.playMenuCloseSound();
  }

  playGameStartSound() {
    this._playUrl('/sounds/game_start.mp3', 0.7, 'ui', 'game_start', 300);
  }

  playTurnSound() {
    this._playUrl('/sounds/turn.mp3', 0.55, 'ui', 'turn', 150);
  }

  playNotificationSound() {
    this._playUrl('/sounds/notification.mp3', 0.55, 'ui', 'notification', 200);
  }

  playHintSound() {
    this._playUrl('/sounds/notification.mp3', 0.6, 'ui', 'hint', 200);
  }

  playTimerWarningSound() {
    this._playUrl('/sounds/timer.mp3', 0.5, 'ui', 'timer', 800);
  }

  playEmotePopSound() {
    this._playUrl('/sounds/select.mp3', 0.45, 'ui', 'emote', 150);
  }

  playCoinSound() {
    this._playUrl('/sounds/coin.mp3', 0.6, 'ui', 'coin', 150);
  }

  playWinSound() {
    this._playUrl('/sounds/win.mp3', 0.8, 'ui', 'win', 500);
  }

  playLoseSound() {
    this._playUrl('/sounds/lose.mp3', 0.7, 'ui', 'lose', 500);
  }

  playPurchaseSound() {
    this._playUrl('/sounds/purchase.wav', 0.65, 'ui', 'purchase', 150);
  }

  // ==================== THEME ACCENTS ====================

  _playThemeAccent(action) {
    if (!this.ctx || this.themeId === 'default' || this._effectiveGain('sfx') <= 0.01) return;
    const now = this.ctx.currentTime;

    if (this.themeId === 'onepiece' && (action === 'card' || action === 'uno')) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      const filter = this._createFilter('lowpass', 1200, 2);
      const gain = this._createGain(0.07, 'sfx');
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (this.themeId === 'naruto' && (action === 'card' || action === 'penalty')) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.1);
      const gain = this._createGain(0.14, 'sfx');
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (this.themeId === 'rickandmorty' && (action === 'card' || action === 'skip' || action === 'reverse')) {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(800 + Math.random() * 350, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.08);
      const gain = this._createGain(0.05, 'sfx');
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  // ==================== ONE PIECE SKILL SFX ====================

  playLawRoomSound() {
    if (!this.ctx || this._effectiveGain('sfx') <= 0.01) return;
    this._ensureContext();
    const now = this.ctx.currentTime;
    const roomOsc = this.ctx.createOscillator();
    roomOsc.type = 'sine';
    roomOsc.frequency.setValueAtTime(160, now);
    roomOsc.frequency.exponentialRampToValueAtTime(680, now + 0.4);
    const roomFilter = this._createFilter('bandpass', 400, 4);
    const roomGain = this._createGain(0.28, 'sfx');
    roomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    roomOsc.connect(roomFilter);
    roomFilter.connect(roomGain);
    roomGain.connect(this.ctx.destination);
    roomOsc.start(now);
    roomOsc.stop(now + 0.46);
  }

  playGalaxyImpactSound() {
    if (!this.ctx || this._effectiveGain('sfx') <= 0.01) return;
    this._ensureContext();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    const oscGain = this._createGain(0.45, 'sfx');
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  playFirebirdStarSound() {
    if (!this.ctx || this._effectiveGain('sfx') <= 0.01) return;
    this._ensureContext();
    const now = this.ctx.currentTime;
    const whistle = this.ctx.createOscillator();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(450, now);
    whistle.frequency.exponentialRampToValueAtTime(1500, now + 0.25);
    const gain = this._createGain(0.25, 'sfx');
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    whistle.connect(gain);
    gain.connect(this.ctx.destination);
    whistle.start(now);
    whistle.stop(now + 0.29);
  }

  playWaterSplashSound() {
    if (!this.ctx || this._effectiveGain('sfx') <= 0.01) return;
    this._ensureContext();
    const now = this.ctx.currentTime;
    const noise = this._createNoise(0.32);
    const filter = this._createFilter('bandpass', 900, 1.8);
    const gain = this._createGain(0.35, 'sfx');
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);
    noise.stop(now + 0.33);
  }

  playSniperLockSound() {
    if (!this.ctx || this._effectiveGain('sfx') <= 0.01) return;
    this._ensureContext();
    const now = this.ctx.currentTime;
    [1400, 2100].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      const gain = this._createGain(0.22, 'sfx');
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.2);
    });
  }

  // ==================== AMBIENT MUSIC ENGINE ====================

  /**
   * Switch background music scene smoothly without restarting if already in that scene.
   * @param {'none'|'lobby'|'game'|'victory'|'defeat'} scene
   */
  setMusicScene(scene = 'none') {
    if (this.currentScene === scene) return;
    this.currentScene = scene;

    if (scene === 'none' || this._effectiveMusicGain() <= 0.001) {
      this.stopBgm();
      return;
    }

    // Smoothly reset step and ensure music loop is running
    this._musicStep = 0;
    if (!this.bgmPlaying) {
      this.startBgm();
    } else {
      this._syncMusicGain();
    }
  }

  startBgm() {
    if (this.bgmPlaying || this._effectiveMusicGain() <= 0.001) return;
    this._ensureContext();
    if (!this.ctx || !this.musicGain) return;

    this.bgmPlaying = true;
    this._syncMusicGain();

    const scenes = {
      lobby: [
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 329.63],
        [196.0, 246.94, 293.66, 392.0],
      ],
      game: [
        [261.63, 329.63, 392.0, 523.25],
        [220.0, 261.63, 329.63, 440.0],
        [293.66, 349.23, 440.0, 523.25],
        [196.0, 246.94, 293.66, 392.0],
      ],
      victory: [
        [261.63, 329.63, 392.0, 523.25],
        [293.66, 369.99, 440.0, 587.33],
        [329.63, 415.3, 493.88, 659.25],
        [261.63, 329.63, 392.0, 523.25],
      ],
      defeat: [
        [220.0, 261.63, 329.63, 392.0],
        [196.0, 246.94, 293.66, 349.23],
      ],
    };

    const playLoopStep = () => {
      if (!this.bgmPlaying || !this.ctx || !this.musicGain || this._effectiveMusicGain() <= 0.001) return;
      const now = this.ctx.currentTime;
      const prog = scenes[this.currentScene] || scenes.game;
      const chord = prog[this._musicStep % prog.length];
      this._musicStep++;

      chord.forEach((freq, i) => {
        const noteTime = now + i * 0.18;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, noteTime);

        const filter = this._createFilter('lowpass', 780, 0.8);
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0001, noteTime);
        env.gain.linearRampToValueAtTime(0.14, noteTime + 0.15);
        env.gain.exponentialRampToValueAtTime(0.0001, noteTime + 1.55);

        osc.connect(filter);
        filter.connect(env);
        env.connect(this.musicGain);
        osc.start(noteTime);
        osc.stop(noteTime + 1.6);
      });
    };

    playLoopStep();
    this.bgmInterval = setInterval(playLoopStep, 1650);
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmInterval) {
      clearInterval(this.bgmInterval);
      this.bgmInterval = null;
    }
  }

  toggleBgm() {
    if (this.settings.muted || this.settings.musicVolume === 0) {
      this.updateSettings({ muted: false, musicVolume: this.settings.musicVolume || 0.45 });
      return true;
    }
    this.updateSettings({ musicVolume: 0 });
    return false;
  }

  dispose() {
    this.stopBgm();
    this._audioPool.clear();
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
  }
}

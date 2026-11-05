import { getTheme } from '../game/DeckThemes.js';

export class SoundManager {
    static instance = null;

    static getInstance() {
        if (!SoundManager.instance) {
            SoundManager.instance = new SoundManager();
        }
        return SoundManager.instance;
    }

    constructor() {
        if (SoundManager.instance) {
            return SoundManager.instance;
        }

        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) {
            this.ctx = new AudioContext();
        }

        this.themeId = 'default';
        this.masterVolume = 0.35;
        this.bgmPlaying = false;
        this.bgmInterval = null;
        this.isBgmMuted = localStorage.getItem('uno_bgm_muted') === 'true';

        // Reusable Audio Pool for zero-latency, zero-allocation sound playback
        this._audioPool = new Map();
        this._preloadCommonSounds();

        SoundManager.instance = this;
    }

    _preloadCommonSounds() {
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
            '/sounds/lose.mp3'
        ];
        common.forEach(url => this._getPool(url));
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
            this.ctx.resume();
        }
    }

    _createGain(vol) {
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol * this.masterVolume, this.ctx.currentTime);
        return gain;
    }

    _createNoise(duration) {
        const bufferSize = this.ctx.sampleRate * duration;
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

    // ---- Play audio from URL with reusable Audio Pool (zero-allocation) ----
    _playUrl(url, volume = 0.5) {
        try {
            const entry = this._getPool(url);
            const audio = entry.pool[entry.index];
            entry.index = (entry.index + 1) % entry.pool.length;
            audio.volume = Math.min(1, volume * this.masterVolume * 2);
            audio.currentTime = 0;
            const playPromise = audio.play();
            if (playPromise !== undefined) {
                playPromise.catch(() => {});
            }
            return audio;
        } catch (e) {
            return null;
        }
    }

    // ---- Card sound: real audio ----
    playCardSound() {
        this._playUrl('/sounds/card_play.mp3', 0.6);
        this._playThemeAccent('card');
    }

    // ---- Draw card: real audio ----
    playDrawSound() {
        this._playUrl('/sounds/card_draw.mp3', 0.5);
    }

    // ---- Turn notification: real audio ----
    playTurnSound() {
        this._playUrl('/sounds/turn.mp3', 0.4);
    }

    // ---- UNO call: real audio ----
    playUnoSound() {
        this._playUrl('/sounds/uno.mp3', 0.7);
        this._playThemeAccent('uno');
    }

    // ---- Skip: real audio ----
    playSkipSound() {
        this._playUrl('/sounds/select.mp3', 0.5);
        this._playThemeAccent('skip');
    }

    // ---- Reverse: real audio ----
    playReverseSound() {
        this._playUrl('/sounds/card_draw.mp3', 0.5);
        this._playThemeAccent('reverse');
    }

    // ---- Draw penalty (+2/+4): real audio ----
    playDrawPenaltySound() {
        this._playUrl('/sounds/penalty.mp3', 0.6);
        this._playThemeAccent('penalty');
    }

    // ---- Win: real audio fanfare ----
    playWinSound() {
        this._playUrl('/sounds/win.mp3', 0.7);
    }

    // ---- Coin earned: real audio ----
    playCoinSound() {
        this._playUrl('/sounds/coin.mp3', 0.5);
    }

    // ---- Purchase: ka-ching ----
    playPurchaseSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Bell ding
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, now);
        const gain = this._createGain(0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.4);

        // Cash register noise
        setTimeout(() => {
            const n = this._createNoise(0.06);
            const f = this._createFilter('highpass', 4000);
            const g = this._createGain(0.15);
            g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.06);
            n.connect(f);
            f.connect(g);
            g.connect(this.ctx.destination);
            n.start();
            n.stop(this.ctx.currentTime + 0.06);
        }, 100);
    }

    // ---- Theme-specific accent sounds ----
    _playThemeAccent(action) {
        if (!this.ctx || this.themeId === 'default') return;
        const now = this.ctx.currentTime;

        if (this.themeId === 'onepiece') {
            // Epic brass-like accent
            if (action === 'card' || action === 'uno') {
                const osc = this.ctx.createOscillator();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(220, now);
                const filter = this._createFilter('lowpass', 1200, 2);
                const gain = this._createGain(0.08);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
                osc.connect(filter);
                filter.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(now);
                osc.stop(now + 0.2);
            }
        } else if (this.themeId === 'naruto') {
            // Percussive taiko-like hit
            if (action === 'card' || action === 'penalty') {
                const osc = this.ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(180, now);
                osc.frequency.exponentialRampToValueAtTime(60, now + 0.1);
                const gain = this._createGain(0.15);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
                osc.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(now);
                osc.stop(now + 0.12);
            }
            // Flute-like for UNO
            if (action === 'uno') {
                const osc = this.ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(880, now);
                osc.frequency.linearRampToValueAtTime(1320, now + 0.3);
                const gain = this._createGain(0.1);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
                osc.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(now);
                osc.stop(now + 0.35);
            }
        } else if (this.themeId === 'rickandmorty') {
            // Glitchy sci-fi blip
            if (action === 'card' || action === 'skip' || action === 'reverse') {
                const osc = this.ctx.createOscillator();
                osc.type = 'square';
                osc.frequency.setValueAtTime(800 + Math.random() * 400, now);
                osc.frequency.exponentialRampToValueAtTime(200 + Math.random() * 200, now + 0.08);
                const gain = this._createGain(0.06);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
                osc.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(now);
                osc.stop(now + 0.08);
            }
            // Portal sound for UNO
            if (action === 'uno') {
                const osc = this.ctx.createOscillator();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(100, now);
                osc.frequency.exponentialRampToValueAtTime(2000, now + 0.3);
                const filter = this._createFilter('bandpass', 800, 5);
                const gain = this._createGain(0.1);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
                osc.connect(filter);
                filter.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(now);
                osc.stop(now + 0.35);
            }
        }
    }

    // =========================================================
    // Special Anime / One Piece Skill Sounds
    // =========================================================

    // Law's ROOM & Shambles (Reverse)
    playLawRoomSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Phase 1: Expanding dome spatial hum (ROOM!)
        const roomOsc = this.ctx.createOscillator();
        roomOsc.type = 'sine';
        roomOsc.frequency.setValueAtTime(160, now);
        roomOsc.frequency.exponentialRampToValueAtTime(680, now + 0.4);

        const roomFilter = this._createFilter('bandpass', 400, 4);
        roomFilter.frequency.exponentialRampToValueAtTime(2400, now + 0.4);

        const roomGain = this._createGain(0.35);
        roomGain.gain.setValueAtTime(0.05 * this.masterVolume, now);
        roomGain.gain.linearRampToValueAtTime(0.4 * this.masterVolume, now + 0.35);
        roomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        roomOsc.connect(roomFilter);
        roomFilter.connect(roomGain);
        roomGain.connect(this.ctx.destination);
        roomOsc.start(now);
        roomOsc.stop(now + 0.45);

        // Phase 2: Spatial Blade Slice (SHAMBLES!) at +0.4s
        setTimeout(() => {
            if (!this.ctx) return;
            const sliceNow = this.ctx.currentTime;

            // Sharp high-frequency blade slash
            const slashNoise = this._createNoise(0.18);
            const slashFilter = this._createFilter('bandpass', 5200, 3);
            slashFilter.frequency.exponentialRampToValueAtTime(900, sliceNow + 0.18);
            const slashGain = this._createGain(0.65);
            slashGain.gain.setValueAtTime(0.65 * this.masterVolume, sliceNow);
            slashGain.gain.exponentialRampToValueAtTime(0.001, sliceNow + 0.18);

            slashNoise.connect(slashFilter);
            slashFilter.connect(slashGain);
            slashGain.connect(this.ctx.destination);
            slashNoise.start(sliceNow);
            slashNoise.stop(sliceNow + 0.18);

            // Sub bass impact of reversal
            const sub = this.ctx.createOscillator();
            sub.type = 'sawtooth';
            sub.frequency.setValueAtTime(140, sliceNow);
            sub.frequency.exponentialRampToValueAtTime(40, sliceNow + 0.35);
            const subFilter = this._createFilter('lowpass', 240);
            const subGain = this._createGain(0.5);
            subGain.gain.setValueAtTime(0.5 * this.masterVolume, sliceNow);
            subGain.gain.exponentialRampToValueAtTime(0.001, sliceNow + 0.35);

            sub.connect(subFilter);
            subFilter.connect(subGain);
            subGain.connect(this.ctx.destination);
            sub.start(sliceNow);
            sub.stop(sliceNow + 0.35);
        }, 400);
    }

    // Garp's Galaxy Impact (+2)
    playGalaxyImpactSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Punch noise explosion
        const noise = this._createNoise(0.35);
        const filter = this._createFilter('lowpass', 1200);
        filter.frequency.exponentialRampToValueAtTime(100, now + 0.35);
        const gain = this._createGain(0.7);
        gain.gain.setValueAtTime(0.7 * this.masterVolume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.35);

        // Heavy seismic thud
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(32, now + 0.45);
        const oscGain = this._createGain(0.6);
        oscGain.gain.setValueAtTime(0.6 * this.masterVolume, now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        osc.connect(oscGain);
        oscGain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.45);
    }

    // Usopp's Firebird Star (+4)
    playFirebirdStarSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Slingshot whistle
        const whistle = this.ctx.createOscillator();
        whistle.type = 'sine';
        whistle.frequency.setValueAtTime(450, now);
        whistle.frequency.exponentialRampToValueAtTime(1600, now + 0.25);
        const whistleGain = this._createGain(0.35);
        whistleGain.gain.setValueAtTime(0.1 * this.masterVolume, now);
        whistleGain.gain.linearRampToValueAtTime(0.35 * this.masterVolume, now + 0.2);
        whistleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

        whistle.connect(whistleGain);
        whistleGain.connect(this.ctx.destination);
        whistle.start(now);
        whistle.stop(now + 0.28);

        // Roaring flame explosion at +0.25s
        setTimeout(() => {
            if (!this.ctx) return;
            const blastNow = this.ctx.currentTime;

            const fireNoise = this._createNoise(0.5);
            const fireFilter = this._createFilter('bandpass', 1400, 1.2);
            fireFilter.frequency.exponentialRampToValueAtTime(300, blastNow + 0.5);
            const fireGain = this._createGain(0.75);
            fireGain.gain.setValueAtTime(0.75 * this.masterVolume, blastNow);
            fireGain.gain.exponentialRampToValueAtTime(0.001, blastNow + 0.5);

            fireNoise.connect(fireFilter);
            fireFilter.connect(fireGain);
            fireGain.connect(this.ctx.destination);
            fireNoise.start(blastNow);
            fireNoise.stop(blastNow + 0.5);
        }, 240);
    }

    // Jinbe's Gyojin Karate (Skip)
    playWaterSplashSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        const noise = this._createNoise(0.35);
        const filter = this._createFilter('bandpass', 850, 1.8);
        filter.frequency.exponentialRampToValueAtTime(2500, now + 0.2);
        filter.frequency.exponentialRampToValueAtTime(400, now + 0.35);

        const gain = this._createGain(0.55);
        gain.gain.setValueAtTime(0.55 * this.masterVolume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.35);
    }

    // Sogeking's Lock On (Wild)
    playSniperLockSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        [1400, 2100].forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + idx * 0.08);
            const gain = this._createGain(0.3);
            gain.gain.setValueAtTime(0.3 * this.masterVolume, now + idx * 0.08);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.2);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + idx * 0.08);
            osc.stop(now + idx * 0.08 + 0.2);
        });
    }

    playEmotePopSound() {
        this._playUrl('/sounds/select.mp3', 0.4);
    }

    playComboSound(level = 2) {
        this._playUrl('/sounds/penalty.mp3', 0.6);
    }

    playJumpInSound() {
        this._playUrl('/sounds/select.mp3', 0.5);
    }

    playTimerWarningSound() {
        this._playUrl('/sounds/timer.mp3', 0.45);
    }

    playSwapSound() {
        this._playUrl('/sounds/card_draw.mp3', 0.5);
    }

    playGameStartSound() {
        this._playUrl('/sounds/turn.mp3', 0.5);
    }

    playLoseSound() {
        this._playUrl('/sounds/lose.mp3', 0.6);
    }

    playHintSound() {
        this._playUrl('/sounds/notification.mp3', 0.55);
    }

    startBgm() {
        if (this.bgmPlaying || this.isBgmMuted) return;
        this._ensureContext();
        if (!this.ctx) return;
        this.bgmPlaying = true;

        // Bossa nova inspired chord progression for UNO
        const progressions = [
            // Cmaj7 arpeggio
            [261.63, 329.63, 392.00, 523.25],
            // Am7 arpeggio
            [220.00, 261.63, 329.63, 440.00],
            // Dm7 arpeggio
            [293.66, 349.23, 440.00, 523.25],
            // G7 arpeggio
            [196.00, 246.94, 293.66, 392.00],
            // Fmaj7 arpeggio
            [174.61, 220.00, 261.63, 349.23],
            // Bm7b5 arpeggio
            [246.94, 293.66, 349.23, 440.00],
            // Em7 arpeggio
            [164.81, 196.00, 246.94, 329.63],
            // A7 arpeggio
            [220.00, 277.18, 329.63, 440.00],
        ];
        let step = 0;

        const playArpeggio = () => {
            if (!this.bgmPlaying || !this.ctx || this.isBgmMuted) return;
            const now = this.ctx.currentTime;
            const chord = progressions[step % progressions.length];
            step++;

            // Arpeggiate notes with slight delay between each
            chord.forEach((freq, i) => {
                const noteTime = now + i * 0.18;
                
                // Main note (warm pad)
                const osc = this.ctx.createOscillator();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, noteTime);

                const filter = this._createFilter('lowpass', 800, 0.8);
                const gain = this.ctx.createGain();
                gain.gain.setValueAtTime(0.0001, noteTime);
                gain.gain.linearRampToValueAtTime(0.03 * this.masterVolume, noteTime + 0.15);
                gain.gain.exponentialRampToValueAtTime(0.005 * this.masterVolume, noteTime + 1.2);
                gain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 1.6);

                osc.connect(filter);
                filter.connect(gain);
                gain.connect(this.ctx.destination);
                osc.start(noteTime);
                osc.stop(noteTime + 1.65);

                // Soft harmonics
                if (i % 2 === 0) {
                    const harm = this.ctx.createOscillator();
                    harm.type = 'sine';
                    harm.frequency.setValueAtTime(freq * 2, noteTime);
                    const hGain = this.ctx.createGain();
                    hGain.gain.setValueAtTime(0.0001, noteTime);
                    hGain.gain.linearRampToValueAtTime(0.008 * this.masterVolume, noteTime + 0.2);
                    hGain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 1.0);
                    harm.connect(hGain);
                    hGain.connect(this.ctx.destination);
                    harm.start(noteTime);
                    harm.stop(noteTime + 1.05);
                }
            });

            // Subtle kick on beat 1 and 3
            if (step % 2 === 1) {
                const kick = this.ctx.createOscillator();
                kick.type = 'sine';
                kick.frequency.setValueAtTime(100, now);
                kick.frequency.exponentialRampToValueAtTime(40, now + 0.08);
                const kGain = this.ctx.createGain();
                kGain.gain.setValueAtTime(0.04 * this.masterVolume, now);
                kGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
                kick.connect(kGain);
                kGain.connect(this.ctx.destination);
                kick.start(now);
                kick.stop(now + 0.13);
            }

            // Hi-hat on offbeats
            const hatTime = now + 0.45;
            const hatNoise = this._createNoise(0.03);
            const hatFilter = this._createFilter('highpass', 8000);
            const hatGain = this.ctx.createGain();
            hatGain.gain.setValueAtTime(0.012 * this.masterVolume, hatTime);
            hatGain.gain.exponentialRampToValueAtTime(0.0001, hatTime + 0.03);
            hatNoise.connect(hatFilter);
            hatFilter.connect(hatGain);
            hatGain.connect(this.ctx.destination);
            hatNoise.start(hatTime);
            hatNoise.stop(hatTime + 0.04);
        };

        playArpeggio();
        this.bgmInterval = setInterval(playArpeggio, 1600);
    }

    stopBgm() {
        this.bgmPlaying = false;
        if (this.bgmInterval) {
            clearInterval(this.bgmInterval);
            this.bgmInterval = null;
        }
    }

    toggleBgm() {
        this.isBgmMuted = !this.isBgmMuted;
        localStorage.setItem('uno_bgm_muted', this.isBgmMuted ? 'true' : 'false');
        if (this.isBgmMuted) {
            this.stopBgm();
        } else {
            this.startBgm();
        }
        return !this.isBgmMuted;
    }
}

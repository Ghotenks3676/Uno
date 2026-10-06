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
        SoundManager.instance = this;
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

    // ---- Card sound: thump + paper swish ----
    playCardSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Paper swish via filtered noise
        const noise = this._createNoise(0.08);
        const noiseFilter = this._createFilter('bandpass', 3000, 1.5);
        const noiseGain = this._createGain(0.5);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.08);

        // Thump
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.06);
        const tGain = this._createGain(0.6);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(tGain);
        tGain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);

        this._playThemeAccent('card');
    }

    // ---- Draw card: swish upward ----
    playDrawSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        const noise = this._createNoise(0.12);
        const filter = this._createFilter('bandpass', 2000, 2);
        filter.frequency.linearRampToValueAtTime(5000, now + 0.12);
        const gain = this._createGain(0.3);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.12);
    }

    // ---- Turn notification: pleasant two-note chime ----
    playTurnSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        [523.25, 659.25].forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);
            const gain = this._createGain(0.2);
            gain.gain.setValueAtTime(0.2 * this.masterVolume, now + i * 0.1);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.3);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + i * 0.1);
            osc.stop(now + i * 0.1 + 0.3);
        });
    }

    // ---- UNO call: epic fanfare ----
    playUnoSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'square';
            osc.frequency.setValueAtTime(freq, now);
            const gain = this._createGain(0.25);
            gain.gain.setValueAtTime(0.25 * this.masterVolume, now + i * 0.08);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.4);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + i * 0.08);
            osc.stop(now + i * 0.08 + 0.4);
        });

        // Sub bass
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(80, now);
        const subGain = this._createGain(0.4);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        sub.connect(subGain);
        subGain.connect(this.ctx.destination);
        sub.start(now);
        sub.stop(now + 0.5);

        this._playThemeAccent('uno');
    }

    // ---- Skip: negative whoosh ----
    playSkipSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.25);
        const filter = this._createFilter('lowpass', 2000);
        const gain = this._createGain(0.2);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);

        this._playThemeAccent('skip');
    }

    // ---- Reverse: bidirectional swoosh ----
    playReverseSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Up sweep
        const osc1 = this.ctx.createOscillator();
        osc1.type = 'triangle';
        osc1.frequency.setValueAtTime(200, now);
        osc1.frequency.linearRampToValueAtTime(600, now + 0.15);
        const g1 = this._createGain(0.2);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc1.connect(g1);
        g1.connect(this.ctx.destination);
        osc1.start(now);
        osc1.stop(now + 0.2);

        // Down sweep
        const osc2 = this.ctx.createOscillator();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(600, now + 0.12);
        osc2.frequency.linearRampToValueAtTime(200, now + 0.3);
        const g2 = this._createGain(0.2);
        g2.gain.setValueAtTime(0.2 * this.masterVolume, now + 0.12);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc2.connect(g2);
        g2.connect(this.ctx.destination);
        osc2.start(now + 0.12);
        osc2.stop(now + 0.35);

        this._playThemeAccent('reverse');
    }

    // ---- Draw penalty (+2/+4): threatening impact ----
    playDrawPenaltySound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // Impact thud
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(100, now);
        osc.frequency.exponentialRampToValueAtTime(30, now + 0.15);
        const gain = this._createGain(0.6);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.2);

        // Distorted crash
        const noise = this._createNoise(0.15);
        const filter = this._createFilter('lowpass', 800, 3);
        const nGain = this._createGain(0.3);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.15);

        this._playThemeAccent('penalty');
    }

    // ---- Win: triumphant arpeggio ----
    playWinSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        const arpeggio = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        arpeggio.forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);
            const gain = this._createGain(0.25);
            gain.gain.setValueAtTime(0.25 * this.masterVolume, now + i * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.6);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + i * 0.12);
            osc.stop(now + i * 0.12 + 0.6);

            // Harmony
            const osc2 = this.ctx.createOscillator();
            osc2.type = 'triangle';
            osc2.frequency.setValueAtTime(freq * 1.5, now);
            const g2 = this._createGain(0.1);
            g2.gain.setValueAtTime(0.1 * this.masterVolume, now + i * 0.12);
            g2.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.5);
            osc2.connect(g2);
            g2.connect(this.ctx.destination);
            osc2.start(now + i * 0.12);
            osc2.stop(now + i * 0.12 + 0.5);
        });
    }

    // ---- Coin earned: metallic clink ----
    playCoinSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        [2637, 3520].forEach((freq, i) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);
            const gain = this._createGain(0.15);
            gain.gain.setValueAtTime(0.15 * this.masterVolume, now + i * 0.06);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.2);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + i * 0.06);
            osc.stop(now + i * 0.06 + 0.2);
        });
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
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(900, now + 0.12);
        const gain = this._createGain(0.35);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.14);
    }

    playComboSound(level = 2) {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const freqs = level >= 3 ? [440, 554.37, 659.25, 880] : [523.25, 659.25, 783.99];
        freqs.forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(f, now + idx * 0.08);
            const gain = this._createGain(0.4);
            gain.gain.setValueAtTime(0.4 * this.masterVolume, now + idx * 0.08);
            gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.32);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now + idx * 0.08);
            osc.stop(now + idx * 0.08 + 0.32);
        });
    }

    playJumpInSound() {
        this._ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(1100, now + 0.18);
        const filter = this._createFilter('bandpass', 850, 2);
        const gain = this._createGain(0.45);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.22);
    }

    startBgm() {
        if (this.bgmPlaying || this.isBgmMuted) return;
        this._ensureContext();
        if (!this.ctx) return;
        this.bgmPlaying = true;

        const chords = [
            [261.63, 329.63, 392.00, 523.25], // C major 7
            [220.00, 261.63, 329.63, 440.00], // A minor 7
            [174.61, 220.00, 261.63, 349.23], // F major 7
            [196.00, 246.94, 293.66, 392.00]  // G 7
        ];
        let step = 0;

        const playChord = () => {
            if (!this.bgmPlaying || !this.ctx || this.isBgmMuted) return;
            const now = this.ctx.currentTime;
            const chord = chords[step % chords.length];
            step++;

            chord.forEach(freq => {
                const osc = this.ctx.createOscillator();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, now);

                const filter = this._createFilter('lowpass', 600, 1.0);
                const gain = this.ctx.createGain();
                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.linearRampToValueAtTime(0.025 * this.masterVolume, now + 0.4);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

                osc.connect(filter);
                filter.connect(gain);
                gain.connect(this.ctx.destination);

                osc.start(now);
                osc.stop(now + 1.85);
            });
        };

        playChord();
        this.bgmInterval = setInterval(playChord, 1900);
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

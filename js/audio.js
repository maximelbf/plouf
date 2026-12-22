export class AdventureAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._noiseBuffer = null;
    this._lastScrub = 0;
    this._lastDrill = 0;
    this._lastAcid = 0;
    this._lastJet = 0;
    this._lastReel = 0;
    this._lastSpray = 0;
  }

  ensureContext() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buffer;
    return buffer;
  }

  _ready() {
    if (this.muted) return null;
    return this.ensureContext();
  }

  playChomp() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1100, now);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      bp.Q.value = 1.8;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.28, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.11);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.22, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } catch {}
  }

  playBurp() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(105, now);
      osc.frequency.linearRampToValueAtTime(72, now + 0.16);
      osc.frequency.linearRampToValueAtTime(98, now + 0.28);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.42);

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 26;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 18;
      lfo.connect(lfoGain).connect(osc.frequency);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.linearRampToValueAtTime(520, now + 0.2);
      filter.frequency.linearRampToValueAtTime(240, now + 0.42);
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.45);
      lfo.stop(now + 0.45);
    } catch {}
  }

  playFart(pitch = 1) {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const dur = 0.28;

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(92 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(56 * pitch, now + dur);

      const flutter = ctx.createOscillator();
      flutter.type = 'sine';
      flutter.frequency.setValueAtTime(34, now);
      flutter.frequency.linearRampToValueAtTime(20, now + dur);
      const flutterGain = ctx.createGain();
      flutterGain.gain.value = 24 * pitch;
      flutter.connect(flutterGain).connect(osc.frequency);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(480 * pitch, now);
      filter.frequency.exponentialRampToValueAtTime(190 * pitch, now + dur);
      filter.Q.value = 4.5;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.26, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(filter).connect(gain).connect(ctx.destination);
      osc.start(now);
      flutter.start(now);
      osc.stop(now + dur + 0.02);
      flutter.stop(now + dur + 0.02);
    } catch {}
  }

  playPlouf(intensity = 0.8) {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const amp = Math.max(0.2, Math.min(1.2, intensity));

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.22);

      const og = ctx.createGain();
      og.gain.setValueAtTime(0.28 * amp, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, now);
      bp.frequency.exponentialRampToValueAtTime(350, now + 0.2);
      bp.Q.value = 1.4;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.2 * amp, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.23);
    } catch {}
  }

  playClogSolidify() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      noise.connect(lp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.18);
    } catch {}
  }

  playScrub(resisted = false) {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const t = performance.now();
      if (t - this._lastScrub < 70) return;
      this._lastScrub = t;

      const now = ctx.currentTime;
      if (resisted) {
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.setValueAtTime(980 + Math.random() * 260, now);
        osc.frequency.exponentialRampToValueAtTime(620, now + 0.05);
        const og = ctx.createGain();
        og.gain.setValueAtTime(0.09, now);
        og.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        osc.connect(og).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
      } else {
        const noise = ctx.createBufferSource();
        noise.buffer = this._getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400 + Math.random() * 500;
        bp.Q.value = 2.0;

        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.11, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        noise.connect(bp).connect(ng).connect(ctx.destination);
        noise.start(now);
        noise.stop(now + 0.07);
      }
    } catch {}
  }

  playDrill() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const t = performance.now();
      if (t - this._lastDrill < 65) return;
      this._lastDrill = t;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115 + Math.random() * 35, now);
      osc.frequency.linearRampToValueAtTime(85, now + 0.06);

      const og = ctx.createGain();
      og.gain.setValueAtTime(0.15, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100;
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.1, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.065);
    } catch {}
  }

  playAcidFizz() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const t = performance.now();
      if (t - this._lastAcid < 75) return;
      this._lastAcid = t;

      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2800;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.11, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      noise.connect(hp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.095);

      const pop = ctx.createOscillator();
      pop.type = 'sine';
      const base = 900 + Math.random() * 900;
      pop.frequency.setValueAtTime(base, now);
      pop.frequency.exponentialRampToValueAtTime(base * 1.6, now + 0.04);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(0.05, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      pop.connect(pg).connect(ctx.destination);
      pop.start(now);
      pop.stop(now + 0.05);
    } catch {}
  }

  playFizz() {
    this.playAcidFizz();
  }

  playSpray(isDestop = true) {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const t = performance.now();
      if (t - this._lastSpray < 75) return;
      this._lastSpray = t;

      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isDestop ? 2400 : 2100, now);
      bp.frequency.linearRampToValueAtTime(isDestop ? 3200 : 2750, now + 0.075);
      bp.Q.value = isDestop ? 1.8 : 1.2;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isDestop ? 0.1 : 0.13, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.09);
    } catch {}
  }

  playExplode() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(28, now + 0.38);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.42, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(og).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.43);

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1500, now);
      lp.frequency.exponentialRampToValueAtTime(140, now + 0.45);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.36, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      noise.connect(lp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.5);
    } catch {}
  }

  playJet() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const t = performance.now();
      if (t - this._lastJet < 65) return;
      this._lastJet = t;

      const now = ctx.currentTime;
      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, now);
      bp.frequency.linearRampToValueAtTime(2600, now + 0.07);
      bp.Q.value = 1.2;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.13, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.085);
    } catch {}
  }

  playReel() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const t = performance.now();
      if (t - this._lastReel < 75) return;
      this._lastReel = t;

      const now = ctx.currentTime;
      const click = ctx.createOscillator();
      click.type = 'triangle';
      const base = 760 + Math.random() * 140;
      click.frequency.setValueAtTime(base, now);
      click.frequency.exponentialRampToValueAtTime(base * 0.55, now + 0.028);

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.075, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      click.connect(cg).connect(ctx.destination);
      click.start(now);
      click.stop(now + 0.036);

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600 + Math.random() * 400;
      bp.Q.value = 3.5;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.045, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.05);
    } catch {}
  }

  playFlush() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      const clack = ctx.createOscillator();
      clack.type = 'triangle';
      clack.frequency.setValueAtTime(520, now);
      clack.frequency.exponentialRampToValueAtTime(140, now + 0.06);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.24, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      clack.connect(cg).connect(ctx.destination);
      clack.start(now);
      clack.stop(now + 0.075);

      const noise = ctx.createBufferSource();
      noise.buffer = this._getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now + 0.04);
      bp.frequency.exponentialRampToValueAtTime(1450, now + 0.45);
      bp.frequency.exponentialRampToValueAtTime(360, now + 1.25);
      bp.Q.value = 1.5;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.linearRampToValueAtTime(0.28, now + 0.2);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
      noise.connect(bp).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 1.32);
    } catch {}
  }

  playVictoryFanfare() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const start = now + i * 0.11;
        const dur = i === notes.length - 1 ? 0.48 : 0.18;
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.24, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      });
    } catch {}
  }

  playUnlock() {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [783.99, 987.77, 1174.66, 1567.98];
      notes.forEach((freq, i) => {
        const start = now + i * 0.075;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.2, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    } catch {}
  }

  playPop(pitch = 1) {
    try {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(680 * pitch, now + 0.06);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } catch {}
  }
}

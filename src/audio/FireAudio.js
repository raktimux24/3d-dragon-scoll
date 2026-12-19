/**
 * Procedural Web Audio API soundscape:
 * - Audible stormy ocean surf + volcanic wind + subtle magma hearth bed immediately when toggled ON (even at 0% scroll)
 * - Dynamic roaring dragon fire breath, sub-bass rumble, and high-pass spark crackles synced live to scrollProgress
 * - Uses a DynamicsCompressorNode master bus so levels stay rich and punchy without clipping
 */
export class FireAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.initialized = false;
    this.masterGain = null;
    this.compressor = null;
    this.analyser = null;
    this.analyserBuf = null;
    this.roarGain = null;
    this.roarFilter = null;
    this.roarBodyGain = null;
    this.roarBodyFilter = null;
    this.subGain = null;
    this.subOsc = null;
    this.surfGain = null;
    this.surfFilter = null;
    this.steamGain = null;
    this.steamFilter = null;
    this.windGain = null;
    this.volume = 0.85;
    this.thunderDelay = -1;
    this.crackleTimer = 0;
    this.noiseBuffer = null;
    this.pinkBuffer = null;
  }

  _initGraph() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const sr = this.ctx.sampleRate;
    const len = sr * 4;

    // Warm brown-ish noise buffer (rumble & deep flame roar)
    const noiseBuffer = this.ctx.createBuffer(2, len, sr);
    this.noiseBuffer = noiseBuffer;
    for (let ch = 0; ch < 2; ch++) {
      const data = noiseBuffer.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.06 * white) / 1.06;
        data[i] = Math.max(-1, Math.min(1, last * 4.2 + white * 0.25));
      }
    }

    // Fuller pink noise buffer (ocean surf wash, howling storm wind, crisp flame hiss)
    const pinkBuffer = this.ctx.createBuffer(2, len, sr);
    this.pinkBuffer = pinkBuffer;
    for (let ch = 0; ch < 2; ch++) {
      const data = pinkBuffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.16));
        b6 = white * 0.115926;
      }
    }

    // Master bus: Gain -> DynamicsCompressor -> Analyser -> Destination
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.18;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyserBuf = new Uint8Array(this.analyser.frequencyBinCount);

    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    // 1. Audible stormy ocean surf lapping against basalt rock (gentle rhythmic swell)
    const surfSrc = this.ctx.createBufferSource();
    surfSrc.buffer = pinkBuffer;
    surfSrc.loop = true;
    this.surfFilter = this.ctx.createBiquadFilter();
    this.surfFilter.type = 'lowpass';
    this.surfFilter.frequency.value = 520;
    this.surfFilter.Q.value = 0.9;
    this.surfGain = this.ctx.createGain();
    this.surfGain.gain.value = 0.42;
    surfSrc.connect(this.surfFilter).connect(this.surfGain).connect(this.masterGain);
    surfSrc.start();

    // 2. Stormy high-ridge volcanic wind bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = pinkBuffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.85;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.34;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    // 3. Mid-high fiery torrent hiss/whoosh (opens loudly with scroll ignition)
    const roarSrc = this.ctx.createBufferSource();
    roarSrc.buffer = pinkBuffer;
    roarSrc.loop = true;
    this.roarFilter = this.ctx.createBiquadFilter();
    this.roarFilter.type = 'bandpass';
    this.roarFilter.frequency.value = 620;
    this.roarFilter.Q.value = 0.55;
    this.roarGain = this.ctx.createGain();
    this.roarGain.gain.value = 0.08;
    roarSrc.connect(this.roarFilter).connect(this.roarGain).connect(this.masterGain);
    roarSrc.start();

    // 4. Deep combustion flame roar body
    const roarBodySrc = this.ctx.createBufferSource();
    roarBodySrc.buffer = noiseBuffer;
    roarBodySrc.loop = true;
    this.roarBodyFilter = this.ctx.createBiquadFilter();
    this.roarBodyFilter.type = 'lowpass';
    this.roarBodyFilter.frequency.value = 260;
    this.roarBodyFilter.Q.value = 1.1;
    this.roarBodyGain = this.ctx.createGain();
    this.roarBodyGain.gain.value = 0.22;
    roarBodySrc.connect(this.roarBodyFilter).connect(this.roarBodyGain).connect(this.masterGain);
    roarBodySrc.start();

    // 5. Low volcanic sub-bass furnace rumble
    this.subOsc = this.ctx.createOscillator();
    this.subOsc.type = 'sawtooth';
    this.subOsc.frequency.value = 54;
    const subLp = this.ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.value = 165;
    this.subGain = this.ctx.createGain();
    this.subGain.gain.value = 0.11;
    this.subOsc.connect(subLp).connect(this.subGain).connect(this.masterGain);
    this.subOsc.start();

    // 6. Boiling fire-meets-ocean steam sizzle hiss (opens sharply above 42% ignition)
    const steamSrc = this.ctx.createBufferSource();
    steamSrc.buffer = pinkBuffer;
    steamSrc.loop = true;
    this.steamFilter = this.ctx.createBiquadFilter();
    this.steamFilter.type = 'bandpass';
    this.steamFilter.frequency.value = 2600;
    this.steamFilter.Q.value = 0.6;
    this.steamGain = this.ctx.createGain();
    this.steamGain.gain.value = 0.001;
    steamSrc.connect(this.steamFilter).connect(this.steamGain).connect(this.masterGain);
    steamSrc.start();

    this.initialized = true;
  }

  async toggle() {
    this._initGraph();
    if (!this.ctx) return false;

    this.enabled = !this.enabled;
    // Call resume() synchronously inside the user-click gesture so browsers unlock audio reliably
    const resumePromise =
      this.enabled && this.ctx.state !== 'running' ? this.ctx.resume().catch(() => {}) : null;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0.0001, now, 0.08);

    if (resumePromise) {
      await resumePromise;
    }
    // Kick audible baseline immediately even before next animation tick
    if (this.enabled) {
      this._spawnCrackle(0.55);
    }
    return this.enabled && this.ctx.state === 'running';
  }

  _spawnCrackle(roar) {
    if (!this.ctx || !this.pinkBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1600 + Math.random() * 2600;

    const g = this.ctx.createGain();
    const peak = (0.12 + Math.random() * 0.28) * Math.max(0.25, roar);
    const dur = 0.022 + Math.random() * 0.055;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(hp).connect(g).connect(this.masterGain);
    src.start(now, Math.random() * 3.0, dur + 0.02);
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.initialized && this.enabled && this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06);
    }
  }

  triggerThunder() {
    if (!this.initialized || !this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    // Play sharp distant sky crack immediately, followed by deep rolling cavernous thunder boom
    this._playThunderCrack();
    if (this.thunderDelay < 0) {
      this.thunderDelay = 0.38 + Math.random() * 0.72;
    }
  }

  _playThunderCrack() {
    if (!this.ctx || !this.pinkBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.42);
    bp.Q.value = 0.7;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now, Math.random() * 2.5, 0.55);
  }

  _playThunderBoom() {
    if (!this.ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    lp.frequency.exponentialRampToValueAtTime(52, now + 3.4);

    // Multi-peak rolling echo envelope mimicking mountain caldera reverberation
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.92, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.32, now + 0.75);
    g.gain.linearRampToValueAtTime(0.56, now + 1.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.6);

    src.connect(lp).connect(g).connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 3.7);
  }

  update(ignition, time, dt = 0.016, cameraY = 0.72) {
    if (!this.initialized || !this.enabled || !this.ctx) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const roar = Math.max(0, Math.min(1, ignition));
    const flicker = 0.88 + 0.12 * Math.sin(time * 13.0);
    const surfWave = 0.5 + 0.5 * Math.sin(time * 0.62);
    // Modulate surf closer/louder when low near ocean waves, slightly airier wind from crest overview
    const heightNorm = Math.max(0, Math.min(1, (cameraY + 1.5) / 8.0));
    const surfProx = 1.18 - heightNorm * 0.42;
    const windLift = 0.88 + heightNorm * 0.28;

    // Stormy ocean surf swells gently in and out even at 0% idle
    this.surfFilter.frequency.setTargetAtTime(340 + surfWave * 420 + roar * 180, now, 0.22);
    this.surfGain.gain.setTargetAtTime((0.32 + surfWave * 0.22) * surfProx, now, 0.22);

    // Howling volcanic wind bed
    this.windGain.gain.setTargetAtTime((0.26 + Math.sin(time * 0.37) * 0.08 + roar * 0.12) * windLift, now, 0.18);

    // Boiling steam-sizzle hiss as flame jet skims across ocean waves
    const steamAmt = Math.max(0, Math.min(1, (roar - 0.38) / 0.55));
    this.steamFilter.frequency.setTargetAtTime(2100 + steamAmt * 1400 * flicker, now, 0.12);
    this.steamGain.gain.setTargetAtTime(steamAmt * steamAmt * 0.34, now, 0.12);

    // Roaring fire torrent sweeps sharply in intensity & brightness with scroll
    this.roarFilter.frequency.setTargetAtTime(420 + roar * 1180 * flicker, now, 0.08);
    this.roarGain.gain.setTargetAtTime((0.08 + Math.pow(roar, 1.05) * 0.96) * flicker, now, 0.08);

    this.roarBodyFilter.frequency.setTargetAtTime(220 + roar * 480 * flicker, now, 0.09);
    this.roarBodyGain.gain.setTargetAtTime((0.20 + roar * 0.72) * flicker, now, 0.09);

    this.subOsc.frequency.setTargetAtTime(48 + roar * 26 + Math.sin(time * 2.5) * 3, now, 0.1);
    this.subGain.gain.setTargetAtTime(0.10 + roar * 0.28, now, 0.1);

    if (this.thunderDelay >= 0) {
      this.thunderDelay -= dt;
      if (this.thunderDelay <= 0) {
        this.thunderDelay = -1;
        this._playThunderBoom();
      }
    }

    // Ember crackle pops (subtle at idle, dense crackling roar during ignition)
    this.crackleTimer -= dt;
    if (this.crackleTimer <= 0) {
      this._spawnCrackle(0.25 + roar * 0.85);
      this.crackleTimer = Math.max(0.045, 0.65 - roar * 0.56) * (0.45 + Math.random() * 1.15);
    }
  }

  getState() {
    let rms = 0;
    if (this.analyser && this.analyserBuf && this.ctx && this.ctx.state === 'running') {
      this.analyser.getByteTimeDomainData(this.analyserBuf);
      let sum = 0;
      for (let i = 0; i < this.analyserBuf.length; i++) {
        const v = (this.analyserBuf[i] - 128) / 128;
        sum += v * v;
      }
      rms = Math.sqrt(sum / this.analyserBuf.length);
    }
    return {
      initialized: this.initialized,
      enabled: this.enabled,
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
      masterGain: this.masterGain ? Number(this.masterGain.gain.value.toFixed(3)) : 0,
      volume: this.volume,
      rms: Number(rms.toFixed(4)),
    };
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

import type { CharId, CombatSfxKind } from './types';

export type { CombatSfxKind };

class CombatAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private distCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private customBgm: HTMLAudioElement | null = null;
  private customBgmUrl: string | null = null;

  private activeBladeGain: GainNode | null = null;
  private activeBladeNodes: AudioScheduledSourceNode[] = [];

  private soundEnabled = true;
  private volume = 0.85;
  private inFight = false;
  private lastSfxTime: Partial<Record<CombatSfxKind, number>> = {};
  private activeVoices = 0;
  private readonly maxVoices = 12;

  public unlock() {
    this.ensureCtx();
  }

  public setVolume(vPercent: number) {
    this.volume = Math.max(0, Math.min(1, vPercent / 100));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.9, this.ctx.currentTime, 0.015);
    }
    if (this.customBgm) {
      this.customBgm.volume = this.volume * 0.52;
    }
  }

  public setSoundEnabled(enabled: boolean) {
    this.soundEnabled = enabled;
    if (!enabled) {
      this.pauseAll();
    } else if (this.inFight) {
      this.resumeMusic();
    }
  }

  public setCustomMusic(file: File) {
    if (this.customBgm) {
      this.customBgm.pause();
    }
    if (this.customBgmUrl) {
      URL.revokeObjectURL(this.customBgmUrl);
    }
    this.customBgmUrl = URL.createObjectURL(file);
    this.customBgm = new Audio(this.customBgmUrl);
    this.customBgm.loop = true;
    this.customBgm.volume = this.volume * 0.52;
    if (this.inFight && this.soundEnabled) {
      this.customBgm.play().catch(() => {});
    }
  }

  public setInFight(fighting: boolean) {
    this.inFight = fighting;
    if (fighting) {
      this.resumeMusic();
    } else {
      this.stopMusic();
      this.stopBlade();
    }
  }

  public pauseAll() {
    this.stopBlade();
    if (this.customBgm) {
      try {
        this.customBgm.pause();
      } catch {
        // ignore
      }
    }
  }

  public resumeMusic() {
    if (!this.soundEnabled || !this.inFight) return;
    if (this.customBgm) {
      this.customBgm.volume = this.volume * 0.52;
      this.customBgm.play().catch(() => {});
    }
  }

  public stopMusic() {
    if (this.customBgm) {
      try {
        this.customBgm.pause();
        this.customBgm.currentTime = 0;
      } catch {
        // ignore
      }
    }
  }

  public stopAllVoices() {
    this.stopBlade();
  }

  public playVoice(_ch: CharId) {
    // Embedded character voices disabled
  }

  public playDomainVoice(_ch: CharId) {
    // Embedded domain voices disabled
  }

  public playTojiIntro() {
    // Embedded Toji intro voice disabled
  }

  public stopBlade() {
    if (this.activeBladeGain && this.ctx) {
      try {
        const t = this.ctx.currentTime;
        this.activeBladeGain.gain.cancelScheduledValues(t);
        this.activeBladeGain.gain.setTargetAtTime(0.0001, t, 0.008);
      } catch {
        // ignore
      }
    }
    this.activeBladeNodes.forEach((node) => {
      try {
        node.stop(this.ctx ? this.ctx.currentTime + 0.025 : 0);
      } catch {
        // ignore
      }
    });
    this.activeBladeNodes = [];
    this.activeBladeGain = null;
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.12, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume * 0.9, this.ctx.currentTime);

        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        const samples = 1024;
        const ab = new ArrayBuffer(samples * 4);
        this.distCurve = new Float32Array(ab);
        for (let i = 0; i < samples; i++) {
          const x = (i * 2) / samples - 1;
          this.distCurve[i] = ((3 + 12) * x * 20 * (Math.PI / 180)) / (Math.PI + 12 * Math.abs(x));
        }

        const len = Math.floor(this.ctx.sampleRate * 1.0);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const chData = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          chData[i] = Math.random() * 2 - 1;
        }
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getDest(pan = 0): { node: AudioNode; cleanup?: () => void } | null {
    const ctx = this.ensureCtx();
    if (!ctx || !this.masterGain) return null;
    if (Math.abs(pan) > 0.04 && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-0.8, Math.min(0.8, pan)), ctx.currentTime);
      p.connect(this.masterGain);
      return {
        node: p,
        cleanup: () => {
          try {
            p.disconnect();
          } catch {
            // ignore
          }
        },
      };
    }
    return { node: this.masterGain };
  }

  private tone(
    dest: AudioNode,
    opts: {
      freq: number;
      endFreq?: number;
      dur: number;
      type?: OscillatorType;
      gain?: number;
      delay?: number;
      attack?: number;
      distort?: boolean;
      filterType?: BiquadFilterType;
      filterFreq?: number;
      filterEnd?: number;
    },
  ): OscillatorNode | null {
    if (!this.ctx) return null;
    const t = this.ctx.currentTime + (opts.delay || 0);
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = opts.type || 'sine';
    const startF = Math.max(24, opts.freq);
    osc.frequency.setValueAtTime(startF, t);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, opts.endFreq), t + opts.dur);
    }

    const g = opts.gain ?? 0.16;
    const atk = opts.attack ?? 0.005;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(g, t + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);

    if (this.activeVoices >= this.maxVoices) return null;
    this.activeVoices++;
    let chain: AudioNode = osc;
    if (opts.distort && this.distCurve) {
      const ws = this.ctx.createWaveShaper();
      ws.curve = this.distCurve;
      ws.oversample = 'none';
      chain.connect(ws);
      chain = ws;
    }
    if (opts.filterType) {
      const f = this.ctx.createBiquadFilter();
      f.type = opts.filterType;
      f.frequency.setValueAtTime(opts.filterFreq ?? 1200, t);
      if (opts.filterEnd !== undefined) {
        f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterEnd), t + opts.dur);
      }
      f.Q.setValueAtTime(2.0, t);
      chain.connect(f);
      chain = f;
    }
    chain.connect(env);
    env.connect(dest);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        env.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(t);
    osc.stop(t + opts.dur + 0.025);
    return osc;
  }

  private noise(
    dest: AudioNode,
    opts: {
      dur: number;
      gain?: number;
      delay?: number;
      filterType?: BiquadFilterType;
      freq?: number;
      endFreq?: number;
      q?: number;
    },
  ): AudioBufferSourceNode | null {
    if (!this.ctx || !this.noiseBuf || this.activeVoices >= this.maxVoices) return null;
    this.activeVoices++;
    const t = this.ctx.currentTime + (opts.delay || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(opts.freq ?? 1200, t);
    if (opts.endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(50, opts.endFreq), t + opts.dur);
    }
    filter.Q.setValueAtTime(opts.q ?? 1.2, t);

    const env = this.ctx.createGain();
    const g = opts.gain ?? 0.16;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(g, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        env.disconnect();
      } catch {
        // ignore
      }
    };
    src.start(t, Math.random() * 0.25, opts.dur + 0.02);
    return src;
  }

  public sfx(kind: CombatSfxKind, worldX = 1100, camCenterX = 1100) {
    if (!this.soundEnabled) return;
    // Throttle rapid repeated presses so audio never clips or distorts
    const now = performance.now();
    const minGap =
      kind === 'domain' || kind === 'ko' || kind === 'blackflash' || kind === 'clash' || kind === 'break'
        ? 120
        : kind === 'ui_select'
          ? 50
          : 42;
    const prev = this.lastSfxTime[kind] ?? 0;
    if (now - prev < minGap) return;
    this.lastSfxTime[kind] = now;

    const pan = (worldX - camCenterX) / 480;
    const destWrap = this.getDest(pan);
    if (!destWrap || !this.ctx) return;
    const dest = destWrap.node;
    if (destWrap.cleanup) {
      window.setTimeout(destWrap.cleanup, 900);
    }

    switch (kind) {
      case 'punch':
        this.noise(dest, { dur: 0.09, gain: 0.16, filterType: 'bandpass', freq: 2100, endFreq: 480, q: 1.4 });
        this.tone(dest, { freq: 175, endFreq: 52, dur: 0.1, type: 'triangle', gain: 0.18, distort: true });
        break;

      case 'cleave':
        [0, 0.032].forEach((d, idx) => {
          this.noise(dest, {
            dur: 0.1,
            delay: d,
            gain: 0.14 - idx * 0.02,
            filterType: 'highpass',
            freq: 2400 + idx * 600,
            endFreq: 900,
          });
          this.tone(dest, {
            freq: 1350 + idx * 280,
            endFreq: 420,
            dur: 0.09,
            delay: d,
            type: 'triangle',
            gain: 0.08,
          });
        });
        break;

      case 'blade': {
        this.stopBlade();
        const bus = this.ctx.createGain();
        bus.gain.setValueAtTime(1.0, this.ctx.currentTime);
        bus.connect(dest);
        this.activeBladeGain = bus;

        const n1 = this.noise(bus, { dur: 0.09, gain: 0.06, filterType: 'highpass', freq: 3200, endFreq: 1300 });
        const t1 = this.tone(bus, { freq: 1620, endFreq: 940, dur: 0.09, type: 'triangle', gain: 0.04 });
        const nodes: AudioScheduledSourceNode[] = [];
        if (n1) nodes.push(n1);
        if (t1) nodes.push(t1);
        this.activeBladeNodes = nodes;
        break;
      }

      case 'heavy':
        this.noise(dest, { dur: 0.2, gain: 0.22, filterType: 'lowpass', freq: 1400, endFreq: 220 });
        this.tone(dest, { freq: 130, endFreq: 34, dur: 0.22, type: 'triangle', gain: 0.24, distort: true });
        this.tone(dest, { freq: 68, endFreq: 28, dur: 0.24, delay: 0.01, type: 'sine', gain: 0.24 });
        break;

      case 'hit':
        this.noise(dest, { dur: 0.09, gain: 0.2, filterType: 'bandpass', freq: 1500, endFreq: 420 });
        this.tone(dest, { freq: 150, endFreq: 44, dur: 0.12, type: 'triangle', gain: 0.22, distort: true });
        break;

      case 'hit_heavy':
        this.noise(dest, { dur: 0.22, gain: 0.26, filterType: 'lowpass', freq: 2000, endFreq: 260 });
        this.tone(dest, { freq: 120, endFreq: 30, dur: 0.26, type: 'triangle', gain: 0.26, distort: true });
        this.tone(dest, { freq: 58, endFreq: 26, dur: 0.28, type: 'sine', gain: 0.28 });
        break;

      case 'block':
        this.noise(dest, { dur: 0.07, gain: 0.12, filterType: 'bandpass', freq: 2200, q: 2.6 });
        this.tone(dest, { freq: 580, endFreq: 340, dur: 0.1, type: 'triangle', gain: 0.14 });
        break;

      case 'blackflash':
        this.tone(dest, { freq: 190, endFreq: 28, dur: 0.42, type: 'sawtooth', gain: 0.28, distort: true });
        this.tone(dest, { freq: 82, endFreq: 24, dur: 0.46, delay: 0.015, type: 'sine', gain: 0.32 });
        this.noise(dest, { dur: 0.26, gain: 0.26, filterType: 'bandpass', freq: 2400, endFreq: 300, q: 0.9 });
        break;

      case 'dash':
        this.noise(dest, { dur: 0.14, gain: 0.14, filterType: 'bandpass', freq: 3000, endFreq: 450, q: 1.4 });
        this.tone(dest, { freq: 520, endFreq: 160, dur: 0.12, type: 'sine', gain: 0.1 });
        break;

      case 'jump':
        this.noise(dest, { dur: 0.09, gain: 0.09, filterType: 'bandpass', freq: 800, endFreq: 1700, q: 1.2 });
        this.tone(dest, { freq: 160, endFreq: 320, dur: 0.08, type: 'sine', gain: 0.08 });
        break;

      case 'double_jump':
        this.noise(dest, { dur: 0.1, gain: 0.1, filterType: 'highpass', freq: 1400, endFreq: 2600 });
        this.tone(dest, { freq: 300, endFreq: 620, dur: 0.09, type: 'triangle', gain: 0.09 });
        break;

      case 'land':
        this.noise(dest, { dur: 0.07, gain: 0.08, filterType: 'lowpass', freq: 420, endFreq: 140 });
        this.tone(dest, { freq: 90, endFreq: 42, dur: 0.07, type: 'sine', gain: 0.1 });
        break;

      case 'projectile':
        this.tone(dest, { freq: 210, endFreq: 580, dur: 0.18, type: 'triangle', gain: 0.14 });
        this.noise(dest, { dur: 0.16, gain: 0.12, filterType: 'bandpass', freq: 1600, endFreq: 700 });
        break;

      case 'proj_red':
        this.tone(dest, { freq: 240, endFreq: 780, dur: 0.18, type: 'triangle', gain: 0.16, distort: true });
        this.tone(dest, { freq: 110, endFreq: 45, dur: 0.16, type: 'sine', gain: 0.18 });
        break;

      case 'proj_blue':
        this.tone(dest, { freq: 440, endFreq: 130, dur: 0.26, type: 'sine', gain: 0.16 });
        this.tone(dest, { freq: 220, endFreq: 95, dur: 0.26, type: 'triangle', gain: 0.12 });
        break;

      case 'purple_charge':
        this.tone(dest, {
          freq: 110,
          endFreq: 420,
          dur: 0.65,
          type: 'triangle',
          gain: 0.12,
          filterType: 'lowpass',
          filterFreq: 400,
          filterEnd: 2200,
        });
        break;

      case 'purple_release':
        this.tone(dest, { freq: 150, endFreq: 34, dur: 0.52, type: 'sawtooth', gain: 0.26, distort: true });
        this.noise(dest, { dur: 0.42, gain: 0.22, filterType: 'lowpass', freq: 2800, endFreq: 320 });
        break;

      case 'proj_fuga':
        this.tone(dest, { freq: 480, endFreq: 180, dur: 0.22, type: 'triangle', gain: 0.15, distort: true });
        this.noise(dest, { dur: 0.3, gain: 0.18, filterType: 'lowpass', freq: 1800, endFreq: 340 });
        break;

      case 'proj_blood':
        this.noise(dest, { dur: 0.18, gain: 0.18, filterType: 'bandpass', freq: 2600, endFreq: 900, q: 2.0 });
        this.tone(dest, { freq: 720, endFreq: 210, dur: 0.16, type: 'triangle', gain: 0.14 });
        break;

      case 'proj_heart':
        this.tone(dest, { freq: 740, endFreq: 1120, dur: 0.13, type: 'sine', gain: 0.12 });
        this.tone(dest, { freq: 980, endFreq: 1480, dur: 0.12, delay: 0.03, type: 'triangle', gain: 0.08 });
        break;

      case 'love_beam':
        this.tone(dest, { freq: 520, endFreq: 980, dur: 0.28, type: 'triangle', gain: 0.16 });
        this.tone(dest, { freq: 260, endFreq: 680, dur: 0.32, type: 'sine', gain: 0.18 });
        this.noise(dest, { dur: 0.24, gain: 0.12, filterType: 'bandpass', freq: 2400, endFreq: 1100 });
        break;

      case 'heal':
        this.tone(dest, { freq: 523.25, endFreq: 659.25, dur: 0.16, type: 'sine', gain: 0.14 });
        this.tone(dest, { freq: 659.25, endFreq: 783.99, dur: 0.18, delay: 0.07, type: 'sine', gain: 0.14 });
        this.tone(dest, { freq: 783.99, endFreq: 1046.5, dur: 0.22, delay: 0.14, type: 'triangle', gain: 0.12 });
        break;

      case 'shadow':
        this.tone(dest, { freq: 65, endFreq: 36, dur: 0.48, type: 'triangle', gain: 0.2, filterType: 'lowpass', filterFreq: 300 });
        this.noise(dest, { dur: 0.36, gain: 0.14, filterType: 'lowpass', freq: 580, endFreq: 180 });
        break;

      case 'mahoraga_slash':
        this.tone(dest, { freq: 135, endFreq: 32, dur: 0.36, type: 'triangle', gain: 0.26, distort: true });
        this.noise(dest, { dur: 0.28, gain: 0.22, filterType: 'bandpass', freq: 1900, endFreq: 420 });
        break;

      case 'adapt':
        this.tone(dest, { freq: 620, endFreq: 930, dur: 0.16, type: 'sine', gain: 0.14 });
        this.tone(dest, { freq: 410, endFreq: 820, dur: 0.14, delay: 0.04, type: 'triangle', gain: 0.1 });
        break;

      case 'wings':
        this.noise(dest, { dur: 0.28, gain: 0.16, filterType: 'bandpass', freq: 720, endFreq: 1900, q: 0.9 });
        this.tone(dest, { freq: 240, endFreq: 520, dur: 0.24, type: 'sine', gain: 0.12 });
        break;

      case 'dog_howl':
        this.tone(dest, { freq: 290, endFreq: 480, dur: 0.14, type: 'triangle', gain: 0.14 });
        this.tone(dest, { freq: 480, endFreq: 210, dur: 0.16, delay: 0.08, type: 'sine', gain: 0.12 });
        this.noise(dest, { dur: 0.14, gain: 0.12, filterType: 'bandpass', freq: 1400, endFreq: 600 });
        break;

      case 'hawk_cry':
        this.tone(dest, { freq: 920, endFreq: 540, dur: 0.2, type: 'triangle', gain: 0.13 });
        this.noise(dest, { dur: 0.22, gain: 0.15, filterType: 'bandpass', freq: 1800, endFreq: 750, q: 1.5 });
        break;

      case 'shadow_spear':
        this.noise(dest, { dur: 0.15, gain: 0.14, filterType: 'highpass', freq: 2200, endFreq: 700 });
        this.tone(dest, { freq: 340, endFreq: 120, dur: 0.14, type: 'triangle', gain: 0.13 });
        break;

      case 'clap':
        this.noise(dest, { dur: 0.08, gain: 0.24, filterType: 'bandpass', freq: 2400, endFreq: 950, q: 1.6 });
        this.tone(dest, { freq: 920, endFreq: 310, dur: 0.09, type: 'triangle', gain: 0.16 });
        break;

      case 'ki_blast':
        this.tone(dest, { freq: 620, endFreq: 1180, dur: 0.12, type: 'triangle', gain: 0.12 });
        this.noise(dest, { dur: 0.1, gain: 0.1, filterType: 'bandpass', freq: 2200, endFreq: 900 });
        break;

      case 'kamehameha':
        this.tone(dest, { freq: 190, endFreq: 680, dur: 0.36, type: 'sawtooth', gain: 0.18, distort: true });
        this.tone(dest, { freq: 420, endFreq: 980, dur: 0.34, type: 'sine', gain: 0.16 });
        this.noise(dest, { dur: 0.32, gain: 0.18, filterType: 'bandpass', freq: 2600, endFreq: 720 });
        break;

      case 'domain':
        this.tone(dest, { freq: 62, endFreq: 28, dur: 0.72, type: 'triangle', gain: 0.24, filterType: 'lowpass', filterFreq: 420 });
        this.tone(dest, { freq: 330, endFreq: 660, dur: 0.62, delay: 0.06, type: 'sine', gain: 0.12 });
        break;

      case 'clash':
        this.tone(dest, { freq: 92, endFreq: 28, dur: 0.55, type: 'triangle', gain: 0.28, distort: true });
        this.noise(dest, { dur: 0.45, gain: 0.22, filterType: 'bandpass', freq: 1700, endFreq: 320 });
        break;

      case 'break':
        this.tone(dest, { freq: 88, endFreq: 26, dur: 0.6, type: 'sawtooth', gain: 0.28, distort: true });
        this.tone(dest, { freq: 58, endFreq: 24, dur: 0.56, delay: 0.02, type: 'sine', gain: 0.3 });
        this.tone(dest, { freq: 580, endFreq: 140, dur: 0.36, delay: 0.03, type: 'triangle', gain: 0.16 });
        this.noise(dest, { dur: 0.42, gain: 0.18, filterType: 'bandpass', freq: 1000, endFreq: 240, q: 1.4 });
        break;

      case 'ko':
        this.tone(dest, { freq: 105, endFreq: 26, dur: 0.65, type: 'triangle', gain: 0.3, distort: true });
        this.noise(dest, { dur: 0.38, gain: 0.2, filterType: 'lowpass', freq: 1000, endFreq: 180 });
        break;

      case 'round_start':
        this.tone(dest, { freq: 440, endFreq: 440, dur: 0.24, type: 'triangle', gain: 0.11 });
        this.tone(dest, { freq: 880, endFreq: 880, dur: 0.28, delay: 0.05, type: 'sine', gain: 0.09 });
        break;

      case 'ui_select':
        this.tone(dest, { freq: 520, endFreq: 740, dur: 0.06, type: 'sine', gain: 0.08 });
        break;
    }
  }
}

export const audioEngine = new CombatAudioEngine();

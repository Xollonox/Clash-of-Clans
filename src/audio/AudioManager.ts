import type { GameSettings } from '../app/Settings';

export type SoundChannel = 'music' | 'sfx' | 'ui';

interface SoundRecipe {
  readonly channel: SoundChannel;
  /** Oscillator type, or `noise` for a filtered noise burst. */
  readonly kind: 'sine' | 'triangle' | 'square' | 'sawtooth' | 'noise';
  readonly startHz: number;
  readonly endHz: number;
  readonly duration: number;
  readonly gain: number;
  /** Low-pass cutoff in Hz. */
  readonly cutoff?: number;
  /** Optional second layer for body. */
  readonly layer?: Omit<SoundRecipe, 'channel' | 'layer'>;
  /** Slight random pitch variation so repeated hits do not sound mechanical. */
  readonly jitter?: number;
}

/**
 * Every sound in Clanforge Kingdoms is synthesised at runtime from these recipes.
 *
 * Nothing is sampled or imported, so the audio is original by construction, there are no asset
 * files to fail to load, and the whole soundscape costs a few kilobytes of code.
 */
const RECIPES: Readonly<Record<string, SoundRecipe>> = {
  uiHover: { channel: 'ui', kind: 'sine', startHz: 660, endHz: 720, duration: 0.05, gain: 0.12 },
  uiTap: { channel: 'ui', kind: 'triangle', startHz: 520, endHz: 380, duration: 0.09, gain: 0.3 },
  uiConfirm: {
    channel: 'ui',
    kind: 'sine',
    startHz: 520,
    endHz: 880,
    duration: 0.16,
    gain: 0.28,
    layer: { kind: 'sine', startHz: 1040, endHz: 1320, duration: 0.14, gain: 0.12 },
  },
  uiCancel: { channel: 'ui', kind: 'triangle', startHz: 420, endHz: 220, duration: 0.14, gain: 0.24 },
  uiError: { channel: 'ui', kind: 'square', startHz: 200, endHz: 150, duration: 0.22, gain: 0.2, cutoff: 900 },
  uiOpen: { channel: 'ui', kind: 'sine', startHz: 300, endHz: 620, duration: 0.13, gain: 0.2 },
  uiClose: { channel: 'ui', kind: 'sine', startHz: 620, endHz: 300, duration: 0.12, gain: 0.18 },

  collect: {
    channel: 'sfx',
    kind: 'sine',
    startHz: 780,
    endHz: 1240,
    duration: 0.18,
    gain: 0.3,
    jitter: 0.08,
    layer: { kind: 'triangle', startHz: 1560, endHz: 1960, duration: 0.12, gain: 0.1 },
  },
  buildStart: { channel: 'sfx', kind: 'noise', startHz: 900, endHz: 300, duration: 0.32, gain: 0.3, cutoff: 1400 },
  buildComplete: {
    channel: 'sfx',
    kind: 'sine',
    startHz: 440,
    endHz: 880,
    duration: 0.4,
    gain: 0.32,
    layer: { kind: 'sine', startHz: 660, endHz: 1320, duration: 0.36, gain: 0.16 },
  },
  upgradeComplete: {
    channel: 'sfx',
    kind: 'triangle',
    startHz: 520,
    endHz: 1180,
    duration: 0.5,
    gain: 0.3,
    layer: { kind: 'sine', startHz: 780, endHz: 1560, duration: 0.44, gain: 0.14 },
  },
  trainingComplete: { channel: 'sfx', kind: 'triangle', startHz: 600, endHz: 900, duration: 0.22, gain: 0.24 },
  researchComplete: {
    channel: 'sfx',
    kind: 'sine',
    startHz: 300,
    endHz: 1500,
    duration: 0.6,
    gain: 0.26,
    layer: { kind: 'triangle', startHz: 900, endHz: 1800, duration: 0.5, gain: 0.12 },
  },

  troopSelect: { channel: 'ui', kind: 'triangle', startHz: 700, endHz: 780, duration: 0.06, gain: 0.18 },
  troopDeploy: { channel: 'sfx', kind: 'noise', startHz: 1200, endHz: 400, duration: 0.2, gain: 0.26, cutoff: 2200, jitter: 0.1 },
  troopDeath: { channel: 'sfx', kind: 'noise', startHz: 500, endHz: 120, duration: 0.26, gain: 0.2, cutoff: 900, jitter: 0.15 },
  golemBreak: { channel: 'sfx', kind: 'noise', startHz: 300, endHz: 60, duration: 0.6, gain: 0.34, cutoff: 600 },

  swordSwing: { channel: 'sfx', kind: 'noise', startHz: 2400, endHz: 800, duration: 0.11, gain: 0.16, cutoff: 3200, jitter: 0.18 },
  bowRelease: { channel: 'sfx', kind: 'noise', startHz: 3000, endHz: 1200, duration: 0.09, gain: 0.13, cutoff: 4000, jitter: 0.2 },
  hammerHit: { channel: 'sfx', kind: 'noise', startHz: 700, endHz: 140, duration: 0.22, gain: 0.26, cutoff: 1100, jitter: 0.12 },
  daggerSlash: { channel: 'sfx', kind: 'noise', startHz: 3400, endHz: 1400, duration: 0.07, gain: 0.13, cutoff: 5000, jitter: 0.22 },
  shieldBash: { channel: 'sfx', kind: 'noise', startHz: 600, endHz: 180, duration: 0.18, gain: 0.22, cutoff: 1000, jitter: 0.1 },
  emberCast: { channel: 'sfx', kind: 'sawtooth', startHz: 240, endHz: 620, duration: 0.2, gain: 0.18, cutoff: 1800, jitter: 0.1 },
  lanceStrike: { channel: 'sfx', kind: 'square', startHz: 1600, endHz: 600, duration: 0.12, gain: 0.14, cutoff: 3000, jitter: 0.15 },
  mortarFire: { channel: 'sfx', kind: 'noise', startHz: 400, endHz: 90, duration: 0.3, gain: 0.28, cutoff: 700 },
  golemSmash: { channel: 'sfx', kind: 'noise', startHz: 380, endHz: 70, duration: 0.36, gain: 0.32, cutoff: 640, jitter: 0.08 },
  healPulse: { channel: 'sfx', kind: 'sine', startHz: 880, endHz: 1320, duration: 0.26, gain: 0.16 },

  cannonFire: { channel: 'sfx', kind: 'noise', startHz: 500, endHz: 100, duration: 0.24, gain: 0.26, cutoff: 800, jitter: 0.1 },
  arrowFire: { channel: 'sfx', kind: 'noise', startHz: 2800, endHz: 1000, duration: 0.08, gain: 0.1, cutoff: 4200, jitter: 0.2 },
  arcaneFire: { channel: 'sfx', kind: 'sine', startHz: 620, endHz: 260, duration: 0.22, gain: 0.16, jitter: 0.1 },
  boltFire: { channel: 'sfx', kind: 'square', startHz: 900, endHz: 220, duration: 0.2, gain: 0.16, cutoff: 2400, jitter: 0.1 },

  impactSpark: { channel: 'sfx', kind: 'noise', startHz: 3000, endHz: 900, duration: 0.07, gain: 0.1, cutoff: 5000, jitter: 0.25 },
  impactBlast: { channel: 'sfx', kind: 'noise', startHz: 600, endHz: 80, duration: 0.34, gain: 0.3, cutoff: 700, jitter: 0.1 },
  impactDust: { channel: 'sfx', kind: 'noise', startHz: 900, endHz: 200, duration: 0.16, gain: 0.14, cutoff: 1400, jitter: 0.2 },
  impactArcane: { channel: 'sfx', kind: 'sine', startHz: 1200, endHz: 400, duration: 0.24, gain: 0.16, jitter: 0.12 },

  trapTrigger: { channel: 'sfx', kind: 'square', startHz: 1400, endHz: 300, duration: 0.14, gain: 0.24, cutoff: 2600 },
  buildingDestroyed: {
    channel: 'sfx',
    kind: 'noise',
    startHz: 420,
    endHz: 70,
    duration: 0.55,
    gain: 0.34,
    cutoff: 620,
    jitter: 0.08,
  },

  countdown: { channel: 'sfx', kind: 'sine', startHz: 880, endHz: 880, duration: 0.1, gain: 0.24 },
  crestEarned: {
    channel: 'sfx',
    kind: 'sine',
    startHz: 660,
    endHz: 1320,
    duration: 0.42,
    gain: 0.3,
    layer: { kind: 'triangle', startHz: 990, endHz: 1980, duration: 0.36, gain: 0.14 },
  },
  victory: {
    channel: 'sfx',
    kind: 'sine',
    startHz: 523,
    endHz: 1046,
    duration: 0.8,
    gain: 0.32,
    layer: { kind: 'triangle', startHz: 784, endHz: 1568, duration: 0.7, gain: 0.16 },
  },
  defeat: { channel: 'sfx', kind: 'triangle', startHz: 400, endHz: 140, duration: 0.9, gain: 0.26, cutoff: 900 },
  levelUp: {
    channel: 'sfx',
    kind: 'sine',
    startHz: 440,
    endHz: 1760,
    duration: 0.6,
    gain: 0.3,
    layer: { kind: 'sine', startHz: 880, endHz: 2640, duration: 0.5, gain: 0.12 },
  },
};

export type SoundName = keyof typeof RECIPES | string;

/** Two short original loops: a calm village theme and a driving raid theme. */
interface MusicTheme {
  readonly bpm: number;
  /** Semitone offsets from the root, `null` is a rest. */
  readonly bass: readonly (number | null)[];
  readonly lead: readonly (number | null)[];
  readonly rootHz: number;
  readonly waveBass: OscillatorType;
  readonly waveLead: OscillatorType;
  readonly leadGain: number;
}

const THEMES: Readonly<Record<'village' | 'battle' | 'menu', MusicTheme>> = {
  menu: {
    bpm: 76,
    rootHz: 146.83,
    bass: [0, null, 7, null, 5, null, 3, null],
    lead: [12, 15, 19, 15, 17, 15, 12, null],
    waveBass: 'triangle',
    waveLead: 'sine',
    leadGain: 0.1,
  },
  village: {
    bpm: 88,
    rootHz: 164.81,
    bass: [0, null, 5, null, 7, null, 5, 3],
    lead: [12, 14, 16, 19, 16, 14, 12, 7],
    waveBass: 'triangle',
    waveLead: 'sine',
    leadGain: 0.085,
  },
  battle: {
    bpm: 132,
    rootHz: 110,
    bass: [0, 0, 3, 0, 5, 0, 7, 6],
    lead: [12, 15, 12, 19, 17, 15, 12, 10],
    waveBass: 'sawtooth',
    waveLead: 'square',
    leadGain: 0.055,
  },
};

/**
 * Web Audio manager with independent music / SFX / UI channels, autoplay-safe start and
 * graceful degradation when the browser blocks audio entirely.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly channelGains = new Map<SoundChannel, GainNode>();
  private noiseBuffer: AudioBuffer | null = null;
  private settings: GameSettings;
  private unlocked = false;
  private available = true;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private currentTheme: keyof typeof THEMES | null = null;
  private lastPlayedAt = new Map<string, number>();
  private suspendedByVisibility = false;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  /** Must be called from a user gesture the first time; safe to call repeatedly. */
  unlock(): void {
    if (this.unlocked || !this.available) return;
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        this.available = false;
        return;
      }
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      for (const channel of ['music', 'sfx', 'ui'] as SoundChannel[]) {
        const gain = this.ctx.createGain();
        gain.connect(this.master);
        this.channelGains.set(channel, gain);
      }
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.unlocked = true;
      this.applySettings(this.settings);
      void this.ctx.resume();
    } catch (error) {
      console.warn('[audio] unavailable', error);
      this.available = false;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic pseudo-noise so the sound design is stable between sessions.
    let seed = 0x2f6e2b1;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x3fffffff - 1) * (1 - i / length);
    }
    return buffer;
  }

  applySettings(settings: GameSettings): void {
    this.settings = settings;
    if (!this.ctx || !this.master) return;
    const master = settings.muted ? 0 : settings.masterVolume;
    this.master.gain.value = master;
    this.channelGains.get('music')!.gain.value = settings.musicVolume;
    this.channelGains.get('sfx')!.gain.value = settings.sfxVolume;
    this.channelGains.get('ui')!.gain.value = settings.uiVolume;
  }

  isReady(): boolean {
    return this.unlocked && this.ctx !== null && this.ctx.state === 'running';
  }

  play(name: SoundName, options: { throttleMs?: number; volume?: number } = {}): void {
    if (!this.unlocked || !this.ctx || this.settings.muted) return;
    const recipe = RECIPES[name as keyof typeof RECIPES];
    if (!recipe) return; // Unknown cue: silently ignore rather than throw mid-battle.
    const throttle = options.throttleMs ?? 35;
    const now = this.ctx.currentTime * 1000;
    const last = this.lastPlayedAt.get(name) ?? -Infinity;
    if (now - last < throttle) return;
    this.lastPlayedAt.set(name, now);

    try {
      this.playRecipe(recipe, recipe.channel, options.volume ?? 1);
      if (recipe.layer) this.playRecipe({ ...recipe.layer, channel: recipe.channel }, recipe.channel, options.volume ?? 1);
    } catch {
      /* a failed voice must never interrupt gameplay */
    }
  }

  private playRecipe(recipe: SoundRecipe, channel: SoundChannel, volumeScale: number): void {
    const ctx = this.ctx!;
    const destination = this.channelGains.get(channel)!;
    const start = ctx.currentTime;
    const jitter = recipe.jitter ? 1 + (Math.random() * 2 - 1) * recipe.jitter : 1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(recipe.gain * volumeScale, start + Math.min(0.02, recipe.duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + recipe.duration);

    let node: AudioNode;
    if (recipe.kind === 'noise') {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.playbackRate.value = jitter;
      source.start(start);
      source.stop(start + recipe.duration);
      node = source;
    } else {
      const osc = ctx.createOscillator();
      osc.type = recipe.kind;
      osc.frequency.setValueAtTime(recipe.startHz * jitter, start);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, recipe.endHz * jitter),
        start + recipe.duration,
      );
      osc.start(start);
      osc.stop(start + recipe.duration);
      node = osc;
    }

    if (recipe.cutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(recipe.cutoff, start);
      node.connect(filter);
      filter.connect(gain);
    } else {
      node.connect(gain);
    }
    gain.connect(destination);
  }

  /** Starts (or switches to) one of the looping themes. */
  playMusic(theme: keyof typeof THEMES): void {
    if (!this.unlocked || !this.ctx) return;
    if (this.currentTheme === theme && this.musicTimer !== null) return;
    this.stopMusic();
    this.currentTheme = theme;
    const config = THEMES[theme];
    const stepMs = (60_000 / config.bpm) / 2;
    this.musicStep = 0;
    this.musicTimer = setInterval(() => this.musicTick(config), stepMs);
    this.musicTick(config);
  }

  private musicTick(theme: MusicTheme): void {
    if (!this.ctx || this.settings.muted || this.settings.musicVolume <= 0) return;
    const channel = this.channelGains.get('music');
    if (!channel) return;
    const step = this.musicStep % theme.bass.length;
    this.musicStep += 1;

    const bassNote = theme.bass[step];
    if (bassNote !== null && bassNote !== undefined) {
      this.playNote(theme.rootHz * Math.pow(2, bassNote / 12), 0.34, 0.09, theme.waveBass, channel);
    }
    const leadNote = theme.lead[step];
    if (leadNote !== null && leadNote !== undefined) {
      this.playNote(theme.rootHz * Math.pow(2, leadNote / 12), 0.26, theme.leadGain, theme.waveLead, channel);
    }
  }

  private playNote(hz: number, duration: number, gainValue: number, wave: OscillatorType, destination: GainNode): void {
    const ctx = this.ctx!;
    const start = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = hz;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.currentTheme = null;
  }

  /** Pauses audio when the tab is hidden and resumes it when the player returns. */
  setPageVisible(visible: boolean): void {
    if (!this.ctx) return;
    if (!visible) {
      if (this.ctx.state === 'running') {
        this.suspendedByVisibility = true;
        void this.ctx.suspend();
      }
    } else if (this.suspendedByVisibility) {
      this.suspendedByVisibility = false;
      void this.ctx.resume();
    }
  }

  dispose(): void {
    this.stopMusic();
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
    this.unlocked = false;
  }
}

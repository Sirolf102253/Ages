/**
 * Sound for AGES: Iron & Aether. Effects are synthesised live with the Web
 * Audio API: gunfire, artillery, steel, sorcery and interface sounds, and an
 * ambience per world. Music is recorded nineteenth-century orchestral works
 * (see music.ts), with a slow generative score in dark modes as the fallback.
 * A shared convolution reverb and a compressor glue it together.
 */
import type { PlaneId } from '../core/data/terrain';
import { Gramophone, loadTracks, type TrackInfo } from './music';
import { isKey } from '../ui/keymap';

export type MusicMode = 'menu' | 'world0' | 'world1' | 'world2' | 'battle' | 'none';
export type Bus = 'sfx' | 'ui' | 'ambience' | 'music';

export interface Volumes {
  master: number;
  music: number;
  sfx: number;
  ambience: number;
  muted: boolean;
}

const DEFAULTS: Volumes = { master: 0.8, music: 0.45, sfx: 0.8, ambience: 0.55, muted: false };

function loadVolumes(): Volumes {
  try {
    const v = JSON.parse(localStorage.getItem('ages.audio') ?? 'null');
    if (v && typeof v === 'object') return { ...DEFAULTS, ...v };
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export class AudioEngine {
  ctx: BaseAudioContext | null = null;
  /** Rendering offline (tests): sounds play even though the context isn't "running". */
  private offline = false;
  volumes = loadVolumes();
  private master!: GainNode;
  private buses = {} as Record<Bus, GainNode>;
  private reverbIn!: GainNode;
  private noiseBuf!: AudioBuffer;
  private brownBuf!: AudioBuffer;
  private world: PlaneId | null = null;
  private battle = false;
  private ambience: { stop: () => void } | null = null;
  private musicMode: MusicMode = 'none';
  private music: { stop: () => void } | null = null;
  private gramophone: Gramophone | null = null;
  /** Told about each recorded piece as it begins. */
  onTrack: (t: TrackInfo) => void = () => {};
  private timers: number[] = [];
  private lastShot = 0;

  /** Create the context on the first user gesture (browsers require it). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.offline) void (this.ctx as AudioContext).resume().then(() => this.gramophone?.resume());
      else this.gramophone?.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.attach(new Ctor());
  }

  /** Build the mixing graph on a context (an OfflineAudioContext renders sounds for tests). */
  attach(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.offline = typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    for (const b of ['sfx', 'ui', 'ambience', 'music'] as Bus[]) {
      const g = ctx.createGain();
      g.connect(this.master);
      this.buses[b] = g;
    }
    // Reverb: a synthetic hall impulse response.
    const conv = ctx.createConvolver();
    conv.buffer = this.impulse(3.2, 2.4);
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 0.9;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.reverbIn.connect(conv).connect(wet).connect(this.master);
    this.noiseBuf = this.makeNoise(false);
    this.brownBuf = this.makeNoise(true);
    this.applyVolumes();
    if (!this.offline && typeof AudioContext !== 'undefined' && ctx instanceof AudioContext) {
      this.gramophone = new Gramophone(ctx, this.buses.music);
      this.gramophone.onTrack = (t) => this.onTrack(t);
      // A piece that can't be played hands over to the synthesized score.
      this.gramophone.onFail = (mood) => {
        if (this.musicMode === mood && !this.music) this.music = this.score(mood);
      };
      void loadTracks().then(() => this.refreshMusic());
    }
    // Restart whatever should be playing now that we can make sound.
    const mode = this.musicMode;
    this.musicMode = 'none';
    this.setMusic(mode);
    this.refreshAmbience();
  }

  setVolumes(v: Partial<Volumes>) {
    this.volumes = { ...this.volumes, ...v };
    try {
      localStorage.setItem('ages.audio', JSON.stringify(this.volumes));
    } catch {
      /* ignore */
    }
    this.applyVolumes();
  }

  toggleMute() {
    this.setVolumes({ muted: !this.volumes.muted });
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const v = this.volumes;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : v.master, t, 0.05);
    this.buses.music.gain.setTargetAtTime(v.music, t, 0.1);
    this.buses.sfx.gain.setTargetAtTime(v.sfx, t, 0.05);
    this.buses.ui.gain.setTargetAtTime(v.sfx * 0.8, t, 0.05);
    this.buses.ambience.gain.setTargetAtTime(v.ambience, t, 0.2);
  }

  // ───────────────────────── building blocks ─────────────────────────

  private makeNoise(brown: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (brown) {
          last = (last + 0.02 * w) / 1.02;
          d[i] = last * 3.5;
        } else d[i] = w;
      }
    }
    return buf;
  }

  private impulse(seconds: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const early = i < ctx.sampleRate * 0.08 && Math.random() < 0.002 ? 2 : 0;
        d[i] = ((Math.random() * 2 - 1) + early) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  /** A destination for one sound: stereo position, dry level and reverb send. */
  private out(bus: Bus, pan = 0, wet = 0.25): AudioNode {
    const ctx = this.ctx!;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.buses[bus]);
    if (wet > 0) {
      const s = ctx.createGain();
      s.gain.value = wet;
      p.connect(s).connect(this.reverbIn);
    }
    return p;
  }

  private noise(t: number, dur: number, brown = false): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = brown ? this.brownBuf : this.noiseBuf;
    src.loop = true;
    src.start(t, Math.random() * 2.5);
    src.stop(t + dur + 0.05);
    return src;
  }

  private filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx!.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** Percussive gain envelope: fast attack, exponential decay. */
  private env(t: number, attack: number, peak: number, decay: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  private tone(type: OscillatorType, freq: number, t: number, dur: number): OscillatorNode {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private ready(): BaseAudioContext | null {
    const c = this.ctx;
    return c && (c.state === 'running' || this.offline) ? c : null;
  }

  // ───────────────────────── effects ─────────────────────────

  /** A single rifle shot: a sharp crack, a thump and a rolling echo. */
  rifle(pan = 0, dist = 0, delay = 0) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const lvl = 0.9 * (1 - dist * 0.6);
    const o = this.out('sfx', pan, 0.35 + dist * 0.4);
    const n = this.noise(t, 0.3);
    const bp = this.filter('bandpass', rand(1400, 2600), 0.8);
    n.connect(bp).connect(this.env(t, 0.001, lvl, 0.09 + dist * 0.1)).connect(o);
    const lo = this.noise(t, 0.4);
    lo.connect(this.filter('lowpass', 500)).connect(this.env(t, 0.002, lvl * 0.9, 0.18)).connect(o);
    const th = this.tone('sine', 140, t, 0.2);
    th.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    th.connect(this.env(t, 0.002, lvl * 0.6, 0.12)).connect(o);
  }

  /** A ragged volley from a company of riflemen. */
  volley(pan = 0, shots = 6) {
    for (let i = 0; i < shots; i++) this.rifle(pan + rand(-0.15, 0.15), rand(0, 0.25), rand(0, 0.35));
  }

  /** A Maxim gun burst. */
  maxim(pan = 0) {
    const n = Math.floor(rand(9, 15));
    for (let i = 0; i < n; i++) this.rifle(pan, 0.15, i * 0.068 + rand(-0.006, 0.006));
  }

  /** A field gun or naval rifle firing: crack, boom and a long roll. */
  cannon(pan = 0, big = true) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('sfx', pan, 0.6);
    const lvl = big ? 1 : 0.7;
    const n = this.noise(t, 0.2);
    n.connect(this.filter('bandpass', 1800, 0.6)).connect(this.env(t, 0.001, lvl * 0.7, 0.06)).connect(o);
    const b = this.noise(t, 2.2, true);
    const lp = this.filter('lowpass', 400);
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 1.6);
    b.connect(lp).connect(this.env(t, 0.004, lvl * 1.6, big ? 1.8 : 1.0)).connect(o);
    const s = this.tone('sine', 90, t, 0.8);
    s.frequency.exponentialRampToValueAtTime(32, t + 0.6);
    s.connect(this.env(t, 0.003, lvl, 0.55)).connect(o);
    if (ctx.currentTime - this.lastShot > 0.05) this.lastShot = ctx.currentTime;
  }

  /** A shell or grenade bursting. */
  explosion(pan = 0, big = true) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('sfx', pan, 0.55);
    const s = big ? 1 : 0.65;
    const n = this.noise(t, 2.6);
    const lp = this.filter('lowpass', 3200, 0.5);
    lp.frequency.setValueAtTime(4200, t);
    lp.frequency.exponentialRampToValueAtTime(140, t + 1.4 * s);
    n.connect(lp).connect(this.env(t, 0.003, 1.3 * s, 1.6 * s)).connect(o);
    const b = this.noise(t, 2.5, true);
    b.connect(this.filter('lowpass', 160)).connect(this.env(t, 0.01, 1.8 * s, 2.0 * s)).connect(o);
    const th = this.tone('sine', 70, t, 1);
    th.frequency.exponentialRampToValueAtTime(28, t + 0.8);
    th.connect(this.env(t, 0.003, 1.0 * s, 0.7)).connect(o);
    // falling debris
    for (let i = 0; i < 8 * s; i++) {
      const dt = t + rand(0.25, 1.1);
      const d = this.noise(dt, 0.05);
      d.connect(this.filter('bandpass', rand(1500, 4000), 3)).connect(this.env(dt, 0.001, rand(0.05, 0.15), 0.04)).connect(o);
    }
  }

  /** Steel on steel: inharmonic partials, struck. */
  clash(pan = 0, heavy = false) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('sfx', pan, 0.3);
    const base = rand(380, 560) * (heavy ? 0.7 : 1);
    for (const [ratio, amp, dec] of [[1, 0.25, 0.5], [2.41, 0.18, 0.35], [3.93, 0.12, 0.25], [5.86, 0.08, 0.16]] as const) {
      const p = this.tone('sine', base * ratio * rand(0.99, 1.01), t, dec + 0.1);
      p.connect(this.env(t, 0.001, amp, dec)).connect(o);
    }
    const n = this.noise(t, 0.08);
    n.connect(this.filter('highpass', 2500)).connect(this.env(t, 0.001, 0.5, 0.04)).connect(o);
    const thud = this.noise(t, 0.2, true);
    thud.connect(this.filter('lowpass', 300)).connect(this.env(t, 0.003, 0.8, 0.12)).connect(o);
  }

  /** A blow that lands on flesh, hide or bone. */
  thud(pan = 0) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('sfx', pan, 0.15);
    const n = this.noise(t, 0.25, true);
    n.connect(this.filter('lowpass', 260)).connect(this.env(t, 0.003, 1.3, 0.16)).connect(o);
    const s = this.tone('sine', 110, t, 0.2);
    s.frequency.exponentialRampToValueAtTime(55, t + 0.15);
    s.connect(this.env(t, 0.002, 0.5, 0.14)).connect(o);
  }

  /** Sorcery, flavoured by school or projectile kind. */
  magic(kind: string, pan = 0, impact = false) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('sfx', pan, 0.7);
    if (kind === 'lightning' || kind === 'galvanism') {
      for (let i = 0; i < 14; i++) {
        const dt = t + i * rand(0.012, 0.03);
        this.noise(dt, 0.03).connect(this.filter('highpass', rand(2000, 5000))).connect(this.env(dt, 0.001, rand(0.2, 0.5), 0.02)).connect(o);
      }
      const z = this.tone('sawtooth', 1600, t, 0.4);
      z.frequency.exponentialRampToValueAtTime(90, t + 0.35);
      z.connect(this.filter('lowpass', 2400)).connect(this.env(t, 0.003, 0.25, 0.35)).connect(o);
      return;
    }
    if (kind === 'fire' || kind === 'alchemy') {
      const n = this.noise(t, 1.2);
      const bp = this.filter('bandpass', 300, 1.2);
      bp.frequency.setValueAtTime(250, t);
      bp.frequency.exponentialRampToValueAtTime(2200, t + 0.5);
      n.connect(bp).connect(this.env(t, 0.08, 0.9, 0.7)).connect(o);
      for (let i = 0; i < 10; i++) {
        const dt = t + rand(0.1, 0.9);
        this.noise(dt, 0.02).connect(this.filter('bandpass', rand(2000, 5000), 2)).connect(this.env(dt, 0.001, 0.2, 0.015)).connect(o);
      }
      return;
    }
    if (kind === 'eldritch' || kind === 'necromancy' || kind === 'mesmerism') {
      const f0 = kind === 'mesmerism' ? 220 : 55;
      for (const det of [0, 7, -5, 12]) {
        const s = this.tone(kind === 'mesmerism' ? 'triangle' : 'sawtooth', f0 * Math.pow(2, det / 12) * rand(0.99, 1.01), t, 1.8);
        const trem = ctx.createGain();
        trem.gain.value = 0.5;
        const lfo = this.tone('sine', rand(4, 9), t, 1.8);
        const lg = ctx.createGain();
        lg.gain.value = 0.5;
        lfo.connect(lg).connect(trem.gain);
        s.connect(this.filter('lowpass', 900)).connect(trem).connect(this.env(t, 0.4, 0.16, 1.3)).connect(o);
      }
      return;
    }
    if (kind === 'druidry' || kind === 'geomancy') {
      const n = this.noise(t, 1.5, kind === 'geomancy');
      n.connect(this.filter(kind === 'geomancy' ? 'lowpass' : 'bandpass', kind === 'geomancy' ? 200 : 900, 0.8)).connect(this.env(t, 0.2, 1.0, 1.1)).connect(o);
      if (kind === 'geomancy') this.thud(pan);
    }
    // aetherics / vril / light / generic: a shimmering rising chime
    const notes = impact ? [0, 4, 7] : [0, 7, 12, 16];
    const root = kind === 'vril' ? 72 : 76;
    notes.forEach((n, i) => {
      const dt = t + i * 0.06;
      const s = this.tone('sine', midi(root + n), dt, 1.4);
      const fm = this.tone('sine', midi(root + n) * 2.01, dt, 1.4);
      const fg = ctx.createGain();
      fg.gain.value = midi(root + n) * 0.6;
      fm.connect(fg).connect(s.frequency);
      s.connect(this.env(dt, 0.01, 0.12, 1.2)).connect(o);
    });
  }

  heal(pan = 0) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('sfx', pan, 0.6);
    [0, 4, 7, 12].forEach((n, i) => {
      const dt = t + i * 0.09;
      this.tone('sine', midi(79 + n), dt, 1.2).connect(this.env(dt, 0.005, 0.1, 1.0)).connect(o);
    });
  }

  /** A few marching footfalls, or hooves. */
  steps(pan = 0, hooves = false, n = 4) {
    const ctx = this.ready();
    if (!ctx) return;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + i * (hooves ? 0.11 : 0.24) + rand(0, 0.02);
      const o = this.out('sfx', pan, 0.1);
      const src = this.noise(t, 0.1);
      src.connect(this.filter('bandpass', hooves ? rand(700, 1100) : rand(350, 600), 1.4)).connect(this.env(t, 0.003, hooves ? 0.35 : 0.3, hooves ? 0.05 : 0.08)).connect(o);
    }
  }

  /** A soldier falling, or a machine breaking up. */
  fall(pan = 0, machine = false) {
    if (machine) {
      this.explosion(pan, false);
      return;
    }
    this.thud(pan);
  }

  // ───────────────────────── interface ─────────────────────────

  click() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('ui', 0, 0.05);
    this.tone('square', 1900, t, 0.03).connect(this.filter('bandpass', 1900, 4)).connect(this.env(t, 0.001, 0.08, 0.025)).connect(o);
    this.noise(t, 0.03).connect(this.filter('highpass', 4000)).connect(this.env(t, 0.001, 0.12, 0.012)).connect(o);
  }

  /** Paper being turned: modals and panels. */
  paper() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('ui', 0, 0.05);
    const n = this.noise(t, 0.3);
    const bp = this.filter('bandpass', 3500, 0.9);
    bp.frequency.setValueAtTime(2500, t);
    bp.frequency.linearRampToValueAtTime(5000, t + 0.15);
    n.connect(bp).connect(this.env(t, 0.03, 0.18, 0.14)).connect(o);
  }

  /** A struck bell: the season turns, a notice arrives. */
  bell(note = 50, level = 0.5, bus: Bus = 'ui') {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out(bus, 0, 0.7);
    const f = midi(note);
    for (const [r, a, d] of [[0.5, 0.6, 4], [1, 0.5, 3.2], [1.19, 0.3, 2.4], [1.5, 0.2, 2], [2, 0.18, 1.6], [2.74, 0.12, 1], [3.76, 0.06, 0.7]] as const) {
      this.tone('sine', f * r, t, d + 0.2).connect(this.env(t, 0.003, a * level, d)).connect(o);
    }
  }

  chime() {
    this.bell(84, 0.18);
  }

  /** A short brass-and-drum stinger: victory or defeat. */
  stinger(good: boolean) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('music', 0, 0.6);
    const chord = good ? [50, 57, 62, 66] : [50, 53, 57, 60];
    for (const n of chord) {
      for (const det of [-6, 6]) {
        const s = this.tone('sawtooth', midi(n) * Math.pow(2, det / 1200), t, 2.6);
        s.connect(this.filter('lowpass', 1400)).connect(this.env(t, 0.05, 0.07, 2.4)).connect(o);
      }
    }
    for (let i = 0; i < 3; i++) this.timpani(t + i * 0.18, 38, 0.6, o);
  }

  private timpani(t: number, note: number, level: number, o: AudioNode) {
    const s = this.tone('sine', midi(note) * 1.4, t, 1.2);
    s.frequency.exponentialRampToValueAtTime(midi(note), t + 0.08);
    s.connect(this.env(t, 0.004, level, 0.9)).connect(o);
    this.noise(t, 0.2, true).connect(this.filter('lowpass', 500)).connect(this.env(t, 0.002, level * 0.8, 0.15)).connect(o);
  }

  // ───────────────────────── ambience ─────────────────────────

  /** Which world's soundscape to play (null = none). */
  setWorld(plane: PlaneId | null) {
    this.world = plane;
    this.refreshAmbience();
  }

  setBattle(on: boolean) {
    this.battle = on;
    this.refreshAmbience();
  }

  private refreshAmbience() {
    this.ambience?.stop();
    this.ambience = null;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    const ctx = this.ctx;
    if (!ctx || this.world == null) return;
    const bus = this.buses.ambience;
    const nodes: AudioScheduledSourceNode[] = [];
    const fade = ctx.createGain();
    fade.gain.setValueAtTime(0.0001, ctx.currentTime);
    fade.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 2.5);
    fade.connect(bus);
    const loopNoise = (brown: boolean, f: BiquadFilterNode, level: number, lfoRate = 0, lfoDepth = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = brown ? this.brownBuf : this.noiseBuf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = level;
      src.connect(f).connect(g).connect(fade);
      src.start();
      nodes.push(src);
      if (lfoRate) {
        const lfo = ctx.createOscillator();
        lfo.frequency.value = lfoRate;
        const lg = ctx.createGain();
        lg.gain.value = lfoDepth;
        lfo.connect(lg).connect(f.frequency);
        lfo.start();
        nodes.push(lfo);
      }
    };
    const every = (min: number, max: number, fn: () => void) => {
      const tick = () => {
        fn();
        this.timers.push(window.setTimeout(tick, rand(min, max) * 1000));
      };
      this.timers.push(window.setTimeout(tick, rand(min * 0.3, max * 0.6) * 1000));
    };
    const w = this.world;
    if (w === 0) {
      // wind over the heath, distant guns, crows
      loopNoise(true, this.filter('bandpass', 500, 0.6), 0.5, 0.07, 260);
      loopNoise(false, this.filter('bandpass', 1800, 1.8), 0.025, 0.11, 900);
      every(14, 40, () => this.distantGuns());
      every(18, 50, () => this.crow());
      if (this.battle) every(2, 6, () => this.rifle(rand(-0.9, 0.9), 0.95));
    } else if (w === 1) {
      // the deep: rumble, drips, groans, a far-off fire
      loopNoise(true, this.filter('lowpass', 140, 0.5), 0.9, 0.05, 40);
      loopNoise(false, this.filter('bandpass', 2600, 4), 0.015, 0.3, 1200);
      every(1.2, 5, () => this.drip());
      every(16, 40, () => this.groan());
    } else {
      // the aether: an endless choir and starlight
      loopNoise(false, this.filter('highpass', 4000, 0.5), 0.02, 0.05, 1500);
      this.choirPad(fade, nodes);
      every(5, 14, () => this.sparkle());
    }
    this.ambience = {
      stop: () => {
        const t = ctx.currentTime;
        fade.gain.cancelScheduledValues(t);
        fade.gain.setTargetAtTime(0.0001, t, 0.6);
        for (const n of nodes) n.stop(t + 3);
      },
    };
  }

  private distantGuns() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('ambience', rand(-0.8, 0.8), 0.8);
    const n = Math.floor(rand(1, 4));
    for (let i = 0; i < n; i++) {
      const dt = t + i * rand(0.4, 1.4);
      this.noise(dt, 3, true).connect(this.filter('lowpass', 120)).connect(this.env(dt, 0.05, 0.9, 2.4)).connect(o);
    }
  }

  private crow() {
    const ctx = this.ready();
    if (!ctx) return;
    const pan = rand(-0.9, 0.9);
    const caws = Math.floor(rand(1, 4));
    for (let i = 0; i < caws; i++) {
      const t = ctx.currentTime + i * rand(0.35, 0.5);
      const o = this.out('ambience', pan, 0.6);
      const s = this.tone('sawtooth', rand(620, 760), t, 0.3);
      s.frequency.exponentialRampToValueAtTime(rand(420, 520), t + 0.22);
      const f1 = this.filter('bandpass', 1300, 3);
      const n = this.noise(t, 0.3);
      const ng = ctx.createGain();
      ng.gain.value = 0.3;
      n.connect(ng).connect(f1);
      s.connect(f1).connect(this.env(t, 0.02, 0.09, 0.22)).connect(o);
    }
  }

  private drip() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('ambience', rand(-1, 1), 0.9);
    const s = this.tone('sine', rand(1400, 2400), t, 0.12);
    s.frequency.exponentialRampToValueAtTime(rand(700, 1100), t + 0.08);
    s.connect(this.env(t, 0.002, rand(0.05, 0.12), 0.08)).connect(o);
  }

  private groan() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('ambience', rand(-0.6, 0.6), 0.9);
    const s = this.tone('sawtooth', rand(32, 46), t, 5);
    s.frequency.linearRampToValueAtTime(rand(28, 40), t + 4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 1.6);
    g.gain.linearRampToValueAtTime(0.0001, t + 4.8);
    s.connect(this.filter('lowpass', 220, 2)).connect(g).connect(o);
  }

  private sparkle() {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.out('ambience', rand(-1, 1), 0.95);
    const base = pick([84, 86, 88, 91, 93, 95]);
    for (let i = 0; i < 3; i++) {
      const dt = t + i * 0.12;
      this.tone('sine', midi(base + i * 5), dt, 2).connect(this.env(dt, 0.01, 0.035, 1.8)).connect(o);
    }
  }

  private choirPad(dest: AudioNode, nodes: AudioScheduledSourceNode[]) {
    const ctx = this.ctx!;
    // "Aah" formants over a slow, cold chord
    const notes = [45, 52, 57, 59, 64];
    for (const n of notes) {
      for (const det of [-8, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n) * Math.pow(2, det / 1200);
        const f1 = this.filter('bandpass', 800, 4);
        const f2 = this.filter('bandpass', 1150, 5);
        const g = ctx.createGain();
        g.gain.value = 0.012;
        o.connect(f1).connect(g);
        o.connect(f2).connect(g);
        g.connect(dest);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = rand(0.05, 0.12);
        const lg = ctx.createGain();
        lg.gain.value = 0.01;
        lfo.connect(lg).connect(g.gain);
        o.start();
        lfo.start();
        nodes.push(o, lfo);
      }
    }
  }

  // ───────────────────────── music ─────────────────────────

  setMusic(mode: MusicMode) {
    if (mode === this.musicMode) return;
    const prev = this.musicMode;
    this.musicMode = mode;
    this.music?.stop();
    this.music = null;
    const ctx = this.ctx;
    if (!ctx) return;
    if (mode === 'none') {
      this.gramophone?.stop();
      return;
    }
    if (this.gramophone?.has(mode)) {
      // Moving between worlds lets the current piece play out.
      this.gramophone.play(mode, prev.startsWith('world') && mode.startsWith('world'));
      return;
    }
    this.gramophone?.stop(1.5);
    this.music = this.score(mode);
  }

  /** The track list arrived (or the context was resumed): switch to recordings if there are any. */
  private refreshMusic() {
    const mode = this.musicMode;
    if (mode === 'none' || !this.gramophone?.has(mode)) return;
    if (this.music) {
      this.music.stop();
      this.music = null;
    }
    if (this.gramophone.currentMood() !== mode) this.gramophone.play(mode);
    else this.gramophone.resume();
  }

  /**
   * A generative score: slow string-like chords in a dark mode, a drone, a
   * sparse melody, and (in battle) a pulsing ostinato with timpani.
   */
  private score(mode: MusicMode): { stop: () => void } {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, ctx.currentTime);
    out.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 4);
    out.connect(this.buses.music);
    const send = ctx.createGain();
    send.gain.value = 0.7;
    out.connect(send).connect(this.reverbIn);
    const battle = mode === 'battle';
    // root (MIDI) and chord progressions as scale degrees in a minor or modal key
    const key = mode === 'world1' ? 33 : mode === 'world2' ? 40 : mode === 'battle' ? 38 : 38; // A1, E2, D2
    const minor = [0, 2, 3, 5, 7, 8, 10];
    const lydian = [0, 2, 4, 6, 7, 9, 11];
    const scale = mode === 'world2' ? lydian : minor;
    const progs: number[][] = mode === 'world2' ? [[0, 4, 1, 5]] : battle ? [[0, 5, 6, 4], [0, 3, 4, 0]] : [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 4]];
    const chordLen = battle ? 4.2 : mode === 'menu' ? 9 : 10.5;
    const degree = (d: number, oct = 0) => key + 12 + scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
    let next = ctx.currentTime + 0.3;
    let prog = pick(progs);
    let step = 0;
    let melodyAt = next + chordLen * 0.5;
    let melNote = 4;
    let pulseAt = next;
    let stopped = false;
    const voice = (t: number, freq: number, dur: number, level: number, type: OscillatorType, cutoff: number, attack: number) => {
      for (const det of [-7, 0, 7]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq * Math.pow(2, det / 1200);
        const lp = this.filter('lowpass', cutoff, 0.6);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(level, t + attack);
        g.gain.setValueAtTime(level, t + dur - attack * 0.6);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + attack);
        o.connect(lp).connect(g).connect(out);
        o.start(t);
        o.stop(t + dur + attack + 0.1);
      }
    };
    const pluck = (t: number, note: number, level: number) => {
      // a muted celesta / music-box tone
      const f = midi(note);
      for (const [r, a, d] of [[1, 1, 2.2], [2, 0.35, 1.2], [3, 0.12, 0.6], [4.2, 0.06, 0.3]] as const) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * r;
        const g = this.env(t, 0.004, level * a, d);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + d + 0.1);
      }
    };
    const cello = (t: number, note: number, dur: number, level: number) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midi(note);
      const vib = ctx.createOscillator();
      vib.frequency.value = 5.2;
      const vg = ctx.createGain();
      vg.gain.value = midi(note) * 0.006;
      vib.connect(vg).connect(o.frequency);
      const bp = this.filter('bandpass', midi(note) * 2.2, 0.9);
      const lp = this.filter('lowpass', 1800, 0.5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level, t + 0.35);
      g.gain.setValueAtTime(level, t + dur - 0.4);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
      o.connect(bp).connect(lp).connect(g).connect(out);
      o.start(t);
      vib.start(t);
      o.stop(t + dur + 0.7);
      vib.stop(t + dur + 0.7);
    };
    const schedule = () => {
      if (stopped) return;
      const horizon = ctx.currentTime + 1.5;
      while (next < horizon) {
        const d = prog[step % prog.length];
        // chord: root, third, fifth (+ seventh sometimes) spread over two octaves
        const tones = [degree(d, -1), degree(d + 2), degree(d + 4), degree(d + 2, 1)];
        if (Math.random() < 0.35) tones.push(degree(d + 6));
        for (const n of tones) voice(next, midi(n), chordLen, battle ? 0.028 : 0.018, 'sawtooth', battle ? 1500 : 950, battle ? 0.6 : 2.4);
        voice(next, midi(degree(d, -2)), chordLen, 0.05, 'triangle', 300, 1.5);
        if (battle) this.timpani(next, degree(d, -2) - 12, 0.5, out);
        step++;
        if (step % prog.length === 0) prog = pick(progs);
        next += chordLen;
      }
      while (melodyAt < horizon) {
        melNote += pick([-2, -1, -1, 1, 1, 2, 0, 3, -3]);
        melNote = Math.max(0, Math.min(11, melNote));
        const n = degree(melNote, 1);
        if (mode === 'world1') cello(melodyAt, n - 24, 2.4, 0.05);
        else if (battle) cello(melodyAt, n - 12, 0.9, 0.045);
        else if (Math.random() < 0.6) pluck(melodyAt, n + (mode === 'world2' ? 12 : 0), 0.05);
        else cello(melodyAt, n - 12, 2.6, 0.04);
        melodyAt += battle ? pick([0.525, 1.05]) : pick([1.3, 1.95, 2.6, 3.9, 5.2]);
      }
      if (battle) {
        while (pulseAt < horizon) {
          // driving low-string ostinato in eighths
          const d = prog[(step - 1 + prog.length) % prog.length];
          voice(pulseAt, midi(degree(d, -1)), 0.2, 0.042, 'sawtooth', 700, 0.02);
          pulseAt += 0.2625;
        }
      }
    };
    const id = window.setInterval(schedule, 250);
    schedule();
    return {
      stop: () => {
        stopped = true;
        clearInterval(id);
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t);
        out.gain.setTargetAtTime(0.0001, t, 1.2);
        window.setTimeout(() => out.disconnect(), 6000);
      },
    };
  }
}

export const audio = new AudioEngine();

/** Unlock audio on the first gesture and add click / paper sounds to the interface. */
export function installAudio() {
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  // Electron (and browsers that allow it) can start straight away.
  audio.unlock();
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest('button, .btn, .ucard, .racecard, .work-chip');
      if (el) audio.click();
    },
    { capture: true },
  );
  window.addEventListener('keydown', (e) => {
    if (isKey('mute', e.key.toLowerCase()) && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement) && !document.querySelector('.key-capture')) audio.toggleMute();
  });
}

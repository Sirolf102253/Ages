/**
 * The gramophone: recorded period music (public-domain performances of
 * nineteenth-century orchestral works, see public/music/CREDITS.md), played
 * through the music bus with crossfades. Each piece belongs to one or more
 * moods; a mood plays its pieces in shuffled order with a pause between them.
 *
 * public/music/tracks.json lists the pieces (written by tools/fetch_music.py).
 * If it is missing or a file fails to load, the synthesized score takes over.
 */

export type Mood = 'menu' | 'world0' | 'world1' | 'world2' | 'battle';

export interface TrackInfo {
  file: string;
  title: string;
  composer: string;
  performer: string;
  license: string;
  source: string;
  moods: Mood[];
  /** Loudness-normalised by the fetch tool; if not, the player levels it as it plays. */
  normalized?: boolean;
}

let manifest: TrackInfo[] | null = null;
let loading: Promise<TrackInfo[]> | null = null;

export function loadTracks(): Promise<TrackInfo[]> {
  if (manifest) return Promise.resolve(manifest);
  loading ??= fetch(`${import.meta.env.BASE_URL}music/tracks.json`)
    .then((r) => (r.ok ? (r.json() as Promise<TrackInfo[]>) : []))
    .catch(() => [] as TrackInfo[])
    .then((t) => (manifest = Array.isArray(t) ? t : []));
  return loading;
}

export function trackCount(): number {
  return manifest?.length ?? 0;
}

export function tracksFor(mood: Mood): TrackInfo[] {
  return (manifest ?? []).filter((t) => t.moods.includes(mood));
}

interface Playing {
  track: TrackInfo;
  el: HTMLAudioElement;
  gain: GainNode;
  src: MediaElementAudioSourceNode;
  /** Automatic level for files that weren't normalised. */
  level?: GainNode;
  timer?: number;
}

/** Target RMS for un-normalised recordings (about -22 dBFS). */
const TARGET_RMS = 0.08;

/** Plays recordings for a mood, moving on to the next piece when one ends. */
export class Gramophone {
  private cur: Playing | null = null;
  private mood: Mood | null = null;
  private bags = new Map<Mood, TrackInfo[]>();
  private last: TrackInfo | null = null;
  private gapTimer = 0;
  /** Between pieces: the pause is deliberate, don't fill it. */
  private resting = false;
  /** Called with each piece as it starts (for a "now playing" note). */
  onTrack: (t: TrackInfo) => void = () => {};
  /** Called if recordings can't be played, so the caller can fall back. */
  onFail: (mood: Mood) => void = () => {};

  constructor(private ctx: AudioContext, private out: AudioNode) {}

  has(mood: Mood): boolean {
    return tracksFor(mood).length > 0;
  }

  currentMood(): Mood | null {
    return this.mood;
  }

  /**
   * Switch to a mood. `keepIfFits`: if the piece playing now also belongs to
   * the new mood (or both are map moods), let it finish rather than cut it.
   */
  play(mood: Mood, keepIfFits = false) {
    const prev = this.mood;
    this.mood = mood;
    if (this.cur && keepIfFits) {
      const fits = this.cur.track.moods.includes(mood) || (prev?.startsWith('world') && mood.startsWith('world'));
      if (fits) return;
    }
    clearTimeout(this.gapTimer);
    this.resting = false;
    this.fadeOut(this.cur, prev === 'battle' || mood === 'battle' ? 1.5 : 3.5);
    this.cur = null;
    this.next(mood === 'battle' ? 0.6 : 1.2);
  }

  stop(fade = 2.5) {
    this.mood = null;
    this.resting = false;
    clearTimeout(this.gapTimer);
    this.fadeOut(this.cur, fade);
    this.cur = null;
  }

  private pick(mood: Mood): TrackInfo | null {
    let bag = this.bags.get(mood);
    if (!bag || !bag.length) {
      bag = [...tracksFor(mood)];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Don't open a fresh round with the piece that just ended.
      if (bag.length > 1 && bag[bag.length - 1] === this.last) bag.unshift(bag.pop()!);
      this.bags.set(mood, bag);
    }
    return bag.pop() ?? null;
  }

  private next(fadeIn: number) {
    const mood = this.mood;
    if (!mood) return;
    const track = this.pick(mood);
    if (!track) {
      this.onFail(mood);
      return;
    }
    const el = new Audio(`${import.meta.env.BASE_URL}music/${track.file}`);
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    const src = this.ctx.createMediaElementSource(el);
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    const p: Playing = { track, el, gain, src };
    if (track.normalized === false) {
      // Level the recording as it plays: a slow automatic gain towards a common loudness.
      const level = this.ctx.createGain();
      level.gain.value = 0.7;
      const an = this.ctx.createAnalyser();
      an.fftSize = 2048;
      src.connect(an);
      src.connect(level).connect(gain).connect(this.out);
      const buf = new Float32Array(an.fftSize);
      let ms = TARGET_RMS * TARGET_RMS;
      p.level = level;
      p.timer = window.setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const now = sum / buf.length;
        if (now < 1e-7) return; // silence between movements: hold
        ms = ms * 0.97 + now * 0.03;
        const want = Math.max(0.25, Math.min(3, TARGET_RMS / Math.sqrt(ms)));
        level.gain.setTargetAtTime(want, this.ctx.currentTime, 2.5);
      }, 250);
    } else src.connect(gain).connect(this.out);
    this.cur = p;
    this.last = track;
    el.addEventListener('ended', () => {
      if (this.cur !== p) return;
      this.disconnect(p);
      this.cur = null;
      // A breath of silence between pieces, as between records.
      const gap = mood === 'battle' ? 1500 : 6000 + Math.random() * 9000;
      this.resting = true;
      this.gapTimer = window.setTimeout(() => {
        this.resting = false;
        this.next(2);
      }, gap);
    });
    el.addEventListener('error', () => {
      if (this.cur !== p) return;
      this.disconnect(p);
      this.cur = null;
      this.onFail(mood);
    });
    void el.play().then(
      () => {
        const t = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(1, t + fadeIn);
        this.onTrack(track);
      },
      () => {
        // Autoplay refused: try again on the next unlock.
        if (this.cur === p) {
          this.disconnect(p);
          this.cur = null;
          this.bags.get(mood)?.push(track);
        }
      },
    );
  }

  /** Resume after the audio context was unlocked by a user gesture. */
  resume() {
    if (this.mood && !this.cur && !this.resting) this.next(2);
  }

  private fadeOut(p: Playing | null, secs: number) {
    if (!p) return;
    const t = this.ctx.currentTime;
    p.gain.gain.cancelScheduledValues(t);
    p.gain.gain.setValueAtTime(Math.max(0.0001, p.gain.gain.value), t);
    p.gain.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    window.setTimeout(() => this.disconnect(p), secs * 1000 + 100);
  }

  private disconnect(p: Playing) {
    if (p.timer) clearInterval(p.timer);
    p.el.pause();
    p.el.removeAttribute('src');
    p.el.load();
    try {
      p.src.disconnect();
      p.gain.disconnect();
      p.level?.disconnect();
    } catch {
      /* already gone */
    }
  }
}

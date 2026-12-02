/**
 * Dynamic resolution: lower the render scale when the game cannot hold a
 * playable frame rate, and raise it again when it can.
 *
 * It judges by the median frame over a window, so a single long frame (a
 * world being built, a battle being set up) does not count, and it ignores
 * frames while the main thread is busy with something other than drawing
 * (an AI turn thinking between frames), which would otherwise read as a slow
 * GPU and blur the picture for the rest of the session.
 */
export class ResolutionGovernor {
  /** Fraction of the native resolution to render at. */
  scale = 1;
  /** Median frames per second over the window. */
  fps = 60;
  private window: number[] = [];
  private sinceTune = 0;
  private goodStreak = 0;
  private busyDepth = 0;
  private skip = 0;

  constructor(
    /** The lowest scale allowed (lower for software rendering, where every pixel counts). */
    readonly floor = 0.7,
    /** Seconds between decisions. */
    readonly period = 1.5,
  ) {}

  /** Work on the main thread that is not drawing; frames during it are not judged. */
  beginBusy(): void {
    this.busyDepth++;
    this.window.length = 0;
  }

  endBusy(): void {
    this.busyDepth = Math.max(0, this.busyDepth - 1);
    if (this.busyDepth === 0) {
      // The frame that carries the end of the work is long too.
      this.skip = 2;
      this.window.length = 0;
      this.sinceTune = 0;
    }
  }

  get busy(): boolean {
    return this.busyDepth > 0;
  }

  /** Record a frame; returns the new scale if it changed. */
  frame(dt: number): number | null {
    if (dt <= 0 || dt > 1) return null;
    if (this.busyDepth > 0) return null;
    if (this.skip > 0) {
      this.skip--;
      return null;
    }
    this.window.push(dt);
    if (this.window.length > 60) this.window.shift();
    this.sinceTune += dt;
    if (this.window.length < 30 || this.sinceTune < this.period) return null;
    this.sinceTune = 0;
    const sorted = [...this.window].sort((a, b) => a - b);
    this.fps = 1 / sorted[sorted.length >> 1];
    let next = this.scale;
    if (this.fps < 28 && this.scale > this.floor) {
      next = Math.max(this.floor, this.scale - (this.fps < 18 ? 0.2 : 0.1));
      this.goodStreak = 0;
    } else if (this.fps >= 45 && this.scale < 1) {
      if (++this.goodStreak >= 2) {
        next = Math.min(1, this.scale + 0.1);
        this.goodStreak = 0;
      }
    } else this.goodStreak = 0;
    if (next === this.scale) return null;
    this.scale = Math.round(next * 100) / 100;
    this.window.length = 0;
    return this.scale;
  }

  /** Back to full resolution (dynamic resolution switched off, or the quality changed). */
  reset(): void {
    this.scale = 1;
    this.window.length = 0;
    this.goodStreak = 0;
    this.sinceTune = 0;
  }
}

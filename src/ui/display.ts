/**
 * Display settings: interface scale and fullscreen.
 *
 * The interface is laid out for about 1600×900 CSS pixels and scaled to the
 * window with CSS zoom on the UI layer (the 3D canvas is left alone), so at
 * 1920×1080 everything is 20% larger and the layout keeps its proportions.
 */

const SCALE_KEY = 'ages.uiScale';
const FULL_KEY = 'ages.fullscreen';

export type UiScale = 'auto' | number;
export const UI_SCALES: { value: UiScale; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 0.85, label: '85%' },
  { value: 1, label: '100%' },
  { value: 1.15, label: '115%' },
  { value: 1.3, label: '130%' },
  { value: 1.5, label: '150%' },
];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode */
  }
}

export function uiScaleSetting(): UiScale {
  const v = read(SCALE_KEY);
  const n = v == null || v === 'auto' ? NaN : Number(v);
  return Number.isFinite(n) ? n : 'auto';
}

/** The zoom actually applied for the current window size. */
export function autoScale(w = window.innerWidth, h = window.innerHeight): number {
  const z = Math.min(w / 1600, h / 900);
  return Math.round(Math.max(0.85, Math.min(1.6, z)) * 100) / 100;
}

let zoom = 1;
export function uiZoom(): number {
  return zoom;
}

export function applyUiScale(): void {
  const s = uiScaleSetting();
  zoom = s === 'auto' ? autoScale() : s;
  document.documentElement.style.setProperty('--zoom', String(zoom));
}

export function setUiScale(s: UiScale): void {
  write(SCALE_KEY, String(s));
  applyUiScale();
}

// ───────────────────────── fullscreen ─────────────────────────

interface FullscreenBridge {
  setFullScreen?(on: boolean): Promise<boolean>;
  isFullScreen?(): Promise<boolean>;
  onFullScreen?(cb: (on: boolean) => void): () => void;
}

function bridge(): FullscreenBridge | null {
  return (window as unknown as { agesDesktop?: FullscreenBridge }).agesDesktop ?? null;
}

let desktopFull = false;
const listeners = new Set<(on: boolean) => void>();

export function isFullscreen(): boolean {
  return bridge()?.setFullScreen ? desktopFull : !!document.fullscreenElement;
}

export function onFullscreenChange(cb: (on: boolean) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const notify = () => {
  for (const l of listeners) l(isFullscreen());
};

export async function setFullscreen(on: boolean): Promise<void> {
  write(FULL_KEY, on ? '1' : '0');
  const b = bridge();
  if (b?.setFullScreen) {
    desktopFull = await b.setFullScreen(on);
    notify();
    return;
  }
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    else if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* refused without a user gesture */
  }
}

export function toggleFullscreen(): Promise<void> {
  return setFullscreen(!isFullscreen());
}

/** Wire up scaling, fullscreen state and the F11 key. Call once at start-up. */
export function installDisplay(): void {
  applyUiScale();
  window.addEventListener('resize', applyUiScale);
  const b = bridge();
  if (b?.isFullScreen) {
    void b.isFullScreen().then((on) => {
      desktopFull = on;
      notify();
    });
    b.onFullScreen?.((on) => {
      desktopFull = on;
      notify();
    });
    // The desktop app handles F11 itself.
  } else {
    document.addEventListener('fullscreenchange', notify);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F11') {
        e.preventDefault();
        void toggleFullscreen();
      }
    });
    // A browser only allows fullscreen from a click: honour the saved choice on the first one.
    if (read(FULL_KEY) === '1') {
      const once = () => {
        window.removeEventListener('pointerdown', once, true);
        if (!document.fullscreenElement) void setFullscreen(true);
      };
      window.addEventListener('pointerdown', once, true);
    }
  }
}

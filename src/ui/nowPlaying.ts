/** A small card that fades in when a recorded piece begins, like a record label. */
import { audio } from '../audio/audio';
import { h } from './dom';

export function installNowPlaying(): void {
  let el: HTMLElement | null = null;
  let timer = 0;
  audio.onTrack = (t) => {
    el?.remove();
    clearTimeout(timer);
    el = h('div', { class: 'now-playing' },
      h('div', { class: 'np-label' }, 'Now playing'),
      h('div', { class: 'np-title' }, `${t.composer} — ${t.title}`),
      h('div', { class: 'np-perf' }, t.performer));
    document.getElementById('ui')?.appendChild(el);
    const mine = el;
    requestAnimationFrame(() => mine.classList.add('show'));
    timer = window.setTimeout(() => {
      mine.classList.remove('show');
      window.setTimeout(() => mine.remove(), 1200);
    }, 8000);
  };
}

/** Main menu, new game setup, load game and settings screens. */
import { RACES, RACE_IDS, type RaceId } from '../core/data/races';
import { PICK_THREADS, THREAD_INFO, THREAD_MAX, THREAD_POINTS, type Thread } from '../core/data/spells';
import { PLANES } from '../core/data/terrain';
import { PLAYER_COLORS, type NewGameOptions } from '../core/mapgen';
import { portrait } from '../render/portraits';
import type { Quality } from '../render/engine';
import { deleteSave, importSave, listSaves, loadGame, type SaveMeta } from '../game/saves';
import type { GameState } from '../core/types';
import { clear, h, hex, icon } from './dom';
import { I } from './icons';
import { openModal, type ModalHandle } from './modals';

export interface MenuHooks {
  newGame(opts: NewGameOptions): void;
  load(state: GameState): void;
  quality(): Quality;
  setQuality(q: Quality): void;
}

export const MAP_SIZES = [
  { name: 'Small', w: 36, h: 24 },
  { name: 'Medium', w: 44, h: 30 },
  { name: 'Large', w: 54, h: 36 },
];

const DIFFICULTY = ['Apprentice', 'Adept', 'Archmage'];

export function settingsModal(hooks: MenuHooks) {
  const body = h('div', { class: 'col', style: { gap: '12px' } });
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Graphics quality'), h('div', { class: 'seg' }, (['low', 'medium', 'high'] as Quality[]).map((q) => h('button', { class: `btn ${hooks.quality() === q ? 'active' : ''}`, onclick: () => { hooks.setQuality(q); render(); } }, q[0].toUpperCase() + q.slice(1))))));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Low disables shadows and anti-aliasing. High adds ambient occlusion and multisampling.'));
    body.appendChild(h('div', { class: 'sect-title' }, 'Controls'));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.7' }, html: `
      <b>Left click</b> select · <b>Right click</b> move / attack · <b>Drag</b> or <b>WASD</b> pan · <b>Wheel</b> zoom<br>
      <b>1 2 3</b> switch plane · <b>Tab</b> next army · <b>Enter</b> end turn · <b>F</b> found city · <b>Z</b> sleep<br>
      <b>R</b> research · <b>B</b> spellbook · <b>Space</b> center on selection · <b>Esc</b> menu / cancel` }));
  };
  render();
  openModal('Settings', body, [{ label: 'Close', primary: true }], { width: '520px' });
}

export function loadModal(onLoad: (s: GameState) => void) {
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  let m: ModalHandle | null = null;
  const render = () => {
    clear(body);
    const saves = listSaves();
    const list = h('div', { class: 'saves' });
    if (!saves.length) list.appendChild(h('div', { class: 'muted' }, 'No saved games in this browser yet.'));
    for (const s of saves) list.appendChild(saveRow(s));
    body.appendChild(list);
    const file = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } }) as HTMLInputElement;
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const st = await importSave(f);
        m?.close();
        onLoad(st);
      } catch (e) {
        body.appendChild(h('div', { class: 'bad' }, (e as Error).message));
      }
    });
    body.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => file.click() }, 'Import save file…'), file));
  };
  const saveRow = (s: SaveMeta) =>
    h(
      'div',
      { class: 'saveitem' },
      h('div', { class: 'col', style: { gap: '2px', flex: '1' } }, h('b', null, s.name), h('span', { class: 'muted', style: { fontSize: '11px' } }, `${s.race} · Turn ${s.turn} · ${new Date(s.date).toLocaleString()}`)),
      h('button', { class: 'btn primary small', onclick: () => {
        const st = loadGame(s.slot);
        if (st) {
          m?.close();
          onLoad(st);
        }
      } }, 'Load'),
      h('button', { class: 'btn small danger', onclick: () => { deleteSave(s.slot); render(); } }, icon(I.close)),
    );
  render();
  m = openModal('Load Game', body, [], { width: '560px' });
}

function randomThreads(rng: () => number): Record<string, number> {
  const t: Record<string, number> = {};
  let left = THREAD_POINTS;
  while (left > 0) {
    const th = PICK_THREADS[Math.floor(rng() * PICK_THREADS.length)];
    if ((t[th] ?? 0) >= THREAD_MAX) continue;
    t[th] = (t[th] ?? 0) + 1;
    left--;
  }
  return t;
}

const AI_NAMES = ['Morvaine', 'Grimhal Stonevein', 'Sylune', 'Pyrrhax', 'Ithelda', 'Corvane', 'Thessaly', 'Ondrak', 'Velis Moonthread', 'Kael Ashborn'];

export function newGameScreen(hooks: MenuHooks) {
  const cfg = {
    name: 'Aurelian',
    race: 'aldermen' as RaceId,
    threads: { ember: 2, bloom: 2, gale: 1 } as Record<string, number>,
    rivals: 3,
    difficulty: 1 as 0 | 1 | 2,
    size: 1,
    seed: Math.floor(Math.random() * 1e6),
    color: 0,
  };
  const body = h('div', { class: 'setup' });
  let m: ModalHandle | null = null;
  const render = () => {
    clear(body);
    const left = h('div', { class: 'col', style: { gap: '12px' } });
    left.appendChild(h('div', { class: 'field' }, h('label', null, 'Ascendant name'), (() => {
      const inp = h('input', { type: 'text', value: cfg.name, maxlength: '24' }) as HTMLInputElement;
      inp.addEventListener('input', () => (cfg.name = inp.value));
      return inp;
    })()));
    const cards = h('div', { class: 'racecards' });
    for (const r of RACE_IDS) {
      cards.appendChild(h('div', { class: `racecard ${cfg.race === r ? 'sel' : ''}`, onclick: () => { cfg.race = r; render(); } }, h('img', { src: portrait('ascendant', PLAYER_COLORS[cfg.color], r) }), h('div', null, RACES[r].name)));
    }
    left.appendChild(h('div', { class: 'field' }, h('label', null, 'Race'), cards));
    const race = RACES[cfg.race];
    left.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.5' } }, h('b', { style: { color: 'var(--text)' } }, `${race.name} of ${PLANES[race.plane].name}. `), race.description));
    const used = Object.values(cfg.threads).reduce((a, b) => a + b, 0);
    const threads = h('div', { class: 'threads' });
    for (const th of PICK_THREADS) {
      const v = cfg.threads[th] ?? 0;
      const c = hex(THREAD_INFO[th].color);
      const pips = h('span', { class: 'pips' });
      for (let i = 0; i < THREAD_MAX; i++) pips.appendChild(h('span', { class: 'pip', style: { background: i < v ? c : 'transparent', borderColor: c } }));
      threads.appendChild(
        h(
          'div',
          { class: 'thread', title: THREAD_INFO[th].desc },
          h('span', { style: { color: c, fontWeight: '600' } }, THREAD_INFO[th].name),
          pips,
          h('button', { class: 'btn small', disabled: v <= 0, onclick: () => { cfg.threads[th] = v - 1; render(); } }, '−'),
          h('button', { class: 'btn small', disabled: v >= THREAD_MAX || used >= THREAD_POINTS, onclick: () => { cfg.threads[th] = v + 1; render(); } }, '+'),
        ),
      );
    }
    left.appendChild(h('div', { class: 'field' }, h('label', null, `Threads of magic — ${THREAD_POINTS - used} points left`), threads, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Points in a thread unlock higher-tier spells of that thread. Weave (planar) magic is open to all.')));

    const right = h('div', { class: 'col', style: { gap: '12px' } });
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Banner colour'), h('div', { class: 'row' }, PLAYER_COLORS.map((col, i) => h('button', { class: `btn icon ${cfg.color === i ? 'active' : ''}`, style: { background: hex(col) }, onclick: () => { cfg.color = i; render(); } })))));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Rival Ascendants'), h('div', { class: 'seg' }, [1, 2, 3].map((n) => h('button', { class: `btn ${cfg.rivals === n ? 'active' : ''}`, onclick: () => { cfg.rivals = n; render(); } }, String(n))))));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Difficulty'), h('div', { class: 'seg' }, DIFFICULTY.map((d, i) => h('button', { class: `btn ${cfg.difficulty === i ? 'active' : ''}`, onclick: () => { cfg.difficulty = i as 0 | 1 | 2; render(); } }, d)))));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'World size'), h('div', { class: 'seg' }, MAP_SIZES.map((s, i) => h('button', { class: `btn ${cfg.size === i ? 'active' : ''}`, onclick: () => { cfg.size = i; render(); } }, `${s.name}`)))));
    const seedInp = h('input', { type: 'number', value: String(cfg.seed), style: { flex: '1' } }) as HTMLInputElement;
    seedInp.addEventListener('input', () => (cfg.seed = Number(seedInp.value) || 1));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'World seed'), h('div', { class: 'row' }, seedInp, h('button', { class: 'btn', onclick: () => { cfg.seed = Math.floor(Math.random() * 1e6); render(); } }, 'Random'))));
    right.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.55' } }, 'Three planes share one map. Seams link them; every 12 turns a Weave Tide closes some and tears open others. Conquer or outlast every rival Ascendant to win.'));
    body.appendChild(h('div', { class: 'grid2' }, left, right));
  };
  render();
  const start = () => {
    const used = Object.values(cfg.threads).reduce((a, b) => a + b, 0);
    if (used !== THREAD_POINTS) return true;
    let r = cfg.seed;
    const rng = () => {
      r = (r * 1103515245 + 12345) % 2147483648;
      return r / 2147483648;
    };
    const others = RACE_IDS.filter((x) => x !== cfg.race);
    const pool = [...others].sort(() => rng() - 0.5);
    const names = [...AI_NAMES].sort(() => rng() - 0.5);
    const colors = PLAYER_COLORS.filter((_, i) => i !== cfg.color);
    const players: NewGameOptions['players'] = [{ name: cfg.name || 'Ascendant', race: cfg.race, isAI: false, color: PLAYER_COLORS[cfg.color], threads: cfg.threads as Partial<Record<Thread, number>> }];
    for (let i = 0; i < cfg.rivals; i++) players.push({ name: names[i], race: pool[i % pool.length], isAI: true, color: colors[i], threads: randomThreads(rng) as Partial<Record<Thread, number>> });
    const size = MAP_SIZES[cfg.size];
    m?.close();
    hooks.newGame({ seed: cfg.seed, width: size.w, height: size.h, difficulty: cfg.difficulty, players });
    return false;
  };
  m = openModal('A New Ascendant Rises', body, [
    { label: 'Begin', primary: true, onClick: start },
    { label: 'Back' },
  ], { width: 'min(1000px, 94vw)' });
}

export function mainMenu(host: HTMLElement, hooks: MenuHooks): () => void {
  const saves = listSaves();
  const latest = saves[0];
  const box = h(
    'div',
    { class: 'menu-box' },
    h('div', { class: 'logo' }, 'AGES'),
    h('div', { class: 'logo-sub' }, 'THE UNWOVEN REALMS'),
    latest
      ? h('button', { class: 'btn primary', onclick: () => { const st = loadGame(latest.slot); if (st) hooks.load(st); } }, icon(I.next), `Continue — ${latest.name}`)
      : null,
    h('button', { class: `btn ${latest ? '' : 'primary'}`, onclick: () => newGameScreen(hooks) }, icon(I.star), 'New Game'),
    h('button', { class: 'btn', onclick: () => loadModal((s) => hooks.load(s)) }, icon(I.book), 'Load Game'),
    h('button', { class: 'btn', onclick: () => settingsModal(hooks) }, icon(I.menu), 'Settings'),
    navigator.userAgent.includes('Electron') ? h('button', { class: 'btn', onclick: () => window.close() }, icon(I.close), 'Quit') : null,
  );
  const screen = h('div', { class: 'menu-screen' }, box, h('div', { class: 'menu-foot' }, 'A turn-based strategy game of sorcery, cities and planar war · v0.1'));
  host.appendChild(screen);
  return () => screen.remove();
}

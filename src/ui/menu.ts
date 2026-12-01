/** Main menu, new game setup, load game and settings screens. */
import { RACES, RACE_IDS, type RaceId } from '../core/data/races';
import { PICK_THREADS, THREAD_INFO, THREAD_MAX, THREAD_POINTS, type Thread } from '../core/data/spells';
import { PLANES } from '../core/data/terrain';
import { LANDFORMS, PLAYER_COLORS, type Landform, type NewGameOptions } from '../core/mapgen';
import { portrait } from '../render/portraits';
import type { Quality } from '../render/engine';
import { deleteSave, importSave, listSaves, loadGame, type SaveMeta } from '../game/saves';
import type { GameState } from '../core/types';
import { clear, h, hex, icon } from './dom';
import { I } from './icons';
import { openModal, type ModalHandle } from './modals';
import { audio } from '../audio/audio';
import { trackCount } from '../audio/music';
import { defaultHero } from '../core/heroGen';
import type { HeroData } from '../core/heroes';
import { hallModal, heroCreator, heroPortrait, heroSummary } from './heroes';
import { campaignsModal } from './campaign';
import { FACTION_TRAITS } from '../core/data/factions';
import { autoScale, isFullscreen, setFullscreen, setUiScale, uiScaleSetting, UI_SCALES } from './display';
import { KEY_ACTIONS, clashes, keyFor, keyLabel, resetKeys, setKey } from './keymap';
import { COLOR_NAMES, HOUSE_COLORS, colorAllowed } from '../core/colors';
import { LUMINARY_NAMES, sexOfName } from '../core/data/luminaryNames';
import { BATTLE_PACES, BattleView, setBattlePace } from '../render/battleView';
import { activeMods, checkMod } from '../core/mods';
import { installedMods, installMod, removeMod, setModEnabled } from './modStore';

export interface MenuHooks {
  newGame(opts: NewGameOptions): void;
  /** Empire mode: continue or begin. */
  empire(): void;
  load(state: GameState): void;
  quality(): Quality;
  setQuality(q: Quality): void;
  gpu(): { renderer: string; software: boolean };
  showFps(): boolean;
  setShowFps(v: boolean): void;
  dynamicResolution(): boolean;
  setDynamicResolution(v: boolean): void;
  /** The scenario list and editor. */
  scenarios(): void;
}

export const MAP_SIZES = [
  { name: 'Small', w: 36, h: 24 },
  { name: 'Medium', w: 44, h: 30 },
  { name: 'Large', w: 54, h: 36 },
];

const DIFFICULTY = ['Novice', 'Adept', 'Magus'];

export function settingsModal(hooks: MenuHooks) {
  const body = h('div', { class: 'col', style: { gap: '12px' } });
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Graphics quality'), h('div', { class: 'seg' }, (['low', 'medium', 'high'] as Quality[]).map((q) => h('button', { class: `btn ${hooks.quality() === q ? 'active' : ''}`, onclick: () => { hooks.setQuality(q); render(); } }, q[0].toUpperCase() + q.slice(1))))));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Low disables shadows, anti-aliasing and ground textures. High adds ambient occlusion, multisampling and full resolution on high-DPI screens.'));
    const toggle = (label: string, on: boolean, set: (v: boolean) => void, note: string) =>
      h('label', { class: 'toggle-row' }, h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => { set((e.target as HTMLInputElement).checked); render(); } }), h('span', null, label), h('span', { class: 'muted' }, note));
    body.appendChild(toggle('Dynamic resolution', hooks.dynamicResolution(), hooks.setDynamicResolution, 'lowers the render resolution when the frame rate drops'));
    body.appendChild(toggle('Show frame rate (F3)', hooks.showFps(), hooks.setShowFps, 'fps, resolution and graphics driver'));
    body.appendChild(h('div', { class: 'sect-title' }, 'Sound'));
    const vol = audio.volumes;
    const slider = (label: string, key: 'master' | 'music' | 'sfx' | 'ambience') =>
      h('label', { class: 'vol-row' }, h('span', null, label), h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(vol[key] * 100)), oninput: (e: Event) => audio.setVolumes({ [key]: Number((e.target as HTMLInputElement).value) / 100 }) }));
    body.appendChild(slider('Master', 'master'));
    body.appendChild(slider('Music', 'music'));
    body.appendChild(slider('Effects', 'sfx'));
    body.appendChild(slider('Ambience', 'ambience'));
    body.appendChild(toggle('Mute (M)', vol.muted, (v) => audio.setVolumes({ muted: v }), 'silence everything'));
    const n = trackCount();
    body.appendChild(h('div', { class: 'row', style: { gap: '10px', alignItems: 'center' } },
      h('span', { class: 'muted', style: { fontSize: '12px', flex: '1' } }, n ? `Music: ${n} period recordings.` : 'Music: the synthesized score. Period recordings can be downloaded.'),
      desktop()?.fetchMusic ? h('button', { class: 'btn small', onclick: () => musicModal() }, n ? 'Update music\u2026' : 'Download period music\u2026') : null));
    body.appendChild(h('div', { class: 'sect-title' }, 'Battles'));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Pace of the fighting'), h('div', { class: 'seg' }, BATTLE_PACES.map((p) => h('button', { class: `btn ${BattleView.speed === p.value ? 'active' : ''}`, onclick: () => { setBattlePace(p.value); render(); } }, p.label)))));
    body.appendChild(h('div', { class: 'sect-title' }, 'Display'));
    body.appendChild(toggle('Full screen (F11)', isFullscreen(), (v) => void setFullscreen(v).then(render), 'remembered between sessions'));
    const cur = uiScaleSetting();
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Interface scale'), h('div', { class: 'seg' }, UI_SCALES.map((o) => h('button', { class: `btn ${cur === o.value ? 'active' : ''}`, onclick: () => { setUiScale(o.value); render(); } }, o.value === 'auto' ? `Auto (${Math.round(autoScale() * 100)}%)` : o.label)))));
    const g = hooks.gpu();
    body.appendChild(h('div', { class: `gpu-line ${g.software ? 'warn' : 'muted'}` }, `Graphics driver: ${g.renderer}${g.software ? ' — software rendering, no GPU acceleration' : ''}`));
    body.appendChild(modsSection(render));
    body.appendChild(h('div', { class: 'sect-title' }, 'Keys'));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Click a key to change it, then press the new one (Esc to cancel). Left click selects, right click moves or attacks, the wheel zooms; Esc, F3 and F11 stay as they are.'));
    const clash = clashes();
    const grid = h('div', { class: 'keys-grid' });
    for (const a of KEY_ACTIONS) {
      const btn = h('button', { class: `btn small key-btn ${clash.has(a.id) ? 'clash' : ''}`, title: clash.has(a.id) ? 'Another action on the same screen uses this key' : '' }, keyLabel(keyFor(a.id)));
      btn.onclick = () => {
        btn.textContent = 'Press a key…';
        btn.classList.add('key-capture');
        const onKey = (e: KeyboardEvent) => {
          e.preventDefault();
          e.stopPropagation();
          window.removeEventListener('keydown', onKey, true);
          const k = e.key.toLowerCase();
          if (k !== 'escape' && !/^f\d+$/.test(k)) setKey(a.id, k);
          render();
        };
        window.addEventListener('keydown', onKey, true);
      };
      grid.append(h('span', { class: 'muted', style: { fontSize: '11px' } }, a.group), h('span', null, a.label), btn);
    }
    body.appendChild(grid);
    body.appendChild(h('button', { class: 'btn small', style: { alignSelf: 'flex-start' }, onclick: () => { resetKeys(); render(); } }, 'Restore the usual keys'));
  };
  render();
  openModal('Settings', body, [{ label: 'Close', primary: true }], { width: '520px' });
}

/** Do a save's mods differ from the ones running? */
function modsDiffer(saved: string[] | undefined): boolean {
  return (saved ?? []).join('|') !== activeMods().join('|');
}

/** Settings → Mods: add, switch on and off, and remove mod files (they take effect at the next start). */
function modsSection(render: () => void): HTMLElement {
  const box = h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'sect-title' }, 'Mods'));
  const mods = installedMods();
  const running = activeMods().map((x) => x.split('@')[0]);
  box.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } },
    'A mod is a JSON file that changes units, buildings or nations (see docs/MODDING.md). Changes take effect when the game next starts; saved games remember the mods they were made with.'));
  for (const im of mods) {
    const errs = checkMod(im.def);
    const on = h('input', { type: 'checkbox', checked: im.enabled, onchange: (e: Event) => { setModEnabled(im.def.id, (e.target as HTMLInputElement).checked); render(); } });
    box.appendChild(h('div', { class: 'mod-row' },
      h('label', { class: 'row', style: { gap: '8px', flex: '1', alignItems: 'flex-start' } }, on,
        h('div', { class: 'col', style: { gap: '2px' } },
          h('b', null, `${im.def.name}${im.def.version ? ` ${im.def.version}` : ''}`, running.includes(im.def.id) ? h('span', { class: 'good', style: { fontSize: '11px', marginLeft: '6px' } }, 'running') : null),
          im.def.description ? h('span', { class: 'muted', style: { fontSize: '12px' } }, im.def.description) : null,
          errs.length ? h('span', { class: 'bad', style: { fontSize: '11px' } }, errs.slice(0, 3).join(' · ')) : null)),
      h('button', { class: 'btn small danger', title: 'Remove this mod', onclick: () => { removeMod(im.def.id); render(); } }, icon(I.close))));
  }
  const file = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } }) as HTMLInputElement;
  const note = h('div', { style: { fontSize: '12px' } });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const def = JSON.parse(await f.text());
      const errs = checkMod(def);
      if (errs.length) {
        note.className = 'bad';
        note.textContent = `${f.name}: ${errs.slice(0, 4).join(' · ')}`;
        return;
      }
      installMod(def);
      render();
    } catch (e) {
      note.className = 'bad';
      note.textContent = `${f.name}: not a JSON file (${(e as Error).message})`;
    }
  });
  const changed = mods.filter((x) => x.enabled).map((x) => x.def.id).join('|') !== running.join('|');
  box.appendChild(h('div', { class: 'row', style: { gap: '8px' } },
    h('button', { class: 'btn small', onclick: () => file.click() }, 'Add a mod…'), file,
    changed ? h('button', { class: 'btn small primary', onclick: () => location.reload() }, 'Restart to apply') : null));
  box.appendChild(note);
  return box;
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
      h('div', { class: 'col', style: { gap: '2px', flex: '1' } }, h('b', null, s.name), h('span', { class: 'muted', style: { fontSize: '11px' } }, `${s.race} · Turn ${s.turn} · ${new Date(s.date).toLocaleString()}`),
        modsDiffer(s.mods) ? h('span', { class: 'warn', style: { fontSize: '11px' } }, `Made with ${s.mods?.length ? `mods: ${s.mods.join(', ')}` : 'no mods'}; running ${activeMods().length ? activeMods().join(', ') : 'none'}. It may not play the same.`) : null),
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

const AI_NAMES = ['Lord Ashcombe', 'Baroness von Steinhardt', 'Grand Duchess Irina', 'Professor Mortimer Crane', 'Neferkara', 'Dr. Septimus Holloway', 'Colonel Ezra Blackwood', 'Countess Valerie Moreau', 'Ithaqua Vale', 'Archduke Konrad Eisen'];

/** A faction's three traits, as small cards. */
export function traitList(race: RaceId): HTMLElement {
  return h('div', { class: 'traits' }, FACTION_TRAITS[race].map((t) => h('div', { class: 'trait' }, h('b', null, t.name), h('span', null, t.desc))));
}

export function newGameScreen(hooks: MenuHooks) {
  const cfg = {
    name: 'Lady Evelyn Ashgrove',
    hero: defaultHero('Lady Evelyn Ashgrove', 'albion') as HeroData,
    race: 'albion' as RaceId,
    threads: { alchemy: 2, galvanism: 2, druidry: 1 } as Record<string, number>,
    rivals: 3,
    difficulty: 1 as 0 | 1 | 2,
    size: 1,
    seed: Math.floor(Math.random() * 1e6),
    color: 3,
    landform: 'continents' as Landform | 'random',
    /** People at the table (hot-seat): the first rivals are played by people too. */
    people: 1,
  };
  const body = h('div', { class: 'setup' });
  let m: ModalHandle | null = null;
  /** Has the player named their Luminary (rather than taking the nation's default)? */
  let named = false;
  /** The banner a nation flies: its own colour if it has one, else the one chosen (if allowed). */
  const bannerFor = (r: RaceId) => {
    const own = HOUSE_COLORS[r];
    if (own != null) return own;
    const picked = PLAYER_COLORS[cfg.color];
    return colorAllowed(r, picked) ? picked : PLAYER_COLORS.find((c) => colorAllowed(r, c))!;
  };
  /** Whose colour this is, if it is a house colour. */
  const houseOf = (col: number) => (Object.keys(HOUSE_COLORS) as RaceId[]).find((r) => HOUSE_COLORS[r] === col);
  const render = () => {
    clear(body);
    const left = h('div', { class: 'col', style: { gap: '12px' } });
    const inp = h('input', { type: 'text', value: cfg.hero.name, maxlength: '28', disabled: !!cfg.hero.recordId }) as HTMLInputElement;
    inp.addEventListener('input', () => {
      cfg.hero.name = cfg.name = inp.value;
      named = true;
    });
    left.appendChild(h('div', { class: 'field' }, h('label', null, 'Your Luminary'),
      h('div', { class: 'hero-pick' }, heroPortrait(cfg.hero, 72),
        h('div', { class: 'col', style: { flex: '1', gap: '5px' } }, inp,
          h('span', { class: 'muted', style: { fontSize: '12px' } }, cfg.hero.recordId ? `${heroSummary(cfg.hero)} \u00b7 from the Hall of Heroes` : `${heroSummary(cfg.hero)} \u00b7 a stranger to the Hall`),
          h('div', { class: 'row', style: { gap: '6px' } },
            h('button', { class: 'btn small', onclick: () => heroCreator({ race: cfg.race, hero: cfg.hero.recordId ? undefined : cfg.hero, onDone: (hr) => { cfg.hero = hr; cfg.name = hr.name; named = true; render(); } }) }, 'Design a hero\u2026'),
            h('button', { class: 'btn small', onclick: () => hallModal({ race: cfg.race, pick: (rec) => { cfg.hero = structuredClone(rec.hero); cfg.name = rec.hero.name; named = true; render(); } }) }, 'From the Hall\u2026'))))));
    const cards = h('div', { class: 'racecards' });
    for (const r of RACE_IDS) {
      cards.appendChild(h('div', { class: `racecard ${cfg.race === r ? 'sel' : ''}`, onclick: () => {
        cfg.race = r;
        if (!cfg.hero.recordId) {
          // Until a name is typed, the Luminary is one of the nation's own (and looks it).
          if (!named) cfg.name = LUMINARY_NAMES[r][sexOfName(cfg.hero.name) ?? 'f'][0];
          cfg.hero = defaultHero(named ? cfg.hero.name : cfg.name, r);
        }
        render();
      } }, h('img', { src: portrait('ascendant', bannerFor(r), r) }), h('div', null, RACES[r].short)));
    }
    left.appendChild(h('div', { class: 'field' }, h('label', null, 'Faction'), cards));
    const race = RACES[cfg.race];
    left.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.5' } }, h('b', { style: { color: 'var(--text)' } }, `${race.name} \u2014 ${PLANES[race.plane].name}. `), race.description));
    left.appendChild(traitList(cfg.race));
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
    left.appendChild(h('div', { class: 'field' }, h('label', null, `Schools of the Arcana — ${THREAD_POINTS - used} points left`), threads, h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Points in a school unlock its higher-tier rituals. Aetherics, the science of the Rending, is open to every Luminary.')));

    const right = h('div', { class: 'col', style: { gap: '12px' } });
    const banner = bannerFor(cfg.race);
    const own = HOUSE_COLORS[cfg.race];
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Banner colour'),
      h('div', { class: 'row' }, PLAYER_COLORS.map((col, i) => {
        const ok = colorAllowed(cfg.race, col);
        const owner = houseOf(col);
        return h('button', {
          class: `btn icon swatch ${banner === col ? 'active' : ''}`, style: { background: hex(col) }, disabled: !ok,
          title: ok ? COLOR_NAMES[col] : owner ? `${RACES[owner].short}’s ${COLOR_NAMES[col]}` : '',
          onclick: () => { cfg.color = i; render(); },
        });
      })),
      h('div', { class: 'muted', style: { fontSize: '11px' } }, own != null
        ? `${race.short} flies ${COLOR_NAMES[own]} in every game.`
        : 'Red, blue and yellow belong to Albion, the Republic and the Electorate.')));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Rival Luminaries'), h('div', { class: 'seg' }, [1, 2, 3].map((n) => h('button', { class: `btn ${cfg.rivals === n ? 'active' : ''}`, onclick: () => { cfg.rivals = n; render(); } }, String(n))))));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'People at the table'), h('div', { class: 'seg' }, [1, 2, 3, 4].filter((n) => n <= cfg.rivals + 1).map((n) => h('button', { class: `btn ${cfg.people === n ? 'active' : ''}`, title: n > 1 ? 'Hot-seat: take turns at this machine' : 'One player against the AI', onclick: () => { cfg.people = n; render(); } }, n === 1 ? 'Just me' : String(n))))));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Difficulty'), h('div', { class: 'seg' }, DIFFICULTY.map((d, i) => h('button', { class: `btn ${cfg.difficulty === i ? 'active' : ''}`, onclick: () => { cfg.difficulty = i as 0 | 1 | 2; render(); } }, d)))));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'World size'), h('div', { class: 'seg' }, MAP_SIZES.map((s, i) => h('button', { class: `btn ${cfg.size === i ? 'active' : ''}`, onclick: () => { cfg.size = i; render(); } }, `${s.name}`)))));
    const lfSel = h('select', { style: { flex: '1' }, onchange: (e: Event) => { cfg.landform = (e.target as HTMLSelectElement).value as Landform | 'random'; render(); } },
      ...(['random', ...Object.keys(LANDFORMS)] as (Landform | 'random')[]).map((k) => h('option', { value: k, selected: cfg.landform === k }, k === 'random' ? 'Any (by the seed)' : LANDFORMS[k].name)));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'Lie of the land'), lfSel, h('div', { class: 'muted', style: { fontSize: '11px' } }, cfg.landform === 'random' ? 'Chosen by the world seed.' : LANDFORMS[cfg.landform].desc)));
    const seedInp = h('input', { type: 'number', value: String(cfg.seed), style: { flex: '1' } }) as HTMLInputElement;
    seedInp.addEventListener('input', () => (cfg.seed = Number(seedInp.value) || 1));
    right.appendChild(h('div', { class: 'field' }, h('label', null, 'World seed'), h('div', { class: 'row' }, seedInp, h('button', { class: 'btn', onclick: () => { cfg.seed = Math.floor(Math.random() * 1e6); render(); } }, 'Random'))));
    right.appendChild(h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.55' } }, 'The Surface, the Hollow Earth and the Aether share one map, joined by Rifts. Every three years an Aetheric Conjunction closes some Rifts and tears open others. Conquer or outlast every rival Luminary to win.'));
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
    // Each rival is a Luminary of their own nation, lady or gentleman.
    const taken = new Set([cfg.hero.name.trim()]);
    const rivalName = (race: RaceId) => {
      const set = LUMINARY_NAMES[race];
      const all = rng() < 0.5 ? [...set.f, ...set.m] : [...set.m, ...set.f];
      const n = all.find((x) => !taken.has(x)) ?? AI_NAMES.find((x) => !taken.has(x)) ?? RACES[race].name;
      taken.add(n);
      return n;
    };
    const mine = bannerFor(cfg.race);
    // Rivals settle their own colours in the game (the house nations keep theirs).
    const colors = PLAYER_COLORS.filter((c) => c !== mine);
    const name = cfg.hero.name.trim() || 'The Luminary';
    const players: NewGameOptions['players'] = [{ name, race: cfg.race, isAI: false, color: mine, threads: cfg.threads as Partial<Record<Thread, number>>, hero: { ...cfg.hero, name } }];
    for (let i = 0; i < cfg.rivals; i++) players.push({ name: rivalName(pool[i % pool.length]), race: pool[i % pool.length], isAI: i + 1 >= Math.min(cfg.people, cfg.rivals + 1), color: colors[i], threads: randomThreads(rng) as Partial<Record<Thread, number>> });
    const size = MAP_SIZES[cfg.size];
    m?.close();
    const forms = Object.keys(LANDFORMS) as Landform[];
    const landform = cfg.landform === 'random' ? forms[cfg.seed % forms.length] : cfg.landform;
    hooks.newGame({ seed: cfg.seed, width: size.w, height: size.h, difficulty: cfg.difficulty, players, landform });
    return false;
  };
  m = openModal('Spring, 1899', body, [
    { label: 'Begin', primary: true, onClick: start },
    { label: 'Back' },
  ], { width: 'min(1000px, calc(94 * var(--vw)))' });
}

// ───────────────────────── desktop updater ─────────────────────────

interface DesktopBridge {
  updateInfo(): Promise<{ repoDir: string | null; branch: string; usingLocalBuild: boolean; lastRepo: string | null }>;
  chooseRepo(): Promise<{ ok: boolean; repoDir?: string; error?: string }>;
  update(opts?: { clone?: boolean }): Promise<{ ok: boolean; upToDate?: boolean; before?: string; commit?: string; subject?: string; error?: string }>;
  reload(): Promise<void>;
  useBundled(): Promise<void>;
  fetchMusic?(): Promise<{ ok: boolean; error?: string }>;
  onUpdateLog(cb: (line: string) => void): () => void;
}

function desktop(): DesktopBridge | null {
  return (window as unknown as { agesDesktop?: DesktopBridge }).agesDesktop ?? null;
}

/** Pull the latest version from GitHub into the local clone, rebuild it and load it. */
function updateModal() {
  const d = desktop();
  if (!d) return;
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  const status = h('div', { class: 'update-status' });
  const logBox = h('pre', { class: 'update-log' });
  const actions = h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } });
  body.append(status, actions, logBox);
  let busy = false;
  const unhook = d.onUpdateLog((line) => {
    logBox.textContent += `${line}\n`;
    logBox.scrollTop = logBox.scrollHeight;
  });
  const button = (label: string, primary: boolean, fn: () => void) => h('button', { class: `btn ${primary ? 'primary' : ''}`, onclick: fn }, label);
  const runUpdate = async (clone: boolean) => {
    if (busy) return;
    busy = true;
    clear(actions);
    logBox.textContent = '';
    status.textContent = clone ? 'Downloading the game from GitHub…' : 'Pulling the latest version from GitHub and rebuilding…';
    const r = await d.update({ clone });
    busy = false;
    clear(actions);
    if (!r.ok) {
      status.innerHTML = `<b class="warn">Update failed.</b> ${r.error ?? ''}`;
      actions.append(button('Try again', true, () => void runUpdate(clone)));
      void refresh(false);
      return;
    }
    if (r.upToDate) {
      status.innerHTML = `You already have the latest version: <b>${r.commit}</b> — ${r.subject ?? ''}`;
      return;
    }
    status.innerHTML = `Updated ${r.before ? `from <b>${r.before}</b> ` : ''}to <b>${r.commit}</b> — ${r.subject ?? ''}`;
    actions.append(button('Load the new version', true, () => void d.reload()));
  };
  const refresh = async (showButtons = true) => {
    const info = await d.updateInfo();
    if (!showButtons) return;
    clear(actions);
    if (info.repoDir) {
      status.innerHTML = `Updates come from your local copy of the game at <b>${info.repoDir}</b> (branch ${info.branch}). This runs <code>git pull</code>, installs any new dependencies and rebuilds the game.${info.usingLocalBuild ? '' : ' Needs Node.js and git on this computer.'}`;
      actions.append(button('Update now', true, () => void runUpdate(false)), button('Use a different folder…', false, () => void choose()));
    } else {
      status.innerHTML = `No local copy of the game was found${info.lastRepo ? ` (last used: ${info.lastRepo})` : ''}. Point me at the folder where you cloned it, or let me clone it into <b>~/Ages</b>. Needs git and Node.js on this computer.`;
      actions.append(button('Choose folder…', true, () => void choose()), button('Clone into ~/Ages', false, () => void runUpdate(true)));
    }
    if (info.usingLocalBuild) actions.append(button('Go back to the bundled version', false, () => void d.useBundled()));
  };
  const choose = async () => {
    const r = await d.chooseRepo();
    if (!r.ok && r.error) status.innerHTML = `<b class="warn">${r.error}</b>`;
    else void refresh();
  };
  void refresh();
  openModal('Update to Latest Version', body, [{ label: 'Close', onClick: () => unhook() }], { width: '640px' });
}

/** Fetch the period recordings from Wikimedia Commons into the local copy, then rebuild. */
function musicModal() {
  const d = desktop();
  if (!d?.fetchMusic) return;
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  const status = h('div', { class: 'update-status', html: `Downloads about two hours of public-domain recordings (Elgar, Dvo\u0159\u00e1k, Grieg, Brahms, Mussorgsky, Holst, Verdi and more) from Wikimedia Commons into your local copy of the game, then rebuilds it. Needs Python 3; with <code>ffmpeg</code> installed the files are levelled and shrunk to about 50 MB. Takes a few minutes.` });
  const actions = h('div', { class: 'row', style: { gap: '8px' } });
  const logBox = h('pre', { class: 'update-log' });
  const unhook = d.onUpdateLog((line) => {
    logBox.textContent += `${line}\n`;
    logBox.scrollTop = logBox.scrollHeight;
  });
  const go = async () => {
    clear(actions);
    logBox.textContent = '';
    status.textContent = 'Fetching the music…';
    const r = await d.fetchMusic!();
    if (!r.ok) {
      status.innerHTML = `<b class="warn">That didn\u2019t work.</b> ${r.error ?? ''}`;
      actions.append(h('button', { class: 'btn primary', onclick: () => void go() }, 'Try again'));
      return;
    }
    status.innerHTML = 'The music is in place.';
    actions.append(h('button', { class: 'btn primary', onclick: () => void d.reload() }, 'Load the game with music'));
  };
  actions.append(h('button', { class: 'btn primary', onclick: () => void go() }, 'Download the music'));
  body.append(status, actions, logBox);
  openModal('Period Music', body, [{ label: 'Close', onClick: () => unhook() }], { width: '640px' });
}

export function mainMenu(host: HTMLElement, hooks: MenuHooks): () => void {
  const saves = listSaves();
  const latest = saves[0];
  const box = h(
    'div',
    { class: 'menu-box' },
    h('div', { class: 'logo' }, 'AGES'),
    h('div', { class: 'logo-sub' }, 'IRON & AETHER'),
    h('div', { class: 'logo-tag' }, 'Being an account of the Rending of 1889, and of the Powers that rose after it'),
    latest
      ? h('button', { class: 'btn primary', onclick: () => { const st = loadGame(latest.slot); if (st) hooks.load(st); } }, icon(I.next), `Continue — ${latest.name}`)
      : null,
    h('button', { class: `btn ${latest ? '' : 'primary'}`, onclick: () => campaignsModal(hooks) }, icon(I.flag), 'Campaign'),
    h('button', { class: 'btn', onclick: () => hooks.empire() }, icon(I.city), 'Empire'),
    h('button', { class: 'btn', onclick: () => newGameScreen(hooks) }, icon(I.star), 'New Game'),
    h('button', { class: 'btn', onclick: () => loadModal((s) => hooks.load(s)) }, icon(I.book), 'Load Game'),
    h('button', { class: 'btn', onclick: () => hooks.scenarios() }, icon(I.hammer), 'Scenarios'),
    h('button', { class: 'btn', onclick: () => hallModal({ race: 'albion' }) }, icon(I.star), 'Hall of Heroes'),
    h('button', { class: 'btn', onclick: () => settingsModal(hooks) }, icon(I.menu), 'Settings'),
    desktop() ? h('button', { class: 'btn', onclick: () => updateModal() }, icon(I.next), 'Update to Latest Version') : null,
    navigator.userAgent.includes('Electron') ? h('button', { class: 'btn', onclick: () => window.close() }, icon(I.close), 'Quit') : null,
    hooks.gpu().software
      ? h('div', { class: 'gpu-warn' }, h('b', null, 'No GPU acceleration. '), `The game is being drawn by the CPU (${hooks.gpu().renderer}), so it will be slow. Graphics quality has been set to Low. Check that your graphics drivers are installed; the README has tips.`)
      : null,
  );
  const build = typeof __BUILD__ !== 'undefined' && __BUILD__.commit ? ` · build ${__BUILD__.commit} (${__BUILD__.date})` : '';
  const screen = h('div', { class: 'menu-screen' }, box, h('div', { class: 'menu-foot' }, `A turn-based strategy game of empire, sorcery and the outer dark · 1899 · v0.4${build}`));
  host.appendChild(screen);
  return () => screen.remove();
}

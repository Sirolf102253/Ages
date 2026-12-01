/** The scenario list (play, edit, share) and the form for a new one. */
import { RACES, RACE_IDS, type RaceId } from '../core/data/races';
import { LANDFORMS, PLAYER_COLORS, createGame, type Landform } from '../core/mapgen';
import type { GameState } from '../core/types';
import type { ScenarioMeta } from '../core/scenario';
import { LUMINARY_NAMES } from '../core/data/luminaryNames';
import { HOUSE_COLORS } from '../core/colors';
import { deleteScenario, exportScenario, importScenario, listScenarios, loadScenario, newScenarioId, saveScenario } from '../game/scenarios';
import { clear, h, icon } from './dom';
import { I } from './icons';
import { openModal, type ModalHandle } from './modals';
import { MAP_SIZES } from './menu';

export interface ScenarioActions {
  play(state: GameState, meta: ScenarioMeta): void;
  edit(state: GameState, meta: ScenarioMeta): void;
}

export function scenariosModal(act: ScenarioActions): void {
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  let m: ModalHandle | null = null;
  const render = () => {
    clear(body);
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Scenarios are maps of your own making: draw the ground, place the towns and armies, set the Powers and what wins it. Share them as files.'));
    const list = h('div', { class: 'saves' });
    const all = listScenarios();
    if (!all.length) list.appendChild(h('div', { class: 'muted' }, 'No scenarios yet.'));
    for (const e of all) {
      const open = (fn: (s: GameState, meta: ScenarioMeta) => void) => () => {
        const f = loadScenario(e.id);
        if (!f) return;
        m?.close();
        fn(f.state, f.meta);
      };
      list.appendChild(h('div', { class: 'saveitem' },
        h('div', { class: 'col', style: { gap: '2px', flex: '1' } }, h('b', null, e.title),
          h('span', { class: 'muted', style: { fontSize: '11px' } }, `${e.players.split(', ').map((r) => RACES[r as RaceId]?.short ?? r).join(' · ')} · ${new Date(e.date).toLocaleString()}`)),
        h('button', { class: 'btn primary small', onclick: open(act.play) }, 'Play'),
        h('button', { class: 'btn small', onclick: open(act.edit) }, 'Edit'),
        h('button', { class: 'btn small', title: 'Save as a file to share', onclick: () => { const f = loadScenario(e.id); if (f) exportScenario(f.meta, f.state); } }, 'Export'),
        h('button', { class: 'btn small danger', title: 'Delete', onclick: () => { deleteScenario(e.id); render(); } }, icon(I.close))));
    }
    body.appendChild(list);
    const file = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } }) as HTMLInputElement;
    const note = h('div', { class: 'bad', style: { fontSize: '12px' } });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        const sc = await importScenario(f);
        const err = saveScenario(sc.meta, sc.state);
        if (err) note.textContent = err;
        render();
      } catch (e) {
        note.textContent = `${f.name}: ${(e as Error).message}`;
      }
    });
    body.appendChild(h('div', { class: 'row', style: { gap: '8px' } },
      h('button', { class: 'btn primary', onclick: () => { m?.close(); newScenarioModal(act); } }, icon(I.plus), 'New scenario…'),
      h('button', { class: 'btn', onclick: () => file.click() }, 'Import…'), file));
    body.appendChild(note);
  };
  render();
  m = openModal('Scenarios', body, [], { width: '640px' });
}

/** The ground to start from: its size and lie, and the Powers that hold it. */
export function newScenarioModal(act: ScenarioActions): void {
  const cfg = {
    title: '',
    size: 1,
    landform: 'continents' as Landform,
    seed: Math.floor(Math.random() * 1e6),
    powers: [{ race: 'albion' as RaceId, person: true }, { race: 'electorate' as RaceId, person: false }],
  };
  const body = h('div', { class: 'col', style: { gap: '10px' } });
  let m: ModalHandle | null = null;
  const render = () => {
    clear(body);
    const title = h('input', { type: 'text', value: cfg.title, placeholder: 'The scenario’s title', maxlength: '60', oninput: (e: Event) => (cfg.title = (e.target as HTMLInputElement).value) });
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Title'), title));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'World size'), h('div', { class: 'seg' }, MAP_SIZES.map((s, i) => h('button', { class: `btn ${cfg.size === i ? 'active' : ''}`, onclick: () => { cfg.size = i; render(); } }, s.name)))));
    const lf = h('select', { onchange: (e: Event) => (cfg.landform = (e.target as HTMLSelectElement).value as Landform) },
      (Object.keys(LANDFORMS) as Landform[]).map((k) => h('option', { value: k, selected: cfg.landform === k }, LANDFORMS[k].name))) as HTMLSelectElement;
    const seed = h('input', { type: 'number', value: String(cfg.seed), style: { width: '120px' }, onchange: (e: Event) => (cfg.seed = Number((e.target as HTMLInputElement).value) || 1) });
    body.appendChild(h('div', { class: 'row', style: { gap: '12px' } }, h('div', { class: 'field', style: { flex: '1' } }, h('label', null, 'Lie of the land'), lf), h('div', { class: 'field' }, h('label', null, 'Seed'), seed)));
    body.appendChild(h('div', { class: 'field' }, h('label', null, 'Powers (2 to 4)')));
    cfg.powers.forEach((p, i) => {
      const sel = h('select', { onchange: (e: Event) => { p.race = (e.target as HTMLSelectElement).value as RaceId; } }, RACE_IDS.map((r) => h('option', { value: r, selected: p.race === r }, RACES[r].name))) as HTMLSelectElement;
      body.appendChild(h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, sel,
        h('button', { class: `btn small ${p.person ? 'active' : ''}`, onclick: () => { p.person = !p.person; render(); } }, p.person ? 'Person' : 'AI'),
        cfg.powers.length > 2 ? h('button', { class: 'btn small danger', onclick: () => { cfg.powers.splice(i, 1); render(); } }, icon(I.close)) : null));
    });
    if (cfg.powers.length < 4) body.appendChild(h('button', { class: 'btn small', style: { alignSelf: 'flex-start' }, onclick: () => {
      const used = new Set(cfg.powers.map((p) => p.race));
      cfg.powers.push({ race: RACE_IDS.find((r) => !used.has(r)) ?? 'khem', person: false });
      render();
    } }, icon(I.plus), 'Add a Power'));
    body.appendChild(h('div', { class: 'muted', style: { fontSize: '12px' } }, 'A world is drawn to start from, with each Power’s capital and Luminary; reshape it in the editor.'));
  };
  render();
  m = openModal('A New Scenario', body, [
    { label: 'Draw the world', primary: true, onClick: () => {
      const size = MAP_SIZES[cfg.size];
      const free = PLAYER_COLORS.filter((c) => !Object.values(HOUSE_COLORS).includes(c));
      const state = createGame({
        seed: cfg.seed, width: size.w, height: size.h, landform: cfg.landform,
        players: cfg.powers.map((p, i) => ({ name: LUMINARY_NAMES[p.race].m[0], race: p.race, isAI: !p.person, color: HOUSE_COLORS[p.race] ?? free[i % free.length], threads: {} })),
      });
      const meta: ScenarioMeta = { id: newScenarioId(), title: cfg.title.trim(), briefing: '', objectives: [] };
      setTimeout(() => act.edit(state, meta), 30);
    } },
    { label: 'Cancel' },
  ], { width: '520px' });
  void m;
}

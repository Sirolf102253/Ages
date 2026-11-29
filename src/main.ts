import './ui/styles.css';
import { Engine } from './render/engine';
import { MapView } from './render/mapView';
import { createGame, PLAYER_COLORS } from './core/mapgen';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('view') as HTMLCanvasElement;
const engine = new Engine(canvas, (params.get('q') as 'low' | 'medium' | 'high') ?? 'medium');
const state = createGame({
  seed: Number(params.get('seed') ?? 42),
  players: [
    { name: 'Aurelia', race: 'aldermen', isAI: false, color: PLAYER_COLORS[0], threads: { ember: 2, bloom: 2, gale: 1 } },
    { name: 'Grimhal', race: 'forgebound', isAI: true, color: PLAYER_COLORS[1], threads: { stone: 3, ember: 2 } },
    { name: 'Sylune', race: 'lumari', isAI: true, color: PLAYER_COLORS[2], threads: { gale: 2, tide: 2, dusk: 1 } },
  ],
});
const view = new MapView(engine, state, 0, document.getElementById('labels')!);
if (params.get('reveal')) view.revealMap = true;
const plane = Number(params.get('plane') ?? -1);
const p = state.players[0];
const cap = state.cities[p.capitalId!];
view.updateFog();
view.sync();
const showPlane = plane >= 0 ? (plane as 0 | 1 | 2) : cap.plane;
view.showPlane(showPlane);
if (plane >= 0 && plane !== cap.plane) {
  const other = state.players.find((x) => state.cities[x.capitalId!].plane === plane);
  const c = other ? state.cities[other.capitalId!] : cap;
  view.centerOn(c.plane, c.tile, true);
} else view.centerOn(cap.plane, cap.tile, true);
engine.rig.distance = engine.rig.goalDistance = Number(params.get('zoom') ?? 18);
(window as unknown as Record<string, unknown>).__game = { engine, view, state };
engine.start();

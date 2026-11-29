import './ui/styles.css';
import { App } from './game/app';
import { createGame, PLAYER_COLORS } from './core/mapgen';
import { BattleView } from './render/battleView';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const app = new App(canvas);
const params = new URLSearchParams(location.search);
if (params.get('instant')) BattleView.instant = true;

// ?quick=1 jumps straight into a game (handy for development and screenshots).
if (params.get('quick')) {
  const state = createGame({
    seed: Number(params.get('seed') ?? 42),
    difficulty: 1,
    players: [
      { name: 'Aurelian', race: (params.get('race') as 'aldermen') ?? 'aldermen', isAI: false, color: PLAYER_COLORS[0], threads: { ember: 2, bloom: 2, gale: 1 } },
      { name: 'Grimhal', race: 'forgebound', isAI: true, color: PLAYER_COLORS[1], threads: { stone: 3, ember: 2 } },
      { name: 'Sylune', race: 'lumari', isAI: true, color: PLAYER_COLORS[2], threads: { gale: 2, tide: 2, dusk: 1 } },
      { name: 'Pyrrhax', race: 'emberkin', isAI: true, color: PLAYER_COLORS[3], threads: { ember: 3, dusk: 2 } },
    ],
  });
  app.startSession(state);
  if (params.get('reveal')) {
    app.current!.view.revealMap = true;
    app.current!.changed();
  }
} else {
  app.showMenu();
}

(window as unknown as Record<string, unknown>).__app = app;

import './ui/styles.css';
import { App } from './game/app';
import { createGame, PLAYER_COLORS } from './core/mapgen';
import { BattleView } from './render/battleView';
import type { RaceId } from './core/data/races';
import { loadFigureAssets } from './render/figureAssets';
import { preloadSurfaces } from './render/textures';
import { installAudio } from './audio/audio';
import { installDisplay } from './ui/display';
import { installNowPlaying } from './ui/nowPlaying';
import { applyMods } from './core/mods';
import { enabledMods } from './ui/modStore';

// Mods change the game's data, so they go in before anything else is made.
const skipped = applyMods(enabledMods());
for (const [id, errs] of Object.entries(skipped)) console.warn(`Mod ${id} skipped:`, errs);

installAudio();
installDisplay();
installNowPlaying();

// The Blender-built figure parts must be in memory before any unit is drawn.
await Promise.all([loadFigureAssets(), preloadSurfaces()]);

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
      { name: 'Lady Evelyn Ashgrove', race: (params.get('race') as RaceId) ?? 'albion', isAI: false, color: PLAYER_COLORS[0], threads: { alchemy: 2, galvanism: 2, druidry: 1 } },
      { name: 'Archduke Konrad Eisen', race: 'electorate', isAI: true, color: PLAYER_COLORS[1], threads: { galvanism: 3, alchemy: 2 } },
      { name: 'Grand Duchess Irina', race: 'tsardom', isAI: true, color: PLAYER_COLORS[2], threads: { mesmerism: 2, druidry: 2, necromancy: 1 } },
      { name: 'Neferkara', race: 'khem', isAI: true, color: PLAYER_COLORS[3], threads: { necromancy: 3, geomancy: 2 } },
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

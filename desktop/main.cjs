// Electron entry point: a single window running the web build, plus an
// in-game updater that pulls the latest version from your local git clone.
const { app, BrowserWindow, dialog, ipcMain, screen, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// On Linux the packaged launcher passes --no-sandbox (see afterPack.cjs).

// Use the GPU even when Chromium's driver blocklist would fall back to slow
// software rendering, and run natively on Wayland when that's the session.
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform-hint', 'auto');

const REPO_URL = 'https://github.com/Sirolf102253/Ages.git';
const BRANCH = 'claude/fantasy-strategy-game-design-deqsbw';

// ───────────────────────── settings ─────────────────────────

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}

function saveSettings(s) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
}

/** Is `dir` a clone of this game's repository? */
function isGameRepo(dir) {
  try {
    if (!fs.existsSync(path.join(dir, '.git'))) return false;
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    return pkg.name === 'ages-iron-and-aether';
  } catch {
    return false;
  }
}

/** The local clone to update: the remembered one, or a likely spot in your home folder. */
function findRepo() {
  const s = loadSettings();
  if (s.repoDir && isGameRepo(s.repoDir)) return s.repoDir;
  const home = os.homedir();
  const guesses = ['Ages', 'ages', 'AGES', 'Ages-game', 'Projects/Ages', 'projects/Ages', 'Documents/Ages', 'Desktop/Ages', 'src/Ages', 'git/Ages'];
  for (const g of guesses) {
    const d = path.join(home, g);
    if (isGameRepo(d)) return d;
  }
  return null;
}

/** The newest local web build, if the updater has produced one. */
function localBuild() {
  const s = loadSettings();
  if (!s.useLocalBuild || !s.repoDir) return null;
  const index = path.join(s.repoDir, 'dist', 'index.html');
  return fs.existsSync(index) ? index : null;
}

// ───────────────────────── commands ─────────────────────────

// Desktop launchers don't read your shell profile, so load nvm if it's there.
const PRELUDE = 'export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1; ';

function run(cmd, cwd, log) {
  return new Promise((resolve) => {
    log(`$ ${cmd}`);
    const child = spawn('bash', ['-lc', PRELUDE + cmd], { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', npm_config_yes: 'true' } });
    let out = '';
    const onData = (d) => {
      const text = d.toString();
      out += text;
      for (const line of text.split(/\r?\n/)) if (line.trim()) log(line);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (e) => {
      log(String(e));
      resolve({ code: -1, out });
    });
    child.on('close', (code) => resolve({ code, out }));
  });
}

async function capture(cmd, cwd) {
  const r = await run(cmd, cwd, () => {});
  return r.code === 0 ? r.out.trim() : '';
}

/** Pull the latest version into the clone, install dependencies if needed, and build it. */
async function update(win, cloneIfMissing) {
  const log = (line) => win.webContents.send('ages:update-log', line);
  let dir = findRepo();
  if (!dir) {
    if (!cloneIfMissing) return { ok: false, error: 'No local copy of the game was found.' };
    dir = path.join(os.homedir(), 'Ages');
    if (fs.existsSync(dir)) return { ok: false, error: `${dir} already exists but isn't a copy of the game. Choose the right folder instead.` };
    const c = await run(`git clone --branch ${BRANCH} ${REPO_URL} "${dir}"`, os.homedir(), log);
    if (c.code !== 0) return { ok: false, error: 'git clone failed. If the repository is private, sign in to GitHub on this computer first (for example with an SSH key or a credential helper), then try again.' };
  }
  const s = loadSettings();
  s.repoDir = dir;
  saveSettings(s);
  log(`Game folder: ${dir}`);

  const before = await capture('git rev-parse --short HEAD', dir);
  const branch = await capture('git rev-parse --abbrev-ref HEAD', dir);
  if (branch !== BRANCH) {
    const co = await run(`git fetch origin ${BRANCH} && git checkout ${BRANCH}`, dir, log);
    if (co.code !== 0) return { ok: false, error: `Couldn't switch the folder to the game branch (${BRANCH}). Do you have uncommitted changes there?` };
  }
  const pull = await run(`git pull --ff-only origin ${BRANCH}`, dir, log);
  if (pull.code !== 0) return { ok: false, error: 'git pull failed. Check your network, or local changes in the game folder.' };
  const after = await capture('git rev-parse --short HEAD', dir);
  const subject = await capture('git log -1 --format=%s', dir);

  const haveBuild = fs.existsSync(path.join(dir, 'dist', 'index.html'));
  if (before === after && haveBuild && s.useLocalBuild) return { ok: true, upToDate: true, commit: after, subject };

  const changed = before && before !== after ? await capture(`git diff --name-only ${before} ${after}`, dir) : '';
  if (!fs.existsSync(path.join(dir, 'node_modules')) || /package(-lock)?\.json/.test(changed)) {
    let inst = await run('npm ci --no-audit --no-fund', dir, log);
    if (inst.code !== 0) inst = await run('npm install --no-audit --no-fund', dir, log);
    if (inst.code !== 0) return { ok: false, error: 'npm install failed. Is Node.js (20.19+ or 22.12+) installed?' };
  }
  const build = await run('npx vite build', dir, log);
  if (build.code !== 0) return { ok: false, error: 'Building the game failed; see the log above.' };
  s.useLocalBuild = true;
  saveSettings(s);
  return { ok: true, upToDate: false, before, commit: after, subject };
}

// ───────────────────────── window ─────────────────────────

function createWindow() {
  const settings = loadSettings();
  const area = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width: Math.min(1920, area.width),
    height: Math.min(1080, area.height),
    fullscreen: settings.fullscreen !== false,
    minWidth: 1100,
    minHeight: 680,
    backgroundColor: '#07060a',
    title: 'AGES: Iron & Aether',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.cjs'), autoplayPolicy: 'no-user-gesture-required' },
  });
  win.once('ready-to-show', () => {
    if (!win.isFullScreen() && (area.width <= 1920 || area.height <= 1080)) win.maximize();
    win.show();
  });
  // Remember the choice, and tell the page so its settings stay in step.
  const remember = () => {
    const s = loadSettings();
    s.fullscreen = win.isFullScreen();
    saveSettings(s);
    win.webContents.send('ages:fullscreen', s.fullscreen);
  };
  win.on('enter-full-screen', remember);
  win.on('leave-full-screen', remember);
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadFile(localBuild() ?? path.join(__dirname, 'web', 'index.html'));
  // F11 toggles fullscreen.
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen());
  });
  return win;
}

ipcMain.handle('ages:update-info', () => {
  const s = loadSettings();
  return { repoDir: findRepo(), branch: BRANCH, usingLocalBuild: !!localBuild(), lastRepo: s.repoDir ?? null };
});

ipcMain.handle('ages:choose-repo', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, { title: 'Choose your copy of the Ages repository', properties: ['openDirectory'], defaultPath: os.homedir() });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  const dir = r.filePaths[0];
  if (!isGameRepo(dir)) return { ok: false, error: `${dir} isn't a copy of the game's repository.` };
  const s = loadSettings();
  s.repoDir = dir;
  saveSettings(s);
  return { ok: true, repoDir: dir };
});

/** Fetch the period music into the clone (tools/fetch_music.py) and rebuild. */
async function fetchMusic(win) {
  const log = (line) => win.webContents.send('ages:update-log', line);
  const dir = findRepo();
  if (!dir) return { ok: false, error: 'No local copy of the game was found. Use Update first to set one up.' };
  const py = await capture('command -v python3 || command -v python', dir);
  if (!py) return { ok: false, error: 'Python 3 is needed to fetch the music (sudo apt install python3).' };
  const ff = await capture('command -v ffmpeg', dir);
  if (!ff) log('ffmpeg not found: the original recordings will be used as they are (install ffmpeg for smaller, evenly levelled files).');
  const r = await run(`"${py.split('\n')[0]}" tools/fetch_music.py`, dir, log);
  if (r.code !== 0) return { ok: false, error: 'Fetching the music failed; see the log above.' };
  const build = await run('npx vite build', dir, log);
  if (build.code !== 0) return { ok: false, error: 'Rebuilding the game failed; see the log above.' };
  const s = loadSettings();
  s.useLocalBuild = true;
  saveSettings(s);
  return { ok: true };
}

ipcMain.handle('ages:fetch-music', (e) => fetchMusic(BrowserWindow.fromWebContents(e.sender)));

ipcMain.handle('ages:set-fullscreen', (e, on) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  win.setFullScreen(!!on);
  return win.isFullScreen();
});

ipcMain.handle('ages:is-fullscreen', (e) => BrowserWindow.fromWebContents(e.sender).isFullScreen());

ipcMain.handle('ages:update', (e, opts) => update(BrowserWindow.fromWebContents(e.sender), !!(opts && opts.clone)));

ipcMain.handle('ages:reload', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  win.loadFile(localBuild() ?? path.join(__dirname, 'web', 'index.html'));
});

ipcMain.handle('ages:use-bundled', (e) => {
  const s = loadSettings();
  s.useLocalBuild = false;
  saveSettings(s);
  BrowserWindow.fromWebContents(e.sender).loadFile(path.join(__dirname, 'web', 'index.html'));
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Loads a local .env file if present — lets you override ARTWORK_SERVER_URL
// (e.g. to point dev builds at a deployed backend instead of localhost:3000)
// without exporting shell variables. Must run before artworkServer.js is
// required below, since it reads process.env at module load time.
const path = require('path');
const { app, BrowserWindow, ipcMain, shell, dialog, nativeImage } = require('electron');

// Read .env from the app folder (source) or the user data folder (installed),
// not from whatever directory the app happened to be launched from.
require('dotenv').config({
  path: path.join(app.isPackaged ? app.getPath('userData') : path.join(__dirname, '..'), '.env'),
});

const fs = require('fs');
const { scanSpecificFolder } = require('./shortcutScanner');
const { fetchArtworkForName, fetchArtworkOptionsForName, fetchArtworkForUrl } = require('./artworkServer');
const { getStore } = require('./store');

const IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const isDev = process.env.NODE_ENV === 'development';
let mainWindow;
const store = getStore();

// True when Windows started this app for us via the login-item registration
// below (we pass this flag ourselves in setLoginItemSettings), or when
// Electron/macOS reports it was opened at login. Either way it means "no
// human clicked an icon" — the signal we use to jump straight into
// fullscreen Big Picture mode instead of a normal windowed launch.
function launchedAtStartup() {
  if (process.argv.includes('--autostart')) return true;
  try {
    return !!app.getLoginItemSettings().wasOpenedAtLogin;
  } catch {
    return false;
  }
}

// Covers are stored inside library.json, which is re-read often, so keep them
// small. Formats nativeImage can't decode (e.g. webp) are left as they are.
function shrink(dataUrl) {
  if (!dataUrl || dataUrl.length < 200000) return dataUrl;
  const img = nativeImage.createFromDataURL(dataUrl);
  if (img.isEmpty()) return dataUrl;
  const sized = img.getSize().width > 400 ? img.resize({ width: 400, quality: 'good' }) : img;
  const small = `data:image/jpeg;base64,${sized.toJPEG(85).toString('base64')}`;
  return small.length < dataUrl.length ? small : dataUrl;
}

// One-time cleanup of covers saved by earlier versions.
function shrinkSavedCovers() {
  const games = store.get('games', []);
  const next = games.map((g) => (g.image ? { ...g, image: shrink(g.image) } : g));
  if (next.some((g, i) => g.image !== games[i].image)) store.set('games', next);
}

function createWindow() {
  const startFullscreen = launchedAtStartup();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#050806',
    autoHideMenuBar: true,
    fullscreen: startFullscreen,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Ctrl+Q exits from anywhere.
  mainWindow.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown' && input.control && input.key.toLowerCase() === 'q') app.quit();
  });
  // Deferred so it never delays the first screen.
  mainWindow.webContents.once('did-finish-load', () => {
    mainWindow.focus(); // controllers are only read by a focused window
    setTimeout(shrinkSavedCovers, 1500);
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    if (process.env.OPEN_DEVTOOLS) mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

// Registers (or unregisters) the app to run when Windows logs in. The
// '--autostart' arg is how the freshly-launched process recognizes it was
// opened this way, so it knows to boot straight into fullscreen.
function applyAutoLaunch(enabled) {
  if (process.platform !== 'win32') return; // login-item args are Windows-only
  app.setLoginItemSettings({
    openAtLogin: enabled,
    args: enabled ? ['--autostart'] : [],
  });
}

app.whenReady().then(() => {
  // Re-assert the login-item registration on every boot so it stays correct
  // even if the user reinstalled/moved the app since last setting it.
  applyAutoLaunch(store.get('autoLaunch', false));

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ---- IPC: library management -------------------------------------------

// Re-checks only the single folder previously chosen via "+ Import folder"
// (there's no more broad Desktop/Start Menu auto-scan). If no folder has
// been imported yet, this is a no-op — the library is left untouched.
// Merges freshly-scanned shortcuts with what's already known, so favorite/
// recent metadata survives a rescan. We never touch the actual
// .lnk/.url/.gfnpc files themselves — only read them.
ipcMain.handle('library:rescan', async () => {
  const folder = store.get('scanFolder', null);
  const existing = store.get('games', []);
  if (!folder) return existing;

  const found = scanSpecificFolder(folder);
  const ignored = new Set(store.get('ignoredPaths', []));
  const existingByPath = new Map(existing.map((g) => [g.path, g]));

  const merged = found
    .filter((f) => !ignored.has(f.path))
    .map((f) => {
      const prev = existingByPath.get(f.path);
      return prev
        ? { ...f, favorite: prev.favorite, favoritedAt: prev.favoritedAt, lastPlayed: prev.lastPlayed, source: prev.source, image: prev.image, tags: prev.tags }
        : { ...f, favorite: false, favoritedAt: null, lastPlayed: null, source: 'manual', tags: [] };
    });

  // Keep every other game as-is (manually-added shortcuts, anything from
  // outside the imported folder) — a rescan only ever refreshes the one
  // folder it's tracking.
  const foundPaths = new Set(found.map((f) => f.path));
  const keepOthers = existing.filter((g) => !foundPaths.has(g.path));

  const all = [...merged, ...keepOthers];
  store.set('games', all);
  return all;
});

ipcMain.handle('library:get', () => {
  return store.get('games', []);
});

ipcMain.handle('library:addManual', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add a GeForce NOW shortcut',
    properties: ['openFile'],
    filters: [{ name: 'Shortcuts', extensions: ['lnk', 'url', 'gfnpc'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return store.get('games', []);

  const filePath = result.filePaths[0];
  const name = path.basename(filePath).replace(/\.(lnk|url|gfnpc)$/i, '');
  const games = store.get('games', []);

  if (games.some((g) => g.path === filePath)) return games; // already added

  const game = {
    id: filePath,
    name,
    path: filePath,
    ext: path.extname(filePath).toLowerCase(),
    favorite: false,
    favoritedAt: null,
    lastPlayed: null,
    source: 'manual',
    tags: [],
  };
  const updated = [...games, game];
  store.set('games', updated);
  store.set('ignoredPaths', store.get('ignoredPaths', []).filter((p) => p !== filePath));
  return updated;
});

ipcMain.handle('library:addFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose a folder of GeForce NOW shortcuts',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return store.get('games', []);

  const folder = result.filePaths[0];
  const found = scanSpecificFolder(folder);
  const games = store.get('games', []);
  const existingPaths = new Set(games.map((g) => g.path));

  const additions = found
    .filter((f) => !existingPaths.has(f.path))
    .map((f) => ({ ...f, favorite: false, favoritedAt: null, lastPlayed: null, source: 'manual', tags: [] }));

  const updated = [...games, ...additions];
  store.set('games', updated);
  const addedPaths = new Set(additions.map((a) => a.path));
  store.set('ignoredPaths', store.get('ignoredPaths', []).filter((p) => !addedPaths.has(p)));

  // Remember this as the folder future "Rescan" calls should re-check.
  store.set('scanFolder', folder);
  return updated;
});

ipcMain.handle('library:setImage', async (_e, id) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose artwork for this game',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  });
  if (result.canceled || result.filePaths.length === 0) return store.get('games', []);

  const imgPath = result.filePaths[0];
  const ext = path.extname(imgPath).toLowerCase();
  const mime = IMAGE_MIME[ext] || 'image/png';
  const dataUrl = `data:${mime};base64,${fs.readFileSync(imgPath).toString('base64')}`;

  const games = store.get('games', []).map((g) => (g.id === id ? { ...g, image: shrink(dataUrl) } : g));
  store.set('games', games);
  return games;
});

ipcMain.handle('library:remove', (_e, id) => {
  const games = store.get('games', []);
  const target = games.find((g) => g.id === id);
  const remaining = games.filter((g) => g.id !== id);
  store.set('games', remaining);

  if (target) {
    const ignored = store.get('ignoredPaths', []);
    if (!ignored.includes(target.path)) {
      store.set('ignoredPaths', [...ignored, target.path]);
    }
  }
  return remaining;
});

ipcMain.handle('library:toggleFavorite', (_e, id) => {
  const games = store.get('games', []).map((g) => {
    if (g.id !== id) return g;
    const favorite = !g.favorite;
    // Stamp when it was favorited so the UI can pin favorites to the front
    // in the order they were favorited, most-recent last-favorited kept
    // consistent even if toggled off and back on later.
    return { ...g, favorite, favoritedAt: favorite ? Date.now() : null };
  });
  store.set('games', games);
  return games;
});

ipcMain.handle('library:launch', async (_e, id) => {
  const games = store.get('games', []);
  const game = games.find((g) => g.id === id);
  if (!game) return { ok: false, error: 'Game not found', games };

  // We only ever hand the existing shortcut file to the OS to open, exactly
  // as double-clicking it would. We never modify GeForce NOW or its files.
  const errorMessage = await shell.openPath(game.path);
  if (errorMessage) {
    return { ok: false, error: errorMessage, games };
  }

  const updated = games.map((g) =>
    g.id === id ? { ...g, lastPlayed: new Date().toISOString() } : g
  );
  store.set('games', updated);
  return { ok: true, games: updated };
});

ipcMain.handle('library:setTags', (_e, id, tags) => {
  const clean = Array.from(
    new Set((tags || []).map((t) => t.trim()).filter(Boolean))
  );
  const games = store.get('games', []).map((g) =>
    g.id === id ? { ...g, tags: clean } : g
  );
  store.set('games', games);
  return games;
});

// ---- IPC: settings -------------------------------------------------------

ipcMain.handle('settings:getAutoLaunch', () => store.get('autoLaunch', false));

ipcMain.handle('settings:setAutoLaunch', (_e, enabled) => {
  store.set('autoLaunch', !!enabled);
  applyAutoLaunch(!!enabled);
  return store.get('autoLaunch', false);
});

// ---- IPC: window -----------------------------------------------------

// Lets the renderer request real OS-level fullscreen — used to jump into
// Big Picture mode automatically the moment a controller is detected.
ipcMain.handle('window:setFullscreen', (_e, enabled) => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(!!enabled);
  return mainWindow.isFullScreen();
});

ipcMain.handle('window:closeApp', () => {
  app.quit();
  return true;
});

// ---- IPC: automatic artwork (SteamGridDB) --------------------------------

ipcMain.handle('library:fetchArtwork', async (_e, id) => {
  const games = store.get('games', []);
  const game = games.find((g) => g.id === id);
  if (!game) return { ok: false, error: 'Game not found', games };

  try {
    const image = shrink(await fetchArtworkForName(game.name));
    if (!image) return { ok: false, error: `No artwork found for "${game.name}".`, games };
    const updated = games.map((g) => (g.id === id ? { ...g, image } : g));
    store.set('games', updated);
    return { ok: true, games: updated };
  } catch (err) {
    return { ok: false, error: err.message, games };
  }
});

// Returns a short list of candidate covers for the person to choose from
// visually, instead of committing to whichever one the auto-fetch above
// happens to pick. Doesn't touch the stored game at all — selection happens
// in library:chooseArtwork below, once they've actually picked one.
ipcMain.handle('library:fetchArtworkOptions', async (_e, id) => {
  const games = store.get('games', []);
  const game = games.find((g) => g.id === id);
  if (!game) return { ok: false, error: 'Game not found', options: [] };

  try {
    const options = await fetchArtworkOptionsForName(game.name);
    if (options.length === 0) {
      return { ok: false, error: `No covers found for "${game.name}".`, options: [] };
    }
    return { ok: true, options };
  } catch (err) {
    return { ok: false, error: err.message, options: [] };
  }
});

// Commits one specific cover (its SteamGridDB CDN url, as returned by
// library:fetchArtworkOptions) as this game's artwork — downloads it,
// converts it to the same stored data-URL format as every other artwork
// path, and saves it.
ipcMain.handle('library:chooseArtwork', async (_e, id, imageUrl) => {
  const games = store.get('games', []);
  const game = games.find((g) => g.id === id);
  if (!game) return { ok: false, error: 'Game not found', games };

  try {
    const image = shrink(await fetchArtworkForUrl(imageUrl));
    const updated = games.map((g) => (g.id === id ? { ...g, image } : g));
    store.set('games', updated);
    return { ok: true, games: updated };
  } catch (err) {
    return { ok: false, error: err.message, games };
  }
});

// Fills in artwork for every game that doesn't already have an image
// (manually-set images are never overwritten). Goes one at a time and keeps
// whatever it found even if a later game fails, so a rate limit or a typo'd
// name partway through doesn't lose earlier progress.
ipcMain.handle('library:fetchAllArtwork', async () => {
  let games = store.get('games', []);

  const misses = [];
  for (const game of games) {
    if (game.image) continue;
    try {
      const image = shrink(await fetchArtworkForName(game.name));
      if (image) {
        games = games.map((g) => (g.id === game.id ? { ...g, image } : g));
        store.set('games', games);
      } else {
        misses.push(game.name);
      }
    } catch {
      misses.push(game.name);
    }
  }

  return {
    ok: misses.length === 0,
    error: misses.length ? `No artwork found for: ${misses.join(', ')}` : null,
    games,
  };
});

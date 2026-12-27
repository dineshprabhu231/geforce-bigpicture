const fs = require('fs');
const path = require('path');

// Folder names that are almost never where the actual game executable
// lives — third-party runtime installers bundled alongside a game, engine
// scratch dirs, etc. Skipped entirely so we don't even walk into them.
const SKIP_DIR_NAMES = new Set([
  '_commonredist', 'commonredist', 'redist', '_redist', 'directx', 'dxsetup',
  'vcredist', '__installer', 'node_modules', '$recycle.bin', 'system volume information',
]);

// Filenames that are almost always a bundled installer/runtime/utility
// rather than the game itself, regardless of which folder they're in.
const SKIP_NAME_PATTERNS = [
  /^unins(tall|t)?/i,
  /^vc_?redist/i,
  /^dotnet.*(installer|setup)/i,
  /^dx(web)?setup/i,
  /^directx/i,
  /^oalinst/i,
  /^crash(pad|reporter|handler)/i,
  /^unitycrashhandler/i,
  /^easyanticheat.*setup/i,
  /^installbe/i,
  /^7z(a|r)?\.exe$/i,
  /^redist/i,
  /^vcruntime/i,
];

function isSkippableName(filename) {
  return SKIP_NAME_PATTERNS.some((re) => re.test(filename));
}

// Depth-limited walk — deep enough to reach `Game/bin/win64/Game.exe`-style
// layouts common to repacks and Steam's steamapps/common, shallow enough
// that pointing this at an entire drive by mistake doesn't hang the app.
function walk(dir, depth, maxDepth, results, maxResults) {
  if (depth > maxDepth || results.length >= maxResults) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return; // permission-denied or vanished mid-scan — just skip it
  }

  for (const entry of entries) {
    if (results.length >= maxResults) return;
    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || SKIP_DIR_NAMES.has(entry.name.toLowerCase())) continue;
      walk(full, depth + 1, maxDepth, results, maxResults);
    } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.exe') {
      if (isSkippableName(entry.name)) continue;
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        continue;
      }
      results.push({ path: full, name: path.basename(entry.name, '.exe'), size });
    }
  }
}

// Scans `folderPath` for candidate game executables. Returns raw candidates
// only — nothing is added to the library here. The person reviews the list
// and explicitly picks which ones to import, so a folder full of unrelated
// .exe files never silently becomes a pile of fake "games".
function scanForExecutables(folderPath, { maxDepth = 5, maxResults = 500 } = {}) {
  const results = [];
  walk(folderPath, 0, maxDepth, results, maxResults);
  // Shallower matches first — in a typical `Game/GameName.exe` layout
  // that's the real launcher, with anything nested deeper (subsystem
  // tools, editors, dedicated servers) trailing behind it.
  results.sort((a, b) => a.path.split(path.sep).length - b.path.split(path.sep).length);
  return results;
}

module.exports = { scanForExecutables };

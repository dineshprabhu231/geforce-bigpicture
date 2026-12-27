// Rebuild the interface only when its source changed since the last build.
const fs = require('fs');
const { execSync } = require('child_process');
const newest = (p) =>
  fs.statSync(p).isDirectory()
    ? Math.max(fs.statSync(p).mtimeMs, ...fs.readdirSync(p).map((f) => newest(`${p}/${f}`)))
    : fs.statSync(p).mtimeMs;
const sources = ['src', 'index.html', 'vite.config.js', 'tailwind.config.js', 'postcss.config.mjs', 'package.json'];
if (!fs.existsSync('dist/index.html') || Math.max(...sources.map(newest)) > fs.statSync('dist/index.html').mtimeMs) {
  execSync('npm run build:renderer', { stdio: 'inherit' });
}

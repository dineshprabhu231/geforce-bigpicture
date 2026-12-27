// Runs the sibling /backend artwork server inside the app when running from
// source, so there is no second terminal to start. Installed (packaged) builds
// never do this: the SteamGridDB API key must not ship with the app.
const path = require('path');

function startLocalServer() {
  const backendDir = path.join(__dirname, '..', '..', 'backend');
  return new Promise((resolve, reject) => {
    require('dotenv').config({ path: path.join(backendDir, '.env') });
    const backend = require(path.join(backendDir, 'app.js'));
    // Port 0 = any free port, so it can't clash with anything on :3000.
    const server = backend.listen(0, '127.0.0.1', () => {
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
    server.on('error', reject);
  });
}

module.exports = { startLocalServer };

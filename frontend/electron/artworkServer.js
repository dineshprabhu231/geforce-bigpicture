// Talks to our own small proxy (see the sibling /backend folder) instead of
// SteamGridDB directly, so the API key never ships inside the app.
//
// Where the proxy is:
//   1. ARTWORK_SERVER_URL, if set (a deployed copy of /backend), else
//   2. running from source: the app starts /backend itself (localServer.js).
// An installed build needs option 1.
const { app, net } = require('electron');
const { startLocalServer } = require('./localServer');

const REQUEST_TIMEOUT_MS = 20000;
let localServer;

async function getServer() {
  const configured = (process.env.ARTWORK_SERVER_URL || '').trim();
  if (configured) {
    return { url: configured.replace(/\/+$/, ''), secret: process.env.ARTWORK_CLIENT_SECRET || '' };
  }
  if (app.isPackaged) {
    throw new Error('Artwork server is not set up. Set ARTWORK_SERVER_URL (see README).');
  }
  try {
    localServer = localServer || startLocalServer();
    return { url: await localServer, secret: process.env.CLIENT_SECRET || '' };
  } catch (err) {
    localServer = undefined;
    console.error('[artwork] could not start local server:', err);
    throw new Error('Could not start the artwork server. Run "npm install" in the backend folder.');
  }
}

// One place for every request, so each failure gets an accurate message.
async function request(route) {
  const { url, secret } = await getServer();
  let res;
  try {
    res = await fetch(`${url}${route}`, {
      headers: secret ? { 'x-app-secret': secret } : {},
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    console.log(`[artwork] could not reach ${url}: ${err.cause?.message || err.message}`);
    if (!net.isOnline()) throw new Error("You're offline. Check your internet connection.");
    throw new Error(`Couldn't reach the artwork server at ${url}.`);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 404 && data) return null; // nothing matched
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || `Artwork server request failed (${res.status})`);
  }
  return data;
}

// GeForce NOW names its shortcuts like "DEATHLOOP® on GeForce NOW" — that
// suffix and the trademark symbols mean nothing to SteamGridDB and just
// make the search miss. Clean it up here, right before the lookup, without
// touching the name shown anywhere else in the app.
function cleanNameForSearch(name) {
  return name
    .replace(/\s*on\s+GeForce\s+NOW\s*$/i, '')
    .replace(/[®™©]/g, '')
    .trim();
}

// Returns a base64 data URL ready to store as `game.image`, or null if
// nothing matched.
async function fetchArtworkForName(name) {
  const data = await request(`/artwork?name=${encodeURIComponent(cleanNameForSearch(name))}`);
  return data ? data.image : null;
}

// Candidate covers [{ id, url }] for the picker. May be empty.
async function fetchArtworkOptionsForName(name) {
  const data = await request(`/artwork/options?name=${encodeURIComponent(cleanNameForSearch(name))}`);
  return data ? data.options : [];
}

// Downloads one chosen candidate as a data URL.
async function fetchArtworkForUrl(imageUrl) {
  const data = await request(`/artwork/select?url=${encodeURIComponent(imageUrl)}`);
  if (!data) throw new Error('Could not fetch that cover.');
  return data.image;
}

module.exports = { fetchArtworkForName, fetchArtworkOptionsForName, fetchArtworkForUrl };

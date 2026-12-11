const { createClient } = require('@libsql/client');
const path = require('path');
const fs = require('fs');

// TURSO_DATABASE_URL / TURSO_AUTH_TOKEN point this at your hosted Turso
// database in production. With no env vars set, it falls back to a local
// file so the app still runs with `npm start` for local development —
// no Turso account required just to try it out.
let url = process.env.TURSO_DATABASE_URL;
if (!url) {
  const dataDir = path.join(__dirname, 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  url = `file:${path.join(dataDir, 'app.db')}`;
}

const client = createClient({
  url,
  authToken: process.env.TURSO_AUTH_TOKEN, // ignored for local file: URLs
});

async function init() {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      bio TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

const ready = init();

module.exports = { client, ready };

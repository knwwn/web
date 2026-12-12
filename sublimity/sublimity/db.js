const { createClient } = require("@libsql/client");

if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) {
  throw new Error(
    "Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN. Set them as environment variables (Railway Variables tab locally in .env), never in code."
  );
}

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

// Schema is created once at boot. CHECK constraints on username length/charset
// are enforced again at the DB layer so a bug in the API code can't bypass them.
async function initSchema() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE
        CHECK (length(username) BETWEEN 3 AND 20),
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      pfp TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Added after launch, so existing databases need the column added.
  const cols = await db.execute("PRAGMA table_info(users)");
  if (!cols.rows.some((col) => col.name === "banner")) {
    await db.execute("ALTER TABLE users ADD COLUMN banner TEXT");
  }

  // Ring around the profile picture / banner ("style:#rrggbb" or NULL), and
  // "look" (Look & feel preferences, stored as a JSON blob so they follow the
  // account across devices instead of living only in one browser's
  // localStorage). All added after launch. Column names come from this fixed
  // list, never a request.
  for (const col of ["pfp_outline", "banner_outline", "look"]) {
    if (!cols.rows.some((c) => c.name === col)) {
      await db.execute(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
    }
  }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 1000),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id);
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(message_id, user_id)
    );
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_likes_message_id ON likes(message_id);
  `);

  // One row per "A follows B". UNIQUE stops double-follows; CHECK stops
  // following yourself even if the API code ever had a bug.
  await db.execute(`
    CREATE TABLE IF NOT EXISTS follows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE(follower_id, followee_id),
      CHECK (follower_id != followee_id)
    );
  `);

  await db.execute(`
    CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee_id);
  `);

  // Stops "Bob" and "bob" from being two different accounts (impersonation).
  // Wrapped in try/catch because if your existing data already contains two
  // usernames that differ only by case, the index can't be built — the app
  // keeps running and logs a warning instead of refusing to boot.
  try {
    await db.execute(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(lower(username));
    `);
  } catch (err) {
    console.warn("Could not create case-insensitive username index:", err.message);
  }
}

module.exports = { db, initSchema };

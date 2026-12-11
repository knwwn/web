const express = require("express");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const { db } = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

// Express 4 does not catch rejected promises from async handlers. This wrapper
// forwards any error to the generic error handler in server.js instead of
// leaving the request hanging.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

// Identifies an image from its first bytes ("magic numbers"). The MIME type a
// browser sends is just a label the client controls; this checks the file itself.
function detectImageType(buf) {
  if (buf.length < 12) return null;
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  const head = buf.slice(0, 6).toString("latin1");
  if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

// Held in memory only, capped at 2MB, and never written to disk unchecked —
// the buffer only becomes a data URL after the MIME type passes the filter below.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error("Only PNG, JPEG, WEBP or GIF images are allowed."));
    }
    cb(null, true);
  },
});

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Slow down a little." },
});

// Builds the avatar URL in SQL so the big base64 blob never travels in JSON.
// The ?v= value changes whenever the picture changes, which lets the browser
// cache each avatar for a long time and still pick up new uploads instantly.
const PFP_URL_SQL = `
  CASE WHEN users.pfp IS NULL THEN NULL
       ELSE '/api/users/' || users.id || '/pfp?v=' || length(users.pfp)
  END`;

router.get("/me", wrap(async (req, res) => {
  const result = await db.execute({
    sql: `SELECT users.id, users.username, users.bio, users.created_at,
                 ${PFP_URL_SQL} AS pfp
          FROM users WHERE users.id = ?`,
    args: [req.userId],
  });
  const user = result.rows[0];
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json(user);
}));

// Real counts for the dashboard (the feed query is capped at 100 rows, so
// counting its results undercounts once the app grows).
router.get("/stats", wrap(async (req, res) => {
  const [mine, total] = await Promise.all([
    db.execute({ sql: "SELECT COUNT(*) AS n FROM messages WHERE user_id = ?", args: [req.userId] }),
    db.execute("SELECT COUNT(*) AS n FROM messages"),
  ]);
  res.json({ mine: Number(mine.rows[0].n), total: Number(total.rows[0].n) });
}));

router.put("/me/bio", writeLimiter, wrap(async (req, res) => {
  const { bio } = req.body || {};
  if (typeof bio !== "string" || bio.length > 280) {
    return res.status(400).json({ error: "Bio must be 280 characters or fewer." });
  }

  await db.execute({
    sql: "UPDATE users SET bio = ? WHERE id = ?",
    args: [bio, req.userId],
  });
  res.json({ bio });
}));

router.post("/me/pfp", writeLimiter, (req, res, next) => {
  upload.single("pfp")(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });

    try {
      // Don't trust the client-declared type: identify the file from its real bytes.
      const realType = detectImageType(req.file.buffer);
      if (!realType) {
        return res.status(400).json({ error: "That file isn't a valid PNG, JPEG, WEBP or GIF image." });
      }
      const dataUrl = `data:${realType};base64,${req.file.buffer.toString("base64")}`;

      await db.execute({
        sql: "UPDATE users SET pfp = ? WHERE id = ?",
        args: [dataUrl, req.userId],
      });
      res.json({ pfp: `/api/users/${req.userId}/pfp?v=${dataUrl.length}` });
    } catch (e) {
      next(e);
    }
  });
});

// Serves one user's avatar as a real image so the browser can cache it.
router.get("/users/:id/pfp", wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid user id." });
  }

  const result = await db.execute({
    sql: "SELECT pfp FROM users WHERE id = ?",
    args: [id],
  });
  const pfp = result.rows[0] && result.rows[0].pfp;
  const match = typeof pfp === "string" && pfp.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return res.status(404).json({ error: "No profile picture." });

  res.set("Content-Type", match[1]);
  res.set("Cache-Control", "private, max-age=31536000, immutable");
  // Belt and braces: even if an image were ever opened directly, nothing in it can run.
  res.set("Content-Security-Policy", "default-src 'none'; sandbox");
  res.send(Buffer.from(match[2], "base64"));
}));

// Public feed: everyone's messages, joined with the author's username/avatar.
// Any logged-in user can read this — there is no private/public split here,
// by design, matching what was asked for. user_id comes along so the client
// can show a delete button only on the viewer's own posts.
router.get("/messages", wrap(async (req, res) => {
  // Cursor pagination: ?limit=20&before=<id> returns the next older page.
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
  const before = parseInt(req.query.before, 10);
  const hasBefore = Number.isInteger(before) && before > 0;

  const result = await db.execute({
    sql: `
      SELECT messages.id, messages.content, messages.created_at, messages.user_id,
             users.username,
             ${PFP_URL_SQL} AS pfp,
             (SELECT COUNT(*) FROM likes WHERE likes.message_id = messages.id) AS like_count,
             EXISTS(
               SELECT 1 FROM likes WHERE likes.message_id = messages.id AND likes.user_id = ?
             ) AS liked
      FROM messages
      JOIN users ON users.id = messages.user_id
      ${hasBefore ? "WHERE messages.id < ?" : ""}
      ORDER BY messages.id DESC
      LIMIT ?
    `,
    args: hasBefore ? [req.userId, before, limit] : [req.userId, limit],
  });
  res.json(result.rows);
}));

// Toggles a like for the requesting user — one row per (message, user) via the
// UNIQUE constraint, so a double-click can't double-count.
router.post("/messages/:id/like", writeLimiter, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid message id." });
  }

  const exists = await db.execute({
    sql: "SELECT 1 FROM messages WHERE id = ?",
    args: [id],
  });
  if (exists.rows.length === 0) {
    return res.status(404).json({ error: "Message not found." });
  }

  const existing = await db.execute({
    sql: "SELECT id FROM likes WHERE message_id = ? AND user_id = ?",
    args: [id, req.userId],
  });

  if (existing.rows.length > 0) {
    await db.execute({
      sql: "DELETE FROM likes WHERE message_id = ? AND user_id = ?",
      args: [id, req.userId],
    });
  } else {
    await db.execute({
      sql: "INSERT INTO likes (message_id, user_id) VALUES (?, ?)",
      args: [id, req.userId],
    });
  }

  const count = await db.execute({
    sql: "SELECT COUNT(*) AS n FROM likes WHERE message_id = ?",
    args: [id],
  });

  res.json({ liked: existing.rows.length === 0, count: Number(count.rows[0].n) });
}));

router.delete("/messages/:id", writeLimiter, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid message id." });
  }

  // The user_id check here is the whole safeguard: this query can only ever
  // affect a row that is both this id AND owned by the requester, so there's
  // no way to delete someone else's message by guessing an id.
  const result = await db.execute({
    sql: "DELETE FROM messages WHERE id = ? AND user_id = ?",
    args: [id, req.userId],
  });

  if (result.rowsAffected === 0) {
    return res.status(404).json({ error: "Message not found." });
  }
  res.json({ ok: true });
}));

router.post("/messages", writeLimiter, wrap(async (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== "string" || content.trim().length === 0 || content.length > 1000) {
    return res.status(400).json({ error: "Message must be 1-1000 characters." });
  }

  const result = await db.execute({
    sql: "INSERT INTO messages (user_id, content) VALUES (?, ?)",
    args: [req.userId, content.trim()],
  });
  res.status(201).json({ id: Number(result.lastInsertRowid), content: content.trim() });
}));

module.exports = router;

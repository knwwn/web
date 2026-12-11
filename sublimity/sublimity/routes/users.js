const express = require("express");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const { db } = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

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

router.get("/me", async (req, res) => {
  const result = await db.execute({
    sql: "SELECT id, username, bio, pfp, created_at FROM users WHERE id = ?",
    args: [req.userId],
  });
  const user = result.rows[0];
  if (!user) return res.status(404).json({ error: "User not found." });
  res.json(user);
});

router.put("/me/bio", writeLimiter, async (req, res) => {
  const { bio } = req.body || {};
  if (typeof bio !== "string" || bio.length > 280) {
    return res.status(400).json({ error: "Bio must be 280 characters or fewer." });
  }

  await db.execute({
    sql: "UPDATE users SET bio = ? WHERE id = ?",
    args: [bio, req.userId],
  });
  res.json({ bio });
});

router.post("/me/pfp", writeLimiter, (req, res) => {
  upload.single("pfp")(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });

    const dataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;

    await db.execute({
      sql: "UPDATE users SET pfp = ? WHERE id = ?",
      args: [dataUrl, req.userId],
    });
    res.json({ pfp: dataUrl });
  });
});

// Public feed: everyone's messages, joined with the author's username/avatar.
// Any logged-in user can read this — there is no private/public split here,
// by design, matching what was asked for. user_id comes along so the client
// can show a delete button only on the viewer's own posts.
router.get("/messages", async (req, res) => {
  const result = await db.execute({
    sql: `
      SELECT messages.id, messages.content, messages.created_at, messages.user_id,
             users.username, users.pfp,
             (SELECT COUNT(*) FROM likes WHERE likes.message_id = messages.id) AS like_count,
             EXISTS(
               SELECT 1 FROM likes WHERE likes.message_id = messages.id AND likes.user_id = ?
             ) AS liked
      FROM messages
      JOIN users ON users.id = messages.user_id
      ORDER BY messages.id DESC
      LIMIT 100
    `,
    args: [req.userId],
  });
  res.json(result.rows);
});

// Toggles a like for the requesting user — one row per (message, user) via the
// UNIQUE constraint, so a double-click can't double-count.
router.post("/messages/:id/like", writeLimiter, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid message id." });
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
});

router.delete("/messages/:id", writeLimiter, async (req, res) => {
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
});

router.post("/messages", writeLimiter, async (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== "string" || content.trim().length === 0 || content.length > 1000) {
    return res.status(400).json({ error: "Message must be 1-1000 characters." });
  }

  const result = await db.execute({
    sql: "INSERT INTO messages (user_id, content) VALUES (?, ?)",
    args: [req.userId, content.trim()],
  });
  res.status(201).json({ id: Number(result.lastInsertRowid), content: content.trim() });
});

module.exports = router;

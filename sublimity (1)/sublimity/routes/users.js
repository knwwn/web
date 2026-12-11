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
    sql: "SELECT username, bio, pfp FROM users WHERE id = ?",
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

router.get("/messages", async (req, res) => {
  const result = await db.execute({
    sql: "SELECT id, content, created_at FROM messages WHERE user_id = ? ORDER BY id DESC LIMIT 100",
    args: [req.userId],
  });
  res.json(result.rows);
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

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const { db } = require("../db");

const router = express.Router();

// Slows down credential stuffing / brute force against signup and login.
// Keyed by IP; 10 attempts per 15 minutes is generous for a real user, painful
// for a script.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." },
});

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  };
}

router.post("/signup", authLimiter, async (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== "string" || !USERNAME_RE.test(username)) {
    return res.status(400).json({
      error: "Username must be 3-20 characters: letters, numbers, underscore only.",
    });
  }
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }

  try {
    const hash = await bcrypt.hash(password, 12);

    // Parameterized insert — the username/hash values are bound, never
    // interpolated into the SQL string, so injection isn't possible here.
    const result = await db.execute({
      sql: "INSERT INTO users (username, password_hash) VALUES (?, ?)",
      args: [username, hash],
    });

    const userId = Number(result.lastInsertRowid);
    issueSession(res, userId, username);
    res.status(201).json({ username });
  } catch (err) {
    // SQLite's UNIQUE constraint violation surfaces here if the username is taken.
    if (String(err.message || "").includes("UNIQUE")) {
      return res.status(409).json({ error: "That username is already taken." });
    }
    console.error("signup error:", err.message);
    res.status(500).json({ error: "Could not create account." });
  }
});

router.post("/login", authLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Username and password required." });
  }

  try {
    const result = await db.execute({
      sql: "SELECT id, username, password_hash FROM users WHERE username = ?",
      args: [username],
    });

    const user = result.rows[0];
    // Same generic error whether the username doesn't exist or the password is
    // wrong — this stops an attacker from using the error to enumerate valid usernames.
    if (!user) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid username or password." });
    }

    issueSession(res, user.id, user.username);
    res.json({ username: user.username });
  } catch (err) {
    console.error("login error:", err.message);
    res.status(500).json({ error: "Could not log in." });
  }
});

router.post("/logout", (req, res) => {
  res.clearCookie("session", cookieOptions());
  res.json({ ok: true });
});

function issueSession(res, userId, username) {
  const token = jwt.sign({ sub: userId, username }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
  res.cookie("session", token, cookieOptions());
}

module.exports = router;

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const { db } = require("../db");

const router = express.Router();

// Slows down credential stuffing / brute force against signup and login.
// Keyed by IP; 10 attempts per 15 minutes is generous for a real user, painful
// for a script.
// Login: only FAILED attempts count, so a real user who logs in successfully
// never burns through their allowance, but a guessing script gets blocked.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." },
});

// Signup: every attempt counts (successful ones too), otherwise a script could
// create unlimited accounts from one IP.
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many sign-ups from this network. Try again later." },
});

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

// bcrypt only uses the first 72 bytes of a password, so anything longer is
// silently ignored — reject it instead of letting people think it counts.
const MAX_PASSWORD_BYTES = 72;

// Compared against when a username doesn't exist, so a failed login takes the
// same time either way and can't be used to discover which usernames exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  };
}

router.post("/signup", signupLimiter, async (req, res) => {
  const { username, password } = req.body || {};

  if (typeof username !== "string" || !USERNAME_RE.test(username)) {
    return res.status(400).json({
      error: "Username must be 3-20 characters: letters, numbers, underscore only.",
    });
  }
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    Buffer.byteLength(password) > MAX_PASSWORD_BYTES
  ) {
    return res.status(400).json({ error: "Password must be 8-72 characters." });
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

router.post("/login", loginLimiter, async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Username and password required." });
  }
  if (username.length > 20 || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    return res.status(401).json({ error: "Invalid username or password." });
  }

  try {
    const result = await db.execute({
      sql: "SELECT id, username, password_hash FROM users WHERE username = ? COLLATE NOCASE",
      args: [username],
    });

    const user = result.rows[0];
    // Same generic error whether the username doesn't exist or the password is
    // wrong — this stops an attacker from using the error to enumerate valid usernames.
    // Always run one bcrypt compare, even for unknown usernames (see DUMMY_HASH).
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) {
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
    algorithm: "HS256",
    expiresIn: "7d",
  });
  res.cookie("session", token, cookieOptions());
}

module.exports = router;

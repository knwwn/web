require("dotenv").config();

// Fail fast: without a strong secret, session tokens could be forged.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error(
    "JWT_SECRET is missing or too short (need 32+ characters). Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
  );
}
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const path = require("path");
const rateLimit = require("express-rate-limit");

const { initSchema } = require("./db");
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");

const app = express();

// Railway sits behind a proxy; this makes req.secure and rate-limit IP
// detection work correctly instead of trusting a spoofable header blindly.
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "blob:"],
        mediaSrc: ["'self'", "blob:"], // uploaded video wallpapers
        scriptSrc: ["'self'"],
        // No 'unsafe-inline': all dynamic colors/backgrounds are set from JS (allowed),
        // and the HTML has no style="" attributes. fonts.googleapis.com/gstatic.com are
        // added for the display + body typefaces only.
        styleSrc: ["'self'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(express.json({ limit: "10kb" })); // small limit: this app has no reason to accept large JSON bodies
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

// Broad per-IP ceiling on all API traffic (the stricter limiters on login,
// signup and writes still apply on top of this).
app.use(
  "/api",
  rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Slow down a little." },
  })
);

app.use("/api/auth", authRoutes);
app.use("/api", userRoutes);

// Generic error handler — never leaks stack traces or internals to the client.
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Malformed request." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request too large." });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong." });
});

const PORT = process.env.PORT || 3000;

initSchema()
  .then(() => {
    app.listen(PORT, () => console.log(`Listening on port ${PORT}`));
  })
  .catch((err) => {
    console.error("Failed to initialize database schema:", err);
    process.exit(1);
  });

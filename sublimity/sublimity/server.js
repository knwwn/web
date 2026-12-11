require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const path = require("path");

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
        imgSrc: ["'self'", "data:"],
        scriptSrc: ["'self'"],
        // 'unsafe-inline' here covers the style attributes set by app.js (accent
        // color swatches); fonts.googleapis.com/gstatic.com are added for the
        // display + body typefaces only — nothing else is allowed to load from there.
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

app.use(express.json({ limit: "10kb" })); // small limit: this app has no reason to accept large JSON bodies
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

app.use("/api/auth", authRoutes);
app.use("/api", userRoutes);

// Generic error handler — never leaks stack traces or internals to the client.
app.use((err, req, res, next) => {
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
